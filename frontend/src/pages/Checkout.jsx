// Cart and checkout. The server checks stock again when the order is placed, so the
// page shows whatever it reports: either the finished order or the items that fell short.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth, useCart } from '../state.jsx';
import { money, typeCode } from '../format.js';

const CloseIcon = () => (
  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5">
    <path d="M2 2l10 10M12 2 2 12" />
  </svg>
);

export default function Checkout() {
  const cart = useCart();
  const { user } = useAuth();
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState(null);
  const [order, setOrder] = useState(null);

  const placeOrder = async () => {
    setPlacing(true);
    setError(null);
    try {
      const placed = await api.placeOrder(cart.items.map((item) => ({ productID: item.productID, quantity: item.quantity })));
      cart.clear();
      setOrder(placed);
    } catch (problem) {
      // On a shortage the server says how many are really left; the cart adjusts to that.
      if (problem.code === 'OUT_OF_STOCK' && Array.isArray(problem.details)) {
        problem.details.forEach((short) => cart.setStock(short.productID, short.available));
      }
      setError(problem);
    } finally {
      setPlacing(false);
    }
  };

  if (order) {
    return (
      <main className="container page">
        <h1 className="title">Order placed</h1>
        <section className="panel accent" style={{ maxWidth: 720, gap: 20 }} role="status">
          <div className="stack">
            <span className="overline">Order {order.orderNumber}</span>
            <h2 className="section-title">Thanks. Your parts are on the way.</h2>
            <p className="muted">Handled by {order.salesperson.name} at the {order.salesperson.store} store.</p>
          </div>
          <table className="data">
            <tbody>
              {order.lines.map((line) => (
                <tr key={line.productID}>
                  <td>{line.name} <span className="dim">x {line.quantity}</span></td>
                  <td className="r num">{money(line.quantity * line.priceAtSale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="total-row">
            <span>Total paid</span>
            <span className="amount" style={{ fontSize: 22 }}>{money(order.total)}</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <Link to="/catalog" className="btn">Back to catalog</Link>
            <Link to="/orders" className="btn">Your orders</Link>
          </div>
        </section>
      </main>
    );
  }

  if (!cart.items.length) {
    return (
      <main className="container page">
        <h1 className="title">Your cart</h1>
        {error && <ShortageNotice error={error} />}
        <section className="panel" style={{ alignItems: 'flex-start' }}>
          <p className="muted">Your cart is empty.</p>
          <Link to="/catalog" className="btn primary">Browse the catalog</Link>
        </section>
      </main>
    );
  }

  return (
    <main className="container page">
      <div className="between">
        <h1 className="title">Your cart</h1>
        <Link to="/catalog" className="link-red">Continue shopping</Link>
      </div>
      {error && <ShortageNotice error={error} />}

      <div className="split">
        <section className="lines wide" aria-label="Items in your cart">
          {cart.items.map((item) => {
            const atMax = item.quantity >= item.inventoryAmount;
            return (
              <div className="cart-line" key={item.productID}>
                <div className="thumb hatch" aria-hidden="true">{typeCode(item.productType)}</div>
                <div className="what">
                  <span className="label">{item.productType}</span>
                  <Link to={`/product/${item.productID}`} className="name">{item.name}</Link>
                  <span className="num small muted">{money(item.price)} each</span>
                </div>
                <div className="stack" style={{ gap: 6, alignItems: 'flex-start' }}>
                  <div className="stepper" role="group" aria-label={`Quantity of ${item.name}`}>
                    <button type="button" aria-label={`Decrease quantity of ${item.name}`} disabled={item.quantity <= 1} onClick={() => cart.setQuantity(item.productID, item.quantity - 1)}>&minus;</button>
                    <span>{item.quantity}</span>
                    <button type="button" aria-label={`Increase quantity of ${item.name}`} disabled={atMax} onClick={() => cart.setQuantity(item.productID, item.quantity + 1)}>+</button>
                  </div>
                  {atMax && <span style={{ fontSize: 12, color: 'var(--amber)' }}>Only {item.inventoryAmount} in stock</span>}
                </div>
                <span className="line-total">{money(item.quantity * item.price)}</span>
                <button type="button" className="icon-btn" aria-label={`Remove ${item.name}`} onClick={() => cart.remove(item.productID)}><CloseIcon /></button>
              </div>
            );
          })}
        </section>

        <aside className="panel side" aria-label="Order summary" style={{ gap: 18 }}>
          <h2 className="panel-title">Order summary</h2>
          <div className="stack" style={{ gap: 10 }}>
            <div className="total-row muted">
              <span>Items</span>
              <span className="num">{cart.count}</span>
            </div>
            <div className="total-row rule-top">
              <span>Total</span>
              <span className="amount">{money(cart.total)}</span>
            </div>
          </div>
          {user && (
            <div className="stack" style={{ gap: 6 }}>
              <span className="label">Deliver to</span>
              <span style={{ lineHeight: 1.5 }}>{user.name}<br />{user.street}<br />{user.city}, {user.state} {user.zipcode}</span>
            </div>
          )}
          <div className="stack" style={{ gap: 6 }}>
            <span className="label">Salesperson</span>
            <span className="muted" style={{ lineHeight: 1.5 }}>Assigned when you place the order, from a store near your zip code.</span>
          </div>
          {user ? (
            <button type="button" className="btn primary big block" disabled={placing} onClick={placeOrder}>{placing ? 'Placing order' : 'Place order'}</button>
          ) : (
            <Link to="/account" state={{ next: '/cart' }} className="btn primary big block">Sign in to order</Link>
          )}
          <span className="dim" style={{ fontSize: 12, lineHeight: 1.5 }}>Payment is taken when the order is placed.</span>
        </aside>
      </div>
    </main>
  );
}

// Explains why an order was refused. For a stock shortage it lists each item and what is left.
function ShortageNotice({ error }) {
  const shortages = error.code === 'OUT_OF_STOCK' && Array.isArray(error.details) ? error.details : [];
  return (
    <div className="notice" role="alert">
      <p>{error.message}</p>
      {shortages.map((short) => (
        <p key={short.productID}>{short.name}: you asked for {short.requested}, and {short.available} {short.available === 1 ? 'is' : 'are'} in stock.</p>
      ))}
      {shortages.length > 0 && <p>Your cart now shows what is available.</p>}
    </div>
  );
}
