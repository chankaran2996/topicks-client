import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FiAlertTriangle, FiArrowLeft, FiCheck, FiPlus, FiRefreshCw, FiSave, FiTrash2 } from 'react-icons/fi';
import { api } from '../../../auth/api';
import Combobox from './Combobox';
import ImagePicker from './ImagePicker';
import {
  GST,
  PRICES,
  QUICK_SIZES,
  emptyForm,
  emptyVariant,
  formatDay,
  formatINR,
  fromItem,
  previewSellBy,
  priceOf,
  profitOf,
  toPayload,
} from './itemUtils';

const MoneyInput = ({ value, onChange, required, label }) => (
  <span className="auth-input auth-input--affix">
    <i aria-hidden>₹</i>
    <input type="number" inputMode="decimal" min="0" step="0.01" value={value} required={required} aria-label={label} onChange={(e) => onChange(e.target.value)} />
  </span>
);

const Profit = ({ price, cost }) => {
  const p = profitOf(price, cost);
  if (!p) return <span className="admin-muted">—</span>;
  return (
    <span className={p.amount < 0 ? 'item-loss' : 'item-profit'}>
      {formatINR(p.amount)} <small>({p.pct.toFixed(1)}%)</small>
    </span>
  );
};

// Soft warnings shown before saving (the server enforces the hard rules).
function priceWarnings(form) {
  const rows = form.hasSizes ? form.variants : [{ size: '' }];
  const out = [];
  for (const v of rows) {
    const get = (f) => priceOf(form, v, f);
    const where = form.hasSizes && v.size ? ` for size ${v.size}` : '';
    const mrp = Number(get('mrp'));
    const sell = Number(get('discountPrice'));
    const min = get('minSellingPrice');
    const cost = get('cost');
    if (get('mrp') !== '' && get('discountPrice') !== '' && sell > mrp) out.push(`Discount price is more than the MRP${where}.`);
    if (min !== '' && get('discountPrice') !== '' && Number(min) > sell) out.push(`Minimum selling price is more than the discount price${where}.`);
    if (cost !== '' && get('discountPrice') !== '' && Number(cost) > sell) out.push(`You'd sell at a loss${where} (cost is more than the discount price).`);
  }
  return [...new Set(out)];
}

