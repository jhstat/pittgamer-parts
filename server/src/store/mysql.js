// MySQL store: every operation the API needs, written as SQL against the tables in
// db/schema.sql. It has the same functions as store/memory.js and returns the same shapes;
// "npm run check:mysql" compares the two on the same data.
//
// Values never go into the SQL text. Each statement has "?" placeholders and the driver
// fills them in, so nothing typed into a page can change a statement.
// Set SQL_LOG=1 to print every statement as it runs.
import mysql from 'mysql2/promise';
import { ApiError } from '../errors.js';
import { dbSettings } from '../db.js';
import { planFromParts, PLANNER_TYPES } from '../planner.js';

const DAY = 86400000;
const round2 = (n) => Math.round(n * 100) / 100;

// The product columns customers may see: everything except cost.
const PRODUCT = 'p.productID, p.name, p.productType, p.price, p.inventoryAmount';

// IDs arrive as text from URLs. Anything that is not a whole number matches no row.
const toId = (value) => (Number.isInteger(Number(value)) ? Number(value) : -1);

// Feeds and reports look back a number of days; null means all time.
const since = (days) => new Date(days ? Date.now() - days * DAY : 0);

// Database errors that mean "this value is not allowed": too long, out of range, or against a CHECK.
const REFUSED_VALUE = new Set(['ER_DATA_TOO_LONG', 'ER_WARN_DATA_OUT_OF_RANGE', 'ER_DATA_OUT_OF_RANGE', 'ER_CHECK_CONSTRAINT_VIOLATED',
  'ER_TRUNCATED_WRONG_VALUE', 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD', 'ER_BAD_NULL_ERROR']);
// Errors that mean the database itself cannot be used right now.
const UNREACHABLE = new Set(['ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'PROTOCOL_CONNECTION_LOST', 'ER_ACCESS_DENIED_ERROR',
  'ER_BAD_DB_ERROR', 'ER_NO_SUCH_TABLE', 'ER_CON_COUNT_ERROR']);

export async function createMysqlStore(overrides = {}) {
  const settings = dbSettings(overrides);
  const pool = mysql.createPool({ ...settings, waitForConnections: true, connectionLimit: 10 });

  try {
    await pool.query('SELECT 1 FROM Products LIMIT 1');
  } catch (err) {
    await pool.end().catch(() => {});
    throw new Error(`Cannot use the MySQL database "${settings.database}" on ${settings.host}:${settings.port} as user "${settings.user}".\n`
      + `  ${err.message}\n`
      + '  Check that MySQL is running and the settings in server/.env are right, then run "npm run db:reset" to create the tables.');
  }

  // For the SQL log: the statement with its values filled in and the code's indentation removed.
  const readable = (sql, params) => {
    const lines = pool.format(sql, params).trim().split('\n').filter((line) => line.trim());
    const indent = Math.min(...lines.slice(1).map((line) => line.match(/^ */)[0].length));
    return lines.map((line, i) => (i ? line.slice(indent) : line)).join('\n');
  };

  // Runs one statement and returns its rows (for a write, its result). "db" is the pool, or
  // the one connection that holds a transaction.
  const run = async (sql, params = [], db = pool) => {
    if (process.env.SQL_LOG) console.log(`\n${readable(sql, params)};`);
    const [result] = await db.query(sql, params);
    return result;
  };

  // Runs several statements as one transaction: all of them take effect, or none does.
  const transaction = async (work) => {
    const db = await pool.getConnection();
    try {
      await run('START TRANSACTION', [], db);
      const result = await work(db);
      await run('COMMIT', [], db);
      return result;
    } catch (err) {
      await run('ROLLBACK', [], db).catch(() => {});
      throw err;
    } finally {
      db.release();
    }
  };

  // Orders as the pages show them: the customer, the salesperson with their store, the lines
  // and the total. "where" is one of three fixed conditions; the value goes in "params".
  const orders = async (where, params) => {
    const heads = await run(
      `SELECT t.orderNumber, t.date,
              c.customerID, c.name AS customerName, c.kind, c.city, c.state,
              sp.salespersonID, sp.name AS salespersonName, CONCAT(s.city, ', ', s.state) AS store,
              (SELECT SUM(tp.quantity * tp.priceAtSale)
               FROM TransactionProducts tp
               WHERE tp.orderNumber = t.orderNumber) AS total
       FROM Transactions t
       JOIN Customers c ON c.customerID = t.customerID
       JOIN Salespersons sp ON sp.salespersonID = t.salespersonID
       JOIN Store s ON s.storeID = sp.storeAssigned
       WHERE ${where}
       ORDER BY t.date DESC, t.orderNumber DESC`,
      params);
    const lines = await run(
      `SELECT tp.orderNumber, tp.productID, p.name, p.productType, tp.quantity, tp.priceAtSale, p.price AS listPrice
       FROM Transactions t
       JOIN TransactionProducts tp ON tp.orderNumber = t.orderNumber
       JOIN Products p ON p.productID = tp.productID
       WHERE ${where}
       ORDER BY tp.orderNumber, tp.productID`,
      params);
    const linesOf = new Map(heads.map((head) => [head.orderNumber, []]));
    for (const { orderNumber, ...line } of lines) linesOf.get(orderNumber)?.push(line);
    return heads.map((head) => ({
      orderNumber: head.orderNumber,
      date: head.date.toISOString(),
      customer: { customerID: head.customerID, name: head.customerName, kind: head.kind, city: head.city, state: head.state },
      salesperson: { salespersonID: head.salespersonID, name: head.salespersonName, store: head.store },
      lines: linesOf.get(head.orderNumber),
      total: head.total ?? 0,
    }));
  };

  // The salesperson rule (assumption 7): a store with the customer's zip code, else one in
  // the same city and state, else one in the same state, else any salesperson. Only stores
  // that have salespersons count. ORDER BY RAND() picks at random among equals.
  const assignSalesperson = async (customerID, db) => {
    const [customer] = await run('SELECT city, state, zipcode FROM Customers WHERE customerID = ?', [customerID], db);
    if (!customer) return null;
    const levels = [
      ['s.zipcode = ?', [customer.zipcode]],
      ['s.city = ? AND s.state = ?', [customer.city, customer.state]],
      ['s.state = ?', [customer.state]],
    ];
    for (const [match, values] of levels) {
      const [store] = await run(
        `SELECT s.storeID
         FROM Store s
         WHERE ${match}
           AND s.storeID IN (SELECT storeAssigned FROM Salespersons)
         ORDER BY RAND()
         LIMIT 1`,
        values, db);
      if (store) {
        const [seller] = await run('SELECT salespersonID FROM Salespersons WHERE storeAssigned = ? ORDER BY RAND() LIMIT 1', [store.storeID], db);
        return seller.salespersonID;
      }
    }
    const [anyone] = await run('SELECT salespersonID FROM Salespersons ORDER BY RAND() LIMIT 1', [], db);
    return anyone ? anyone.salespersonID : null;
  };

  // One product as the administrator sees it, cost included.
  const adminProduct = async (productID) => (await run(`SELECT ${PRODUCT}, p.cost FROM Products p WHERE p.productID = ?`, [productID]))[0];

  const incomplete = () => new ApiError(500, 'ACCOUNT_INCOMPLETE', 'This account is missing its customer, salesperson or administrator record.');

  const store = {
    // ---- Accounts (Accounts, Customers, CustomerHome, CustomerBusiness, Salespersons, Administrators)
    async findAccountByUsername(username) {
      const [account] = await run('SELECT userID, username, password, userType FROM Accounts WHERE username = ?', [username]);
      return account || null;
    },

    // The account, plus the row of the one table its userType points to.
    async getProfile(userID) {
      const [account] = await run('SELECT userID, username, userType FROM Accounts WHERE userID = ?', [userID]);
      if (!account) return null;
      if (account.userType === 'customer') {
        const [customer] = await run('SELECT customerID, name, kind, street, city, state, zipcode FROM Customers WHERE userID = ?', [userID]);
        if (!customer) throw incomplete();
        return { ...account, ...customer };
      }
      if (account.userType === 'salesperson') {
        const [seller] = await run(
          `SELECT sp.salespersonID, sp.name, CONCAT(s.city, ', ', s.state) AS store
           FROM Salespersons sp
           JOIN Store s ON s.storeID = sp.storeAssigned
           WHERE sp.userID = ?`,
          [userID]);
        if (!seller) throw incomplete();
        return { ...account, ...seller };
      }
      const [admin] = await run('SELECT adminID, name FROM Administrators WHERE userID = ?', [userID]);
      if (!admin) throw incomplete();
      return { ...account, ...admin };
    },

    // Registration writes three rows in one transaction: the account, the customer, and
    // exactly one subtype row. If any insert fails, none of them stays. The UNIQUE
    // constraint on username is what detects a name that is already taken.
    async createCustomer(input) {
      return transaction(async (db) => {
        let account;
        try {
          account = await run("INSERT INTO Accounts (username, password, userType) VALUES (?, ?, 'customer')", [input.username, input.passwordHash], db);
        } catch (err) {
          if (err.code === 'ER_DUP_ENTRY') throw new ApiError(409, 'USERNAME_TAKEN', 'That username is already taken.');
          throw err;
        }
        const customer = await run(
          'INSERT INTO Customers (userID, name, street, city, state, zipcode, kind) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [account.insertId, input.name, input.street, input.city, input.state, input.zipcode, input.kind], db);
        if (input.kind === 'home') {
          await run(
            'INSERT INTO CustomerHome (customerID, maritalStatus, gender, age, income) VALUES (?, ?, ?, ?, ?)',
            [customer.insertId, input.home.maritalStatus, input.home.gender, input.home.age, input.home.income], db);
        } else {
          await run(
            'INSERT INTO CustomerBusiness (customerID, businessCategory, companyGrossIncome) VALUES (?, ?, ?)',
            [customer.insertId, input.business.businessCategory, input.business.companyGrossIncome], db);
        }
        return account.insertId;
      });
    },

    // ---- Catalog (Products)
    // Each filter that is set adds one condition. The search text matches the name or the type.
    async listProducts({ search, type, minPrice, maxPrice } = {}) {
      const conditions = [];
      const params = [];
      const text = (search || '').trim();
      if (type) { conditions.push('p.productType = ?'); params.push(type); }
      if (text) { conditions.push("CONCAT(p.name, ' ', p.productType) LIKE ?"); params.push(`%${text.replace(/[\\%_]/g, '\\$&')}%`); }
      if (minPrice != null) { conditions.push('p.price >= ?'); params.push(minPrice); }
      if (maxPrice != null) { conditions.push('p.price <= ?'); params.push(maxPrice); }
      return run(
        `SELECT ${PRODUCT}
         FROM Products p
         ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
         ORDER BY p.name, p.productID`,
        params);
    },

    async getProduct(productID) {
      const [product] = await run(`SELECT ${PRODUCT} FROM Products p WHERE p.productID = ?`, [toId(productID)]);
      return product || null;
    },

    // ---- Recommendations (Transactions, TransactionProducts, Products)
    // Best sellers by units over the last N days, optionally within one type.
    async topSellers({ type, days = 30, limit = 6 } = {}) {
      return run(
        `SELECT ${PRODUCT}, SUM(tp.quantity) AS unitsSold
         FROM Transactions t
         JOIN TransactionProducts tp ON tp.orderNumber = t.orderNumber
         JOIN Products p ON p.productID = tp.productID
         WHERE t.date >= ?
           ${type ? 'AND p.productType = ?' : ''}
         GROUP BY ${PRODUCT}
         ORDER BY unitsSold DESC, p.productID
         LIMIT ?`,
        type ? [since(days), type, limit] : [since(days), limit]);
    },

    // Products that share an order with this one. The self-join pairs each line of this
    // product with the other lines of the same order; "orders" is how many orders hold this
    // product, so together / orders is the share of them that also hold the other product.
    async boughtTogether(productID, limit = 6) {
      const id = toId(productID);
      const rows = await run(
        `SELECT ${PRODUCT}, COUNT(*) AS together,
                (SELECT COUNT(*) FROM TransactionProducts WHERE productID = ?) AS orders
         FROM TransactionProducts mine
         JOIN TransactionProducts other ON other.orderNumber = mine.orderNumber AND other.productID <> mine.productID
         JOIN Products p ON p.productID = other.productID
         WHERE mine.productID = ?
         GROUP BY ${PRODUCT}
         ORDER BY together DESC, p.productID
         LIMIT ?`,
        [id, id, limit]);
      return rows.map(({ together, orders: count, ...product }) => ({ ...product, share: count ? together / count : 0 }));
    },

    // What customers bought in later orders, after their first order with this product.
    // The inner query finds each customer's first such order; the outer one counts how many
    // of those customers bought each other product afterwards.
    async boughtNext(productID, limit = 5) {
      const id = toId(productID);
      return run(
        `SELECT ${PRODUCT}, COUNT(DISTINCT later.customerID) AS buyers
         FROM (SELECT t.customerID, MIN(t.date) AS firstDate
               FROM Transactions t
               JOIN TransactionProducts tp ON tp.orderNumber = t.orderNumber
               WHERE tp.productID = ?
               GROUP BY t.customerID) firstBuy
         JOIN Transactions later ON later.customerID = firstBuy.customerID AND later.date > firstBuy.firstDate
         JOIN TransactionProducts tp ON tp.orderNumber = later.orderNumber AND tp.productID <> ?
         JOIN Products p ON p.productID = tp.productID
         GROUP BY ${PRODUCT}
         ORDER BY buyers DESC, p.productID
         LIMIT ?`,
        [id, id, limit]);
    },

    // Same type, closest price.
    async similar(productID, limit = 4) {
      return run(
        `SELECT ${PRODUCT}, p.price - base.price AS priceDiff
         FROM Products base
         JOIN Products p ON p.productType = base.productType AND p.productID <> base.productID
         WHERE base.productID = ?
         ORDER BY ABS(p.price - base.price), p.productID
         LIMIT ?`,
        [toId(productID), limit]);
    },

    // For you: products that share orders with what this customer already bought. The query
    // counts, for each product the customer has and each one they do not, the orders that
    // hold both. The code below adds those counts up per product and keeps the strongest
    // pairing as the reason shown on the card.
    async forYou(customerID, limit = 6) {
      const owned = `SELECT tp.productID
                     FROM Transactions t
                     JOIN TransactionProducts tp ON tp.orderNumber = t.orderNumber
                     WHERE t.customerID = ?`;
      const pairs = await run(
        `SELECT ${PRODUCT}, mine.productID AS ownedID, o.name AS ownedName, COUNT(*) AS together
         FROM TransactionProducts mine
         JOIN TransactionProducts other ON other.orderNumber = mine.orderNumber
         JOIN Products p ON p.productID = other.productID
         JOIN Products o ON o.productID = mine.productID
         WHERE mine.productID IN (${owned})
           AND other.productID NOT IN (${owned})
         GROUP BY ${PRODUCT}, mine.productID, o.name
         ORDER BY mine.productID`,
        [customerID, customerID]);
      const picks = new Map();
      for (const { ownedID, ownedName, together, ...product } of pairs) {
        const pick = picks.get(product.productID) || { product, score: 0, best: 0, because: '' };
        pick.score += together;
        if (together > pick.best) { pick.best = together; pick.because = ownedName; }
        picks.set(product.productID, pick);
      }
      const top = [...picks.values()]
        .sort((a, b) => b.score - a.score || a.product.productID - b.product.productID)
        .slice(0, limit)
        .map((pick) => ({ ...pick.product, reason: `Often bought with ${pick.because}` }));
      if (top.length) return top;
      return (await store.topSellers({ limit })).map((product) => ({ ...product, reason: 'Popular right now' }));
    },

    // Discover: products the customer has not bought. Types they have never bought come
    // first, then the rest, each group by units sold in the last 90 days. The LEFT JOIN keeps
    // products that sold nothing in that time.
    async discover(customerID, limit = 6) {
      const rows = await run(
        `SELECT ${PRODUCT},
                p.productType NOT IN (SELECT bought.productType
                                      FROM Transactions t
                                      JOIN TransactionProducts tp ON tp.orderNumber = t.orderNumber
                                      JOIN Products bought ON bought.productID = tp.productID
                                      WHERE t.customerID = ?) AS newType
         FROM Products p
         LEFT JOIN (SELECT tp.productID, SUM(tp.quantity) AS units
                    FROM Transactions t
                    JOIN TransactionProducts tp ON tp.orderNumber = t.orderNumber
                    WHERE t.date >= ?
                    GROUP BY tp.productID) sold ON sold.productID = p.productID
         WHERE p.productID NOT IN (SELECT tp.productID
                                   FROM Transactions t
                                   JOIN TransactionProducts tp ON tp.orderNumber = t.orderNumber
                                   WHERE t.customerID = ?)
         ORDER BY newType DESC, COALESCE(sold.units, 0) DESC, p.productID
         LIMIT ?`,
        [customerID, since(90), customerID, limit]);
      return rows.map(({ newType, ...product }) => ({
        ...product,
        reason: newType ? `A type you have not bought: ${product.productType}` : `Something new in ${product.productType}`,
      }));
    },

    // ---- Orders (Transactions, TransactionProducts, Products, Customers, Salespersons, Store)
    // Checkout is one transaction: check stock for every line, assign the salesperson, then
    // write the order, its lines and the stock change. Nothing is written if any step fails.
    async placeOrder(customerID, items) {
      const wanted = new Map();
      for (const item of items) wanted.set(Number(item.productID), (wanted.get(Number(item.productID)) || 0) + Number(item.quantity));
      if (!wanted.size) throw new ApiError(400, 'INVALID_INPUT', 'The cart is empty.');

      const orderNumber = await transaction(async (db) => {
        // FOR UPDATE locks these product rows until COMMIT, so two customers buying the
        // last unit at the same moment cannot both pass the stock check.
        const stock = await run(
          'SELECT productID, name, inventoryAmount FROM Products WHERE productID IN (?) ORDER BY productID FOR UPDATE',
          [[...wanted.keys()]], db);
        const inStock = new Map(stock.map((p) => [p.productID, p]));
        const short = [];
        for (const [id, quantity] of wanted) {
          const p = inStock.get(id);
          if (!p) throw new ApiError(400, 'UNKNOWN_PRODUCT', `Product ${id} does not exist.`);
          if (p.inventoryAmount < quantity) short.push({ productID: id, name: p.name, requested: quantity, available: p.inventoryAmount });
        }
        if (short.length) throw new ApiError(409, 'OUT_OF_STOCK', 'Some items are not in stock in that quantity.', short);

        const salespersonID = await assignSalesperson(customerID, db);
        if (!salespersonID) throw new ApiError(409, 'NO_SALESPERSON', 'No salesperson is available to take the order.');

        // Whole seconds, because that is what the DATETIME column keeps.
        const now = new Date(Math.floor(Date.now() / 1000) * 1000);
        const order = await run('INSERT INTO Transactions (date, salespersonID, customerID) VALUES (?, ?, ?)', [now, salespersonID, customerID], db);
        for (const [id, quantity] of wanted) {
          // The line's price and cost are copied from Products inside the database, so the
          // page cannot send its own price.
          await run(
            `INSERT INTO TransactionProducts (productID, orderNumber, quantity, priceAtSale, costAtSale)
             SELECT productID, ?, ?, price, cost FROM Products WHERE productID = ?`,
            [order.insertId, quantity, id], db);
          await run('UPDATE Products SET inventoryAmount = inventoryAmount - ? WHERE productID = ?', [quantity, id], db);
        }
        return order.insertId;
      });
      return (await orders('t.orderNumber = ?', [orderNumber]))[0];
    },

    async listCustomerOrders(customerID) {
      return orders('t.customerID = ?', [customerID]);
    },

    async listSalespersonOrders(salespersonID) {
      return orders('t.salespersonID = ?', [salespersonID]);
    },

    // A salesperson may change the price on a line of their own orders only. The two reads
    // give the page a precise refusal; the UPDATE repeats the salesperson condition, so the
    // statement itself can never touch another salesperson's order.
    async updateLinePrice(salespersonID, orderNumber, productID, priceAtSale) {
      const order = toId(orderNumber);
      const product = toId(productID);
      const [found] = await run('SELECT salespersonID FROM Transactions WHERE orderNumber = ?', [order]);
      if (!found) throw new ApiError(404, 'ORDER_NOT_FOUND', 'That order does not exist.');
      if (found.salespersonID !== salespersonID) throw new ApiError(403, 'NOT_YOUR_ORDER', 'You can change prices on your own orders only.');
      const [line] = await run('SELECT productID FROM TransactionProducts WHERE orderNumber = ? AND productID = ?', [order, product]);
      if (!line) throw new ApiError(404, 'LINE_NOT_FOUND', 'That product is not on the order.');
      await run(
        `UPDATE TransactionProducts
         SET priceAtSale = ?
         WHERE orderNumber = ? AND productID = ?
           AND orderNumber IN (SELECT orderNumber FROM Transactions WHERE salespersonID = ?)`,
        [round2(priceAtSale), order, product, salespersonID]);
      return (await orders('t.orderNumber = ?', [order]))[0];
    },

    // ---- Administrator: inventory (Products)
    async adminListProducts() {
      return run(`SELECT ${PRODUCT}, p.cost FROM Products p ORDER BY p.name, p.productID`);
    },

    async adminAddProduct({ name, productType, price, cost, inventoryAmount }) {
      const added = await run(
        'INSERT INTO Products (name, inventoryAmount, cost, price, productType) VALUES (?, ?, ?, ?, ?)',
        [name, inventoryAmount, round2(cost), round2(price), productType]);
      return adminProduct(added.insertId);
    },

    async adminAddStock(productID, add) {
      const id = toId(productID);
      await run('UPDATE Products SET inventoryAmount = inventoryAmount + ? WHERE productID = ?', [add, id]);
      const product = await adminProduct(id);
      if (!product) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'That product does not exist.');
      return product;
    },

    // ---- Administrator: reports (Transactions, TransactionProducts, Products, Salespersons, Store, Region)
    // Sales and profit over the last N days (all time when days is null): in total, per
    // product, per product type, and per region. Sales is quantity x price at sale; profit
    // takes off quantity x cost at sale. A region's sales are those of the orders handled
    // by salespersons of its stores.
    async reportSummary(days) {
      const from = since(days);
      const [totals] = await run(
        `SELECT COUNT(DISTINCT t.orderNumber) AS orders,
                COALESCE(SUM(tp.quantity), 0) AS units,
                COALESCE(SUM(tp.quantity * tp.priceAtSale), 0) AS sales,
                COALESCE(SUM(tp.quantity * (tp.priceAtSale - tp.costAtSale)), 0) AS profit
         FROM Transactions t
         JOIN TransactionProducts tp ON tp.orderNumber = t.orderNumber
         WHERE t.date >= ?`,
        [from]);
      const byProduct = await run(
        `SELECT p.productID, p.name, p.productType,
                SUM(tp.quantity) AS units,
                SUM(tp.quantity * tp.priceAtSale) AS sales,
                SUM(tp.quantity * (tp.priceAtSale - tp.costAtSale)) AS profit
         FROM Transactions t
         JOIN TransactionProducts tp ON tp.orderNumber = t.orderNumber
         JOIN Products p ON p.productID = tp.productID
         WHERE t.date >= ?
         GROUP BY p.productID, p.name, p.productType
         ORDER BY sales DESC, p.productID`,
        [from]);
      const byType = await run(
        `SELECT p.productType,
                SUM(tp.quantity) AS units,
                SUM(tp.quantity * tp.priceAtSale) AS sales,
                SUM(tp.quantity * (tp.priceAtSale - tp.costAtSale)) AS profit
         FROM Transactions t
         JOIN TransactionProducts tp ON tp.orderNumber = t.orderNumber
         JOIN Products p ON p.productID = tp.productID
         WHERE t.date >= ?
         GROUP BY p.productType
         ORDER BY sales DESC, p.productType`,
        [from]);
      const byRegion = await run(
        `SELECT r.regionID, r.regionName,
                SUM(tp.quantity) AS units,
                SUM(tp.quantity * tp.priceAtSale) AS sales,
                SUM(tp.quantity * (tp.priceAtSale - tp.costAtSale)) AS profit
         FROM Transactions t
         JOIN TransactionProducts tp ON tp.orderNumber = t.orderNumber
         JOIN Salespersons sp ON sp.salespersonID = t.salespersonID
         JOIN Store s ON s.storeID = sp.storeAssigned
         JOIN Region r ON r.regionID = s.region
         WHERE t.date >= ?
         GROUP BY r.regionID, r.regionName
         ORDER BY sales DESC, r.regionID`,
        [from]);
      return { totals: { units: totals.units, sales: totals.sales, profit: totals.profit, orders: totals.orders }, byProduct, byType, byRegion };
    },

    // Which business customers bought the most units of one product. Joining CustomerBusiness
    // keeps business customers only and supplies their category.
    async reportBusinessBuyers(productID, days) {
      return run(
        `SELECT c.customerID, c.name, cb.businessCategory, SUM(tp.quantity) AS units
         FROM Transactions t
         JOIN TransactionProducts tp ON tp.orderNumber = t.orderNumber
         JOIN Customers c ON c.customerID = t.customerID
         JOIN CustomerBusiness cb ON cb.customerID = c.customerID
         WHERE tp.productID = ?
           AND t.date >= ?
           AND c.kind = 'business'
         GROUP BY c.customerID, c.name, cb.businessCategory
         ORDER BY units DESC, c.customerID
         LIMIT 5`,
        [toId(productID), since(days)]);
    },

    // ---- Build planner (Products)
    // The rule itself is in planner.js; this hands it the parts that are in stock.
    async planBuild({ budget, use }) {
      const inStock = await run(
        `SELECT ${PRODUCT}
         FROM Products p
         WHERE p.inventoryAmount > 0
           AND p.productType IN (?)
         ORDER BY p.productType, p.price, p.productID`,
        [PLANNER_TYPES]);
      return planFromParts(inStock, { budget, use });
    },
  };

  // Every function gets the same last step: a value the database refused becomes a 400, an
  // unreachable database becomes a 503, and anything else is passed on as it is.
  const guarded = (fn) => async (...args) => {
    try {
      return await fn(...args);
    } catch (err) {
      if (err instanceof ApiError) throw err;
      if (REFUSED_VALUE.has(err.code)) {
        console.error(`MySQL refused a value: ${err.sqlMessage}`);
        throw new ApiError(400, 'INVALID_INPUT', 'The database refused a value in this request.');
      }
      if (UNREACHABLE.has(err.code)) {
        console.error(`MySQL cannot be used: ${err.message}`);
        throw new ApiError(503, 'DATABASE_UNAVAILABLE', 'The database cannot be reached right now.');
      }
      throw err;
    }
  };
  const guardedStore = Object.fromEntries(Object.entries(store).map(([name, fn]) => [name, guarded(fn)]));
  // For scripts: closes the connections so the process can end.
  guardedStore.close = () => pool.end();
  return guardedStore;
}
