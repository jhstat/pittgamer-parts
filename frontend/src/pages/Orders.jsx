// Order history for the signed-in customer. Each order opens to show its lines.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useLoad } from '../useLoad.js';
import { dateLabel, money } from '../format.js';

export default function Orders() {
  const orders = useLoad(() => api.orders(), []);
  const [open, setOpen] = useState(null);
  const list = orders.data || [];

  return (
    <main className="container narrow page">
      <h1 className="title">Your orders</h1>
      {orders.error && <p className="notice">{orders.error.message}</p>}
      {orders.data && list.length === 0 && (
        <section className="panel" style={{ alignItems: 'flex-start' }}>
          <p className="muted">You have not placed an order yet.</p>
          <Link to="/catalog" className="btn primary">Browse the catalog</Link>
        </section>
      )}
      <div className="stack" style={{ gap: 16 }}>
        {list.map((order) => {
          const items = order.lines.reduce((n, line) => n + line.quantity, 0);
          const isOpen = open === order.orderNumber;
          return (
            <article className="order-card" key={order.orderNumber}>
              <div className="head">
                <div className="stack" style={{ flex: '1 1 260px', minWidth: 0, gap: 6 }}>
                  <span className="overline">Order {order.orderNumber}</span>
                  <span className="when">{dateLabel(order.date)}</span>
                  <span className="small muted">{items} {items === 1 ? 'item' : 'items'}. Handled by {order.salesperson.name} at the {order.salesperson.store} store.</span>
                </div>
                <span className="price">{money(order.total)}</span>
                <button type="button" className="btn" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : order.orderNumber)}>{isOpen ? 'Hide details' : 'Details'}</button>
              </div>
              {isOpen && (
                <div className="details table-scroll">
                  <table className="data">
                    <thead>
                      <tr><th>Product</th><th className="r">Qty</th><th className="r">Price</th><th className="r">Line</th></tr>
                    </thead>
                    <tbody>
                      {order.lines.map((line) => (
                        <tr key={line.productID}>
                          <td><Link to={`/product/${line.productID}`}>{line.name}</Link></td>
                          <td className="r num muted">{line.quantity}</td>
                          <td className="r num">
                            {money(line.priceAtSale)}
                            {line.priceAtSale !== line.listPrice && <div className="dim" style={{ fontFamily: 'var(--body)', fontSize: 12 }}>List {money(line.listPrice)}</div>}
                          </td>
                          <td className="r num">{money(line.quantity * line.priceAtSale)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </main>
  );
}
