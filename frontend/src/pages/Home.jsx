// Home feed: top sellers for everyone, plus two personal rows for a signed-in customer.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../state.jsx';
import { useLoad } from '../useLoad.js';
import { ProductRow } from '../components/Products.jsx';

const TOP_TYPES = [['', 'All'], ['CPU', 'CPU'], ['Graphics card', 'Graphics card'], ['Memory', 'Memory'], ['Storage', 'Storage']];

export default function Home() {
  const { user } = useAuth();
  const [type, setType] = useState('');
  const top = useLoad(() => api.topSellers(type), [type]);
  const forYou = useLoad(() => (user ? api.forYou() : Promise.resolve([])), [user?.userID]);
  const discover = useLoad(() => (user ? api.discover() : Promise.resolve([])), [user?.userID]);

  const typeChips = (
    <div className="chips" role="group" aria-label="Top sellers by type">
      {TOP_TYPES.map(([value, label]) => (
        <button key={label} type="button" className={`chip ${type === value ? 'on' : ''}`} aria-pressed={type === value} onClick={() => setType(value)}>{label}</button>
      ))}
    </div>
  );

  return (
    <>
      <section className="hero hatch">
        <div className="container">
          <div className="stack" style={{ gap: 12, flex: '1 1 420px', minWidth: 0 }}>
            <span className="overline">{user ? `Welcome back, ${user.name.split(' ')[0]}` : 'PC components'}</span>
            <h1>{user ? 'Your feed' : 'Parts for your next build'}</h1>
            <p className="muted" style={{ maxWidth: '56ch', fontSize: 16, lineHeight: 1.5 }}>
              {user
                ? 'Top sellers across the store, picks based on your orders, and parts outside your usual lane.'
                : 'Nine categories, live stock counts, one checkout.'}
            </p>
          </div>
          <Link to="/planner" className="btn outline">Plan a build</Link>
        </div>
      </section>

      <main className="container page roomy">
        <ProductRow
          title="Top sellers"
          caption="By units sold in the last 30 days"
          products={top.data}
          ranked
          note={(product) => `${product.unitsSold} sold`}
          action={typeChips}
          empty="Nothing of this type sold in the last 30 days."
        />
        {user ? (
          <>
            <ProductRow title="For you" caption="Based on your orders" products={forYou.data} note={(product) => product.reason} />
            <ProductRow title="Discover" caption="Parts outside what you usually buy" products={discover.data} note={(product) => product.reason} />
          </>
        ) : (
          <section className="panel" style={{ alignItems: 'flex-start' }}>
            <h2 className="panel-title">Picks for you</h2>
            <p className="muted">Sign in to see parts chosen from your own orders.</p>
            <Link to="/account" className="btn outline">Sign in</Link>
          </section>
        )}
      </main>
    </>
  );
}
