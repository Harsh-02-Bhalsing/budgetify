import React, { useEffect, useState } from 'react';
import { api, setToken } from './api.js';
import Auth from './Auth.jsx';
import Expenses from './Expenses.jsx';
import Friends from './Friends.jsx';

export default function App() {
  const [user, setUser] = useState(undefined); // undefined = loading, null = signed out
  const [tab, setTab] = useState('expenses');

  useEffect(() => {
    api.get('/api/auth/me').then(setUser).catch(() => setUser(null));
  }, []);

  if (user === undefined) return <div className="splash">Loading…</div>;
  if (!user) return <Auth onAuth={setUser} />;

  const logout = () => { setToken(null); setUser(null); };

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">Ledgerly</div>
        <nav>
          <button className={tab === 'expenses' ? 'active' : ''} onClick={() => setTab('expenses')}>Daily expenses</button>
          <button className={tab === 'friends' ? 'active' : ''} onClick={() => setTab('friends')}>Friends &amp; dues</button>
        </nav>
        <div className="me">
          <div className="me-name">{user.name}</div>
          <div className="me-mail">{user.email}</div>
          <button className="link" onClick={logout}>Sign out</button>
        </div>
      </aside>
      <main className="main">{tab === 'expenses' ? <Expenses /> : <Friends />}</main>
    </div>
  );
}
