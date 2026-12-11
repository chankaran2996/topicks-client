import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { FiEdit2, FiImage, FiPlus, FiSearch, FiTrash2 } from 'react-icons/fi';
import { api, assetUrl } from '../../../auth/api';
import { SELL_BY_STATUS, formatDay, formatRange } from './itemUtils';

const FILTERS = [
  { value: '', label: 'All items' },
  { value: 'sellby', label: 'Selling period ending' },
  { value: 'out', label: 'Out of stock' },
];

export default function Items() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const filter = params.get('filter') || '';
  const page = Number(params.get('page')) || 1;
  const [q, setQ] = useState(params.get('q') || '');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(location.state?.notice || '');
  const [busyId, setBusyId] = useState(null);

  // Clear the one-time "saved" message from history so a refresh doesn't show it again.
  useEffect(() => {
    if (location.state?.notice) navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [location, navigate]);

  const query = params.get('q') || '';
  const load = useCallback(() => {
    const sp = new URLSearchParams({ q: query, filter, page: String(page) });
    api(`/admin/items?${sp}`).then(setData).catch((e) => setError(e.message));
  }, [query, filter, page]);
  useEffect(() => { load(); }, [load]);

  // Search as you type (debounced) by updating the URL.
  useEffect(() => {
    if (q === query) return undefined;
    const t = setTimeout(() => {
      const next = new URLSearchParams(params);
      if (q.trim()) next.set('q', q.trim());
      else next.delete('q');
      next.delete('page');
      setParams(next, { replace: true });
    }, 300);
    return () => clearTimeout(t);
  }, [q, query, params, setParams]);

  const setFilter = (value) => {
    const next = new URLSearchParams(params);
    if (value) next.set('filter', value);
    else next.delete('filter');
    next.delete('page');
    setParams(next);
  };

  const goPage = (n) => {
    const next = new URLSearchParams(params);
    next.set('page', String(n));
    setParams(next);
  };

  const remove = async (item) => {
    if (!window.confirm(`Delete ${item.code} · ${item.productName}? Its images will be deleted too. This cannot be undone.`)) return;
    setBusyId(item.id);
    setError('');
    try {
      await api(`/admin/items/${item.id}`, { method: 'DELETE' });
      setNotice(`${item.code} deleted`);
      load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="admin-page">
      <div className="admin-page__head item-head">
        <div>
          <h1>Items</h1>
          <p>Every product in the store, with sizes, stock and prices.</p>
        </div>
        <Link to="/admin/items/new" className="btn btn--red btn--sm"><FiPlus aria-hidden /> Add item</Link>
      </div>

      {notice && <p className="auth-notice" role="status">{notice}</p>}
      {error && <p className="auth-error" role="alert">{error}</p>}

      <section className="admin-card">
        <div className="item-toolbar">
          <span className="auth-input item-search">
            <FiSearch aria-hidden />
            <input type="search" value={q} placeholder="Search code, bar code, product, brand or group" aria-label="Search items" onChange={(e) => setQ(e.target.value)} />
          </span>
          <div className="item-seg" role="tablist" aria-label="Filter items">
            {FILTERS.map((f) => (
              <button key={f.value} type="button" role="tab" aria-selected={filter === f.value} className={filter === f.value ? 'is-on' : ''} onClick={() => setFilter(f.value)}>
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {!data ? (
          <p className="admin-muted">Loading…</p>
        ) : data.items.length === 0 ? (
          <div className="item-empty">
            {query || filter ? (
              <p className="admin-muted">No items match.</p>
            ) : (
              <>
                <p className="admin-muted">No items yet.</p>
                <Link to="/admin/items/new" className="btn btn--red btn--sm"><FiPlus aria-hidden /> Add your first item</Link>
              </>
            )}
          </div>
        ) : (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table item-table">
                <thead>
                  <tr>
                    <th aria-label="Image" />
                    <th>Item</th>
                    <th>Group</th>
                    <th>Sizes</th>
                    <th>Stock</th>
                    <th>Price</th>
                    <th>Sell by</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((item) => {
                    const st = SELL_BY_STATUS[item.sellByStatus];
                    return (
                      <tr key={item.id}>
                        <td className="item-table__img">
                          {item.image ? <img src={assetUrl(item.image)} alt="" loading="lazy" /> : <span aria-hidden><FiImage /></span>}
                        </td>
                        <td data-label="Item">
                          <Link to={`/admin/items/${item.id}`} className="item-table__name">{item.productName}</Link>
                          <small className="admin-muted">{item.code}{item.brand && ` · ${item.brand}`}</small>
                        </td>
                        <td data-label="Group">{item.group}</td>
                        <td data-label="Sizes">
                          {item.sizes.length ? (
                            <span className="item-sizes-list">
                              {item.sizes.map((s) => <span key={s.size} title={`${s.units} unit(s)`} className={s.units ? '' : 'is-out'}>{s.size}</span>)}
                            </span>
                          ) : (
                            <span className="admin-muted">—</span>
                          )}
                        </td>
                        <td data-label="Stock">
                          {item.totalUnits > 0 ? item.totalUnits : <span className="admin-pill admin-pill--off">Out of stock</span>}
                        </td>
                        <td data-label="Price">
                          <b>{formatRange(item.price)}</b>
                          {item.mrp && (item.mrp.max !== item.price?.max || item.mrp.min !== item.price?.min) && (
                            <small className="admin-muted item-mrp">MRP {formatRange(item.mrp)}</small>
                          )}
                        </td>
                        <td data-label="Sell by">
                          {item.sellByDate ? (
                            <>
                              <div>{formatDay(item.sellByDate)}</div>
                              {st && <span className={`admin-pill admin-pill--${st.cls}`}>{st.label}</span>}
                            </>
                          ) : (
                            <span className="admin-muted">—</span>
                          )}
                        </td>
                        <td className="admin-table__actions">
                          <Link to={`/admin/items/${item.id}`} className="auth-link"><FiEdit2 aria-hidden /> Edit</Link>
                          <button type="button" className="auth-link" disabled={busyId === item.id} onClick={() => remove(item)}>
                            <FiTrash2 aria-hidden /> Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {data.pages > 1 && (
              <div className="item-pager">
                <button type="button" className="auth-link" disabled={page <= 1} onClick={() => goPage(page - 1)}>Previous</button>
                <span className="admin-muted">Page {data.page} of {data.pages} · {data.total} items</span>
                <button type="button" className="auth-link" disabled={page >= data.pages} onClick={() => goPage(page + 1)}>Next</button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
