// Administrator: the sales reports. One period filter scopes everything on the page.
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useLoad } from '../useLoad.js';
import { compactMoney, whole, wholeMoney } from '../format.js';

const PERIODS = [['30', 'Last 30 days'], ['90', 'Last 90 days'], ['year', 'This year'], ['all', 'All time']];

// A ranked list of horizontal bars: one color, value at the end of each row.
function Bars({ rows, total }) {
  const max = Math.max(1, ...rows.map((row) => row.sales));
  return (
    <div role="list">
      {rows.map((row) => (
        <div className="bar-row" role="listitem" key={row.name} title={`${Math.round((row.sales / (total || 1)) * 100)}% of sales, ${whole(row.units)} units`}>
          <span className="bar-name">{row.name}</span>
          <span className="bar-track"><span className="bar" style={{ width: `${Math.max(1, Math.round((row.sales / max) * 100))}%` }} /></span>
          <span className="bar-value num">{wholeMoney(row.sales)}</span>
        </div>
      ))}
    </div>
  );
}

export default function Reports() {
  const [period, setPeriod] = useState('year');
  const [productID, setProductID] = useState('');
  const report = useLoad(() => api.reports(period), [period]);
  const products = useLoad(() => api.adminProducts(), []);
  const buyers = useLoad(() => (productID ? api.businessBuyers(productID, period) : Promise.resolve([])), [productID, period]);

  // Start the business-buyers table on the best-selling product.
  useEffect(() => {
    if (!productID && report.data && report.data.byProduct.length) setProductID(String(report.data.byProduct[0].productID));
  }, [report.data, productID]);

  const data = report.data;
  const margin = data && data.totals.sales > 0 ? Math.round((data.totals.profit / data.totals.sales) * 100) : 0;

  return (
    <main className="container page">
      <h1 className="title">Sales reports</h1>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px 16px' }}>
        <span className="label">Period</span>
        <div className="chips" role="group" aria-label="Report period">
          {PERIODS.map(([value, label]) => (
            <button key={value} type="button" className={`chip ${period === value ? 'on' : ''}`} aria-pressed={period === value} onClick={() => setPeriod(value)}>{label}</button>
          ))}
        </div>
      </div>
      {report.error && <p className="notice">{report.error.message}</p>}

      {data && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24, opacity: report.loading ? 0.6 : 1 }}>
          <div className="tiles">
            <div className="tile lead">
              <span className="muted">Sales</span>
              <span className="value">{compactMoney(data.totals.sales)}</span>
              <span className="small dim">{whole(data.totals.units)} units in {whole(data.totals.orders)} orders</span>
            </div>
            <div className="tile">
              <span className="muted">Profit</span>
              <span className="value">{compactMoney(data.totals.profit)}</span>
              <span className="small dim">Margin {margin}%</span>
            </div>
          </div>

          <div className="report-grid">
            <section className="panel" aria-label="Sales by product type">
              <h2 className="panel-title">Sales by product type</h2>
              <Bars rows={data.byType.map((row) => ({ name: row.productType, sales: row.sales, units: row.units }))} total={data.totals.sales} />
            </section>
            <section className="panel" aria-label="Sales by region">
              <h2 className="panel-title">Sales by region</h2>
              <Bars rows={data.byRegion.map((row) => ({ name: row.regionName, sales: row.sales, units: row.units }))} total={data.totals.sales} />
            </section>
          </div>

          <div className="split">
            <section className="panel wide" aria-label="Sales and profit by product">
              <h2 className="panel-title">Sales and profit by product</h2>
              <div className="table-scroll">
                <table className="data" style={{ minWidth: 540 }}>
                  <thead>
                    <tr><th>Product</th><th>Type</th><th className="r">Units</th><th className="r">Sales</th><th className="r">Profit</th></tr>
                  </thead>
                  <tbody>
                    {data.byProduct.map((row) => (
                      <tr key={row.productID}>
                        <td>{row.name}</td>
                        <td className="muted">{row.productType}</td>
                        <td className="r num muted">{whole(row.units)}</td>
                        <td className="r num">{wholeMoney(row.sales)}</td>
                        <td className="r num">{wholeMoney(row.profit)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="panel side" style={{ flexBasis: 360 }} aria-label="Top business buyers">
              <h2 className="panel-title">Top business buyers</h2>
              <label className="field">
                <span className="label">Product</span>
                <select className="input" value={productID} onChange={(e) => setProductID(e.target.value)}>
                  {(products.data || []).map((p) => <option key={p.productID} value={p.productID}>{p.name}</option>)}
                </select>
              </label>
              <div className="table-scroll">
                <table className="data">
                  <thead>
                    <tr><th>Business</th><th>Category</th><th className="r">Units</th></tr>
                  </thead>
                  <tbody>
                    {(buyers.data || []).map((row) => (
                      <tr key={row.customerID}>
                        <td>{row.name}</td>
                        <td className="muted">{row.businessCategory}</td>
                        <td className="r num">{whole(row.units)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {buyers.data && buyers.data.length === 0 && <p className="muted">No business bought this product in the period.</p>}
            </section>
          </div>
        </div>
      )}
    </main>
  );
}
