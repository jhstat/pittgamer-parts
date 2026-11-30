// "npm run check:mysql": checks the MySQL store against the sample-data store.
//
// It loads the same generated data into a scratch database and into memory, calls every
// function of both stores with the same inputs, and prints each comparison as PASS or FAIL.
// It then checks what only the database can do: all-or-nothing writes, and several
// customers buying the last unit at the same moment. The scratch database is dropped at
// the end; the project database is never touched.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';
import { dbSettings } from '../src/db.js';
import { rebuildDatabase } from '../src/load.js';
import { buildSampleData, PRODUCT_TYPES } from '../src/seed.js';
import { hashPassword } from '../src/auth.js';
import { createMemoryStore } from '../src/store/memory.js';
import { createMysqlStore } from '../src/store/mysql.js';

const scratch = `${dbSettings().database}_check`;
let passed = 0;
let failed = 0;
const check = (name, ok, extra = '') => {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !extra ? '' : `\n      ${extra}`}`);
};

// ---- Same data in both stores
const data = buildSampleData(hashPassword);
await rebuildDatabase({ database: scratch }, data);
const mem = structuredClone(data); // the arrays the memory store works on
const memory = createMemoryStore(mem);
const sql = await createMysqlStore({ database: scratch });
const direct = await mysql.createConnection(dbSettings({ database: scratch }));
const one = async (text, params = []) => (await direct.query(text, params))[0][0].n;

// ---- Comparing
// Plain data, with numbers rounded to a millionth so 0.1 + 0.2 and 0.3 count as equal.
const tidy = (value) => JSON.parse(JSON.stringify(value ?? null), (key, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v));
const equal = (a, b) => {
  try {
    assert.deepStrictEqual(a, b);
    return true;
  } catch {
    return false;
  }
};
const short = (value) => {
  const text = JSON.stringify(value);
  return text === undefined ? 'nothing' : text.length > 300 ? `${text.slice(0, 300)}...` : text;
};
// Where two results first differ.
const firstDifference = (a, b, path = 'result') => {
  if (equal(a, b)) return null;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const found = firstDifference(a[key], b[key], `${path}.${key}`);
      if (found) return found;
    }
  }
  return `${path}: memory has ${short(a)}, mysql has ${short(b)}`;
};
// What a store returned, or the refusal it threw.
const outcome = async (store, fn, args) => {
  try {
    return { value: tidy(await store[fn](...args)) };
  } catch (err) {
    if (!err.status) throw err;
    return { refused: tidy({ status: err.status, code: err.code, details: err.details }) };
  }
};
// Calls one function of both stores with each set of arguments and reports once.
const compare = async (fn, inputs, label = fn) => {
  let problem = '';
  for (const args of inputs) {
    const a = await outcome(memory, fn, args);
    const b = await outcome(sql, fn, args);
    if (!problem && !equal(a, b)) problem = `${fn}(${short(args)})\n      ${firstDifference(a, b)}`;
  }
  const calls = `${inputs.length} ${inputs.length === 1 ? 'call' : 'calls'}`;
  check(problem ? `${label}: the stores differ in at least one of ${calls}` : `${label}: both stores agree on ${calls}`, !problem, problem);
};
// Every combination of the listed values, one object per combination.
const combine = (lists) => Object.entries(lists).reduce((sets, [key, values]) => sets.flatMap((set) => values.map((value) => ({ ...set, [key]: value }))), [{}]);

async function compareReads(stage) {
  console.log(`\n-- reads, ${stage}`);
  const productIDs = [...mem.products.map((p) => p.productID), 0, -1, 99999, 'abc', '7', '7.5'];
  const customerIDs = [...mem.customers.map((c) => c.customerID), 99999];
  const salespersonIDs = [...mem.salespersons.map((s) => s.salespersonID), 99999];
  const limits = [undefined, 2, 50];
  const withLimits = (ids) => ids.flatMap((id) => limits.map((limit) => (limit === undefined ? [id] : [id, limit])));

  await compare('findAccountByUsername', [...mem.accounts.map((a) => [a.username]), ['JLEE'], ['Admin'], ['nobody'], ['']]);
  await compare('getProfile', [...mem.accounts.map((a) => [a.userID]), [0], [99999]]);
  const searches = ['pg', 'PG CORE', 'core 8x', 'graphics', 'card', '8x cpu', 'zzz', '%', '_', "o'c", '  memory  ', 'power supply', '\\'];
  await compare('listProducts', [
    [], [{}], ...PRODUCT_TYPES.map((type) => [{ type }]), ...searches.map((search) => [{ search }]),
    [{ minPrice: 100 }], [{ maxPrice: 100 }], [{ minPrice: 100, maxPrice: 300 }], [{ minPrice: 0 }], [{ maxPrice: 0 }], [{ minPrice: 329, maxPrice: 329 }],
    [{ type: 'CPU', search: 'core', minPrice: 200, maxPrice: 300 }], [{ type: 'Storage', search: 'core' }], [{ type: 'Banana' }],
  ]);
  await compare('getProduct', productIDs.map((id) => [id]));
  await compare('topSellers', [[], ...combine({ type: [undefined, ...PRODUCT_TYPES], days: [undefined, 30, 90, 365, null], limit: [undefined, 3, 50] }).map((options) => [options])]);
  await compare('boughtTogether', withLimits(productIDs));
  await compare('boughtNext', withLimits(productIDs));
  await compare('similar', withLimits(productIDs));
  await compare('forYou', withLimits(customerIDs));
  await compare('discover', withLimits(customerIDs));
  await compare('listCustomerOrders', customerIDs.map((id) => [id]));
  await compare('listSalespersonOrders', salespersonIDs.map((id) => [id]));
  await compare('adminListProducts', [[]]);
  await compare('reportSummary', [[30], [90], [365], [null], [1], [0.0001]]);
  await compare('reportBusinessBuyers', productIDs.flatMap((id) => [30, 90, null].map((days) => [id, days])));
  await compare('planBuild', combine({ budget: [150, 300, 500, 800, 1200, 1800, 2500, 4000, 10000], use: ['gaming', 'streaming', 'editing', 'office', 'nonsense'] }).map((options) => [options]));
}

await compareReads('on the sample data');

// ---- Writes, kept in step in both stores
console.log('\n-- writes');
const home = { username: 'check_home', passwordHash: hashPassword('longenough'), name: 'Check Home', kind: 'home', street: '1 Test St', city: 'Boston', state: 'MA', zipcode: '02134',
  home: { maritalStatus: 'single', gender: 'X', age: 30, income: 50000.5 }, business: null };
const business = { username: 'check_biz', passwordHash: hashPassword('longenough'), name: 'Check Studio', kind: 'business', street: '2 Test St', city: 'Erie', state: 'PA', zipcode: '16501',
  home: null, business: { businessCategory: 'Game developer', companyGrossIncome: 900000 } };
await compare('createCustomer', [[home], [business]], 'createCustomer (home, business)');
await compare('adminAddProduct', [
  [{ name: 'PG Check Part', productType: 'Cooling', price: 19.999, cost: 12.345, inventoryAmount: 4 }],
  [{ name: 'pg air 120', productType: 'Cooling', price: 10, cost: 5, inventoryAmount: 0 }], // differs from an existing name only by case
]);
await compare('adminAddStock', [[11, 5], ['12', 3], [99999, 1], ['abc', 1]]);

// Which salespersons the rule allows for a customer, worked out from the sample data.
const allowedSellers = (customer) => {
  const staffed = mem.store.filter((s) => mem.salespersons.some((p) => p.storeAssigned === s.storeID));
  const levels = [
    (s) => s.zipcode === customer.zipcode,
    (s) => s.city.toLowerCase() === customer.city.toLowerCase() && s.state === customer.state,
    (s) => s.state === customer.state,
  ];
  for (const matches of levels) {
    const stores = new Set(staffed.filter(matches).map((s) => s.storeID));
    if (stores.size) return new Set(mem.salespersons.filter((p) => stores.has(p.storeAssigned)).map((p) => p.salespersonID));
  }
  return new Set(mem.salespersons.map((p) => p.salespersonID));
};
// Places the same order in both stores. The salesperson is picked at random, so each
// store's pick is checked against the rule; then the scratch database is given memory's
// pick and timestamp, so later comparisons still line up.
const placed = [];
const placeBoth = async (customer, items) => {
  const a = await outcome(memory, 'placeOrder', [customer.customerID, items]);
  const b = await outcome(sql, 'placeOrder', [customer.customerID, items]);
  if (!a.value || !b.value) return false;
  const allowed = allowedSellers(customer);
  const sameOrder = equal({ ...a.value, salesperson: null, date: null }, { ...b.value, salesperson: null, date: null });
  const ruleKept = allowed.has(a.value.salesperson.salespersonID) && allowed.has(b.value.salesperson.salespersonID);
  placed.push({ memory: a.value, mysql: b.value });
  await direct.query('UPDATE Transactions SET salespersonID = ?, date = ? WHERE orderNumber = ?', [a.value.salesperson.salespersonID, new Date(a.value.date), a.value.orderNumber]);
  return sameOrder && ruleKept;
};
const customerAt = (zipcode) => mem.customers.find((c) => c.zipcode === zipcode);
const carts = [
  [{ productID: 9, quantity: 1 }, { productID: 22, quantity: 2 }],
  [{ productID: 6, quantity: 1 }, { productID: 6, quantity: 2 }, { productID: 19, quantity: 1 }], // the same product twice adds up
  [{ productID: '7', quantity: '2' }], // numbers sent as text
];
for (const [level, zipcode] of [['a store with the same zip code', '15213'], ['a store in the same city', '15217'], ['a store in the same state', '16501'], ['no store nearby', '02134']]) {
  const customer = customerAt(zipcode);
  let ok = true;
  for (const cart of carts) ok = (await placeBoth(customer, cart)) && ok;
  check(`placeOrder, ${level}: ${carts.length} orders agree and the salesperson follows the rule`, ok);
}
const before = placed.length;
const far = customerAt('02134');
for (let i = 0; i < 10; i++) await placeBoth(far, [{ productID: 21, quantity: 1 }]);
const picks = new Set(placed.slice(before).map((order) => order.mysql.salesperson.salespersonID));
check(`placeOrder picks at random among equals: ${picks.size} different salespersons in 10 orders`, picks.size > 1);

const first = placed[0].memory;
const seller = first.salesperson.salespersonID;
const otherSeller = mem.salespersons.find((p) => p.salespersonID !== seller).salespersonID;
await compare('updateLinePrice', [
  [seller, first.orderNumber, 9, 79.555], [seller, String(first.orderNumber), '22', 0],
  [otherSeller, first.orderNumber, 9, 1], [seller, 99999, 9, 1], [seller, first.orderNumber, 1, 1], [seller, 'abc', 9, 1], [seller, first.orderNumber, 'abc', 1],
], 'updateLinePrice (2 changes, 5 refusals)');
await compare('placeOrder', [
  [1, [{ productID: 99999, quantity: 1 }]],
  [1, [{ productID: 14, quantity: 1000 }, { productID: 9, quantity: 1 }, { productID: 3, quantity: 500 }]],
  [1, [{ productID: 14, quantity: 1000 }, { productID: 99999, quantity: 1 }]],
], 'placeOrder refusals (unknown product, out of stock)');
await compare('createCustomer', [[home], [{ ...home, username: 'CHECK_HOME' }]], 'createCustomer refusals (name taken, same name in capitals)');

await compareReads('after the writes');

// ---- What only the database can do
console.log('\n-- all-or-nothing writes and simultaneous buyers (MySQL only)');
const rows = async () => ({
  accounts: await one('SELECT COUNT(*) AS n FROM Accounts'),
  customers: await one('SELECT COUNT(*) AS n FROM Customers'),
  orders: await one('SELECT COUNT(*) AS n FROM Transactions'),
  lines: await one('SELECT COUNT(*) AS n FROM TransactionProducts'),
  stock: await one('SELECT SUM(inventoryAmount) AS n FROM Products'),
});

// The Accounts and Customers inserts succeed; the CustomerBusiness insert fails on a value that is too long.
let state = await rows();
let result = await outcome(sql, 'createCustomer', [{ ...business, username: 'check_rollback', business: { businessCategory: 'x'.repeat(60), companyGrossIncome: 1 } }]);
check('registration whose last insert fails is refused', result.refused?.status === 400, short(result));
check('... and leaves no account or customer row behind', equal(await rows(), state));

// The order row, the first line and its stock change are written; the second line breaks CHECK (quantity > 0).
state = await rows();
result = await outcome(sql, 'placeOrder', [1, [{ productID: 9, quantity: 2 }, { productID: 22, quantity: 0 }]]);
check('order whose second line fails is refused', result.refused?.status === 400, short(result));
check('... and leaves no order, no line and no stock change behind', equal(await rows(), state));

// Five customers each try to buy the one unit left, ten times over.
let fair = true;
for (let round = 0; round < 10; round++) {
  await direct.query('UPDATE Products SET inventoryAmount = 1 WHERE productID = 23');
  const tries = await Promise.all([1, 2, 3, 4, 5].map((customerID) => outcome(sql, 'placeOrder', [customerID, [{ productID: 23, quantity: 1 }]])));
  const sold = tries.filter((t) => t.value).length;
  const refused = tries.filter((t) => t.refused?.code === 'OUT_OF_STOCK').length;
  const left = await one('SELECT inventoryAmount AS n FROM Products WHERE productID = 23');
  if (sold !== 1 || refused !== 4 || left !== 0) fair = false;
}
check('five customers buying the last unit at once, 10 rounds: one order and four refusals every time, stock ends at 0', fair);

// ---- Table names
// macOS and Windows ignore the capitals in table names; Linux does not.
const tables = new Set([...fs.readFileSync(new URL('../../db/schema.sql', import.meta.url), 'utf8').matchAll(/CREATE TABLE (\w+)/g)].map((m) => m[1]));
const source = fs.readFileSync(new URL('../src/store/mysql.js', import.meta.url), 'utf8').split('\n').filter((line) => !line.trim().startsWith('//')).join('\n');
const used = new Set([...source.matchAll(/\b(?:FROM|JOIN|INTO|UPDATE)\s+([A-Za-z_]+)/g)].map((m) => m[1]));
const unknown = [...used].filter((name) => !tables.has(name));
check(`every table name in the SQL is spelled as in the DDL (${used.size} of ${tables.size} tables used)`, unknown.length === 0, `not in the DDL: ${unknown.join(', ')}`);

await sql.close();
await direct.query('DROP DATABASE ??', [scratch]);
await direct.end();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
