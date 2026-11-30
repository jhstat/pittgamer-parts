// In-memory store: one array per table, and one function per operation the API needs.
// It returns exactly what the MySQL store returns ("npm run check:mysql" compares the two),
// so the app can also run with no database. Each function says which tables it touches.
import { buildSampleData, assignSalesperson } from '../seed.js';
import { hashPassword } from '../auth.js';
import { ApiError } from '../errors.js';
import { planFromParts } from '../planner.js';

export function createMemoryStore(db = buildSampleData(hashPassword)) {
  const DAY = 86400000;
  const round2 = (n) => Math.round(n * 100) / 100;
  // Usernames ignore case, as they do under MySQL's default collation.
  const sameName = (a, b) => a.toLowerCase() === String(b).toLowerCase();

  const product = (id) => db.products.find((p) => p.productID === Number(id));
  // What customers may see of a product: everything except its cost.
  const publicProduct = (p) => ({ productID: p.productID, name: p.name, productType: p.productType, price: p.price, inventoryAmount: p.inventoryAmount });
  const ordersSince = (days) => {
    const from = days ? Date.now() - days * DAY : 0;
    return db.transactions.filter((o) => new Date(o.date).getTime() >= from);
  };
  const linesByOrder = () => {
    const map = new Map();
    for (const line of db.transactionProducts) {
      if (!map.has(line.orderNumber)) map.set(line.orderNumber, []);
      map.get(line.orderNumber).push(line);
    }
    return map;
  };
  // Units sold per product over a period.
  const unitsSold = (days) => {
    const numbers = new Set(ordersSince(days).map((o) => o.orderNumber));
    const units = new Map();
    for (const l of db.transactionProducts) if (numbers.has(l.orderNumber)) units.set(l.productID, (units.get(l.productID) || 0) + l.quantity);
    return units;
  };
  // Products a customer has bought.
  const ownedBy = (customerID) => {
    const numbers = new Set(db.transactions.filter((o) => o.customerID === customerID).map((o) => o.orderNumber));
    return new Set(db.transactionProducts.filter((l) => numbers.has(l.orderNumber)).map((l) => l.productID));
  };
  // For one product: how many orders contain it, and how often each other product shares an order with it.
  const togetherCounts = (productID) => {
    const withIt = new Set(db.transactionProducts.filter((l) => l.productID === productID).map((l) => l.orderNumber));
    const counts = new Map();
    for (const l of db.transactionProducts) {
      if (withIt.has(l.orderNumber) && l.productID !== productID) counts.set(l.productID, (counts.get(l.productID) || 0) + 1);
    }
    return { counts, orders: withIt.size };
  };
  // An order as the pages show it: customer, salesperson, lines and total.
  const orderView = (order) => {
    const customer = db.customers.find((c) => c.customerID === order.customerID);
    const seller = db.salespersons.find((s) => s.salespersonID === order.salespersonID);
    const shop = db.store.find((s) => s.storeID === seller.storeAssigned);
    const lines = db.transactionProducts.filter((l) => l.orderNumber === order.orderNumber).sort((a, b) => a.productID - b.productID).map((l) => {
      const p = product(l.productID);
      return { productID: l.productID, name: p.name, productType: p.productType, quantity: l.quantity, priceAtSale: l.priceAtSale, listPrice: p.price };
    });
    return {
      orderNumber: order.orderNumber,
      date: order.date,
      customer: { customerID: customer.customerID, name: customer.name, kind: customer.kind, city: customer.city, state: customer.state },
      salesperson: { salespersonID: seller.salespersonID, name: seller.name, store: `${shop.city}, ${shop.state}` },
      lines,
      total: round2(lines.reduce((sum, l) => sum + l.quantity * l.priceAtSale, 0)),
    };
  };
  // Newest first; two orders in the same second go by order number.
  const byDateDesc = (a, b) => new Date(b.date) - new Date(a.date) || b.orderNumber - a.orderNumber;
  // By name, ignoring case as MySQL's default collation does; equal names go by product ID.
  const byName = (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) || a.productID - b.productID;

  const store = {
    // ---- Accounts (Accounts, Customers, CustomerHome, CustomerBusiness, Salespersons, Administrators)
    async findAccountByUsername(username) {
      return db.accounts.find((a) => sameName(a.username, username)) || null;
    },

    async getProfile(userID) {
      const account = db.accounts.find((a) => a.userID === userID);
      if (!account) return null;
      const base = { userID, username: account.username, userType: account.userType };
      if (account.userType === 'customer') {
        const c = db.customers.find((x) => x.userID === userID);
        return { ...base, customerID: c.customerID, name: c.name, kind: c.kind, street: c.street, city: c.city, state: c.state, zipcode: c.zipcode };
      }
      if (account.userType === 'salesperson') {
        const s = db.salespersons.find((x) => x.userID === userID);
        const shop = db.store.find((x) => x.storeID === s.storeAssigned);
        return { ...base, salespersonID: s.salespersonID, name: s.name, store: `${shop.city}, ${shop.state}` };
      }
      const admin = db.administrators.find((x) => x.userID === userID);
      return { ...base, adminID: admin.adminID, name: admin.name };
    },

    // Registration writes three rows together: the account, the customer, and exactly one subtype row.
    async createCustomer(input) {
      if (db.accounts.some((a) => sameName(a.username, input.username))) throw new ApiError(409, 'USERNAME_TAKEN', 'That username is already taken.');
      const userID = Math.max(0, ...db.accounts.map((a) => a.userID)) + 1;
      const customerID = Math.max(0, ...db.customers.map((c) => c.customerID)) + 1;
      db.accounts.push({ userID, username: input.username, password: input.passwordHash, userType: 'customer' });
      db.customers.push({ customerID, userID, name: input.name, street: input.street, city: input.city, state: input.state, zipcode: input.zipcode, kind: input.kind });
      if (input.kind === 'home') db.customerHome.push({ customerID, ...input.home });
      else db.customerBusiness.push({ customerID, ...input.business });
      return userID;
    },

    // ---- Catalog (Products)
    async listProducts({ search, type, minPrice, maxPrice } = {}) {
      const text = (search || '').trim().toLowerCase();
      return db.products
        .filter((p) => (!type || p.productType === type)
          && (!text || `${p.name} ${p.productType}`.toLowerCase().includes(text))
          && (minPrice == null || p.price >= minPrice)
          && (maxPrice == null || p.price <= maxPrice))
        .sort(byName)
        .map(publicProduct);
    },

    async getProduct(productID) {
      const p = product(productID);
      return p ? publicProduct(p) : null;
    },

    // ---- Recommendations (Transactions, TransactionProducts, Products)
    // Best sellers by units over the last N days, optionally within one type.
    async topSellers({ type, days = 30, limit = 6 } = {}) {
      const units = unitsSold(days);
      return db.products
        .filter((p) => (!type || p.productType === type) && units.get(p.productID))
        .map((p) => ({ ...publicProduct(p), unitsSold: units.get(p.productID) }))
        .sort((a, b) => b.unitsSold - a.unitsSold)
        .slice(0, limit);
    },

    // Products that share an order with this one, with the share of this product's orders they appear in.
    async boughtTogether(productID, limit = 6) {
      const { counts, orders } = togetherCounts(Number(productID));
      return [...counts]
        .sort((a, b) => b[1] - a[1] || a[0] - b[0])
        .slice(0, limit)
        .map(([id, n]) => ({ ...publicProduct(product(id)), share: orders ? n / orders : 0 }));
    },

    // What customers bought in later orders, after their first order with this product.
    async boughtNext(productID, limit = 5) {
      const id = Number(productID);
      const lines = linesByOrder();
      const firstBuy = new Map();
      for (const o of db.transactions) {
        if (!(lines.get(o.orderNumber) || []).some((l) => l.productID === id)) continue;
        const t = new Date(o.date).getTime();
        if (!firstBuy.has(o.customerID) || t < firstBuy.get(o.customerID)) firstBuy.set(o.customerID, t);
      }
      const laterBuyers = new Map();
      for (const o of db.transactions) {
        const first = firstBuy.get(o.customerID);
        if (first === undefined || new Date(o.date).getTime() <= first) continue;
        for (const l of lines.get(o.orderNumber) || []) {
          if (l.productID === id) continue;
          if (!laterBuyers.has(l.productID)) laterBuyers.set(l.productID, new Set());
          laterBuyers.get(l.productID).add(o.customerID);
        }
      }
      return [...laterBuyers]
        .map(([pid, customers]) => ({ ...publicProduct(product(pid)), buyers: customers.size }))
        .sort((a, b) => b.buyers - a.buyers || a.productID - b.productID)
        .slice(0, limit);
    },

    // Same type, closest price.
    async similar(productID, limit = 4) {
      const p = product(productID);
      if (!p) return [];
      return db.products
        .filter((x) => x.productType === p.productType && x.productID !== p.productID)
        .map((x) => ({ ...publicProduct(x), priceDiff: round2(x.price - p.price) }))
        .sort((a, b) => Math.abs(a.priceDiff) - Math.abs(b.priceDiff))
        .slice(0, limit);
    },

    // For you: products that share orders with what this customer already bought.
    async forYou(customerID, limit = 6) {
      const owned = ownedBy(customerID);
      const scores = new Map();
      for (const ownedID of [...owned].sort((a, b) => a - b)) {
        for (const [id, n] of togetherCounts(ownedID).counts) {
          if (owned.has(id)) continue;
          const entry = scores.get(id) || { score: 0, best: 0, because: '' };
          entry.score += n;
          if (n > entry.best) { entry.best = n; entry.because = product(ownedID).name; }
          scores.set(id, entry);
        }
      }
      const picks = [...scores]
        .sort((a, b) => b[1].score - a[1].score || a[0] - b[0])
        .slice(0, limit)
        .map(([id, entry]) => ({ ...publicProduct(product(id)), reason: `Often bought with ${entry.because}` }));
      if (picks.length) return picks;
      return (await store.topSellers({ limit })).map((p) => ({ ...p, reason: 'Popular right now' }));
    },

    // Discover: best sellers in types the customer has not bought, then unbought products in the rest.
    async discover(customerID, limit = 6) {
      const owned = ownedBy(customerID);
      const ownedTypes = new Set([...owned].map((id) => product(id).productType));
      const units = unitsSold(90);
      const bySales = (a, b) => (units.get(b.productID) || 0) - (units.get(a.productID) || 0);
      const newTypes = db.products.filter((p) => !ownedTypes.has(p.productType)).sort(bySales)
        .map((p) => ({ ...publicProduct(p), reason: `A type you have not bought: ${p.productType}` }));
      const rest = db.products.filter((p) => ownedTypes.has(p.productType) && !owned.has(p.productID)).sort(bySales)
        .map((p) => ({ ...publicProduct(p), reason: `Something new in ${p.productType}` }));
      return newTypes.concat(rest).slice(0, limit);
    },

    // ---- Orders (Transactions, TransactionProducts, Products, Salespersons, Store)
    // Checkout: check stock for every line, assign the salesperson, then write the order,
    // its lines and the stock change together. Nothing is written if any check fails.
    async placeOrder(customerID, items) {
      const customer = db.customers.find((c) => c.customerID === customerID);
      const wanted = new Map();
      for (const item of items) wanted.set(Number(item.productID), (wanted.get(Number(item.productID)) || 0) + Number(item.quantity));
      const short = [];
      for (const [id, quantity] of wanted) {
        const p = product(id);
        if (!p) throw new ApiError(400, 'UNKNOWN_PRODUCT', `Product ${id} does not exist.`);
        if (p.inventoryAmount < quantity) short.push({ productID: id, name: p.name, requested: quantity, available: p.inventoryAmount });
      }
      if (short.length) throw new ApiError(409, 'OUT_OF_STOCK', 'Some items are not in stock in that quantity.', short);
      const seller = assignSalesperson(db, customer);
      if (!seller) throw new ApiError(409, 'NO_SALESPERSON', 'No salesperson is available to take the order.');

      const orderNumber = Math.max(10000, ...db.transactions.map((o) => o.orderNumber)) + 1;
      // Whole seconds, because that is what the DATETIME column keeps.
      const order = { orderNumber, date: new Date(Math.floor(Date.now() / 1000) * 1000).toISOString(), salespersonID: seller.salespersonID, customerID };
      db.transactions.push(order);
      for (const [id, quantity] of wanted) {
        const p = product(id);
        db.transactionProducts.push({ productID: id, orderNumber, quantity, priceAtSale: p.price, costAtSale: p.cost });
        p.inventoryAmount -= quantity;
      }
      return orderView(order);
    },

    async listCustomerOrders(customerID) {
      return db.transactions.filter((o) => o.customerID === customerID).sort(byDateDesc).map(orderView);
    },

    async listSalespersonOrders(salespersonID) {
      return db.transactions.filter((o) => o.salespersonID === salespersonID).sort(byDateDesc).map(orderView);
    },

    // A salesperson may change the price on a line of their own orders only.
    async updateLinePrice(salespersonID, orderNumber, productID, priceAtSale) {
      const order = db.transactions.find((o) => o.orderNumber === Number(orderNumber));
      if (!order) throw new ApiError(404, 'ORDER_NOT_FOUND', 'That order does not exist.');
      if (order.salespersonID !== salespersonID) throw new ApiError(403, 'NOT_YOUR_ORDER', 'You can change prices on your own orders only.');
      const line = db.transactionProducts.find((l) => l.orderNumber === order.orderNumber && l.productID === Number(productID));
      if (!line) throw new ApiError(404, 'LINE_NOT_FOUND', 'That product is not on the order.');
      line.priceAtSale = round2(priceAtSale);
      return orderView(order);
    },

    // ---- Administrator: inventory (Products)
    async adminListProducts() {
      return db.products.slice().sort(byName).map((p) => ({ ...publicProduct(p), cost: p.cost }));
    },

    async adminAddProduct({ name, productType, price, cost, inventoryAmount }) {
      const productID = Math.max(0, ...db.products.map((p) => p.productID)) + 1;
      const row = { productID, name, inventoryAmount, cost: round2(cost), price: round2(price), productType };
      db.products.push(row);
      return { ...publicProduct(row), cost: row.cost };
    },

    async adminAddStock(productID, add) {
      const p = product(productID);
      if (!p) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'That product does not exist.');
      p.inventoryAmount += add;
      return { ...publicProduct(p), cost: p.cost };
    },

    // ---- Administrator: reports (Transactions, TransactionProducts, Products, Salespersons, Store, Region)
    // Sales and profit per product, per product type and per region, over the last N days (all time when days is null).
    async reportSummary(days) {
      const orders = new Map(ordersSince(days).map((o) => [o.orderNumber, o]));
      const perProduct = new Map();
      const perType = new Map();
      const perRegion = new Map();
      const bump = (map, key, units, sales, profit) => {
        const row = map.get(key) || { units: 0, sales: 0, profit: 0 };
        row.units += units; row.sales += sales; row.profit += profit;
        map.set(key, row);
      };
      const totals = { units: 0, sales: 0, profit: 0, orders: orders.size };
      for (const l of db.transactionProducts) {
        const order = orders.get(l.orderNumber);
        if (!order) continue;
        const p = product(l.productID);
        const sales = l.quantity * l.priceAtSale;
        const profit = l.quantity * (l.priceAtSale - l.costAtSale);
        const seller = db.salespersons.find((s) => s.salespersonID === order.salespersonID);
        const shop = db.store.find((s) => s.storeID === seller.storeAssigned);
        bump(perProduct, p.productID, l.quantity, sales, profit);
        bump(perType, p.productType, l.quantity, sales, profit);
        bump(perRegion, shop.region, l.quantity, sales, profit);
        totals.units += l.quantity; totals.sales += sales; totals.profit += profit;
      }
      const tidy = (row) => ({ units: row.units, sales: round2(row.sales), profit: round2(row.profit) });
      // Highest sales first; equal sales fall back to the row's own key.
      return {
        totals: { ...tidy(totals), orders: totals.orders },
        byProduct: [...perProduct].map(([id, row]) => ({ productID: id, name: product(id).name, productType: product(id).productType, ...tidy(row) }))
          .sort((a, b) => b.sales - a.sales || a.productID - b.productID),
        byType: [...perType].map(([productType, row]) => ({ productType, ...tidy(row) }))
          .sort((a, b) => b.sales - a.sales || a.productType.localeCompare(b.productType)),
        byRegion: [...perRegion].map(([regionID, row]) => ({ regionID, regionName: db.region.find((r) => r.regionID === regionID).regionName, ...tidy(row) }))
          .sort((a, b) => b.sales - a.sales || a.regionID - b.regionID),
      };
    },

    // Which business customers bought the most units of one product.
    async reportBusinessBuyers(productID, days) {
      const buyer = new Map(ordersSince(days).map((o) => [o.orderNumber, o.customerID]));
      const units = new Map();
      for (const l of db.transactionProducts) {
        if (l.productID !== Number(productID) || !buyer.has(l.orderNumber)) continue;
        const customerID = buyer.get(l.orderNumber);
        if (db.customers.find((c) => c.customerID === customerID).kind !== 'business') continue;
        units.set(customerID, (units.get(customerID) || 0) + l.quantity);
      }
      return [...units].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 5).map(([customerID, n]) => ({
        customerID,
        name: db.customers.find((c) => c.customerID === customerID).name,
        businessCategory: db.customerBusiness.find((b) => b.customerID === customerID).businessCategory,
        units: n,
      }));
    },

    // ---- Build planner (Products)
    // The rule itself is in planner.js; this hands it the parts that are in stock.
    async planBuild({ budget, use }) {
      return planFromParts(db.products.filter((p) => p.inventoryAmount > 0), { budget, use });
    },
  };

  return store;
}
