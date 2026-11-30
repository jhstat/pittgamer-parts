// End-to-end check of the API: run the server, then `npm run smoke`.
// It walks through what each kind of user does and reports every check as PASS or FAIL.
// It expects the sample data and adds a few rows of its own (two customers, two orders,
// one product). With MySQL, `npm run db:reset` puts the sample data back afterwards.
const BASE = process.env.API || 'http://localhost:3001/api';
let passed = 0;
let failed = 0;

function check(name, ok, extra = '') {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !extra ? '' : `  -> ${extra}`}`);
}

async function call(method, path, { token, body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data, code: data?.error?.code };
}

const login = async (username, password = 'demo1234') => (await call('POST', '/auth/login', { body: { username, password } })).data?.token;
const stockOf = async (productID) => (await call('GET', `/products/${productID}`)).data.inventoryAmount;

// Catalog
let r = await call('GET', '/product-types');
check('nine product types', r.data?.length === 9);
r = await call('GET', '/products');
check('catalog lists products', r.status === 200 && r.data.length >= 24);
check('catalog hides cost from customers', r.data.every((p) => !('cost' in p)));
r = await call('GET', '/products?type=CPU');
check('filter by type', r.data.length > 0 && r.data.every((p) => p.productType === 'CPU'));
r = await call('GET', '/products?search=graphics');
check('search by text', r.data.length > 0 && r.data.every((p) => /graphics/i.test(p.name + p.productType)));
r = await call('GET', '/products?minPrice=100&maxPrice=300');
check('filter by price range', r.data.length > 0 && r.data.every((p) => p.price >= 100 && p.price <= 300));
r = await call('GET', '/products?minPrice=cheap');
check('a price filter that is not a number is rejected', r.status === 400);
r = await call('GET', `/products?search=${encodeURIComponent("%' OR '1'='1")}`);
check('search text cannot change the query', r.status === 200 && r.data.length === 0);
r = await call('GET', '/products/999999');
check('unknown product is 404', r.status === 404);
r = await call('GET', '/products/abc');
check('a product ID that is not a number is 404', r.status === 404);

// Sign in
r = await call('POST', '/auth/login', { body: { username: 'jlee', password: 'wrong-password' } });
check('wrong password is rejected', r.status === 401 && r.code === 'BAD_LOGIN');
r = await call('POST', '/auth/login', { body: { username: "jlee' OR '1'='1", password: 'demo1234' } });
check('a username cannot change the query', r.status === 401 && r.code === 'BAD_LOGIN');
const customer = await login('jlee');
check('customer signs in', Boolean(customer));
check('sign-in ignores capitals in the username', Boolean(await login('JLee')));
r = await call('GET', '/auth/me', { token: customer });
check('profile says customer', r.data?.user?.userType === 'customer' && r.data.user.customerID === 1);
r = await call('GET', '/orders');
check('orders need sign-in', r.status === 401);

// Feed and product rows
r = await call('GET', '/feed/top-sellers');
check('top sellers ranked by units', r.data.length > 0 && r.data.every((p, i) => i === 0 || r.data[i - 1].unitsSold >= p.unitsSold));
r = await call('GET', '/feed/for-you', { token: customer });
check('for you has reasons', r.data.length > 0 && r.data.every((p) => p.reason));
const owned = new Set((await call('GET', '/orders', { token: customer })).data.flatMap((o) => o.lines.map((l) => l.productID)));
check('for you skips what the customer owns', r.data.every((p) => !owned.has(p.productID)));
r = await call('GET', '/feed/discover', { token: customer });
check('discover skips what the customer owns', r.data.length > 0 && r.data.every((p) => !owned.has(p.productID)));
r = await call('GET', '/products/14/recommendations');
check('product rows: next, together, similar', r.data.boughtNext.length > 0 && r.data.boughtTogether.length > 0 && r.data.similar.every((p) => p.productType === 'Graphics card'));

// Checkout
const before = await stockOf(9);
r = await call('POST', '/orders', { token: customer, body: { items: [{ productID: 9, quantity: 1 }, { productID: 22, quantity: 2 }] } });
const order = r.data;
check('order is placed', r.status === 201 && order.lines.length === 2 && order.total > 0);
check('order gets a salesperson from the Pittsburgh store', order?.salesperson?.store === 'Pittsburgh, PA', order?.salesperson?.store);
check('stock goes down by the quantity sold', (await stockOf(9)) === before - 1);
const gpuStock = await stockOf(14);
r = await call('POST', '/orders', { token: customer, body: { items: [{ productID: 14, quantity: gpuStock + 1 }, { productID: 9, quantity: 1 }] } });
check('cannot buy more than is in stock', r.status === 409 && r.code === 'OUT_OF_STOCK' && r.data.error.details[0].available === gpuStock);
check('a rejected order changes no stock', (await stockOf(14)) === gpuStock && (await stockOf(9)) === before - 1);
const driveStock = await stockOf(11);
r = await call('POST', '/orders', { token: customer, body: { items: [{ productID: 11, quantity: driveStock + 1 }] } });
check('out-of-stock product cannot be sold', r.status === 409 && r.code === 'OUT_OF_STOCK');
r = await call('POST', '/orders', { token: customer, body: { items: [{ productID: 999999, quantity: 1 }] } });
check('unknown product cannot be ordered', r.status === 400 && r.code === 'UNKNOWN_PRODUCT');
r = await call('POST', '/orders', { token: customer, body: { items: [{ productID: 9, quantity: 0 }] } });
check('zero quantity is rejected', r.status === 400);
r = await call('GET', '/orders', { token: customer });
check('new order is first in the history', r.data[0].orderNumber === order.orderNumber);
r = await call('GET', '/admin/products', { token: customer });
check('customer cannot open inventory', r.status === 403);

// Salesperson
const sellerName = order.salesperson.name;
const username = (name) => (name.split(' ')[0][0] + name.split(' ')[1]).toLowerCase();
const seller = await login(username(sellerName));
r = await call('GET', '/sales/orders', { token: seller });
check('salesperson sees only their own orders', r.data.length > 0 && r.data.every((o) => o.salesperson.name === sellerName));
check('salesperson sees the new order', r.data.some((o) => o.orderNumber === order.orderNumber));
r = await call('PATCH', `/sales/orders/${order.orderNumber}/lines/9`, { token: seller, body: { priceAtSale: 79.5 } });
check('salesperson changes a price', r.status === 200 && r.data.lines.find((l) => l.productID === 9).priceAtSale === 79.5);
r = await call('PATCH', `/sales/orders/${order.orderNumber}/lines/9`, { token: seller, body: { priceAtSale: -1 } });
check('negative price is rejected', r.status === 400);
const other = await login(sellerName === 'Dana Whitfield' ? 'lortega' : 'dwhitfield');
r = await call('PATCH', `/sales/orders/${order.orderNumber}/lines/9`, { token: other, body: { priceAtSale: 1 } });
check("another salesperson cannot change this order's price", r.status === 403 && r.code === 'NOT_YOUR_ORDER');
r = await call('PATCH', `/sales/orders/${order.orderNumber}/lines/9`, { token: customer, body: { priceAtSale: 1 } });
check('customer cannot change a price', r.status === 403);

// Administrator
const admin = await login('admin', 'admin1234');
r = await call('GET', '/admin/products', { token: admin });
check('administrator sees cost', r.status === 200 && r.data.every((p) => typeof p.cost === 'number'));
r = await call('POST', '/admin/products/11/stock', { token: admin, body: { add: 5 } });
check('administrator adds stock', r.status === 200 && r.data.inventoryAmount === driveStock + 5);
r = await call('POST', '/admin/products/11/stock', { token: admin, body: { add: 0 } });
check('adding zero stock is rejected', r.status === 400);
r = await call('POST', '/admin/products', { token: admin, body: { name: 'PG Test Part', productType: 'Cooling', price: 25, cost: 15, inventoryAmount: 4 } });
check('administrator adds a product', r.status === 201 && r.data.productID > 24);
r = await call('POST', '/admin/products', { token: admin, body: { name: 'Bad', productType: 'banana', price: 25, cost: 15, inventoryAmount: 4 } });
check('unknown product type is rejected', r.status === 400 && Boolean(r.data.error.details.productType));
r = await call('POST', '/admin/products', { token: admin, body: { name: 'x'.repeat(300), productType: 'Cooling', price: 1e9, cost: 15, inventoryAmount: 4 } });
check('a name or price too large for its column is rejected', r.status === 400 && Boolean(r.data.error.details.name) && Boolean(r.data.error.details.price));
r = await call('GET', '/admin/reports?period=all', { token: admin });
const report = r.data;
const sum = (rows) => Math.round(rows.reduce((s, x) => s + x.sales, 0));
check('report totals are positive', report.totals.sales > 0 && report.totals.profit > 0);
check('sales by type and by region add up to the total', sum(report.byType) === Math.round(report.totals.sales) && sum(report.byRegion) === Math.round(report.totals.sales));
check('report covers nine types and four regions', report.byType.length === 9 && report.byRegion.length === 4);
r = await call('GET', '/admin/reports?period=30', { token: admin });
check('a shorter period has fewer sales', r.data.totals.sales < report.totals.sales);
r = await call('GET', '/admin/reports/business-buyers?productID=7&period=all', { token: admin });
check('business buyers ranked by units', r.data.length > 0 && r.data.every((b, i) => b.businessCategory && (i === 0 || r.data[i - 1].units >= b.units)));

// Registration
const stamp = Date.now().toString(36);
const home = { username: `home_${stamp}`, password: 'longenough', name: 'Test Home', kind: 'home', street: '1 Test St', city: 'Boston', state: 'ma', zipcode: '02134', home: { maritalStatus: 'single', gender: 'X', age: 30, income: 50000 } };
r = await call('POST', '/auth/register', { body: home });
check('home customer registers', r.status === 201 && r.data.user.kind === 'home' && r.data.user.zipcode === '02134' && r.data.user.state === 'MA');
const fresh = r.data?.token;
r = await call('POST', '/auth/register', { body: home });
check('duplicate username is rejected', r.status === 409 && r.code === 'USERNAME_TAKEN');
r = await call('POST', '/auth/register', { body: { ...home, username: `bad_${stamp}`, zipcode: '2134', password: 'short' } });
check('bad zip code and short password are rejected', r.status === 400 && r.data.error.details.zipcode && r.data.error.details.password);
r = await call('POST', '/auth/register', { body: { username: `biz_${stamp}`, password: 'longenough', name: 'Test Studio', kind: 'business', street: '2 Test St', city: 'Denver', state: 'CO', zipcode: '80202', business: { businessCategory: 'Game developer', companyGrossIncome: 900000 } } });
check('business customer registers', r.status === 201 && r.data.user.kind === 'business');
r = await call('GET', '/feed/for-you', { token: fresh });
check('a new customer still gets a feed', r.data.length > 0);
r = await call('POST', '/orders', { token: fresh, body: { items: [{ productID: 6, quantity: 1 }] } });
check('a customer with no nearby store still gets a salesperson', r.status === 201 && Boolean(r.data.salesperson.name));

// Planner
r = await call('POST', '/planner', { body: { budget: 1800, use: 'gaming' } });
check('planner stays inside the budget', r.data.parts.length === 8 && r.data.total <= 1800 && !r.data.overBudget);
r = await call('POST', '/planner', { body: { budget: 300, use: 'office' } });
check('planner flags a budget that is too low', r.data.overBudget === true);

// Sign out
await call('POST', '/auth/logout', { token: customer });
r = await call('GET', '/orders', { token: customer });
check('signed-out token no longer works', r.status === 401);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
