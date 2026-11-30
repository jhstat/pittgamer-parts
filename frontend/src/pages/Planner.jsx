// Build planner: a budget and a use go in, one in-stock part per type comes back.
// This version works from price and type only, so it does not check that parts fit together.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useCart } from '../state.jsx';
import { money, wholeMoney } from '../format.js';

const USES = [['gaming', 'Gaming'], ['streaming', 'Streaming'], ['editing', 'Video editing'], ['office', 'Coding and office']];
const QUICK = [800, 1200, 1800, 2500];

export default function Planner() {
  const cart = useCart();
  const [budget, setBudget] = useState('1800');
  const [use, setUse] = useState('gaming');
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const makePlan = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setBusy(true);
    try {
      setPlan(await api.planBuild(Number(budget), use));
    } catch (problem) {
      setPlan(null);
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  };
  const addAll = () => {
    plan.parts.forEach((part) => cart.add(part.product));
    setMessage(`${plan.parts.length} parts added to your cart.`);
  };

  const useLabel = plan ? USES.find(([value]) => value === plan.use)?.[1] : '';
  const share = plan ? Math.min(100, Math.round((plan.total / plan.budget) * 100)) : 0;

  return (
    <main className="container page">
      <div className="stack" style={{ gap: 10 }}>
        <h1 className="title">Build planner</h1>
        <p className="muted" style={{ maxWidth: '64ch', fontSize: 15, lineHeight: 1.5 }}>Give a budget and what the PC is for. The planner picks one in-stock part of each type and stays inside the budget.</p>
      </div>

      <div className="split">
        <form className="panel side" style={{ flex: '1 1 360px', gap: 22 }} onSubmit={makePlan} aria-label="Your needs">
          <div className="stack">
            <label className="label" htmlFor="budget">Budget</label>
            <div className="money-input">
              <span aria-hidden="true">$</span>
              <input id="budget" className="input" style={{ height: 48, fontSize: 16 }} type="number" min="0" step="50" inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value)} />
            </div>
            <div className="chips" role="group" aria-label="Quick budgets">
              {QUICK.map((amount) => (
                <button key={amount} type="button" className="chip plain num" onClick={() => setBudget(String(amount))}>{wholeMoney(amount)}</button>
              ))}
            </div>
          </div>
          <div className="stack">
            <span className="label">What is it for</span>
            <div className="chips" role="group" aria-label="What is it for">
              {USES.map(([value, label]) => (
                <button key={value} type="button" className={`chip plain ${use === value ? 'on' : ''}`} aria-pressed={use === value} onClick={() => setUse(value)}>{label}</button>
              ))}
            </div>
          </div>
          <button type="submit" className="btn primary big" disabled={busy}>Plan my build</button>
          <span className="status bad" role="alert">{error}</span>
        </form>

        <section className="panel accent wide" style={{ gap: 20 }} aria-label="Suggested build">
          <h2 className="panel-title" style={{ fontSize: 26 }}>Suggested build</h2>
          {!plan && <p className="muted">Set a budget and a use, then press Plan my build.</p>}
          {plan && (
            <>
              <span className="small muted">{useLabel}, {wholeMoney(plan.budget)} budget</span>
              <div className="stack">
                <div className="between" style={{ alignItems: 'baseline' }}>
                  <span className="num" style={{ fontWeight: 500, fontSize: 22 }}>{money(plan.total)} of {wholeMoney(plan.budget)}</span>
                  <span className="small" style={{ color: plan.overBudget ? 'var(--amber)' : 'var(--text-2)' }}>
                    {plan.overBudget ? `Over budget by ${money(plan.total - plan.budget)}` : `Under budget by ${money(plan.budget - plan.total)}`}
                  </span>
                </div>
                <div className="meter" role="img" aria-label={`Build total ${money(plan.total)} against a budget of ${wholeMoney(plan.budget)}`}>
                  <div style={{ width: `${share}%` }} />
                </div>
              </div>
              {plan.overBudget && <p className="notice" role="status">The lowest-priced full build is {money(plan.total)}. Raise the budget to fit it.</p>}
              <div className="table-scroll">
                <table className="data">
                  <thead>
                    <tr><th>Type</th><th>Part</th><th className="r">Price</th></tr>
                  </thead>
                  <tbody>
                    {plan.parts.map((part) => (
                      <tr key={part.productType}>
                        <td className="muted">{part.productType}</td>
                        <td className="name"><Link to={`/product/${part.product.productID}`}>{part.product.name}</Link></td>
                        <td className="r num">{money(part.product.price)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                <button type="button" className="btn primary" style={{ flex: '1 1 200px', minHeight: 48 }} disabled={plan.overBudget} onClick={addAll}>Add build to cart</button>
              </div>
              <span className="status" role="status">{message}</span>
              <span className="dim" style={{ fontSize: 12, lineHeight: 1.5 }}>The planner goes by price and type only. It does not check that the parts fit each other.</span>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
