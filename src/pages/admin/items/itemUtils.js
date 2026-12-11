export const PRICES = [
  { key: 'mrp', label: 'MRP', required: true, hint: 'Printed maximum retail price' },
  { key: 'discountPrice', label: 'Discount price', required: true, hint: 'Price you actually sell at' },
  { key: 'minSellingPrice', label: 'Minimum selling price', hint: 'Lowest price allowed after coupons (used later)' },
  { key: 'cost', label: 'Manufacture / purchase cost', hint: 'Your cost, used to work out profit' },
];

export const GST = [
  { key: 'cgst', label: 'CGST' },
  { key: 'sgst', label: 'SGST' },
  { key: 'cess', label: 'Cess' },
  { key: 'igst', label: 'IGST' },
];

export const QUICK_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', 'Free size'];
export const MAX_IMAGES = 10;
export const MAX_IMAGE_MB = 5;

let seq = 0;
const newKey = () => `v${Date.now().toString(36)}${(seq += 1)}`;

export const emptyVariant = (size = '') => ({
  key: newKey(),
  size,
  units: '',
  mrp: '',
  discountPrice: '',
  minSellingPrice: '',
  cost: '',
});

const allShared = () => Object.fromEntries(PRICES.map((p) => [p.key, true]));
const blankPrices = () => Object.fromEntries(PRICES.map((p) => [p.key, '']));
const str = (v) => (v === null || v === undefined ? '' : String(v));
const dateInput = (v) => (v ? new Date(v).toISOString().slice(0, 10) : '');

export const emptyForm = () => ({
  code: '',
  group: '',
  brand: '',
  productName: '',
  barcode: '',
  hasSizes: false,
  units: '', // used when the item has no sizes
  variants: [],
  shared: allShared(),
  common: blankPrices(),
  gst: Object.fromEntries(GST.map((g) => [g.key, ''])),
  manufactureDate: '',
  sellByMode: 'none',
  periodValue: '',
  periodUnit: 'months',
  sellByDate: '',
});

// API item → form state
export function fromItem(item) {
  const first = item.variants[0] || {};
  const shared = item.hasSizes ? { ...allShared(), ...item.sharedPrices } : allShared();
  return {
    ...emptyForm(),
    code: item.code,
    group: item.group,
    brand: item.brand,
    productName: item.productName,
    barcode: item.barcode,
    hasSizes: item.hasSizes,
    units: item.hasSizes ? '' : str(first.units),
    variants: item.hasSizes
      ? item.variants.map((v) => ({
          key: newKey(),
          _id: v._id,
          size: v.size,
          units: str(v.units),
          ...Object.fromEntries(PRICES.map((p) => [p.key, str(v[p.key])])),
        }))
      : [],
    shared,
    common: Object.fromEntries(PRICES.map((p) => [p.key, shared[p.key] ? str(first[p.key]) : ''])),
    gst: Object.fromEntries(GST.map((g) => [g.key, item.gst?.[g.key] ? str(item.gst[g.key]) : ''])),
    manufactureDate: dateInput(item.manufactureDate),
    sellByMode: item.sellBy?.mode || 'none',
    periodValue: str(item.sellBy?.periodValue),
    periodUnit: item.sellBy?.periodUnit || 'months',
    sellByDate: dateInput(item.sellBy?.date),
  };
}

// The price a size actually gets (common value when "same for all sizes" is ticked).
export const priceOf = (form, variant, field) => (!form.hasSizes || form.shared[field] ? form.common[field] : variant[field]);

// Form state → JSON the API expects
export function toPayload(form) {
  const rows = form.hasSizes ? form.variants : [{ ...emptyVariant(), units: form.units }];
  let sellBy = { mode: 'none' };
  if (form.sellByMode === 'period') sellBy = { mode: 'period', periodValue: form.periodValue, periodUnit: form.periodUnit };
  if (form.sellByMode === 'date') sellBy = { mode: 'date', date: form.sellByDate };
  return {
    code: form.code,
    group: form.group,
    brand: form.brand,
    productName: form.productName,
    barcode: form.barcode,
    hasSizes: form.hasSizes,
    sharedPrices: form.shared,
    variants: rows.map((v) => ({
      _id: v._id,
      size: v.size,
      units: v.units,
      ...Object.fromEntries(PRICES.map((p) => [p.key, priceOf(form, v, p.key)])),
    })),
    gst: form.gst,
    manufactureDate: form.manufactureDate || null,
    sellBy,
  };
}

// Mirrors the server: a period counts from the manufacture/purchase date,
// otherwise from the day the item was added (today for a new item).
export function previewSellBy(form, addedOn) {
  if (form.sellByMode === 'date') return form.sellByDate ? new Date(form.sellByDate) : null;
  if (form.sellByMode !== 'period') return null;
  const n = Number(form.periodValue);
  if (!Number.isInteger(n) || n < 1) return null;
  const d = new Date(form.manufactureDate || addedOn || Date.now());
  if (form.periodUnit === 'days') d.setDate(d.getDate() + n);
  else if (form.periodUnit === 'years') d.setFullYear(d.getFullYear() + n);
  else d.setMonth(d.getMonth() + n);
  return d;
}

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
export const formatINR = (n) => (n === null || n === undefined || n === '' ? '—' : inr.format(Number(n)));
export const formatRange = (r) => (!r ? '—' : r.min === r.max ? formatINR(r.min) : `${formatINR(r.min)} – ${formatINR(r.max)}`);
export const formatDay = (v) =>
  v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

// Profit per unit at the discount price, or null when either number is missing.
export function profitOf(price, cost) {
  if (price === '' || cost === '' || price === null || cost === null || price === undefined || cost === undefined) return null;
  const p = Number(price);
  const c = Number(cost);
  if (!Number.isFinite(p) || !Number.isFinite(c)) return null;
  return { amount: p - c, pct: p > 0 ? ((p - c) / p) * 100 : 0 };
}

export const SELL_BY_STATUS = {
  expired: { label: 'Past sell-by', cls: 'off' },
  soon: { label: 'Sell soon', cls: 'pending' },
  ok: { label: 'On track', cls: 'on' },
};
