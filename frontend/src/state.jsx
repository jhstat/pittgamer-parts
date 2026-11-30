// App-wide state: who is signed in, and what is in the cart.
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api, getToken, setToken } from './api.js';

const AuthContext = createContext(null);
const CartContext = createContext(null);

export const useAuth = () => useContext(AuthContext);
export const useCart = () => useContext(CartContext);

// Where each kind of user lands after signing in.
export const homeFor = (user) => (user?.userType === 'salesperson' ? '/staff/orders' : user?.userType === 'administrator' ? '/admin/inventory' : '/');

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  // "ready" turns true once a saved sign-in has been checked with the server.
  const [ready, setReady] = useState(!getToken());

  useEffect(() => {
    if (!getToken()) return;
    api.me()
      .then((result) => setUser(result.user))
      .catch(() => setToken(null))
      .finally(() => setReady(true));
  }, []);

  const value = useMemo(() => ({
    user,
    ready,
    async login(username, password) {
      const result = await api.login(username, password);
      setToken(result.token);
      setUser(result.user);
      return result.user;
    },
    async register(form) {
      const result = await api.register(form);
      setToken(result.token);
      setUser(result.user);
      return result.user;
    },
    async logout() {
      await api.logout().catch(() => {});
      setToken(null);
      setUser(null);
    },
  }), [user, ready]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// The cart lives in the browser only (there is no cart table). Each item remembers the
// stock count seen when it was added, so quantities cannot go above it.
const CART_KEY = 'pittgamer.cart';

export function CartProvider({ children }) {
  const [items, setItems] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(CART_KEY)) || [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem(CART_KEY, JSON.stringify(items));
  }, [items]);

  const value = useMemo(() => ({
    items,
    count: items.reduce((n, item) => n + item.quantity, 0),
    total: items.reduce((sum, item) => sum + item.quantity * item.price, 0),
    add(product, quantity = 1) {
      const max = product.inventoryAmount;
      if (max <= 0) return;
      setItems((list) => {
        const found = list.find((item) => item.productID === product.productID);
        if (found) {
          return list.map((item) => (item.productID === product.productID
            ? { ...item, price: product.price, inventoryAmount: max, quantity: Math.min(max, item.quantity + quantity) }
            : item));
        }
        return [...list, {
          productID: product.productID, name: product.name, productType: product.productType,
          price: product.price, inventoryAmount: max, quantity: Math.min(max, quantity),
        }];
      });
    },
    setQuantity(productID, quantity) {
      setItems((list) => list.map((item) => (item.productID === productID
        ? { ...item, quantity: Math.max(1, Math.min(item.inventoryAmount, quantity)) }
        : item)));
    },
    // After the server reports a shortage, remember the real stock counts.
    setStock(productID, inventoryAmount) {
      setItems((list) => list
        .map((item) => (item.productID === productID ? { ...item, inventoryAmount, quantity: Math.min(item.quantity, inventoryAmount) } : item))
        .filter((item) => item.quantity > 0));
    },
    remove(productID) {
      setItems((list) => list.filter((item) => item.productID !== productID));
    },
    clear() {
      setItems([]);
    },
  }), [items]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
