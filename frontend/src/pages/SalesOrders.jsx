// Salesperson: the orders assigned to them, and price changes on those orders.
import { useState } from 'react';
import { api } from '../api.js';
import { useLoad } from '../useLoad.js';
import { money, shortDate } from '../format.js';

export default function SalesOrders() {
  const orders = useLoad(() => api.salesOrders(), []);
  const [selected, setSelected] = useState(null);
  const [edits, setEdits] = useState({}); // productID -> text typed into the price box
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  const list = orders.data || [];
  const order = list.find((o) => o.orderNumber === selected) || list[0] || null;

  const choose = (orderNumber) => {
    setSelected(orderNumber);
    setEdits({});
    setMessage('');
  };

  // For each line: what is typed, whether it is a valid price, and whether it differs from the saved one.
  const lines = order ? order.lines.map((line) => {
    const typed = edits[line.productID];
    const value = typed === undefined ? line.priceAtSale.toFixed(2) : typed;
    const price = Number(value);
    const bad = typed !== undefined && (typed.trim() === '' || !Number.isFinite(price) || price < 0);
    const changed = typed !== undefined && !bad && Math.abs(price - line.priceAtSale) > 0.0001;
    return { ...line, value, bad, changed, effective: bad || typed === undefined ? line.priceAtSale : price };
  }) : [];
  const newTotal = lines.reduce((sum, line) => sum + line.quantity * line.effective, 0);
  const dirty = lines.some((line) => line.changed);
  const invalid = lines.some((line) => line.bad);

  const save = async () => {
    setSaving(true);
    setMessage('');
    try {
      let updated = order;
      for (const line of lines.filter((l) => l.changed)) {
        updated = await api.setLinePrice(order.orderNumber, line.productID, line.effective);
      }
      orders.setData(list.map((o) => (o.orderNumber === updated.orderNumber ? updated : o)));
      setEdits({});
      setFailed(false);
      setMessage(`Saved. The order total is now ${money(updated.total)}.`);
    } catch (problem) {
      setFailed(true);
      setMessage(problem.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="container page">
      <div className="stack">
        <h1 className="title">My orders</h1>
        <p className="muted" style={{ fontSize: 15 }}>Orders assigned to you. You can change prices on these orders only.</p>
      </div>
      {orders.error && <p className="notice">{orders.error.message}</p>}
      {orders.data && list.length === 0 && <p className="muted">No orders are assigned to you yet.</p>}

      {order && (
        <div className="split">
          <section className="wide table-scroll" style={{ background: 'var(--panel)', border: '1px solid var(--line)' }} aria-label="Orders">
            <table className="data padded" style={{ minWidth: 620 }}>
              <thead>
                <tr><th>Order</th><th>Date</th><th>Customer</th><th>Kind</th><th className="r">Total</th></tr>
              </thead>
              <tbody>
                {list.map((o) => (
                  <tr key={o.orderNumber} className={o.orderNumber === order.orderNumber ? 'selected' : undefined}>
                    <td><button type="button" className="pick" aria-pressed={o.orderNumber === order.orderNumber} onClick={() => choose(o.orderNumber)}>{o.orderNumber}</button></td>
                    <td className="muted">{shortDate(o.date)}</td>
                    <td>{o.customer.name}</td>
                    <td className="muted">{o.customer.kind === 'business' ? 'Business' : 'Home'}</td>
                    <td className="r num">{money(o.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <aside className="panel accent side" style={{ flex: '1 1 400px', gap: 18 }} aria-label="Selected order">
            <div className="stack" style={{ gap: 6 }}>
              <span className="overline">Order {order.orderNumber}</span>
              <h2 className="panel-title" style={{ fontSize: 26, textTransform: 'none', letterSpacing: 0 }}>{order.customer.name}</h2>
              <span className="small muted">{order.customer.kind === 'business' ? 'Business' : 'Home'} customer, {order.customer.city}, {order.customer.state}, {shortDate(order.date)}</span>
            </div>
            <div className="table-scroll">
              <table className="data">
                <thead>
                  <tr><th>Product</th><th className="r">Qty</th><th>Price</th><th className="r">Line</th></tr>
                </thead>
                <tbody>
                  {lines.map((line) => (
                    <tr key={line.productID}>
                      <td>{line.name}</td>
                      <td className="r num muted">{line.quantity}</td>
                      <td style={{ width: 150 }}>
                        <label className="sr-only" htmlFor={`price-${line.productID}`}>Price for {line.name}</label>
                        <div className={`money-input ${line.bad ? 'bad' : ''}`}>
                          <span aria-hidden="true">$</span>
                          <input id={`price-${line.productID}`} className="input" type="number" min="0" step="0.01" inputMode="decimal" value={line.value} onChange={(e) => { setEdits({ ...edits, [line.productID]: e.target.value }); setMessage(''); }} />
                        </div>
                        {line.bad && <div style={{ fontSize: 12, color: 'var(--amber)', marginTop: 4 }}>Enter 0 or more</div>}
                        {!line.bad && Math.abs(line.effective - line.listPrice) > 0.0001 && <div className="dim" style={{ fontSize: 12, marginTop: 4 }}>List {money(line.listPrice)}</div>}
                      </td>
                      <td className="r num">{money(line.quantity * line.effective)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="total-row">
              <span>Order total</span>
              <span className="stack" style={{ gap: 2, alignItems: 'flex-end' }}>
                <span className="amount">{money(newTotal)}</span>
                {dirty && <span className="dim" style={{ fontSize: 12 }}>Currently {money(order.total)}</span>}
              </span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <button type="button" className="btn primary" style={{ flex: '1 1 160px', minHeight: 48 }} disabled={!dirty || invalid || saving} onClick={save}>Save prices</button>
              <button type="button" className="btn" style={{ minHeight: 48 }} disabled={!Object.keys(edits).length || saving} onClick={() => { setEdits({}); setMessage(''); }}>Reset</button>
            </div>
            <span className={`status ${failed && message ? 'bad' : ''}`} role="status">{message}</span>
          </aside>
        </div>
      )}
    </main>
  );
}
