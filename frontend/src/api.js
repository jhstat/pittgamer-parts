// Every call to the backend goes through this file. Pages never use fetch directly.
const TOKEN_KEY = 'pittgamer.token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (token) => (token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY));

// What the server sends back when something is refused: a status, a short code and a message.
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request(method, path, body) {
  const token = getToken();
  let response;
  try {
    response = await fetch('/api' + path, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Cannot reach the server. Is it running?');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, data?.error?.code || 'ERROR', data?.error?.message || 'The request failed.', data?.error?.details);
  }
  return data;
}

// Turns { type: 'CPU', search: '' } into "?type=CPU", leaving out empty values.
function query(params = {}) {
  const pairs = Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '');
  return pairs.length ? '?' + new URLSearchParams(pairs).toString() : '';
}

export const api = {
  // accounts
  login: (username, password) => request('POST', '/auth/login', { username, password }),
  register: (form) => request('POST', '/auth/register', form),
  logout: () => request('POST', '/auth/logout'),
  me: () => request('GET', '/auth/me'),
  // catalog
  productTypes: () => request('GET', '/product-types'),
  products: (params) => request('GET', '/products' + query(params)),
  product: (productID) => request('GET', `/products/${productID}`),
  recommendations: (productID) => request('GET', `/products/${productID}/recommendations`),
  // home feed
  topSellers: (type) => request('GET', '/feed/top-sellers' + query({ type })),
  forYou: () => request('GET', '/feed/for-you'),
  discover: () => request('GET', '/feed/discover'),
  // orders
  placeOrder: (items) => request('POST', '/orders', { items }),
  orders: () => request('GET', '/orders'),
  // salesperson
  salesOrders: () => request('GET', '/sales/orders'),
  setLinePrice: (orderNumber, productID, priceAtSale) => request('PATCH', `/sales/orders/${orderNumber}/lines/${productID}`, { priceAtSale }),
  // administrator
  adminProducts: () => request('GET', '/admin/products'),
  addProduct: (product) => request('POST', '/admin/products', product),
  addStock: (productID, add) => request('POST', `/admin/products/${productID}/stock`, { add }),
  reports: (period) => request('GET', '/admin/reports' + query({ period })),
  businessBuyers: (productID, period) => request('GET', '/admin/reports/business-buyers' + query({ productID, period })),
  // build planner
  planBuild: (budget, use) => request('POST', '/planner', { budget, use }),
};
