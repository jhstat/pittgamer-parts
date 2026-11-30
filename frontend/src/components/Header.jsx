// The top bar. Customers and visitors get the shop navigation; staff get their own.
import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { homeFor, useAuth, useCart } from '../state.jsx';

const linkClass = ({ isActive }) => (isActive ? 'active' : undefined);

export default function Header() {
  const { user, logout } = useAuth();
  const { count } = useCart();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const staff = user && user.userType !== 'customer';

  const signOut = async () => {
    await logout();
    navigate('/');
  };
  const submitSearch = (event) => {
    event.preventDefault();
    navigate('/catalog' + (search.trim() ? `?search=${encodeURIComponent(search.trim())}` : ''));
  };

  if (staff) {
    return (
      <header className="site">
        <div className="container">
          <Link to={homeFor(user)} className="logo">
            <span className="mark" aria-hidden="true" />
            <span>PITTGAMER</span>
            <span className="tag">STAFF</span>
          </Link>
          <nav className="nav" aria-label="Staff">
            {user.userType === 'salesperson' && <NavLink to="/staff/orders" className={linkClass}>My orders</NavLink>}
            {user.userType === 'administrator' && <NavLink to="/admin/inventory" className={linkClass}>Inventory</NavLink>}
            {user.userType === 'administrator' && <NavLink to="/admin/reports" className={linkClass}>Reports</NavLink>}
          </nav>
          <div className="site-right">
            <span className="muted">{user.userType === 'salesperson' ? `${user.name}, ${user.store} store` : user.name}</span>
            <button type="button" className="btn" onClick={signOut}>Sign out</button>
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className="site">
      <div className="container">
        <Link to="/" className="logo">
          <span className="mark" aria-hidden="true" />
          <span>PITTGAMER</span>
          <span className="light">PARTS</span>
        </Link>
        <nav className="nav" aria-label="Main">
          <NavLink to="/" end className={linkClass}>Home</NavLink>
          <NavLink to="/catalog" className={linkClass}>Catalog</NavLink>
          <NavLink to="/planner" className={linkClass}>Build planner</NavLink>
          {user && <NavLink to="/orders" className={linkClass}>Orders</NavLink>}
        </nav>
        <form className="search" role="search" onSubmit={submitSearch}>
          <label htmlFor="site-search" className="sr-only">Search parts</label>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#8C8C97" strokeWidth="1.5">
            <circle cx="7" cy="7" r="4.5" />
            <path d="M10.5 10.5 14 14" />
          </svg>
          <input id="site-search" className="input" type="search" placeholder="Search parts" value={search} onChange={(e) => setSearch(e.target.value)} />
        </form>
        <div className="site-right">
          {user ? (
            <>
              <span className="muted">Signed in: {user.username}</span>
              <button type="button" className="btn" onClick={signOut}>Sign out</button>
            </>
          ) : (
            <Link to="/account" className="btn">Sign in</Link>
          )}
          <Link to="/cart" className="btn primary">
            <span>Cart</span>
            <span className="count">{count}</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
