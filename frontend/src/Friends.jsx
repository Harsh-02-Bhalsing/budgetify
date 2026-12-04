import React, { useEffect, useMemo, useState } from 'react';
import { api, money, today, prettyDate } from './api.js';

const phrase = (name, b) =>
  b > 0 ? `${name} owes you ${money(b)}` : b < 0 ? `You owe ${name} ${money(-b)}` : `You and ${name} are settled up`;

export default function Friends() {
  const [friends, setFriends] = useState([]);
  const [selected, setSelected] = useState(null);
  const [newName, setNewName] = useState('');
  const [error, setError] = useState('');

  const load = async (keep) => {
    const list = await api.get('/api/friends');
    setFriends(list);
    setSelected((cur) => (keep ?? cur) && list.some((f) => f.id === (keep ?? cur)) ? (keep ?? cur) : list[0]?.id ?? null);
  };
  useEffect(() => { load(); }, []);

  async function addFriend(e) {
    e.preventDefault(); setError('');
    try {
      const f = await api.post('/api/friends', { name: newName });
      setNewName(''); await load(f.id);
    } catch (err) { setError(err.message); }
  }

  const totals = useMemo(() => friends.reduce((a, f) => {
    if (f.balance > 0) a.owedToYou += f.balance; else a.youOwe -= f.balance;
    return a;
  }, { owedToYou: 0, youOwe: 0 }), [friends]);

  const current = friends.find((f) => f.id === selected);

  return (
    <>
      <header className="page-head"><h1>Friends &amp; dues</h1></header>
      <section className="stats">
        <div className="stat"><span>Friends owe you</span><strong className="pos">{money(totals.owedToYou)}</strong></div>
        <div className="stat"><span>You owe friends</span><strong className="neg">{money(totals.youOwe)}</strong></div>
        <div className="stat"><span>Net position</span>
          <strong className={totals.owedToYou - totals.youOwe >= 0 ? 'pos' : 'neg'}>{money(totals.owedToYou - totals.youOwe)}</strong></div>
      </section>

      <div className="split">
        <section className="panel friend-list">
          <form className="inline-form" onSubmit={addFriend}>
            <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Add a friend" aria-label="Friend name" required />
            <button className="primary">Add</button>
          </form>
          {error && <div className="error">{error}</div>}
          {friends.length === 0 && <p className="muted">Add a friend to start tracking money between you.</p>}
          {friends.map((f) => (
            <button key={f.id} className={`friend ${f.id === selected ? 'active' : ''}`} onClick={() => setSelected(f.id)}>
              <span>{f.name}</span>
              <span className={`num ${f.balance > 0 ? 'pos' : f.balance < 0 ? 'neg' : ''}`}>
                {f.balance === 0 ? 'Settled' : money(Math.abs(f.balance))}
              </span>
            </button>
          ))}
        </section>

        <section className="panel">
          {current ? <Ledger key={current.id} friend={current} onChange={() => load(current.id)} />
            : <p className="muted">Select a friend to see the history.</p>}
        </section>
      </div>
    </>
  );
}

