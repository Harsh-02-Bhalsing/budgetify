const BASE = import.meta.env.VITE_API_URL || '';
let token = sessionStorage.getItem('ledgerly_token');
export const setToken = (t) => { token = t; t ? sessionStorage.setItem('ledgerly_token', t) : sessionStorage.removeItem('ledgerly_token'); };

async function request(method, url, body) {
  const res = await fetch(BASE + url, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Something went wrong. Try again.');
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  get: (u) => request('GET', u),
  post: (u, b) => request('POST', u, b || {}),
  del: (u) => request('DELETE', u),
};

export const CURRENCY = 'INR';
const fmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: CURRENCY, minimumFractionDigits: 2 });
export const money = (n) => fmt.format(n);
export const today = () => new Date().toISOString().slice(0, 10);
export const prettyDate = (iso) =>
  new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
