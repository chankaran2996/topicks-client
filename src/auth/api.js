const API_URL = import.meta.env.VITE_API_URL || '/api';
const TOKEN_KEY = 'topicks_token';

export const tokenStore = {
  get() {
    try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
  },
  set(token) {
    try { localStorage.setItem(TOKEN_KEY, token); } catch { /* storage unavailable */ }
  },
  clear() {
    try { localStorage.removeItem(TOKEN_KEY); } catch { /* storage unavailable */ }
  },
};

export async function api(path, { method = 'GET', body } = {}) {
  // FormData (file uploads) sets its own multipart Content-Type.
  const isForm = body instanceof FormData;
  const headers = isForm ? {} : { 'Content-Type': 'application/json' };
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${API_URL}${path}`, { method, headers, body: isForm ? body : body ? JSON.stringify(body) : undefined });
  } catch {
    throw Object.assign(new Error('Cannot reach the server. Please try again.'), { status: 0 });
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message || 'Request failed'), { status: res.status });
  return data;
}

// Uploaded files are served by the API server ("/uploads/..."). When the API lives
// on another origin (VITE_API_URL=https://api.example.com/api) point there instead.
export const assetUrl = (path) => (path && /^https?:/.test(API_URL) ? new URL(path, API_URL).href : path);
