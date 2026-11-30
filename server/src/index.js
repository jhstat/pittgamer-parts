// The API server. The React pages never touch the database: they call these routes,
// and each route calls one function of the data store.
import './env.js';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore, usingSampleData } from './store/index.js';
import { dbSettings } from './db.js';
import { PRODUCT_TYPES } from './seed.js';
import { ApiError } from './errors.js';
import { hashPassword, verifyPassword, createSession, destroySession, sessionUserID } from './auth.js';

let store;
try {
  store = await createStore();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
const app = express();
app.use(express.json());
const api = express.Router();

// ---- Who is calling: the token in the Authorization header names a signed-in user.
api.use(async (req, res, next) => {
  const header = req.get('authorization') || '';
  req.token = header.startsWith('Bearer ') ? header.slice(7) : null;
  const userID = req.token ? sessionUserID(req.token) : null;
  req.user = userID ? await store.getProfile(userID) : null;
  next();
});

// Lets a route through only for the listed kinds of user.
const only = (...userTypes) => (req, res, next) => {
  if (!req.user) throw new ApiError(401, 'NOT_SIGNED_IN', 'Sign in first.');
  if (!userTypes.includes(req.user.userType)) throw new ApiError(403, 'FORBIDDEN', 'Your account cannot do this.');
  next();
};

const text = (value) => (typeof value === 'string' ? value.trim() : '');
const number = (value) => (value === '' || value === null || value === undefined ? NaN : Number(value));
const invalid = (message, details) => new ApiError(400, 'INVALID_INPUT', message, details);

// The largest values the columns in the DDL can hold. Checking them here gives the page a
// clear message; the database would refuse an oversized value anyway.
const MONEY_MAX = 99999999.99; // DECIMAL(10,2)
const INCOME_MAX = 9999999999999.99; // DECIMAL(15,2)
const INT_MAX = 2147483647; // INT
// Returns what is wrong with an amount of money, or null when it is fine.
const amountProblem = (value, max, message) => (value >= 0 && value <= max ? null : value > max ? 'That number is too large.' : message);
// A number from the query string: null when it is left out, refused when it is not a number.
const optionalNumber = (value, name) => {
  if (value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) throw invalid(`${name} must be a number.`);
  return n;
};
const PERIODS = { 30: 30, 90: 90, year: 365, all: null };
const periodDays = (value) => (value in PERIODS ? PERIODS[value] : 30);

// ---- Accounts
api.post('/auth/login', async (req, res) => {
  const username = text(req.body?.username);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const account = username ? await store.findAccountByUsername(username) : null;
  if (!account || !verifyPassword(password, account.password)) throw new ApiError(401, 'BAD_LOGIN', 'Wrong username or password.');
  res.json({ token: createSession(account.userID), user: await store.getProfile(account.userID) });
});

api.post('/auth/register', async (req, res) => {
  const body = req.body || {};
  const problems = {};
  const username = text(body.username);
  const name = text(body.name);
  const street = text(body.street);
  const city = text(body.city);
  const state = text(body.state).toUpperCase();
  const zipcode = text(body.zipcode);
  const kind = body.kind;
  if (!/^[A-Za-z0-9_]{3,50}$/.test(username)) problems.username = 'Use 3 to 50 letters, digits or underscores.';
  if (typeof body.password !== 'string' || body.password.length < 8) problems.password = 'Use at least 8 characters.';
  if (!name) problems.name = 'Enter a name.';
  else if (name.length > 100) problems.name = 'Use 100 characters or fewer.';
  if (kind !== 'home' && kind !== 'business') problems.kind = 'Choose home or business.';
  if (!street) problems.street = 'Enter a street address.';
  else if (street.length > 100) problems.street = 'Use 100 characters or fewer.';
  if (!city) problems.city = 'Enter a city.';
  else if (city.length > 50) problems.city = 'Use 50 characters or fewer.';
  if (!/^[A-Z]{2}$/.test(state)) problems.state = 'Use the two-letter state code.';
  if (!/^\d{5}$/.test(zipcode)) problems.zipcode = 'Use a five-digit zip code.';

  let home = null;
  let business = null;
  if (kind === 'home') {
    const input = body.home || {};
    const age = number(input.age);
    const income = number(input.income);
    const maritalStatus = text(input.maritalStatus);
    const gender = text(input.gender);
    const incomeProblem = amountProblem(income, INCOME_MAX, 'Enter a yearly income of 0 or more.');
    if (!maritalStatus || maritalStatus.length > 10) problems.maritalStatus = 'Choose a marital status.';
    if (gender.length !== 1) problems.gender = 'Choose a gender.';
    if (!Number.isInteger(age) || age < 0 || age > 130) problems.age = 'Enter an age in whole years.';
    if (incomeProblem) problems.income = incomeProblem;
    home = { maritalStatus, gender, age, income };
  } else if (kind === 'business') {
    const input = body.business || {};
    const gross = number(input.companyGrossIncome);
    const businessCategory = text(input.businessCategory);
    const grossProblem = amountProblem(gross, INCOME_MAX, 'Enter a gross annual income of 0 or more.');
    if (!businessCategory || businessCategory.length > 50) problems.businessCategory = 'Choose a business category.';
    if (grossProblem) problems.companyGrossIncome = grossProblem;
    business = { businessCategory, companyGrossIncome: gross };
  }
  if (Object.keys(problems).length) throw invalid('Some fields need attention.', problems);

  const userID = await store.createCustomer({ username, passwordHash: hashPassword(body.password), name, kind, street, city, state, zipcode, home, business });
  res.status(201).json({ token: createSession(userID), user: await store.getProfile(userID) });
});

api.post('/auth/logout', (req, res) => {
  if (req.token) destroySession(req.token);
  res.json({ ok: true });
});

api.get('/auth/me', only('customer', 'salesperson', 'administrator'), (req, res) => res.json({ user: req.user }));

// ---- Catalog
api.get('/product-types', (req, res) => res.json(PRODUCT_TYPES));

api.get('/products', async (req, res) => {
  const { search, type, minPrice, maxPrice } = req.query;
  res.json(await store.listProducts({
    search: text(search),
    type: PRODUCT_TYPES.includes(type) ? type : undefined,
    minPrice: optionalNumber(minPrice, 'minPrice'),
    maxPrice: optionalNumber(maxPrice, 'maxPrice'),
  }));
});

api.get('/products/:productID', async (req, res) => {
  const product = await store.getProduct(req.params.productID);
  if (!product) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'That product does not exist.');
  res.json(product);
});

