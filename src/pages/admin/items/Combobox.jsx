import { useEffect, useId, useRef, useState } from 'react';
import { FiPlusCircle } from 'react-icons/fi';
import { api } from '../../../auth/api';

const clean = (s) => s.replace(/\s+/g, ' ').trim();

// Type-ahead input for groups / brands / product names.
// Picks an existing name when one matches; otherwise the typed name is added on save.
export default function Combobox({ kind, label, noun, value, onChange, required, placeholder }) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState([]);
  const [exact, setExact] = useState(null); // canonical spelling when the name already exists
  const [checked, setChecked] = useState(''); // the text `exact` was looked up for
  const [active, setActive] = useState(-1);
  const listId = useId();
  const reqId = useRef(0);

  const query = clean(value);

  useEffect(() => {
    const id = ++reqId.current;
    const t = setTimeout(() => {
      api(`/admin/lookups/${kind}?q=${encodeURIComponent(query)}`)
        .then((d) => {
          if (id !== reqId.current) return;
          setOptions(d.items);
          setExact(d.exact);
          setChecked(query);
          setActive(-1);
        })
        .catch(() => {});
    }, 200);
    return () => clearTimeout(t);
  }, [kind, query]);

  const pick = (name) => {
    onChange(name);
    setOpen(false);
  };

  // Snap "silk saree" to the stored "Silk Saree" so names stay consistent.
  const onBlur = () => {
    setOpen(false);
    if (exact && checked === query && exact !== value) onChange(exact);
    else if (value !== query) onChange(query);
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, options.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, -1));
    } else if (e.key === 'Enter' && open && active >= 0) {
      e.preventDefault();
      pick(options[active].name);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const isNew = Boolean(query) && checked === query && !exact;
  const showList = open && (options.length > 0 || isNew);

  return (
    <div className="auth-field combo">
      <label htmlFor={`${listId}-input`}>
        {label}
        {required && <span className="req" aria-hidden> *</span>}
      </label>
      <span className="auth-input">
        <input
          id={`${listId}-input`}
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          value={value}
          placeholder={placeholder}
          required={required}
          maxLength={80}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
        />
      </span>
      {showList && (
        <ul className="combo__list" id={listId} role="listbox">
          {options.map((o, i) => (
            <li
              key={o.id}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'is-active' : ''}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(o.name);
              }}
            >
              {o.name}
            </li>
          ))}
          {isNew && (
            <li className="combo__new" aria-disabled>
              <FiPlusCircle aria-hidden /> “{query}” will be added as a new {noun}
            </li>
          )}
        </ul>
      )}
      {!open && isNew && <small className="combo__hint">New {noun} — added when you save</small>}
    </div>
  );
}
