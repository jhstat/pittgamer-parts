// Sample data for the in-memory store. Table and column names follow the DDL,
// so each array here stands for one table.

export const PRODUCT_TYPES = ['CPU', 'Motherboard', 'Memory', 'Storage', 'Graphics card', 'Power supply', 'Case', 'Cooling', 'Peripherals'];

// Small seeded random generator, so the sample data is the same on every start.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The salesperson rule: a store with the customer's zip code, else one in the same
// city and state, else one in the same state, else any salesperson. Ties between
// stores are broken at random, stores with no salespersons are skipped, and the
// salesperson is picked at random inside the chosen store.
export function assignSalesperson(db, customer, rand = Math.random) {
  if (!db.salespersons.length) return null;
  const staffed = db.store.filter((s) => db.salespersons.some((p) => p.storeAssigned === s.storeID));
  const city = (customer.city || '').toLowerCase();
  const levels = [
    (s) => s.zipcode === customer.zipcode,
    (s) => s.city.toLowerCase() === city && s.state === customer.state,
    (s) => s.state === customer.state,
  ];
  for (const matches of levels) {
    const stores = staffed.filter(matches);
    if (stores.length) {
      const store = stores[Math.floor(rand() * stores.length)];
      const staff = db.salespersons.filter((p) => p.storeAssigned === store.storeID);
      return staff[Math.floor(rand() * staff.length)];
    }
  }
  return db.salespersons[Math.floor(rand() * db.salespersons.length)];
}

