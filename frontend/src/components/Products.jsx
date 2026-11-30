// Product cards: the large one for the catalog grid, the small one for scrolling rows.
import { Link } from 'react-router-dom';
import { useCart } from '../state.jsx';
import { money, stockInfo, typeCode } from '../format.js';

const PlusIcon = () => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M8 2v12M2 8h12" />
  </svg>
);

export function ProductCard({ product }) {
  const cart = useCart();
  const stock = stockInfo(product.inventoryAmount);
  const out = product.inventoryAmount <= 0;
  return (
    <article className="card">
      <div className="thumb hatch" aria-hidden="true">{typeCode(product.productType)}</div>
      <div className="body">
        <span className="label">{product.productType}</span>
        <h3><Link to={`/product/${product.productID}`}>{product.name}</Link></h3>
        <div className="price-row">
          <span className="price">{money(product.price)}</span>
          <span className={`stock ${stock.tone}`}>{stock.label}</span>
        </div>
        <button type="button" className="btn primary" disabled={out} onClick={() => cart.add(product)}>
          {out ? 'Out of stock' : 'Add to cart'}
        </button>
      </div>
    </article>
  );
}

// note: one line under the name (why it is recommended). rank: "01", "02"... for top sellers.
export function SmallCard({ product, note, rank }) {
  const cart = useCart();
  const out = product.inventoryAmount <= 0;
  return (
    <article className="card small">
      <div className="thumb hatch" aria-hidden="true">
        {typeCode(product.productType)}
        {rank && <span className="rank">{rank}</span>}
      </div>
      <div className="body">
        <span className="label">{product.productType}</span>
        <h3><Link to={`/product/${product.productID}`}>{product.name}</Link></h3>
        <span className="note">{note}</span>
        <div className="price-row">
          <span className="price">{money(product.price)}</span>
          <button type="button" className="icon-btn primary" disabled={out} aria-label={out ? `${product.name} is out of stock` : `Add ${product.name} to cart`} onClick={() => cart.add(product)}>
            <PlusIcon />
          </button>
        </div>
      </div>
    </article>
  );
}

// A titled, horizontally scrolling row of small cards. note(product, index) gives each card its line.
// With no products the row disappears, unless "empty" gives a sentence to show instead.
export function ProductRow({ title, caption, products, note, ranked = false, action, empty }) {
  const none = !products || !products.length;
  if (none && !empty) return null;
  if (none) {
    return (
      <section className="stack" style={{ gap: 16, minWidth: 0 }} aria-label={title}>
        <div className="between">
          <h2 className="section-title">{title}</h2>
          {action}
        </div>
        <p className="muted">{products ? empty : 'Loading.'}</p>
      </section>
    );
  }
  return (
    <section className="stack" style={{ gap: 16, minWidth: 0 }} aria-label={title}>
      <div className="between">
        <div className="stack" style={{ gap: 4 }}>
          <h2 className="section-title">{title}</h2>
          {caption && <span className="small muted">{caption}</span>}
        </div>
        {action}
      </div>
      <ul className="row-scroll">
        {products.map((product, index) => (
          <li key={product.productID} style={{ display: 'flex' }}>
            <SmallCard product={product} note={note ? note(product, index) : ''} rank={ranked ? String(index + 1).padStart(2, '0') : null} />
          </li>
        ))}
      </ul>
    </section>
  );
}