api.get('/products/:productID/recommendations', async (req, res) => {
  const id = req.params.productID;
  if (!(await store.getProduct(id))) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'That product does not exist.');
  const [boughtNext, boughtTogether, similar] = await Promise.all([store.boughtNext(id), store.boughtTogether(id), store.similar(id)]);
  res.json({ boughtNext, boughtTogether, similar });
});

// ---- Home feed
api.get('/feed/top-sellers', async (req, res) => {
  const type = PRODUCT_TYPES.includes(req.query.type) ? req.query.type : undefined;
  res.json(await store.topSellers({ type, days: 30, limit: 6 }));
});
api.get('/feed/for-you', only('customer'), async (req, res) => res.json(await store.forYou(req.user.customerID)));
api.get('/feed/discover', only('customer'), async (req, res) => res.json(await store.discover(req.user.customerID)));

// ---- Orders (customer)
api.post('/orders', only('customer'), async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  if (!items.length) throw invalid('The cart is empty.');
  for (const item of items) {
    if (!Number.isInteger(Number(item.productID)) || !Number.isInteger(Number(item.quantity)) || Number(item.quantity) < 1) {
      throw invalid('Every item needs a product and a whole quantity of at least 1.');
    }
  }
  res.status(201).json(await store.placeOrder(req.user.customerID, items));
});
api.get('/orders', only('customer'), async (req, res) => res.json(await store.listCustomerOrders(req.user.customerID)));

