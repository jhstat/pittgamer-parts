// The page map: which URL shows which page, and who may open it.
import { Navigate, Route, Routes } from 'react-router-dom';
import Header from './components/Header.jsx';
import { homeFor, useAuth } from './state.jsx';
import Home from './pages/Home.jsx';
import Catalog from './pages/Catalog.jsx';
import Product from './pages/Product.jsx';
import Checkout from './pages/Checkout.jsx';
import Orders from './pages/Orders.jsx';
import Account from './pages/Account.jsx';
import Planner from './pages/Planner.jsx';
import SalesOrders from './pages/SalesOrders.jsx';
import Inventory from './pages/Inventory.jsx';
import Reports from './pages/Reports.jsx';

// Shows a page only to the listed kinds of user; everyone else is sent to sign in or to their own start page.
function Only({ userTypes, children }) {
  const { user, ready } = useAuth();
  if (!ready) return null;
  if (!user) return <Navigate to="/account" replace />;
  if (!userTypes.includes(user.userType)) return <Navigate to={homeFor(user)} replace />;
  return children;
}

// The shop pages are open to visitors and customers. Staff are sent to their own pages.
function Shop({ children }) {
  const { user, ready } = useAuth();
  if (!ready) return null;
  if (user && user.userType !== 'customer') return <Navigate to={homeFor(user)} replace />;
  return children;
}

export default function App() {
  return (
    <div className="app">
      <Header />
      <Routes>
        <Route path="/" element={<Shop><Home /></Shop>} />
        <Route path="/catalog" element={<Shop><Catalog /></Shop>} />
        <Route path="/product/:productID" element={<Shop><Product /></Shop>} />
        <Route path="/planner" element={<Shop><Planner /></Shop>} />
        <Route path="/cart" element={<Shop><Checkout /></Shop>} />
        <Route path="/orders" element={<Only userTypes={['customer']}><Orders /></Only>} />
        <Route path="/account" element={<Account />} />
        <Route path="/staff/orders" element={<Only userTypes={['salesperson']}><SalesOrders /></Only>} />
        <Route path="/admin/inventory" element={<Only userTypes={['administrator']}><Inventory /></Only>} />
        <Route path="/admin/reports" element={<Only userTypes={['administrator']}><Reports /></Only>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <footer className="site-footer">
        <div className="container">
          <span>Pittgamer Parts</span>
          <span>INFSCI 2710 term project</span>
        </div>
      </footer>
    </div>
  );
}
