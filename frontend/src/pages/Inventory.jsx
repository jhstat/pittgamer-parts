// Administrator: stock counts, adding stock, and adding a product.
import { useState } from 'react';
import { api } from '../api.js';
import { useLoad } from '../useLoad.js';
import { money } from '../format.js';

const FILTERS = [['all', 'All'], ['low', 'Low stock'], ['out', 'Out of stock']];
const EMPTY = { name: '', productType: 'CPU', price: '', cost: '', inventoryAmount: '' };

export default function Inventory() {
  const products = useLoad(() => api.adminProducts(), []);
  const types = useLoad(() => api.productTypes(), []);
  const [filter, setFilter] = useState('all');
  const [adding, setAdding] = useState({}); // productID -> text typed into "add stock"
  const [form, setForm] = useState(EMPTY);
  const [problems, setProblems] = useState({});
  const [message, setMessage] = useState('');
  const [bad, setBad] = useState(false);

  const list = products.data || [];
  const shown = list.filter((p) => (filter === 'all' ? true : filter === 'low' ? p.inventoryAmount > 0 && p.inventoryAmount <= 5 : p.inventoryAmount === 0));
  const say = (text, isBad = false) => { setMessage(text); setBad(isBad); };

  const addStock = async (product) => {
    const amount = Number(adding[product.productID]);
    if (!Number.isInteger(amount) || amount < 1) {
      say(`Enter a whole number above 0 for ${product.name}.`, true);
      return;
    }
    try {
      const updated = await api.addStock(product.productID, amount);
      products.setData(list.map((p) => (p.productID === updated.productID ? updated : p)));
      setAdding({ ...adding, [product.productID]: '' });
      say(`Added ${amount} to ${product.name}.`);
    } catch (problem) {
      say(problem.message, true);
    }
  };

  const addProduct = async (event) => {
    event.preventDefault();
    setProblems({});
    try {
      const created = await api.addProduct({ ...form, price: form.price, cost: form.cost, inventoryAmount: form.inventoryAmount });
      products.setData([...list, created].sort((a, b) => a.name.localeCompare(b.name)));
      setForm({ ...EMPTY, productType: form.productType });
      setFilter('all');
      say(`Added ${created.name}.`);
    } catch (problem) {
      setProblems(problem.details && !Array.isArray(problem.details) ? problem.details : {});
      say(problem.message, true);
    }
  };
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value });

  return (
    <main className="container page" style={{ gap: 20 }}>
      <h1 className="title">Inventory</h1>
      <div className="between">
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px 16px' }}>
          <span className="label">Show</span>
          <div className="chips" role="group" aria-label="Filter by stock level">
            {FILTERS.map(([value, label]) => (
              <button key={value} type="button" className={`chip ${filter === value ? 'on' : ''}`} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>
            ))}
          </div>
        </div>
        <span className={`status ${bad ? 'bad' : ''}`} role="status">{message}</span>
      </div>
      {products.error && <p className="notice">{products.error.message}</p>}

      <div className="split">
        <section className="wide table-scroll" style={{ flexBasis: 600, background: 'var(--panel)', border: '1px solid var(--line)' }} aria-label="Products">
          <table className="data padded" style={{ minWidth: 760 }}>
            <thead>
              <tr><th>Product</th><th>Type</th><th className="r">Price</th><th className="r">Cost</th><th className="r">In stock</th><th>Add stock</th></tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.productID}>
                  <td className="name">{p.name}</td>
                  <td className="muted">{p.productType}</td>
                  <td className="r num">{money(p.price)}</td>
                  <td className="r num muted">{money(p.cost)}</td>
                  <td className="r">
                    {p.inventoryAmount === 0 && <span className="dim" style={{ fontSize: 12, marginRight: 8 }}>Out</span>}
                    {p.inventoryAmount > 0 && p.inventoryAmount <= 5 && <span style={{ fontSize: 12, marginRight: 8, color: 'var(--amber)' }}>Low</span>}
                    <span className="num" style={{ fontWeight: 500 }}>{p.inventoryAmount}</span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <label className="sr-only" htmlFor={`add-${p.productID}`}>Units to add to {p.name}</label>
                      <input id={`add-${p.productID}`} className="input num" style={{ width: 76 }} type="number" min="1" step="1" inputMode="numeric" placeholder="0" value={adding[p.productID] || ''} onChange={(e) => setAdding({ ...adding, [p.productID]: e.target.value })} />
                      <button type="button" className="btn outline" onClick={() => addStock(p)}>Add</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {products.data && shown.length === 0 && <p className="muted" style={{ padding: 16 }}>No products match this filter.</p>}
        </section>

        <form className="panel accent side" style={{ flex: '1 1 300px' }} onSubmit={addProduct} aria-label="New product">
          <h2 className="panel-title" style={{ fontSize: 24 }}>New product</h2>
          <label className="field">
            <span className="label">Name</span>
            <input className="input" type="text" value={form.name} onChange={set('name')} />
            {problems.name && <span className="error">{problems.name}</span>}
          </label>
          <label className="field">
            <span className="label">Type</span>
            <select className="input" value={form.productType} onChange={set('productType')}>
              {(types.data || []).map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
            {problems.productType && <span className="error">{problems.productType}</span>}
          </label>
          <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(110px, 100%), 1fr))', gap: '16px 12px' }}>
            <label className="field">
              <span className="label">Price, USD</span>
              <input className="input num" type="number" min="0" step="0.01" inputMode="decimal" value={form.price} onChange={set('price')} />
              {problems.price && <span className="error">{problems.price}</span>}
            </label>
            <label className="field">
              <span className="label">Cost, USD</span>
              <input className="input num" type="number" min="0" step="0.01" inputMode="decimal" value={form.cost} onChange={set('cost')} />
              {problems.cost && <span className="error">{problems.cost}</span>}
            </label>
            <label className="field">
              <span className="label">Starting stock</span>
              <input className="input num" type="number" min="0" step="1" inputMode="numeric" value={form.inventoryAmount} onChange={set('inventoryAmount')} />
              {problems.inventoryAmount && <span className="error">{problems.inventoryAmount}</span>}
            </label>
          </div>
          <button type="submit" className="btn primary" style={{ minHeight: 48 }}>Add product</button>
        </form>
      </div>
    </main>
  );
}