// ---- Salesperson
api.get('/sales/orders', only('salesperson'), async (req, res) => res.json(await store.listSalespersonOrders(req.user.salespersonID)));
api.patch('/sales/orders/:orderNumber/lines/:productID', only('salesperson'), async (req, res) => {
  const price = number(req.body?.priceAtSale);
  const priceProblem = amountProblem(price, MONEY_MAX, 'Enter a price of 0 or more.');
  if (priceProblem) throw invalid(priceProblem);
  res.json(await store.updateLinePrice(req.user.salespersonID, req.params.orderNumber, req.params.productID, price));
});

// ---- Administrator
api.get('/admin/products', only('administrator'), async (req, res) => res.json(await store.adminListProducts()));

api.post('/admin/products', only('administrator'), async (req, res) => {
  const body = req.body || {};
  const name = text(body.name);
  const price = number(body.price);
  const cost = number(body.cost);
  const inventoryAmount = number(body.inventoryAmount);
  const problems = {};
  const priceProblem = amountProblem(price, MONEY_MAX, 'Enter a price of 0 or more.');
  const costProblem = amountProblem(cost, MONEY_MAX, 'Enter a cost of 0 or more.');
  if (!name) problems.name = 'Enter a name.';
  else if (name.length > 255) problems.name = 'Use 255 characters or fewer.';
  if (!PRODUCT_TYPES.includes(body.productType)) problems.productType = 'Choose one of the nine product types.';
  if (priceProblem) problems.price = priceProblem;
  if (costProblem) problems.cost = costProblem;
  if (!Number.isInteger(inventoryAmount) || inventoryAmount < 0) problems.inventoryAmount = 'Enter a whole stock count of 0 or more.';
  else if (inventoryAmount > INT_MAX) problems.inventoryAmount = 'That number is too large.';
  if (Object.keys(problems).length) throw invalid('Some fields need attention.', problems);
  res.status(201).json(await store.adminAddProduct({ name, productType: body.productType, price, cost, inventoryAmount }));
});

api.post('/admin/products/:productID/stock', only('administrator'), async (req, res) => {
  const add = number(req.body?.add);
  if (!Number.isInteger(add) || add < 1) throw invalid('Enter a whole number above 0.');
  if (add > INT_MAX) throw invalid('That number is too large.');
  res.json(await store.adminAddStock(req.params.productID, add));
});

api.get('/admin/reports', only('administrator'), async (req, res) => res.json(await store.reportSummary(periodDays(req.query.period))));
api.get('/admin/reports/business-buyers', only('administrator'), async (req, res) => {
  if (!(await store.getProduct(req.query.productID))) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'That product does not exist.');
  res.json(await store.reportBusinessBuyers(req.query.productID, periodDays(req.query.period)));
});

// ---- Build planner
api.post('/planner', async (req, res) => {
  const budget = number(req.body?.budget);
  if (!(budget > 0)) throw invalid('Enter a budget above 0.');
  res.json(await store.planBuild({ budget, use: text(req.body?.use) }));
});

api.use(() => {
  throw new ApiError(404, 'NOT_FOUND', 'No such endpoint.');
});

app.use('/api', api);

// After "npm run build" in frontend/, this server also serves the pages themselves,
// so one process is enough for the demo.
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../frontend/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.use((req, res, next) => (req.method === 'GET' ? res.sendFile(path.join(dist, 'index.html')) : next()));
}

// Every error leaves as JSON: { error: { code, message, details } }.
app.use((err, req, res, next) => {
  if (err instanceof ApiError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }
  if (err.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'INVALID_JSON', message: 'The request body is not valid JSON.' } });
    return;
  }
  console.error(err);
  res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Something went wrong on the server.' } });
});

const port = Number(process.env.PORT) || 3001;
const data = usingSampleData() ? 'sample data in memory, no database' : `MySQL database "${dbSettings().database}"`;
app.listen(port, () => console.log(`Pittgamer Parts API on http://localhost:${port} (${data})`));
