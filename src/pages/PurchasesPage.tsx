import React, { useEffect, useState } from 'react';
import { apiRequest, formatMoney, todayISO } from '../api';
import type { Product, Purchase, ShopArea, ShopSettings, Supplier } from '../types';

interface PurchasesPageProps {
  settings: ShopSettings;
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

interface DraftStockLine {
  mode: 'existing' | 'new';
  product_id: string;
  new_name: string;
  new_sku: string;
  new_category: string;
  new_npk_grade: string;
  new_package_size: string;
  new_unit: string;
  new_selling_price: string;
  new_reorder_level: string;
  area_id: string;
  manufacturer: string;
  batch_number: string;
  mfg_date: string;
  expiry_date: string;
  quantity: string;
  unit_cost: string;
}

export const PurchasesPage: React.FC<PurchasesPageProps> = ({ settings }) => {
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [areas, setAreas] = useState<ShopArea[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [header, setHeader] = useState({
    supplier_id: '',
    invoice_no: '',
    purchase_date: todayISO(),
    tax_amount: '0',
    paid_amount: '0',
    update_cost_price: true,
    notes: '',
  });
  const [items, setItems] = useState<DraftStockLine[]>([]);

  const loadData = async () => {
    try {
      const [puRes, sRes, pRes, aRes] = await Promise.all([
        apiRequest<{ purchases: Purchase[] }>('/api/purchases'),
        apiRequest<{ suppliers: Supplier[] }>('/api/suppliers'),
        apiRequest<{ products: Product[] }>('/api/products'),
        apiRequest<{ areas: ShopArea[] }>('/api/areas'),
      ]);
      setPurchases(puRes.purchases);
      setSuppliers(sRes.suppliers.filter((s) => s.active));
      setProducts(pRes.products.filter((p) => p.active));
      setAreas(aRes.areas);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load purchases.');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const defaultReceivingAreaId = () => {
    const rec = areas.find((a) => a.code === 'receiving') || areas[0];
    return rec ? String(rec.id) : '';
  };

  const makeBlankLine = (prod?: Product): DraftStockLine => ({
    mode: prod ? 'existing' : 'new',
    product_id: prod ? String(prod.id) : '',
    new_name: '',
    new_sku: '',
    new_category: 'NPK Complex',
    new_npk_grade: '',
    new_package_size: '50',
    new_unit: settings.units[0] || 'kg',
    new_selling_price: '0',
    new_reorder_level: '10',
    area_id: defaultReceivingAreaId(),
    manufacturer: prod?.manufacturer || '',
    batch_number: '',
    mfg_date: '',
    expiry_date: '',
    quantity: '10',
    unit_cost: prod ? String(prod.cost_price) : '0',
  });

  const openAddStockModal = () => {
    const firstProd = products[0];
    setHeader({
      supplier_id: suppliers[0] ? String(suppliers[0].id) : '',
      invoice_no: `ARR-${Date.now().toString(36).toUpperCase().slice(-5)}`,
      purchase_date: todayISO(),
      tax_amount: '0',
      paid_amount: '0',
      update_cost_price: true,
      notes: '',
    });
    setItems([makeBlankLine(firstProd)]);
    setShowModal(true);
  };

  const subtotal = items.reduce((sum, it) => {
    const q = Number(it.quantity) || 0;
    const c = Number(it.unit_cost) || 0;
    return sum + q * c;
  }, 0);
  const total = subtotal + (Number(header.tax_amount) || 0);

  const missingFlags = items.flatMap((it, idx) => {
    const flags: string[] = [];
    if (!it.manufacturer.trim()) flags.push(`Line ${idx + 1}: Manufacturer`);
    if (!it.batch_number.trim()) flags.push(`Line ${idx + 1}: Lot/Batch #`);
    if (!it.mfg_date.trim()) flags.push(`Line ${idx + 1}: Mfg Date`);
    if (!it.expiry_date.trim()) flags.push(`Line ${idx + 1}: Expiry Date`);
    return flags;
  });

  const submitPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiRequest('/api/purchases', {
        method: 'POST',
        body: JSON.stringify({
          supplier_id: header.supplier_id ? Number(header.supplier_id) : null,
          invoice_no: header.invoice_no,
          purchase_date: header.purchase_date,
          tax_amount: Number(header.tax_amount) || 0,
          paid_amount: Number(header.paid_amount) || 0,
          update_cost_price: header.update_cost_price,
          notes: header.notes,
          items: items.map((it) =>
            it.mode === 'new'
              ? {
                  new_product: {
                    name: it.new_name,
                    sku: it.new_sku,
                    category: it.new_category,
                    npk_grade: it.new_npk_grade,
                    package_size: Number(it.new_package_size) || 1,
                    unit: it.new_unit,
                    manufacturer: it.manufacturer,
                    selling_price: Number(it.new_selling_price) || 0,
                    reorder_level: Number(it.new_reorder_level) || 10,
                  },
                  manufacturer: it.manufacturer,
                  area_id: it.area_id ? Number(it.area_id) : null,
                  batch_number: it.batch_number,
                  mfg_date: it.mfg_date,
                  expiry_date: it.expiry_date,
                  quantity: Number(it.quantity),
                  unit_cost: Number(it.unit_cost),
                }
              : {
                  product_id: Number(it.product_id),
                  area_id: it.area_id ? Number(it.area_id) : null,
                  manufacturer: it.manufacturer,
                  batch_number: it.batch_number,
                  mfg_date: it.mfg_date,
                  expiry_date: it.expiry_date,
                  quantity: Number(it.quantity),
                  unit_cost: Number(it.unit_cost),
                }
          ),
        }),
      });
      setNotice(`Stock arrival "${header.invoice_no}" saved. Batch records created and inventory increased.`);
      setShowModal(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record stock arrival.');
    }
  };

  const deletePurchase = async (pu: Purchase) => {
    if (!window.confirm(`Delete purchase "${pu.invoice_no}" and its linked batches?`)) return;
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/purchases/${pu.id}`, { method: 'DELETE' });
      setNotice(`Removed purchase "${pu.invoice_no}".`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove purchase.');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h2 style={{ fontSize: '1.45rem' }}>Add Stock &amp; Purchases</h2>
          <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
            Every stock arrival creates a linked batch record with manufacturer, lot number, manufacturing date, and expiry date.
          </div>
        </div>
        <button className="btn btn-primary" type="button" onClick={openAddStockModal}>
          + Add Stock / Receive Purchase
        </button>
      </div>

      {error && <div className="alert-error">{error}</div>}
      {notice && <div className="alert-success">{notice}</div>}

      <div className="holo-panel">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Invoice / Ref #</th>
                <th>Date Received</th>
                <th>Supplier</th>
                <th>Received Batches &amp; Details</th>
                <th className="num">Total</th>
                <th className="num">Paid</th>
                <th>By</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {purchases.map((pu) => (
                <tr key={pu.id}>
                  <td className="mono" style={{ fontWeight: 600 }}>
                    {pu.invoice_no}
                  </td>
                  <td>{pu.purchase_date}</td>
                  <td>{pu.supplier_name || 'Not entered'}</td>
                  <td>
                    {(pu.items || []).map((it, idx) => (
                      <div key={idx} style={{ fontSize: '0.82rem', marginBottom: '4px' }}>
                        <strong>{it.product_name}</strong>: +{it.quantity} {it.unit} @ {formatMoney(it.unit_cost, settings)}
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          Area: <span style={{ color: 'var(--cyan)' }}>{it.area_name || 'Unassigned'}</span>
                          {' • '}Lot: {it.batch_number ? <span className="mono">{it.batch_number}</span> : <span style={{ color: 'var(--amber)' }}>Not entered</span>}
                          {' • '}Mfr: {it.manufacturer ? it.manufacturer : <span style={{ color: 'var(--amber)' }}>Not entered</span>}
                          {' • '}Mfg: {it.mfg_date ? it.mfg_date : <span style={{ color: 'var(--amber)' }}>Not entered</span>}
                          {' • '}Exp: {it.expiry_date ? it.expiry_date : <span style={{ color: 'var(--amber)' }}>Not entered</span>}
                        </div>
                      </div>
                    ))}
                  </td>
                  <td className="num" style={{ fontWeight: 600 }}>
                    {formatMoney(pu.total_amount, settings)}
                  </td>
                  <td className="num">{formatMoney(pu.paid_amount, settings)}</td>
                  <td>{pu.created_by}</td>
                  <td>
                    <button className="btn btn-sm btn-danger" type="button" onClick={() => deletePurchase(pu)}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card" style={{ maxWidth: '880px' }}>
            <div className="section-header">
              <h3>Add Stock — Record Supplier Arrival &amp; Batches</h3>
              <button className="btn btn-sm" type="button" onClick={() => setShowModal(false)}>
                Close
              </button>
            </div>
            <form onSubmit={submitPurchase} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="form-grid">
                <label className="field">
                  Supplier
                  <select
                    value={header.supplier_id}
                    onChange={(e) => setHeader({ ...header, supplier_id: e.target.value })}
                  >
                    <option value="">Not selected / Direct arrival</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Invoice / Arrival Ref # *
                  <input
                    required
                    value={header.invoice_no}
                    onChange={(e) => setHeader({ ...header, invoice_no: e.target.value })}
                  />
                </label>
                <label className="field">
                  Date Received *
                  <input
                    type="date"
                    required
                    value={header.purchase_date}
                    onChange={(e) => setHeader({ ...header, purchase_date: e.target.value })}
                  />
                </label>
              </div>

              <div>
                <div className="section-header" style={{ marginBottom: '8px' }}>
                  <strong style={{ fontSize: '0.94rem' }}>Received Products &amp; Batch Records</strong>
                  <button
                    className="btn btn-sm"
                    type="button"
                    onClick={() => setItems([...items, makeBlankLine(products[0])])}
                  >
                    + Add Another Product Line
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {items.map((it, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: '12px',
                        borderRadius: '11px',
                        border: '1px solid var(--border-holo)',
                        background: 'var(--bg-subcard)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <div className="toolbar">
                          <button
                            type="button"
                            className={`btn btn-sm ${it.mode === 'existing' ? 'btn-primary' : ''}`}
                            onClick={() => {
                              const copy = [...items];
                              copy[idx] = { ...copy[idx], mode: 'existing' };
                              setItems(copy);
                            }}
                          >
                            Existing Product
                          </button>
                          <button
                            type="button"
                            className={`btn btn-sm ${it.mode === 'new' ? 'btn-primary' : ''}`}
                            onClick={() => {
                              const copy = [...items];
                              copy[idx] = { ...copy[idx], mode: 'new' };
                              setItems(copy);
                            }}
                          >
                            + New Product
                          </button>
                        </div>
                        <button
                          className="btn btn-sm btn-danger"
                          type="button"
                          disabled={items.length === 1}
                          onClick={() => setItems(items.filter((_, i) => i !== idx))}
                        >
                          Remove Line
                        </button>
                      </div>

                      {it.mode === 'existing' ? (
                        <label className="field">
                          Select Product *
                          <select
                            required
                            value={it.product_id}
                            onChange={(e) => {
                              const prod = products.find((p) => p.id === Number(e.target.value));
                              const copy = [...items];
                              copy[idx] = {
                                ...copy[idx],
                                product_id: e.target.value,
                                unit_cost: prod ? String(prod.cost_price) : copy[idx].unit_cost,
                                manufacturer: prod?.manufacturer || copy[idx].manufacturer,
                              };
                              setItems(copy);
                            }}
                          >
                            <option value="">Choose fertilizer product...</option>
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({p.npk_grade || p.sku} • {p.package_size} {p.unit})
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : (
                        <div className="form-grid">
                          <label className="field">
                            New Product Name *
                            <input
                              required
                              value={it.new_name}
                              onChange={(e) => {
                                const copy = [...items];
                                copy[idx] = { ...copy[idx], new_name: e.target.value };
                                setItems(copy);
                              }}
                              placeholder="e.g. Potash MOP 60%"
                            />
                          </label>
                          <label className="field">
                            SKU / Code *
                            <input
                              required
                              value={it.new_sku}
                              onChange={(e) => {
                                const copy = [...items];
                                copy[idx] = { ...copy[idx], new_sku: e.target.value };
                                setItems(copy);
                              }}
                              placeholder="e.g. FER-MOP-60"
                            />
                          </label>
                          <label className="field">
                            Category *
                            <select
                              value={it.new_category}
                              onChange={(e) => {
                                const copy = [...items];
                                copy[idx] = { ...copy[idx], new_category: e.target.value };
                                setItems(copy);
                              }}
                            >
                              {CATEGORIES.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="field">
                            Grade / Composition
                            <input
                              value={it.new_npk_grade}
                              onChange={(e) => {
                                const copy = [...items];
                                copy[idx] = { ...copy[idx], new_npk_grade: e.target.value };
                                setItems(copy);
                              }}
                              placeholder="e.g. 0-0-60"
                            />
                          </label>
                          <label className="field">
                            Package Size *
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              required
                              value={it.new_package_size}
                              onChange={(e) => {
                                const copy = [...items];
                                copy[idx] = { ...copy[idx], new_package_size: e.target.value };
                                setItems(copy);
                              }}
                            />
                          </label>
                          <label className="field">
                            Unit *
                            <select
                              value={it.new_unit}
                              onChange={(e) => {
                                const copy = [...items];
                                copy[idx] = { ...copy[idx], new_unit: e.target.value };
                                setItems(copy);
                              }}
                            >
                              {settings.units.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="field">
                            Selling Price ({settings.currency_symbol}) *
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              required
                              value={it.new_selling_price}
                              onChange={(e) => {
                                const copy = [...items];
                                copy[idx] = { ...copy[idx], new_selling_price: e.target.value };
                                setItems(copy);
                              }}
                            />
                          </label>
                          <label className="field">
                            Reorder Level
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={it.new_reorder_level}
                              onChange={(e) => {
                                const copy = [...items];
                                copy[idx] = { ...copy[idx], new_reorder_level: e.target.value };
                                setItems(copy);
                              }}
                            />
                          </label>
                        </div>
                      )}

                      <div className="form-grid">
                        <label className="field">
                          Store in Shop Area *
                          <select
                            required
                            value={it.area_id}
                            onChange={(e) => {
                              const copy = [...items];
                              copy[idx] = { ...copy[idx], area_id: e.target.value };
                              setItems(copy);
                            }}
                          >
                            {areas.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="field">
                          Manufacturer
                          <input
                            value={it.manufacturer}
                            onChange={(e) => {
                              const copy = [...items];
                              copy[idx] = { ...copy[idx], manufacturer: e.target.value };
                              setItems(copy);
                            }}
                            placeholder="Leave blank if unknown"
                          />
                        </label>
                        <label className="field">
                          Lot / Batch Number
                          <input
                            value={it.batch_number}
                            onChange={(e) => {
                              const copy = [...items];
                              copy[idx] = { ...copy[idx], batch_number: e.target.value };
                              setItems(copy);
                            }}
                            placeholder="Leave blank if missing"
                          />
                        </label>
                        <label className="field">
                          Manufacturing Date
                          <input
                            type="date"
                            value={it.mfg_date}
                            onChange={(e) => {
                              const copy = [...items];
                              copy[idx] = { ...copy[idx], mfg_date: e.target.value };
                              setItems(copy);
                            }}
                          />
                        </label>
                        <label className="field">
                          Expiry Date
                          <input
                            type="date"
                            value={it.expiry_date}
                            onChange={(e) => {
                              const copy = [...items];
                              copy[idx] = { ...copy[idx], expiry_date: e.target.value };
                              setItems(copy);
                            }}
                          />
                        </label>
                        <label className="field">
                          Quantity Received *
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            required
                            value={it.quantity}
                            onChange={(e) => {
                              const copy = [...items];
                              copy[idx] = { ...copy[idx], quantity: e.target.value };
                              setItems(copy);
                            }}
                          />
                        </label>
                        <label className="field">
                          Purchase Cost / Unit ({settings.currency_symbol}) *
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            required
                            value={it.unit_cost}
                            onChange={(e) => {
                              const copy = [...items];
                              copy[idx] = { ...copy[idx], unit_cost: e.target.value };
                              setItems(copy);
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {missingFlags.length > 0 && (
                <div className="banner" style={{ fontSize: '0.82rem' }}>
                  <div>
                    <strong>Missing optional batch details will be flagged (not auto-filled):</strong>{' '}
                    {missingFlags.slice(0, 6).join(', ')}
                    {missingFlags.length > 6 ? ` (+${missingFlags.length - 6} more)` : ''}
                  </div>
                </div>
              )}

              <div className="form-grid">
                <label className="field">
                  Purchase Tax ({settings.currency_symbol})
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={header.tax_amount}
                    onChange={(e) => setHeader({ ...header, tax_amount: e.target.value })}
                  />
                </label>
                <label className="field">
                  Amount Paid Now ({settings.currency_symbol})
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={header.paid_amount}
                    onChange={(e) => setHeader({ ...header, paid_amount: e.target.value })}
                  />
                </label>
                <label className="field">
                  Notes
                  <input value={header.notes} onChange={(e) => setHeader({ ...header, notes: e.target.value })} />
                </label>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.86rem' }}>
                <input
                  type="checkbox"
                  checked={header.update_cost_price}
                  onChange={(e) => setHeader({ ...header, update_cost_price: e.target.checked })}
                  style={{ width: 'auto' }}
                />
                Update each product&apos;s standard cost price from this arrival
              </label>

              <div className="section-header" style={{ marginBottom: 0, paddingTop: '10px', borderTop: '1px solid rgba(34,211,238,0.16)' }}>
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Subtotal:</span>{' '}
                  <strong>{formatMoney(subtotal, settings)}</strong> &nbsp;•&nbsp;{' '}
                  <span style={{ color: 'var(--text-muted)' }}>Total:</span>{' '}
                  <strong style={{ color: 'var(--lime)', fontSize: '1.1rem' }}>{formatMoney(total, settings)}</strong>
                </div>
                <div className="toolbar">
                  <button className="btn" type="button" onClick={() => setShowModal(false)}>
                    Cancel
                  </button>
                  <button className="btn btn-primary" type="submit">
                    Save Arrival &amp; Create Batches
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