function Ledger({ friend, onChange }) {
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState({ type: 'lent', amount: '', note: '', occurred_on: today() });
  const [error, setError] = useState('');
  const [view, setView] = useState('all'); // 'all' | 'since'
  const base = `/api/friends/${friend.id}`;

  // Replay history oldest -> newest; mark entries after which the balance is exactly zero.
  const settledIds = useMemo(() => {
    let cents = 0;
    const ids = new Set();
    [...rows].reverse().forEach((r) => {
      cents += (r.type === 'lent' ? 1 : -1) * Math.round(r.amount * 100);
      if (cents === 0) ids.add(r.id);
    });
    return ids;
  }, [rows]);

  // rows are newest-first, so the first settled row is the most recent settlement.
  const lastIdx = rows.findIndex((r) => settledIds.has(r.id));
  const lastSettled = lastIdx >= 0 ? rows[lastIdx] : null;
  const visible = view === 'since' && lastSettled ? rows.slice(0, lastIdx) : rows;

  const load = () => api.get(`${base}/transactions`).then(setRows);
  useEffect(() => { load(); }, [friend.id]);

  async function add(e) {
    e.preventDefault(); setError('');
    try {
      await api.post(`${base}/transactions`, form);
      setForm({ ...form, amount: '', note: '' });
      await load(); onChange();
    } catch (err) { setError(err.message); }
  }
  const remove = async (id) => { await api.del(`${base}/transactions/${id}`); await load(); onChange(); };
  const removeFriend = async () => {
    if (!confirm(`Remove ${friend.name} and all their transactions?`)) return;
    await api.del(base); onChange();
  };

  return (
    <>
      <div className="ledger-head">
        <div>
          <h2>{friend.name}</h2>
          <p className={`balance ${friend.balance > 0 ? 'pos' : friend.balance < 0 ? 'neg' : ''}`}>{phrase(friend.name, friend.balance)}</p>
          <p className="last-settled">
            {lastSettled ? `Last settled on ${prettyDate(lastSettled.occurred_on)}` : 'Never settled yet'}
          </p>
        </div>
        <button className="link danger" onClick={removeFriend}>Remove friend</button>
      </div>

      <form className="ledger-form" onSubmit={add}>
        <div className="seg" role="radiogroup" aria-label="Transaction type">
          <button type="button" className={form.type === 'lent' ? 'on' : ''} onClick={() => setForm({ ...form, type: 'lent' })}>I lent</button>
          <button type="button" className={form.type === 'borrowed' ? 'on' : ''} onClick={() => setForm({ ...form, type: 'borrowed' })}>I borrowed</button>
        </div>
        <label>Amount<input type="number" step="0.01" min="0" inputMode="decimal" value={form.amount}
          onChange={(e) => setForm({ ...form, amount: e.target.value })} required /></label>
        <label className="grow">Note<input value={form.note} placeholder="Optional"
          onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
        <label>Date of transaction<input type="date" value={form.occurred_on} onChange={(e) => setForm({ ...form, occurred_on: e.target.value })} required /></label>
        <button className="primary">Save</button>
      </form>
      {error && <div className="error">{error}</div>}

      {lastSettled && (
        <div className="seg history-view" role="radiogroup" aria-label="History view">
          <button type="button" className={view === 'all' ? 'on' : ''} onClick={() => setView('all')}>All history</button>
          <button type="button" className={view === 'since' ? 'on' : ''} onClick={() => setView('since')}>Since last settled</button>
        </div>
      )}

      {rows.length === 0 ? <p className="muted">No transactions with {friend.name} yet.</p>
        : visible.length === 0 ? <p className="muted">No transactions since you settled up on {prettyDate(lastSettled.occurred_on)}.</p>
        : visible.map((r) => (
        <React.Fragment key={r.id}>
          {view === 'all' && settledIds.has(r.id) && <SettledMark date={r.occurred_on} />}
          <div className="line">
            <span className="date">{prettyDate(r.occurred_on)}</span>
            <span className="grow">{r.type === 'lent' ? 'You lent' : 'You borrowed'}{r.note ? ` · ${r.note}` : ''}</span>
            <span className={`num ${r.type === 'lent' ? 'pos' : 'neg'}`}>{r.type === 'lent' ? '+' : '−'}{money(r.amount)}</span>
            <button className="link danger" onClick={() => remove(r.id)}>Delete</button>
          </div>
        </React.Fragment>
      ))}
      {view === 'since' && lastSettled && <SettledMark date={lastSettled.occurred_on} />}
    </>
  );
}

function SettledMark({ date }) {
  return (
    <div className="settled-mark">
      <span>🔖 Settled up on {prettyDate(date)} · balance reached zero</span>
    </div>
  );
}
