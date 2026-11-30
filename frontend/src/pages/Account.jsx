// Sign in and register. All three kinds of user sign in here; only customers register.
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { homeFor, useAuth } from '../state.jsx';

const EMPTY = {
  username: '', password: '', name: '', kind: 'home', street: '', city: '', state: '', zipcode: '',
  maritalStatus: 'single', gender: 'F', age: '', income: '', businessCategory: 'Game developer', companyGrossIncome: '',
};
const CATEGORIES = ['Game developer', 'Animation studio', 'Engineering', 'Data services', 'Robotics', 'Other'];

// One labelled input with its error message underneath.
function Field({ label, error, children }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      {children}
      {error && <span className="error">{error}</span>}
    </label>
  );
}

export default function Account() {
  const { user, login, register, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [signIn, setSignIn] = useState({ username: '', password: '' });
  const [signInError, setSignInError] = useState('');
  const [form, setForm] = useState(EMPTY);
  const [problems, setProblems] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  // Customers go back to where they came from (the cart, for example); staff go to their own pages.
  const leave = (who) => navigate(who.userType === 'customer' ? location.state?.next || '/' : homeFor(who), { replace: true });
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value });

  const submitSignIn = async (event) => {
    event.preventDefault();
    setSignInError('');
    setBusy(true);
    try {
      leave(await login(signIn.username.trim(), signIn.password));
    } catch (problem) {
      setSignInError(problem.message);
    } finally {
      setBusy(false);
    }
  };

  const submitRegister = async (event) => {
    event.preventDefault();
    setProblems({});
    setFormError('');
    setBusy(true);
    try {
      leave(await register({
        username: form.username.trim(), password: form.password, name: form.name, kind: form.kind,
        street: form.street, city: form.city, state: form.state, zipcode: form.zipcode,
        home: form.kind === 'home' ? { maritalStatus: form.maritalStatus, gender: form.gender, age: form.age, income: form.income } : undefined,
        business: form.kind === 'business' ? { businessCategory: form.businessCategory, companyGrossIncome: form.companyGrossIncome } : undefined,
      }));
    } catch (problem) {
      setProblems(problem.details && !Array.isArray(problem.details) ? problem.details : {});
      setFormError(problem.message);
    } finally {
      setBusy(false);
    }
  };

  if (user) {
    return (
      <main className="container narrow page">
        <h1 className="title">Your account</h1>
        <section className="panel" style={{ alignItems: 'flex-start' }}>
          <span className="overline">{user.userType}</span>
          <h2 className="panel-title">{user.name}</h2>
          <p className="muted">Signed in as {user.username}.</p>
          {user.userType === 'customer' && <p className="muted">{user.kind === 'business' ? 'Business' : 'Home'} customer. {user.street}, {user.city}, {user.state} {user.zipcode}</p>}
          <button type="button" className="btn" onClick={logout}>Sign out</button>
        </section>
      </main>
    );
  }

  return (
    <main className="container page" style={{ maxWidth: 1080 }}>
      <h1 className="title">Your account</h1>
      <div className="split">
        <form className="panel" style={{ flex: '1 1 300px', gap: 18 }} onSubmit={submitSignIn} aria-label="Sign in">
          <h2 className="panel-title">Sign in</h2>
          <Field label="Username">
            <input className="input" type="text" autoComplete="username" value={signIn.username} onChange={(e) => setSignIn({ ...signIn, username: e.target.value })} />
          </Field>
          <Field label="Password">
            <input className="input" type="password" autoComplete="current-password" value={signIn.password} onChange={(e) => setSignIn({ ...signIn, password: e.target.value })} />
          </Field>
          <button type="submit" className="btn outline" disabled={busy}>Sign in</button>
          <span className="status bad" role="alert">{signInError}</span>
          <span className="dim" style={{ fontSize: 12, lineHeight: 1.5 }}>Customers, salespersons and administrators all sign in here.</span>
        </form>

        <form className="panel accent" style={{ flex: '2 1 480px', gap: 18 }} onSubmit={submitRegister} aria-label="Create account">
          <h2 className="panel-title">Create account</h2>
          <div className="form-grid">
            <Field label="Username" error={problems.username}>
              <input className="input" type="text" autoComplete="username" value={form.username} onChange={set('username')} />
            </Field>
            <Field label="Password" error={problems.password}>
              <input className="input" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} />
            </Field>
          </div>
          <Field label={form.kind === 'business' ? 'Business name' : 'Full name'} error={problems.name}>
            <input className="input" type="text" value={form.name} onChange={set('name')} />
          </Field>

          <div className="stack">
            <span className="label">Account kind</span>
            <div className="chips" role="group" aria-label="Account kind">
              {[['home', 'Home'], ['business', 'Business']].map(([value, label]) => (
                <button key={value} type="button" className={`chip ${form.kind === value ? 'on' : ''}`} style={{ flex: '1 1 140px' }} aria-pressed={form.kind === value} onClick={() => setForm({ ...form, kind: value })}>{label}</button>
              ))}
            </div>
            <span className="dim" style={{ fontSize: 12 }}>You choose home or business once, here.</span>
          </div>

          {form.kind === 'home' ? (
            <div className="form-grid">
              <Field label="Marital status" error={problems.maritalStatus}>
                <select className="input" value={form.maritalStatus} onChange={set('maritalStatus')}>
                  <option value="single">Single</option>
                  <option value="married">Married</option>
                  <option value="other">Other</option>
                </select>
              </Field>
              <Field label="Gender" error={problems.gender}>
                <select className="input" value={form.gender} onChange={set('gender')}>
                  <option value="F">Female</option>
                  <option value="M">Male</option>
                  <option value="X">Non-binary</option>
                  <option value="U">Prefer not to say</option>
                </select>
              </Field>
              <Field label="Age" error={problems.age}>
                <input className="input num" type="number" min="0" inputMode="numeric" value={form.age} onChange={set('age')} />
              </Field>
              <Field label="Yearly income, USD" error={problems.income}>
                <input className="input num" type="number" min="0" inputMode="numeric" value={form.income} onChange={set('income')} />
              </Field>
            </div>
          ) : (
            <div className="form-grid">
              <Field label="Business category" error={problems.businessCategory}>
                <select className="input" value={form.businessCategory} onChange={set('businessCategory')}>
                  {CATEGORIES.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </Field>
              <Field label="Gross annual income, USD" error={problems.companyGrossIncome}>
                <input className="input num" type="number" min="0" inputMode="numeric" value={form.companyGrossIncome} onChange={set('companyGrossIncome')} />
              </Field>
            </div>
          )}

          <Field label="Street" error={problems.street}>
            <input className="input" type="text" autoComplete="address-line1" value={form.street} onChange={set('street')} />
          </Field>
          <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(140px, 100%), 1fr))' }}>
            <Field label="City" error={problems.city}>
              <input className="input" type="text" autoComplete="address-level2" value={form.city} onChange={set('city')} />
            </Field>
            <Field label="State" error={problems.state}>
              <input className="input num" type="text" maxLength={2} placeholder="PA" autoComplete="address-level1" style={{ textTransform: 'uppercase' }} value={form.state} onChange={set('state')} />
            </Field>
            <Field label="Zip code" error={problems.zipcode}>
              <input className="input num" type="text" maxLength={5} inputMode="numeric" placeholder="15213" autoComplete="postal-code" value={form.zipcode} onChange={set('zipcode')} />
            </Field>
          </div>

          <button type="submit" className="btn primary big" disabled={busy}>Create account</button>
          <span className="status bad" role="alert">{formError}</span>
        </form>
      </div>
    </main>
  );
}