export default function ItemForm() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const [form, setForm] = useState(emptyForm);
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [codeState, setCodeState] = useState(null); // null | 'checking' | 'ok' | 'taken' | 'invalid'
  const [generating, setGenerating] = useState(false);
  const [newSize, setNewSize] = useState('');
  const [addedOn, setAddedOn] = useState(null);

  useEffect(() => {
    if (!isEdit) return;
    api(`/admin/items/${id}`)
      .then(({ item }) => {
        setForm(fromItem(item));
        setAddedOn(item.createdAt);
        setImages(item.images.map((img) => ({ id: img.path, path: img.path, url: img.url })));
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id, isEdit]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setIn = (group, key, value) => setForm((f) => ({ ...f, [group]: { ...f[group], [key]: value } }));
  const setVariant = (key, patch) => setForm((f) => ({ ...f, variants: f.variants.map((v) => (v.key === key ? { ...v, ...patch } : v)) }));

  // ---- Item code ----
  const checkCode = async (code = form.code) => {
    const c = code.trim();
    if (!c) return setCodeState(null);
    setCodeState('checking');
    try {
      const d = await api(`/admin/items/check-code?code=${encodeURIComponent(c)}${isEdit ? `&exclude=${id}` : ''}`);
      setCodeState(!d.valid ? 'invalid' : d.available ? 'ok' : 'taken');
    } catch {
      setCodeState(null);
    }
  };

  const generateCode = async () => {
    setGenerating(true);
    try {
      const { code } = await api('/admin/items/next-code');
      set({ code });
      setCodeState('ok');
    } catch (e) {
      setError(e.message);
    } finally {
      setGenerating(false);
    }
  };

  // ---- Sizes ----
  const hasSize = (name) => form.variants.some((v) => v.size.trim().toLowerCase() === name.trim().toLowerCase());

  const addSize = (name) => {
    const size = name.replace(/\s+/g, ' ').trim();
    if (!size || hasSize(size)) return;
    setForm((f) => ({ ...f, variants: [...f.variants, emptyVariant(size)] }));
  };

  const toggleSizes = (on) => {
    setForm((f) => {
      if (on) {
        // Carry the current units into a first, blank size row.
        const variants = f.variants.length ? f.variants : [{ ...emptyVariant(''), units: f.units }];
        return { ...f, hasSizes: true, variants };
      }
      // Switching off keeps the first row's values as the single price.
      const first = f.variants[0];
      const common = { ...f.common };
      if (first) for (const p of PRICES) if (!f.shared[p.key]) common[p.key] = first[p.key];
      return { ...f, hasSizes: false, units: first ? first.units : f.units, common };
    });
  };

  // Ticking "same for all sizes" seeds the common value from the first size.
  const toggleShared = (field, on) => {
    setForm((f) => {
      const next = { ...f, shared: { ...f.shared, [field]: on } };
      if (on && !f.common[field] && f.variants[0]?.[field]) next.common = { ...f.common, [field]: f.variants[0][field] };
      if (!on) next.variants = f.variants.map((v) => ({ ...v, [field]: v[field] || f.common[field] }));
      return next;
    });
  };

  // ---- Submit ----
  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.hasSizes && form.variants.length === 0) return setError('Add at least one size, or turn off sizes.');
    if (codeState === 'taken') return setError(`Item code ${form.code.toUpperCase()} is already used. Pick another or generate one.`);

    const payload = toPayload(form);
    const fd = new FormData();
    let n = 0;
    payload.imageOrder = images.map((img) => (img.file ? `new:${n++}` : img.path));
    images.filter((img) => img.file).forEach((img) => fd.append('images', img.file));
    fd.append('data', JSON.stringify(payload));

    setSaving(true);
    try {
      const { item } = await api(isEdit ? `/admin/items/${id}` : '/admin/items', { method: isEdit ? 'PUT' : 'POST', body: fd });
      navigate('/admin/items', { state: { notice: `${item.code} · ${item.productName} ${isEdit ? 'updated' : 'added'}` } });
    } catch (err) {
      setError(err.message);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="admin-muted">Loading…</p>;

  const warnings = priceWarnings(form);
  const sellBy = previewSellBy(form, addedOn);
  const perSize = PRICES.filter((p) => !form.shared[p.key]);
  const totalUnits = form.hasSizes ? form.variants.reduce((s, v) => s + (Number(v.units) || 0), 0) : Number(form.units) || 0;

  return (
    <form className="admin-page item-form" onSubmit={onSubmit}>
      <div className="admin-page__head">
        <Link to="/admin/items" className="auth-link"><FiArrowLeft aria-hidden /> All items</Link>
        <h1>{isEdit ? 'Edit item' : 'Add item'}</h1>
        <p>Fields marked * are required. New groups, brands and product names are saved automatically.</p>
      </div>

      {error && <p className="auth-error" role="alert">{error}</p>}

      {/* ---------- Basic details ---------- */}
      <section className="admin-card">
        <div className="admin-card__head"><h2>Product details</h2></div>
        <div className="item-grid">
          <div className="auth-field">
            <label htmlFor="item-code">Item code<span className="req" aria-hidden> *</span></label>
            <div className="item-code">
              <span className="auth-input">
                <input
                  id="item-code"
                  value={form.code}
                  required
                  maxLength={40}
                  pattern="[A-Za-z0-9][A-Za-z0-9\-_/]*"
                  title="Letters, numbers, - _ /"
                  onChange={(e) => {
                    set({ code: e.target.value.toUpperCase() });
                    setCodeState(null);
                  }}
                  onBlur={() => checkCode()}
                />
              </span>
              <button type="button" className="btn btn--ghost btn--sm" onClick={generateCode} disabled={generating}>
                <FiRefreshCw aria-hidden /> {generating ? 'Generating…' : 'Generate'}
              </button>
            </div>
            {codeState === 'checking' && <small className="admin-muted">Checking…</small>}
            {codeState === 'ok' && <small className="item-ok"><FiCheck aria-hidden /> Available</small>}
            {codeState === 'taken' && <small className="item-bad">Already used by another item</small>}
            {codeState === 'invalid' && <small className="item-bad">Use letters, numbers, - _ / only</small>}
          </div>

          <label className="auth-field">
            Bar code number
            <span className="auth-input"><input value={form.barcode} maxLength={64} onChange={(e) => set({ barcode: e.target.value })} /></span>
          </label>

          <Combobox kind="groups" label="Group" noun="group" required value={form.group} onChange={(v) => set({ group: v })} placeholder="e.g. Sarees" />
          <Combobox kind="brands" label="Brand" noun="brand" value={form.brand} onChange={(v) => set({ brand: v })} placeholder="e.g. Topicks" />
          <div className="item-grid__wide">
            <Combobox kind="products" label="Product name" noun="product name" required value={form.productName} onChange={(v) => set({ productName: v })} placeholder="e.g. Kanchipuram silk saree" />
          </div>
        </div>
      </section>

      {/* ---------- Sizes, stock and prices ---------- */}
      <section className="admin-card">
        <div className="admin-card__head">
          <h2>Stock &amp; pricing</h2>
          <span className="admin-muted">{totalUnits} unit{totalUnits === 1 ? '' : 's'} in stock</span>
        </div>

        <label className="item-switch">
          <input type="checkbox" checked={form.hasSizes} onChange={(e) => toggleSizes(e.target.checked)} />
          <span>
            <b>This product comes in sizes</b>
            <small>For dresses and other items sold in different sizes or measurements.</small>
          </span>
        </label>

        {!form.hasSizes && (
          <label className="auth-field item-units">
            Number of units
            <span className="auth-input"><input type="number" min="0" step="1" inputMode="numeric" value={form.units} onChange={(e) => set({ units: e.target.value })} /></span>
          </label>
        )}

        <div className="item-prices">
          {PRICES.map((p) => {
            const shared = !form.hasSizes || form.shared[p.key];
            return (
              <div key={p.key} className="item-price">
                <div className="item-price__head">
                  <b>{p.label}{p.required && <span className="req" aria-hidden> *</span>}</b>
                  <small>{p.hint}</small>
                </div>
                {form.hasSizes && (
                  <label className="item-check">
                    <input type="checkbox" checked={form.shared[p.key]} onChange={(e) => toggleShared(p.key, e.target.checked)} />
                    Same for all sizes
                  </label>
                )}
                {shared ? (
                  <MoneyInput label={p.label} value={form.common[p.key]} required={p.required} onChange={(v) => setIn('common', p.key, v)} />
                ) : (
                  <small className="admin-muted item-price__per">Enter for each size below</small>
                )}
              </div>
            );
          })}
        </div>

        {!form.hasSizes && (
          <p className="item-profit-line">Profit per unit: <Profit price={form.common.discountPrice} cost={form.common.cost} /></p>
        )}

        {form.hasSizes && (
          <div className="item-sizes">
            <h3 className="admin-card__sub">Sizes</h3>
            <div className="item-sizes__add">
              {QUICK_SIZES.map((s) => (
                <button key={s} type="button" className={`item-chip ${hasSize(s) ? 'is-on' : ''}`} disabled={hasSize(s)} onClick={() => addSize(s)}>
                  <FiPlus aria-hidden /> {s}
                </button>
              ))}
              <span className="auth-input item-sizes__custom">
                <input
                  value={newSize}
                  maxLength={40}
                  placeholder="Other size, e.g. 32, 38 in, 2-3 Y"
                  onChange={(e) => setNewSize(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addSize(newSize);
                      setNewSize('');
                    }
                  }}
                />
                <button type="button" className="auth-link" onClick={() => { addSize(newSize); setNewSize(''); }}>Add</button>
              </span>
            </div>

            {form.variants.length === 0 ? (
              <p className="admin-muted">No sizes yet. Pick one above or type your own.</p>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table item-sizes__table">
                  <thead>
                    <tr>
                      <th>Size</th>
                      <th>Units</th>
                      {perSize.map((p) => <th key={p.key}>{p.label}</th>)}
                      <th>Profit / unit</th>
                      <th aria-label="Remove" />
                    </tr>
                  </thead>
                  <tbody>
                    {form.variants.map((v) => (
                      <tr key={v.key}>
                        <td data-label="Size">
                          <span className="auth-input auth-input--sm">
                            <input value={v.size} required maxLength={40} placeholder="Size" aria-label="Size" onChange={(e) => setVariant(v.key, { size: e.target.value })} />
                          </span>
                        </td>
                        <td data-label="Units">
                          <span className="auth-input auth-input--sm">
                            <input type="number" min="0" step="1" inputMode="numeric" value={v.units} aria-label={`Units for ${v.size}`} onChange={(e) => setVariant(v.key, { units: e.target.value })} />
                          </span>
                        </td>
                        {perSize.map((p) => (
                          <td key={p.key} data-label={p.label}>
                            <MoneyInput label={`${p.label} for ${v.size}`} value={v[p.key]} required={p.required} onChange={(val) => setVariant(v.key, { [p.key]: val })} />
                          </td>
                        ))}
                        <td data-label="Profit / unit"><Profit price={priceOf(form, v, 'discountPrice')} cost={priceOf(form, v, 'cost')} /></td>
                        <td className="admin-table__actions">
                          <button
                            type="button"
                            className="auth-link"
                            aria-label={`Remove size ${v.size}`}
                            onClick={() => setForm((f) => ({ ...f, variants: f.variants.filter((x) => x.key !== v.key) }))}
                          >
                            <FiTrash2 aria-hidden />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {warnings.length > 0 && (
          <div className="admin-alert">
            <FiAlertTriangle aria-hidden />
            <div>{warnings.map((w) => <p key={w}>{w}</p>)}</div>
          </div>
        )}
      </section>

      {/* ---------- GST ---------- */}
      <section className="admin-card">
        <div className="admin-card__head"><h2>GST</h2></div>
        <p className="admin-muted">Percentages used when generating bills. Usually CGST + SGST for sales within the state, IGST for other states.</p>
        <div className="item-gst">
          {GST.map((g) => (
            <label key={g.key} className="auth-field">
              {g.label}
              <span className="auth-input auth-input--affix auth-input--suffix">
                <input type="number" inputMode="decimal" min="0" max="100" step="0.01" placeholder="0" value={form.gst[g.key]} onChange={(e) => setIn('gst', g.key, e.target.value)} />
                <i aria-hidden>%</i>
              </span>
            </label>
          ))}
        </div>
      </section>

      {/* ---------- Images ---------- */}
      <section className="admin-card">
        <div className="admin-card__head"><h2>Images</h2></div>
        <ImagePicker images={images} onChange={setImages} onError={setError} />
      </section>

      {/* ---------- Dates ---------- */}
      <section className="admin-card">
        <div className="admin-card__head"><h2>Dates</h2></div>
        <div className="item-grid">
          <label className="auth-field">
            Date of manufacture / purchase
            <span className="auth-input">
              <input type="date" value={form.manufactureDate} max={new Date().toISOString().slice(0, 10)} onChange={(e) => set({ manufactureDate: e.target.value })} />
            </span>
          </label>

          <div className="auth-field">
            <span>Maximum selling period</span>
            <div className="item-seg" role="radiogroup" aria-label="Maximum selling period">
              {[['none', 'No limit'], ['period', 'Period'], ['date', 'Pick date']].map(([value, label]) => (
                <button key={value} type="button" role="radio" aria-checked={form.sellByMode === value} className={form.sellByMode === value ? 'is-on' : ''} onClick={() => set({ sellByMode: value })}>
                  {label}
                </button>
              ))}
            </div>
            {form.sellByMode === 'period' && (
              <div className="item-period">
                <span className="auth-input">
                  <input type="number" min="1" max="3650" step="1" required value={form.periodValue} aria-label="Period" onChange={(e) => set({ periodValue: e.target.value })} />
                </span>
                <span className="auth-input">
                  <select value={form.periodUnit} aria-label="Period unit" onChange={(e) => set({ periodUnit: e.target.value })}>
                    <option value="days">days</option>
                    <option value="months">months</option>
                    <option value="years">years</option>
                  </select>
                </span>
              </div>
            )}
            {form.sellByMode === 'date' && (
              <span className="auth-input">
                <input type="date" required value={form.sellByDate} min={form.manufactureDate || undefined} aria-label="Sell-by date" onChange={(e) => set({ sellByDate: e.target.value })} />
              </span>
            )}
          </div>
        </div>
        {sellBy && (
          <p className="admin-muted">
            Sell by <b>{formatDay(sellBy)}</b>
            {form.sellByMode === 'period' && ` (counted from ${form.manufactureDate ? 'the manufacture / purchase date' : addedOn ? 'the day it was added' : 'today'})`}.
            {' '}If stock is left, admins get a reminder a month before.
          </p>
        )}
      </section>

      <div className="item-actions">
        <Link to="/admin/items" className="btn btn--ghost btn--sm">Cancel</Link>
        <button type="submit" className="btn btn--red btn--sm" disabled={saving}>
          <FiSave aria-hidden /> {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Add item'}
        </button>
      </div>
    </form>
  );
}
