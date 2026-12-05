import React, { useEffect, useMemo, useState } from 'react';
import { apiRequest, formatMoney } from '../api';
import type { Batch, Product, ShopSettings, StockMovement, User } from '../types';

interface ProductsPageProps {
  settings: ShopSettings;
  user: User;
  initialSearch?: string;
  jumpStamp?: number;
}

const CATEGORIES = [
  'Nitrogenous',
  'Phosphatic',
  'Potassic',
  'NPK Complex',
  'Micronutrients',
  'Organic & Bio',
  'Seeds',
  'Pesticides',
  'Soil Conditioner',
  'Water Soluble',
  'Other',
];

export const ProductsPage: React.FC<ProductsPageProps> = ({ settings, user, initialSearch, jumpStamp }) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [search, setSearch] = useState(initialSearch || '');
  const [catFilter, setCatFilter] = useState('All');
  const [tab, setTab] = useState<'catalog' | 'movements'>('catalog');

  useEffect(() => {
    if (initialSearch !== undefined) {
      setSearch(initialSearch);
      setTab('catalog');
    }
  }, [initialSearch, jumpStamp]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Create / Edit modal state
  const [editing, setEditing] = useState<Product | null>(null);
  const [showProductModal, setShowProductModal] = useState(false);
  const [form, setForm] = useState({
    name: '',
    sku: '',
    category: 'NPK Complex',
    npk_grade: '',
    package_size: '50',
    unit: settings.units[0] || 'kg',
    manufacturer: '',
    cost_price: '0',
    selling_price: '0',
    tax_setting: 'default' as 'default' | 'exempt' | 'custom',
    custom_tax_rate: '0',
    reorder_level: '10',
    initial_stock: '0',
    initial_batch_number: '',
    initial_mfg_date: '',
    initial_expiry_date: '',
    active: true,
  });

  // Stock adjustment modal state
  const [adjustProduct, setAdjustProduct] = useState<Product | null>(null);
  const [adjustForm, setAdjustForm] = useState({
    movement_type: 'return' as 'return' | 'damage' | 'expiry' | 'correction',
    quantity_change: '1',
    batch_id: '',
    reason: '',
    allow_negative_override: false,
  });

  const loadAll = async () => {
    try {
      const [prodRes, movRes, batchRes] = await Promise.all([
        apiRequest<{ products: Product[] }>('/api/products'),
        apiRequest<{ movements: StockMovement[] }>('/api/stock-movements'),
        apiRequest<{ batches: Batch[] }>('/api/batches'),
      ]);
      setProducts(prodRes.products);
      setMovements(movRes.movements);
      setBatches(batchRes.batches);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load products.');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (catFilter !== 'All' && p.category !== catFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.npk_grade.toLowerCase().includes(q)
      );
    });
  }, [products, search, catFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      sku: '',
      category: 'NPK Complex',
      npk_grade: '',
      package_size: '50',
      unit: settings.units[0] || 'kg',
      manufacturer: '',
      cost_price: '0',
      selling_price: '0',
      tax_setting: 'default',
      custom_tax_rate: '0',
      reorder_level: '10',
      initial_stock: '0',
      initial_batch_number: '',
      initial_mfg_date: '',
      initial_expiry_date: '',
      active: true,
    });
    setShowProductModal(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setForm({
      name: p.name,
      sku: p.sku,
      category: p.category,
      npk_grade: p.npk_grade,
      package_size: String(p.package_size),
      unit: p.unit,
      manufacturer: p.manufacturer || '',
      cost_price: String(p.cost_price),
      selling_price: String(p.selling_price),
      tax_setting: p.tax_setting,
      custom_tax_rate: String(p.custom_tax_rate),
      reorder_level: String(p.reorder_level),
      initial_stock: '0',
      initial_batch_number: '',
      initial_mfg_date: '',
      initial_expiry_date: '',
      active: Boolean(p.active),
    });
    setShowProductModal(true);
  };

  const saveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const payload = {
        ...form,
        package_size: Number(form.package_size),
        cost_price: Number(form.cost_price),
        selling_price: Number(form.selling_price),
        custom_tax_rate: Number(form.custom_tax_rate),
        reorder_level: Number(form.reorder_level),
        initial_stock: Number(form.initial_stock),
      };
      if (editing) {
        await apiRequest(`/api/products/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setNotice(`Updated "${form.name}".`);
      } else {
        await apiRequest('/api/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setNotice(`Added "${form.name}" to inventory.`);
      }
      setShowProductModal(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save product.');
    }
  };

  const deleteProduct = async (p: Product) => {
    if (!window.confirm(`Delete demo product "${p.name}" and its batches?`)) return;
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/products/${p.id}`, { method: 'DELETE' });
      setNotice(`Deleted "${p.name}".`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete product.');
    }
  };

  const openAdjust = (p: Product) => {
    setAdjustProduct(p);
    const prodBatches = batches.filter((b) => b.product_id === p.id);
    setAdjustForm({
      movement_type: 'return',
      quantity_change: '1',
      batch_id: prodBatches[0] ? String(prodBatches[0].id) : '',
      reason: '',
      allow_negative_override: false,
    });
  };

  const submitAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustProduct) return;
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/products/${adjustProduct.id}/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          movement_type: adjustForm.movement_type,
          quantity_change: Number(adjustForm.quantity_change),
          batch_id: adjustForm.batch_id ? Number(adjustForm.batch_id) : null,
          reason: adjustForm.reason,
          allow_negative_override: adjustForm.allow_negative_override,
        }),
      });
      setNotice(`Recorded ${adjustForm.movement_type} adjustment for "${adjustProduct.name}".`);
      setAdjustProduct(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Adjustment failed.');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h2 style={{ fontSize: '1.45rem' }}>Products &amp; Inventory</h2>
          <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
            Manage fertilizer grades, package sizes, pricing, reorder thresholds, and stock movements.
          </div>
        </div>
        <div className="toolbar">
          <button
            className={`btn ${tab === 'catalog' ? 'btn-primary' : ''}`}
            type="button"
            onClick={() => setTab('catalog')}
          >
            Product Catalog ({products.length})
          </button>
          <button
            className={`btn ${tab === 'movements' ? 'btn-primary' : ''}`}
            type="button"
            onClick={() => setTab('movements')}
          >
            Stock Movement History ({movements.length})
          </button>
          <button className="btn btn-primary" type="button" onClick={openCreate}>
            + Add Product
          </button>
        </div>
      </div>

      {error && <div className="alert-error">{error}</div>}
      {notice && <div className="alert-success">{notice}</div>}

      {tab === 'catalog' ? (
        <div className="holo-panel">
          <div className="toolbar" style={{ marginBottom: '14px' }}>
            <input
              type="search"
              placeholder="Search by product name, SKU, or NPK grade (e.g. 19-19-19)..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ maxWidth: '380px' }}
            />
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              style={{ maxWidth: '210px' }}
              aria-label="Filter by category"
            >
              <option value="All">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Product / SKU</th>
                  <th>Category &amp; Grade</th>
                  <th>Pack</th>
                  <th className="num">Cost</th>
                  <th className="num">Price</th>
                  <th>Tax</th>
                  <th className="num">Stock</th>
                  <th className="num">Reorder</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => {
                  const isLow = p.stock_qty <= p.reorder_level;
                  return (
                    <tr key={p.id} style={{ opacity: p.active ? 1 : 0.55 }}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{p.name}</div>
                        <div className="mono" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                          {p.sku} {!p.active && '• INACTIVE'}
                        </div>
                      </td>
                      <td>
                        <div>{p.category}</div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--cyan)' }}>{p.npk_grade || '—'}</div>
                      </td>
                      <td>
                        {p.package_size} {p.unit}
                      </td>
                      <td className="num">{formatMoney(p.cost_price, settings)}</td>
                      <td className="num" style={{ fontWeight: 600 }}>
                        {formatMoney(p.selling_price, settings)}
                      </td>
                      <td>
                        <span className="pill pill-cyan">
                          {p.tax_setting === 'custom'
                            ? `${p.custom_tax_rate}%`
                            : p.tax_setting === 'exempt'
                            ? 'Exempt'
                            : 'Default'}
                        </span>
                      </td>
                      <td className="num">
                        <span className={`pill ${isLow ? 'pill-rose' : 'pill-lime'}`}>
                          {p.stock_qty} {p.unit}
                        </span>
                      </td>
                      <td className="num">
                        {p.reorder_level} {p.unit}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          <button className="btn btn-sm" type="button" onClick={() => openEdit(p)}>
                            Edit
                          </button>
                          <button className="btn btn-sm" type="button" onClick={() => openAdjust(p)}>
                            Adjust Stock
                          </button>
                          <button className="btn btn-sm btn-danger" type="button" onClick={() => deleteProduct(p)}>
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '24px' }}>
                      No matching products found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="holo-panel">
          <h3 style={{ fontSize: '1.08rem', marginBottom: '12px' }}>Complete Stock Movement Audit Trail</h3>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>When</th>
                  <th>Product</th>
                  <th>Batch</th>
                  <th>Type</th>
                  <th className="num">Delta</th>
                  <th className="num">Before</th>
                  <th className="num">After</th>
                  <th>Reason</th>
                  <th>By</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{m.created_at}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{m.product_name}</div>
                      <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                        {m.sku}
                      </div>
                    </td>
                    <td className="mono">{m.batch_number || '—'}</td>
                    <td>
                      <span
                        className={`pill ${
                          m.movement_type === 'purchase' || m.movement_type === 'return'
                            ? 'pill-lime'
                            : m.movement_type === 'sale'
                            ? 'pill-cyan'
                            : 'pill-amber'
                        }`}
                      >
                        {m.movement_type}
                      </span>
                    </td>
                    <td className="num" style={{ color: m.qty_delta >= 0 ? 'var(--lime)' : 'var(--rose)' }}>
                      {m.qty_delta > 0 ? `+${m.qty_delta}` : m.qty_delta} {m.unit}
                    </td>
                    <td className="num">{m.quantity_before}</td>
                    <td className="num" style={{ fontWeight: 600 }}>
                      {m.quantity_after}
                    </td>
                    <td>{m.reason}</td>
                    <td>{m.created_by}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Product Create / Edit Modal */}
      {showProductModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="section-header">
              <h3>{editing ? `Edit ${editing.name}` : 'Add New Fertilizer Product'}</h3>
              <button className="btn btn-sm" type="button" onClick={() => setShowProductModal(false)}>
                Close
              </button>
            </div>
            <form onSubmit={saveProduct} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="form-grid">
                <label className="field">
                  Product Name *
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Urea Granular 46%"
                  />
                </label>
                <label className="field">
                  SKU / Code *
                  <input
                    required
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    placeholder="e.g. FER-UREA-46"
                  />
                </label>
                <label className="field">
                  Category *
                  <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Fertilizer Grade / Nutrient Composition
                  <input
                    value={form.npk_grade}
                    onChange={(e) => setForm({ ...form, npk_grade: e.target.value })}
                    placeholder="e.g. 46-0-0 or Zn 12%"
                  />
                </label>
                <label className="field">
                  Package Size *
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={form.package_size}
                    onChange={(e) => setForm({ ...form, package_size: e.target.value })}
                  />
                </label>
                <label className="field">
                  Unit *
                  <select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>
                    {settings.units.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Default Manufacturer
                  <input
                    value={form.manufacturer}
                    onChange={(e) => setForm({ ...form, manufacturer: e.target.value })}
                    placeholder="e.g. AgriChem Works (optional)"
                  />
                </label>
                <label className="field">
                  Cost Price ({settings.currency_symbol}) *
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.cost_price}
                    onChange={(e) => setForm({ ...form, cost_price: e.target.value })}
                  />
                </label>
                <label className="field">
                  Selling Price ({settings.currency_symbol}) *
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.selling_price}
                    onChange={(e) => setForm({ ...form, selling_price: e.target.value })}
                  />
                </label>
                <label className="field">
                  Tax Setting
                  <select
                    value={form.tax_setting}
                    onChange={(e) =>
                      setForm({ ...form, tax_setting: e.target.value as 'default' | 'exempt' | 'custom' })
                    }
                  >
                    <option value="default">Shop Default ({settings.default_tax_rate}%)</option>
                    <option value="exempt">Tax Exempt (0%)</option>
                    <option value="custom">Custom Rate (%)</option>
                  </select>
                </label>
                {form.tax_setting === 'custom' && (
                  <label className="field">
                    Custom Tax Rate (%)
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={form.custom_tax_rate}
                      onChange={(e) => setForm({ ...form, custom_tax_rate: e.target.value })}
                    />
                  </label>
                )}
                <label className="field">
                  Reorder Alert Level *
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.reorder_level}
                    onChange={(e) => setForm({ ...form, reorder_level: e.target.value })}
                  />
                </label>
              </div>

              {!editing && (
                <div
                  style={{
                    padding: '12px',
                    borderRadius: '10px',
                    border: '1px solid rgba(34,211,238,0.2)',
                    background: 'rgba(34,211,238,0.05)',
                  }}
                >
                  <div style={{ fontSize: '0.82rem', fontWeight: 600, marginBottom: '8px', color: 'var(--cyan)' }}>
                    Optional Opening Stock (recorded as an opening stock movement)
                  </div>
                  <div className="form-grid">
                    <label className="field">
                      Opening Quantity
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={form.initial_stock}
                        onChange={(e) => setForm({ ...form, initial_stock: e.target.value })}
                      />
                    </label>
                    <label className="field">
                      Initial Batch / Lot #
                      <input
                        value={form.initial_batch_number}
                        onChange={(e) => setForm({ ...form, initial_batch_number: e.target.value })}
                        placeholder="Leave blank if not entered"
                      />
                    </label>
                    <label className="field">
                      Mfg Date
                      <input
                        type="date"
                        value={form.initial_mfg_date}
                        onChange={(e) => setForm({ ...form, initial_mfg_date: e.target.value })}
                      />
                    </label>
                    <label className="field">
                      Expiry Date
                      <input
                        type="date"
                        value={form.initial_expiry_date}
                        onChange={(e) => setForm({ ...form, initial_expiry_date: e.target.value })}
                      />
                    </label>
                  </div>
                </div>
              )}

              {editing && (
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.9rem' }}>
                  <input
                    type="checkbox"
                    checked={form.active}
                    onChange={(e) => setForm({ ...form, active: e.target.checked })}
                    style={{ width: 'auto' }}
                  />
                  Product is active and visible in sales &amp; purchases
                </label>
              )}

              <div className="toolbar" style={{ justifyContent: 'flex-end' }}>
                <button className="btn" type="button" onClick={() => setShowProductModal(false)}>
                  Cancel
                </button>
                <button className="btn btn-primary" type="submit">
                  {editing ? 'Save Changes' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Adjustment Modal (Return / Damage / Expiry / Correction) */}
      {adjustProduct && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="section-header">
              <h3>Adjust Stock — {adjustProduct.name}</h3>
              <button className="btn btn-sm" type="button" onClick={() => setAdjustProduct(null)}>
                Close
              </button>
            </div>
            <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', marginTop: 0 }}>
              Current stock: <strong>{adjustProduct.stock_qty} {adjustProduct.unit}</strong>. Every return, damage, expiry, or manual count correction is saved permanently in Stock Movements.
            </p>
            <form onSubmit={submitAdjustment} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="form-grid">
                <label className="field">
                  Movement Type *
                  <select
                    value={adjustForm.movement_type}
                    onChange={(e) =>
                      setAdjustForm({
                        ...adjustForm,
                        movement_type: e.target.value as 'return' | 'damage' | 'expiry' | 'correction',
                      })
                    }
                  >
                    <option value="return">Customer / Supplier Return (+ adds stock)</option>
                    <option value="damage">Damaged / Spilled (- removes stock)</option>
                    <option value="expiry">Expired Write-off (- removes stock)</option>
                    <option value="correction">Stock Count Correction (+ or -)</option>
                  </select>
                </label>

                <label className="field">
                  Quantity {adjustForm.movement_type === 'correction' ? '(use - for reduction)' : ''} *
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={adjustForm.quantity_change}
                    onChange={(e) => setAdjustForm({ ...adjustForm, quantity_change: e.target.value })}
                  />
                </label>

                <label className="field">
                  Affected Batch (optional)
                  <select
                    value={adjustForm.batch_id}
                    onChange={(e) => setAdjustForm({ ...adjustForm, batch_id: e.target.value })}
                  >
                    <option value="">Product-level only (no specific batch)</option>
                    {batches
                      .filter((b) => b.product_id === adjustProduct.id)
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.batch_number} (Rem: {b.remaining_qty} {adjustProduct.unit}
                          {b.expiry_date ? `, Exp: ${b.expiry_date}` : ''})
                        </option>
                      ))}
                  </select>
                </label>
              </div>

              <label className="field">
                Reason / Note (required) *
                <input
                  required
                  value={adjustForm.reason}
                  onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })}
                  placeholder="e.g. Torn 50kg bag in storage, or physical audit count variance"
                />
              </label>

              {user.role === 'owner' && (
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.86rem', color: 'var(--amber)' }}>
                  <input
                    type="checkbox"
                    checked={adjustForm.allow_negative_override}
                    onChange={(e) => setAdjustForm({ ...adjustForm, allow_negative_override: e.target.checked })}
                    style={{ width: 'auto' }}
                  />
                  Owner override: allow stock to drop below zero if needed
                </label>
              )}

              <div className="toolbar" style={{ justifyContent: 'flex-end' }}>
                <button className="btn" type="button" onClick={() => setAdjustProduct(null)}>
                  Cancel
                </button>
                <button className="btn btn-primary" type="submit">
                  Record Stock Movement
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

