// Product page: price, stock, add to cart, and three recommendation rows.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useCart } from '../state.jsx';
import { useLoad } from '../useLoad.js';
import { ProductRow, SmallCard } from '../components/Products.jsx';
import { money, stockInfo, typeCode } from '../format.js';

export default function Product() {
  const { productID } = useParams();
  const product = useLoad(() => api.product(productID), [productID]);
  const recs = useLoad(() => api.recommendations(productID), [productID]);
  const cart = useCart();
  const [quantity, setQuantity] = useState(1);
  const [message, setMessage] = useState('');

  useEffect(() => {
    setQuantity(1);
    setMessage('');
  }, [productID]);

  if (product.error) return <main className="container page"><p className="notice">{product.error.message}</p></main>;
  if (!product.data) return <main className="container page" />;

  const item = product.data;
  const stock = stockInfo(item.inventoryAmount);
  const out = item.inventoryAmount <= 0;
  const addToCart = () => {
    cart.add(item, quantity);
    setMessage(`${quantity} x ${item.name} added to your cart.`);
  };
  const priceGap = (other) => {
    if (other.priceDiff === 0) return 'Same price';
    return other.priceDiff > 0 ? `${money(other.priceDiff)} more` : `${money(-other.priceDiff)} less`;
  };
  const next = recs.data ? recs.data.boughtNext : [];

  return (
    <main className="container page roomy" style={{ paddingTop: 20 }}>
      <div className="stack" style={{ gap: 20 }}>
        <nav className="crumbs" aria-label="Breadcrumb">
          <Link to="/catalog">Catalog</Link>
          <span aria-hidden="true">/</span>
          <Link to={`/catalog?type=${encodeURIComponent(item.productType)}`}>{item.productType}</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page" style={{ color: 'var(--text)' }}>{item.name}</span>
        </nav>

        <div className="product-top">
          <div className="picture hatch" aria-hidden="true">{typeCode(item.productType)}</div>
          <div className="info">
            <span className="overline">{item.productType}</span>
            <h1>{item.name}</h1>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '6px 20px' }}>
              <span className="big-price">{money(item.price)}</span>
              <span className={`stock ${stock.tone}`} style={{ fontSize: 14 }}>{stock.label}</span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
              <div className="stepper" role="group" aria-label="Quantity">
                <button type="button" aria-label="Decrease quantity" disabled={out || quantity <= 1} onClick={() => setQuantity(quantity - 1)}>&minus;</button>
                <span>{out ? 0 : quantity}</span>
                <button type="button" aria-label="Increase quantity" disabled={out || quantity >= item.inventoryAmount} onClick={() => setQuantity(quantity + 1)}>+</button>
              </div>
              <button type="button" className="btn primary big" style={{ flex: '1 1 200px' }} disabled={out} onClick={addToCart}>
                {out ? 'Out of stock' : 'Add to cart'}
              </button>
            </div>
            <span className="status" role="status">{message}</span>
          </div>
        </div>
      </div>

      {next.length > 0 && (
        <section className="stack" style={{ gap: 16, minWidth: 0 }} aria-label="Next for this build">
          <div className="stack" style={{ gap: 4 }}>
            <h2 className="section-title">Next for this build</h2>
            <span className="small muted">What buyers of this part ordered afterwards, most common first</span>
          </div>
          <ol className="row-scroll sequence">
            {next.map((other, index) => (
              <li className="step" key={other.productID}>
                <div className="rail" aria-hidden="true">
                  <span className="node">{index + 1}</span>
                  <span className="line" />
                </div>
                <SmallCard product={other} note={`${other.buyers} ${other.buyers === 1 ? 'buyer' : 'buyers'} added this later`} />
              </li>
            ))}
          </ol>
        </section>
      )}

      <ProductRow
        title="Bought together"
        caption="In the same orders as this part"
        products={recs.data ? recs.data.boughtTogether : null}
        note={(other) => `In ${Math.round(other.share * 100)}% of orders with this part`}
      />
      <ProductRow
        title="Similar parts"
        caption={`Other ${item.productType.toLowerCase()} products near this price`}
        products={recs.data ? recs.data.similar : null}
        note={priceGap}
      />
    </main>
  );
}
