import React, { useEffect, useMemo, useState } from 'react';
import { api, money, today, prettyDate } from './api.js';

export default function Expenses() {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ amount: '', description: '', spent_on: today() });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = () => api.get('/api/expenses').then(setItems).finally(() => setLoading(false));
  useEffect(() => { load(); }, []);

  async function add(e) {
    e.preventDefault(); setError('');
    try {
      await api.post('/api/expenses', form);
      setForm({ ...form, amount: '', description: '' });
      load();
    } catch (err) { setError(err.message); }
  }
  const remove = async (id) => { await api.del(`/api/expenses/${id}`); load(); };

  const stats = useMemo(() => {
    const t = today(), month = t.slice(0, 7);
    let day = 0, mon = 0;
    items.forEach((x) => { if (x.spent_on === t) day += x.amount; if (x.spent_on.startsWith(month)) mon += x.amount; });
    return { day, mon };
  }, [items]);

  const grouped = useMemo(() => {
    const m = new Map();
    items.forEach((x) => m.set(x.spent_on, [...(m.get(x.spent_on) || []), x]));
    return [...m.entries()];
  }, [items]);

  return (
    <>
      <header className="page-head"><h1>Daily expenses</h1></header>
      <section className="stats">
        <div className="stat"><span>Spent today</span><strong>{money(stats.day)}</strong></div>
        <div className="stat"><span>Spent this month</span><strong>{money(stats.mon)}</strong></div>
      </section>

      <form className="panel row-form" onSubmit={add}>
        <label>Amount<input type="number" step="0.01" min="0" inputMode="decimal" value={form.amount}
          onChange={(e) => setForm({ ...form, amount: e.target.value })} required /></label>
        <label className="grow">Description<input value={form.description} placeholder="Lunch, auto fare, groceries…"
          onChange={(e) => setForm({ ...form, description: e.target.value })} required /></label>
        <label>Date of expense<input type="date" value={form.spent_on} onChange={(e) => setForm({ ...form, spent_on: e.target.value })} required /></label>
        <button className="primary">Add expense</button>
      </form>
      {error && <div className="error">{error}</div>}

      <section className="panel">
        {loading ? <p className="muted">Loading…</p> : grouped.length === 0 ? (
          <p className="muted">No expenses yet. Add your first one above.</p>
        ) : grouped.map(([date, rows]) => (
          <div key={date} className="group">
            <div className="group-head">
              <span>{prettyDate(date)}</span>
              <span>{money(rows.reduce((s, r) => s + r.amount, 0))}</span>
            </div>
            {rows.map((r) => (
              <div className="line" key={r.id}>
                <span className="grow">{r.description}</span>
                <span className="num">{money(r.amount)}</span>
                <button className="link danger" onClick={() => remove(r.id)} aria-label={`Delete ${r.description}`}>Delete</button>
              </div>
            ))}
          </div>
        ))}
      </section>
    </>
  );
}
