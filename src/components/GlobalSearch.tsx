import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest, formatMoney } from '../api';
import type { NavSection, ShopSettings } from '../types';

export interface SearchResultItem {
  key: string;
  type: 'product' | 'customer' | 'supplier' | 'batch' | 'sale' | 'purchase' | 'expense' | 'area';
  badge: string;
  id: number;
  title: string;
  subtitle: string;
  amount?: number;
  amountLabel?: string;
  isLow?: boolean;
  section: NavSection;
  filterText: string;
}

interface GlobalSearchProps {
  settings: ShopSettings;
  onSelectResult: (item: SearchResultItem) => void;
}

const TYPE_TABS: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'product', label: 'Products' },
  { id: 'customer', label: 'Customers' },
  { id: 'supplier', label: 'Suppliers' },
  { id: 'batch', label: 'Batches' },
  { id: 'sale', label: 'Receipts' },
  { id: 'purchase', label: 'Purchases' },
  { id: 'expense', label: 'Expenses' },
  { id: 'area', label: 'Areas' },
];

export const GlobalSearch: React.FC<GlobalSearchProps> = ({ settings, onSelectResult }) => {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [typeFilter, setTypeFilter] = useState('all');
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Ctrl+K shortcut to focus global search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Close dropdown when clicking outside
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  // Debounced search fetch whenever dropdown is open
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(() => {
      apiRequest<{ results: SearchResultItem[] }>(`/api/search?q=${encodeURIComponent(query)}`)
        .then((res) => {
          if (!cancelled) {
            setResults(res.results);
            setActiveIdx(0);
          }
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 140);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, open]);

  const filtered = useMemo(() => {
    if (typeFilter === 'all') return results;
    return results.filter((r) => r.type === typeFilter);
  }, [results, typeFilter]);

  const choose = (item: SearchResultItem) => {
    setOpen(false);
    onSelectResult(item);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      setOpen(true);
      return;
    }
    if (e.key === 'Escape') {
      setOpen(false);
      inputRef.current?.blur();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && filtered[activeIdx]) {
      e.preventDefault();
      choose(filtered[activeIdx]);
    }
  };

  const badgeClass = (type: SearchResultItem['type'], isLow?: boolean) => {
    if (isLow) return 'pill-rose';
    switch (type) {
      case 'product':
        return 'pill-lime';
      case 'customer':
        return 'pill-amber';
      case 'supplier':
        return 'pill-cyan';
      case 'sale':
        return 'pill-lime';
      case 'batch':
        return 'pill-cyan';
      default:
        return 'pill-cyan';
    }
  };

  return (
    <div ref={wrapRef} className="global-search-wrap">
      <div className="global-search-input-box">
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          style={{ color: 'var(--cyan)', flexShrink: 0 }}
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input
          ref={inputRef}
          type="search"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          placeholder="Search products, customers, suppliers, lots, receipts... (Ctrl+K)"
          aria-label="Global shop search"
          aria-expanded={open}
          role="combobox"
          aria-autocomplete="list"
          style={{ border: 'none', background: 'transparent', padding: '6px 4px', minHeight: '32px', boxShadow: 'none' }}
        />
        {query && (
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: '2px 8px', minHeight: '26px', fontSize: '0.75rem' }}
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
          >
            Clear
          </button>
        )}
      </div>

      {open && (
        <div className="global-search-dropdown" role="listbox">
          {/* Category Filter Chips */}
          <div className="global-search-tabs">
            {TYPE_TABS.map((t) => {
              const count = t.id === 'all' ? results.length : results.filter((r) => r.type === t.id).length;
              return (
                <button
                  key={t.id}
                  type="button"
                  className={`btn btn-sm ${typeFilter === t.id ? 'btn-primary' : ''}`}
                  style={{ padding: '3px 9px', minHeight: '28px', fontSize: '0.74rem' }}
                  onClick={() => {
                    setTypeFilter(t.id);
                    setActiveIdx(0);
                  }}
                >
                  {t.label} ({count})
                </button>
              );
            })}
          </div>

          <div className="global-search-list">
            {loading && results.length === 0 ? (
              <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.86rem' }}>
                Searching shop records...
              </div>
            ) : filtered.length === 0 ? (
              <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.86rem' }}>
                No matching products, customers, suppliers, or records found for &ldquo;{query}&rdquo;.
              </div>
            ) : (
              filtered.map((item, idx) => (
                <button
                  key={item.key}
                  type="button"
                  role="option"
                  aria-selected={idx === activeIdx}
                  className={`global-search-item ${idx === activeIdx ? 'active' : ''}`}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => choose(item)}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span className={`pill ${badgeClass(item.type, item.isLow)}`}>{item.badge}</span>
                      <strong style={{ fontSize: '0.9rem', color: 'var(--text-main)' }}>{item.title}</strong>
                    </div>
                    <div style={{ fontSize: '0.77rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                      {item.subtitle}
                    </div>
                  </div>
                  {item.amount !== undefined && (
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div className="mono" style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--lime)' }}>
                        {formatMoney(item.amount, settings)}
                      </div>
                      {item.amountLabel && (
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{item.amountLabel}</div>
                      )}
                    </div>
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

