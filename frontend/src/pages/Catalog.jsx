// Catalog: search and browse. The search text and the type filter live in the URL,
// so a filtered view can be reloaded or linked.
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useLoad } from '../useLoad.js';
import { ProductCard } from '../components/Products.jsx';

export default function Catalog() {
  const [params, setParams] = useSearchParams();
  const search = params.get('search') || '';
  const type = params.get('type') || '';
  const types = useLoad(() => api.productTypes(), []);
  const products = useLoad(() => api.products({ search, type }), [search, type]);

  const chooseType = (value) => {
    const next = new URLSearchParams(params);
    if (value) next.set('type', value);
    else next.delete('type');
    setParams(next);
  };
  const count = products.data ? products.data.length : 0;

  return (
    <main className="container page">
      <div className="between">
        <h1 className="title">Catalog</h1>
        {search && (
          <span className="muted">
            Results for "{search}". <Link to={type ? `/catalog?type=${encodeURIComponent(type)}` : '/catalog'} className="link-red">Clear search</Link>
          </span>
        )}
      </div>

      <div className="between">
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px 16px' }}>
          <span className="label">Type</span>
          <div className="chips" role="group" aria-label="Filter by product type">
            <button type="button" className={`chip ${type === '' ? 'on' : ''}`} aria-pressed={type === ''} onClick={() => chooseType('')}>All</button>
            {(types.data || []).map((name) => (
              <button key={name} type="button" className={`chip ${type === name ? 'on' : ''}`} aria-pressed={type === name} onClick={() => chooseType(name)}>{name}</button>
            ))}
          </div>
        </div>
        <span className="num muted" role="status">{products.data ? `${count} ${count === 1 ? 'part' : 'parts'}` : ''}</span>
      </div>

      {products.error && <p className="notice">{products.error.message}</p>}
      <div className="grid-products">
        {(products.data || []).map((product) => <ProductCard key={product.productID} product={product} />)}
      </div>
      {products.data && count === 0 && <p className="muted" style={{ padding: '40px 0', textAlign: 'center' }}>No parts match that search.</p>}
    </main>
  );
}