export function buildSampleData(hashPassword) {
  const rand = mulberry32(2710);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const between = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));

  const db = {
    accounts: [], customers: [], customerHome: [], customerBusiness: [], region: [], store: [],
    salespersons: [], administrators: [], products: [], transactions: [], transactionProducts: [],
  };

  // Every sample account shares one password, so it is hashed once.
  const demoHash = hashPassword('demo1234');
  const usernames = new Set();
  const addAccount = (wanted, password, userType) => {
    let username = wanted;
    for (let n = 2; usernames.has(username); n++) username = wanted + n;
    usernames.add(username);
    const userID = db.accounts.length + 1;
    db.accounts.push({ userID, username, password, userType });
    return userID;
  };

  // Regions and stores
  db.region.push(
    { regionID: 1, regionName: 'Northeast', regionManager: 'Avery Stone' },
    { regionID: 2, regionName: 'Midwest', regionManager: 'Morgan Reyes' },
    { regionID: 3, regionName: 'South', regionManager: 'Casey Brooks' },
    { regionID: 4, regionName: 'West', regionManager: 'Riley Chen' },
  );
  const STORES = [
    ['401 Forbes Ave', 'Pittsburgh', 'PA', '15213', 'Sam Patel', 1],
    ['1200 Market St', 'Philadelphia', 'PA', '19107', 'Jo Alvarez', 1],
    ['88 High St', 'Columbus', 'OH', '43215', 'Lee Grant', 2],
    ['500 Lake Shore Dr', 'Chicago', 'IL', '60611', 'Pat Nolan', 2],
    ['75 Peachtree St', 'Atlanta', 'GA', '30303', 'Dev Shah', 3],
    ['900 Congress Ave', 'Austin', 'TX', '78701', 'Kim Ito', 3],
    ['1400 Pine St', 'Seattle', 'WA', '98101', 'Max Rivera', 4],
    ['310 Spring St', 'Los Angeles', 'CA', '90012', 'Ana Costa', 4],
  ];
  STORES.forEach(([street, city, state, zipcode, manager, region], i) => {
    db.store.push({ storeID: i + 1, street, city, state, zipcode, manager, numberOfSalesPersons: 0, region });
  });

  // Salespersons: two per store
  const STAFF = ['Dana Whitfield', 'Luis Ortega', 'Nina Park', 'Omar Haddad', 'Tess Nguyen', 'Raj Mehta', 'Ivy Brandt', 'Cole Jensen',
    'Mia Santos', 'Ben Okafor', 'Zoe Lambert', 'Hugo Marsh', 'Ella Fontaine', 'Noah Greer', 'Lena Voss', 'Theo Banks'];
  STAFF.forEach((name, i) => {
    const store = db.store[Math.floor(i / 2)];
    const [first, last] = name.split(' ');
    const username = (first[0] + last).toLowerCase();
    const userID = addAccount(username, demoHash, 'salesperson');
    db.salespersons.push({
      salespersonID: i + 1, userID, name, address: `${store.city}, ${store.state}`, email: `${username}@pittgamer.example`,
      jobTitle: 'Salesperson', storeAssigned: store.storeID, salary: 52000 + between(0, 12) * 1000,
    });
    store.numberOfSalesPersons += 1;
  });

  // One administrator
  db.administrators.push({ adminID: 1, userID: addAccount('admin', hashPassword('admin1234'), 'administrator'), name: 'Store Admin' });

  // Products: [name, type, price, stock]. Cost is a fixed share of the price per type.
  const MARGIN = { CPU: 0.77, Motherboard: 0.78, Memory: 0.7, Storage: 0.72, 'Graphics card': 0.82, 'Power supply': 0.72, Case: 0.71, Cooling: 0.68, Peripherals: 0.63 };
  const PRODUCTS = [
    ['PG Core 6X', 'CPU', 199, 31], ['PG Core 8X', 'CPU', 289, 42], ['PG Core 12X', 'CPU', 449, 3],
    ['PG Board B7', 'Motherboard', 219, 18], ['PG Board X9', 'Motherboard', 329, 11],
    ['PG Memory 16', 'Memory', 64, 55], ['PG Memory 32', 'Memory', 119, 64], ['PG Memory 64', 'Memory', 229, 14],
    ['PG Drive 1T', 'Storage', 89, 51], ['PG Drive 2T', 'Storage', 159, 27], ['PG Drive 4T', 'Storage', 299, 0],
    ['PG Graphics 8', 'Graphics card', 329, 16], ['PG Graphics 12', 'Graphics card', 549, 9], ['PG Graphics 16', 'Graphics card', 899, 2],
    ['PG Power 650', 'Power supply', 99, 24], ['PG Power 750', 'Power supply', 129, 27],
    ['PG Tower S', 'Case', 89, 12], ['PG Tower M', 'Case', 109, 14],
    ['PG Air 120', 'Cooling', 49, 38], ['PG Chill 240', 'Cooling', 139, 22],
    ['PG Keys TKL', 'Peripherals', 99, 33], ['PG Mouse Pro', 'Peripherals', 59, 47], ['PG View 27', 'Peripherals', 329, 8], ['PG Headset One', 'Peripherals', 79, 29],
  ];
  PRODUCTS.forEach(([name, productType, price, inventoryAmount], i) => {
    db.products.push({ productID: i + 1, name, inventoryAmount, cost: Math.round(price * MARGIN[productType]), price, productType });
  });

  // Customers: one fixed demo customer, then generated home and business customers.
  // The places cover every level of the salesperson rule (same zip, same city, same state, no match).
  const PLACES = [
    ['Pittsburgh', 'PA', '15213'], ['Pittsburgh', 'PA', '15217'], ['Erie', 'PA', '16501'], ['Philadelphia', 'PA', '19107'],
    ['Columbus', 'OH', '43215'], ['Cleveland', 'OH', '44114'], ['Chicago', 'IL', '60611'], ['Chicago', 'IL', '60614'],
    ['Springfield', 'IL', '62701'], ['Atlanta', 'GA', '30303'], ['Savannah', 'GA', '31401'], ['Austin', 'TX', '78701'],
    ['Dallas', 'TX', '75201'], ['Seattle', 'WA', '98101'], ['Spokane', 'WA', '99201'], ['Los Angeles', 'CA', '90012'],
    ['San Diego', 'CA', '92101'], ['Boston', 'MA', '02134'], ['Denver', 'CO', '80202'], ['Miami', 'FL', '33101'],
  ];
  const street = () => `${between(10, 990)} ${pick(['Oak', 'Maple', 'Cedar', 'Elm', 'Pine', 'Lake', 'Hill', 'Park'])} ${pick(['St', 'Ave', 'Rd', 'Ln'])}`;
  const addCustomer = (name, username, kind, place, extra) => {
    const customerID = db.customers.length + 1;
    const userID = addAccount(username, demoHash, 'customer');
    db.customers.push({ customerID, userID, name, street: extra.street || street(), city: place[0], state: place[1], zipcode: place[2], kind });
    if (kind === 'home') {
      db.customerHome.push({ customerID, maritalStatus: pick(['single', 'married']), gender: pick(['F', 'M', 'X']), age: between(19, 62), income: between(30, 150) * 1000 });
    } else {
      db.customerBusiness.push({ customerID, businessCategory: extra.category, companyGrossIncome: between(5, 200) * 100000 });
    }
    return db.customers[customerID - 1];
  };

  addCustomer('Jordan Lee', 'jlee', 'home', PLACES[0], { street: '120 Sample St' });
  const FIRST = ['Priya', 'Marcus', 'Elena', 'Tom', 'Aisha', 'Diego', 'Hannah', 'Wei', 'Sofia', 'Caleb', 'Naomi', 'Felix', 'Grace', 'Ibrahim',
    'Lucy', 'Mateo', 'Nora', 'Owen', 'Paige', 'Quinn', 'Rosa', 'Sean', 'Tara', 'Uma', 'Victor', 'Wendy', 'Yara'];
  const LAST = ['Raman', 'Ortiz', 'Petrov', 'Baker', 'Khan', 'Morales', 'Fischer', 'Zhang', 'Rossi', 'Turner', 'Okoye', 'Novak', 'Hill', 'Saleh',
    'Carter', 'Vega', 'Lund', 'Price', 'Adler', 'Blake', 'Mendez', 'Doyle', 'Singh', 'Patel', 'Frost', 'Cruz', 'Cole'];
  FIRST.forEach((first, i) => {
    const last = LAST[i];
    addCustomer(`${first} ${last}`, (first[0] + last).toLowerCase(), 'home', PLACES[(i + 1) % PLACES.length], {});
  });
  const BUSINESSES = [
    ['Keystone Render Lab', 'Animation studio'], ['Bluewater Games', 'Game developer'], ['Arbor Analytics', 'Data services'],
    ['Summit CAD Works', 'Engineering'], ['Halden Robotics', 'Robotics'], ['Northgate Studios', 'Game developer'],
    ['Ridgeline Media', 'Animation studio'], ['Copperfield Labs', 'Data services'], ['Harbor Point Design', 'Engineering'],
    ['Lumen Works', 'Robotics'], ['Ironbridge Systems', 'Data services'], ['Quarry Lane Games', 'Game developer'],
  ];
  BUSINESSES.forEach(([name, category], i) => {
    addCustomer(name, name.split(' ')[0].toLowerCase(), 'business', PLACES[(i * 3) % PLACES.length], { category });
  });

  // Orders. Product IDs per tier, by type; staged builds give the "bought next" rows something to find.
  const TIERS = [
    { CPU: 1, Motherboard: 4, Memory: 6, Storage: 9, 'Graphics card': 12, 'Power supply': 15, Case: 17, Cooling: 19 },
    { CPU: 2, Motherboard: 4, Memory: 7, Storage: 10, 'Graphics card': 13, 'Power supply': 15, Case: 18, Cooling: 19 },
    { CPU: 2, Motherboard: 4, Memory: 7, Storage: 9, 'Graphics card': 13, 'Power supply': 16, Case: 18, Cooling: 20 },
    { CPU: 3, Motherboard: 5, Memory: 8, Storage: 11, 'Graphics card': 14, 'Power supply': 16, Case: 18, Cooling: 20 },
  ];
  const POPULAR = [9, 9, 7, 7, 6, 22, 22, 21, 10, 19, 15, 16, 24, 12, 23, 2, 1, 17];
  const DAY = 86400000;
  const now = Date.now();
  const orders = [];
  const addOrder = (customer, time, lines) => {
    const seller = assignSalesperson(db, customer, rand);
    const seen = new Set();
    const kept = [];
    for (const [productID, quantity] of lines) {
      if (seen.has(productID)) continue;
      seen.add(productID);
      const product = db.products[productID - 1];
      const discounted = rand() < 0.08;
      const priceAtSale = discounted ? Math.round(product.price * (0.9 + rand() * 0.05) * 100) / 100 : product.price;
      kept.push({ productID, quantity, priceAtSale, costAtSale: product.cost });
    }
    orders.push({ time, salespersonID: seller.salespersonID, customerID: customer.customerID, lines: kept });
  };

  const others = db.customers.filter((c) => c.customerID !== 1);
  const weighted = others.flatMap((c) => (c.kind === 'business' ? [c, c] : [c]));
  for (let i = 0; i < 230; i++) {
    const customer = pick(weighted);
    const business = customer.kind === 'business';
    const qty = () => (business ? between(1, 5) : 1);
    const tier = pick(TIERS);
    const roll = rand();
    if (roll < 0.3) {
      const lines = ['CPU', 'Motherboard', 'Memory', 'Storage', 'Graphics card'].map((t) => [tier[t], qty()]);
      if (rand() < 0.8) lines.push([tier['Power supply'], qty()]);
      if (rand() < 0.7) lines.push([tier.Case, qty()]);
      if (rand() < 0.6) lines.push([tier.Cooling, qty()]);
      if (rand() < 0.25) lines.push([pick([21, 22, 23, 24]), 1]);
      addOrder(customer, now - rand() * 150 * DAY, lines);
    } else if (roll < 0.5) {
      const start = now - (25 + rand() * 120) * DAY;
      addOrder(customer, start, [[tier.CPU, qty()], [tier.Motherboard, qty()], [tier.Memory, qty()]]);
      addOrder(customer, start + between(4, 10) * DAY, [[tier['Graphics card'], qty()], [tier['Power supply'], qty()]]);
      addOrder(customer, start + between(13, 22) * DAY, [[tier.Case, qty()], [tier.Cooling, qty()], [tier.Storage, qty()]]);
    } else {
      const lines = [[pick(POPULAR), business ? between(1, 8) : between(1, 2)]];
      if (rand() < 0.35) lines.push([pick(POPULAR), 1]);
      addOrder(customer, now - rand() * 150 * DAY, lines);
    }
  }
  // The demo customer's own history
  const jordan = db.customers[0];
  addOrder(jordan, now - 58 * DAY, [[18, 1], [16, 1], [20, 1]]);
  addOrder(jordan, now - 39 * DAY, [[21, 1], [22, 1]]);
  addOrder(jordan, now - 21 * DAY, [[9, 1]]);
  addOrder(jordan, now - 2 * DAY, [[3, 1], [14, 1], [7, 2]]);

  // Number the orders in date order
  orders.sort((a, b) => a.time - b.time);
  orders.forEach((o, i) => {
    const orderNumber = 10001 + i;
    // Whole seconds, because that is what the DATETIME column keeps.
    db.transactions.push({ orderNumber, date: new Date(Math.floor(o.time / 1000) * 1000).toISOString(), salespersonID: o.salespersonID, customerID: o.customerID });
    for (const line of o.lines) db.transactionProducts.push({ productID: line.productID, orderNumber, quantity: line.quantity, priceAtSale: line.priceAtSale, costAtSale: line.costAtSale });
  });

  return db;
}
