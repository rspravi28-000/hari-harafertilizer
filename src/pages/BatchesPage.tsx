import React, { useEffect, useState } from 'react';
import { apiRequest, formatMoney, todayISO } from '../api';
import type { Batch, Product, ShopArea, ShopSettings, Supplier } from '../types';

interface BatchesPageProps {
  settings: ShopSettings;
}

export const BatchesPage: React.FC<BatchesPageProps> = ({ settings }) => {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [areas, setAreas] = useState<ShopArea[]>([]);
  const [onlyAvailable, setOnlyAvailable] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [editingBatch, setEditingBatch] = useState<Batch | null>(null);
  const [editForm, setEditForm] = useState({
    batch_number: '',
    manufacturer: '',
    area_id: '',
    remaining_qty: '0',
    unit_cost: '0',
    mfg_date: '',
    expiry_date: '',
    notes: '',
  });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [form, setForm] = useState({
    product_id: '',
    area_id: '',
    batch_number: '',
    manufacturer: '',
    supplier_id: '',
    quantity: '0',
    unit_cost: '0',
    mfg_date: '',
    expiry_date: '',
    received_at: todayISO(),
    notes: '',
  });

  const loadData = async () => {
    try {
      const [bRes, pRes, sRes, aRes] = await Promise.all([
        apiRequest<{ batches: Batch[] }>(`/api/batches?available=${onlyAvailable ? '1' : '0'}`),
        apiRequest<{ products: Product[] }>('/api/products'),
        apiRequest<{ suppliers: Supplier[] }>('/api/suppliers'),
        apiRequest<{ areas: ShopArea[] }>('/api/areas'),
      ]);
      setBatches(bRes.batches);
      setProducts(pRes.products.filter((p) => p.active));
      setSuppliers(sRes.suppliers.filter((s) => s.active));
      setAreas(aRes.areas);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load batches.');
    }
  };

  useEffect(() => {
    loadData();
  }, [onlyAvailable]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiRequest('/api/batches', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          product_id: Number(form.product_id),
          area_id: form.area_id ? Number(form.area_id) : null,
          supplier_id: form.supplier_id ? Number(form.supplier_id) : null,
          quantity: Number(form.quantity),
          unit_cost: Number(form.unit_cost),
        }),
      });
      setNotice(`Batch record saved.`);
      setShowAdd(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create batch.');
    }
  };

  const moveBatchArea = async (batchId: number, areaId: number) => {
    setError('');
    setNotice('');
    try {
      const res = await apiRequest<{ area: ShopArea }>(`/api/batches/${batchId}/area`, {
        method: 'PUT',
        body: JSON.stringify({ area_id: areaId }),
      });
      setNotice(`Moved batch to "${res.area.name}".`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not move batch area.');
    }
  };

  const openEditBatch = (b: Batch) => {
    setEditingBatch(b);
    setEditForm({
      batch_number: b.batch_number || '',
      manufacturer: b.manufacturer || '',
      area_id: b.area_id ? String(b.area_id) : '',
      remaining_qty: String(b.remaining_qty),
      unit_cost: String(b.unit_cost),
      mfg_date: b.mfg_date || '',
      expiry_date: b.expiry_date || '',
      notes: b.notes || '',
    });
  };

  const saveEditBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBatch) return;
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/batches/${editingBatch.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...editForm,
          area_id: editForm.area_id ? Number(editForm.area_id) : null,
          remaining_qty: Number(editForm.remaining_qty) || 0,
          unit_cost: Number(editForm.unit_cost) || 0,
        }),
      });
      setNotice(`Updated batch "${editForm.batch_number || `#${editingBatch.id}`}".`);
      setEditingBatch(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update batch.');
    }
  };

  const deleteBatch = async (b: Batch) => {
    if (!window.confirm(`Delete batch "${b.batch_number || `#${b.id}`}"? Product stock will recalculate.`)) return;
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/batches/${b.id}`, { method: 'DELETE' });
      setNotice(`Deleted batch "${b.batch_number || `#${b.id}`}".`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete batch.');
    }
  };

  const today = todayISO();
  const soonDate = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h2 style={{ fontSize: '1.45rem' }}>Batches, Lots &amp; Expiry Tracking</h2>
          <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
            Every stock arrival creates a batch. Missing manufacturer, lot, or date details are clearly flagged—never invented.
          </div>
        </div>
        <div className="toolbar">
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.88rem' }}>
            <input
              type="checkbox"
              checked={onlyAvailable}
              onChange={(e) => setOnlyAvailable(e.target.checked)}
              style={{ width: 'auto' }}
            />
            Show only batches with remaining stock
          </label>
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => {
              const first = products[0];
              const defArea = areas.find((a) => a.code === 'warehouse') || areas[0];
              setForm({
                product_id: first ? String(first.id) : '',
                area_id: defArea ? String(defArea.id) : '',
                batch_number: '',
                manufacturer: first?.manufacturer || '',
                supplier_id: suppliers[0] ? String(suppliers[0].id) : '',
                quantity: '10',
                unit_cost: first ? String(first.cost_price) : '0',
                mfg_date: '',
                expiry_date: '',
                received_at: todayISO(),
                notes: '',
              });
              setShowAdd(true);
            }}
          >
            + Add Batch
          </button>
        </div>
      </div>

      {error && <div className="alert-error">{error}</div>}
      {notice && <div className="alert-success">{notice}</div>}

      <div className="holo-panel">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Lot / Batch #</th>
                <th>Product</th>
                <th>Shop Area</th>
                <th>Manufacturer &amp; Supplier</th>
                <th>Received</th>
                <th>Mfg Date</th>
                <th>Expiry Date</th>
                <th className="num">Initial</th>
                <th className="num">Remaining</th>
                <th className="num">Unit Cost</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {batches.map((b) => {
                const isExpired = b.expiry_date && b.expiry_date < today;
                const isSoon = b.expiry_date && !isExpired && b.expiry_date <= soonDate;
                return (
                  <tr key={b.id}>
                    <td className="mono">
                      {b.batch_number ? (
                        <strong>{b.batch_number}</strong>
                      ) : (
                        <span className="pill pill-amber">Missing Lot #</span>
                      )}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{b.product_name}</div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--cyan)' }}>
                        {b.sku} {b.npk_grade ? `• ${b.npk_grade}` : ''}
                      </div>
                    </td>
                    <td>
                      <select
                        aria-label={`Shop area for batch ${b.batch_number || b.id}`}
                        value={b.area_id ? String(b.area_id) : ''}
                        onChange={(e) => {
                          if (e.target.value) moveBatchArea(b.id, Number(e.target.value));
                        }}
                        style={{ minWidth: '145px', padding: '5px 8px', minHeight: '34px', fontSize: '0.82rem' }}
                      >
                        <option value="">Unassigned</option>
                        {areas.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <div>
                        {b.manufacturer ? (
                          b.manufacturer
                        ) : (
                          <span className="pill pill-amber">Missing Manufacturer</span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        Supplier: {b.supplier_name || 'Not entered'}
                      </div>
                    </td>
                    <td>{b.received_at}</td>
                    <td>
                      {b.mfg_date ? (
                        b.mfg_date
                      ) : (
                        <span className="pill pill-amber">Not entered</span>
                      )}
                    </td>
                    <td>
                      {b.expiry_date ? (
                        <span className={`pill ${isExpired ? 'pill-rose' : isSoon ? 'pill-amber' : 'pill-cyan'}`}>
                          {b.expiry_date} {isExpired ? '(Expired)' : isSoon ? '(Expiring Soon)' : ''}
                        </span>
                      ) : (
                        <span className="pill pill-amber">Not entered</span>
                      )}
                    </td>
                    <td className="num">
                      {b.initial_qty} {b.unit}
                    </td>
                    <td className="num">
                      <span className={`pill ${b.remaining_qty > 0 ? 'pill-lime' : 'pill-amber'}`}>
                        {b.remaining_qty} {b.unit}
                      </span>
                    </td>
                    <td className="num">{formatMoney(b.unit_cost, settings)}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button className="btn btn-sm" type="button" onClick={() => openEditBatch(b)}>
                          Edit
                        </button>
                        <button className="btn btn-sm btn-danger" type="button" onClick={() => deleteBatch(b)}>
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {batches.length === 0 && (
                <tr>
                  <td colSpan={11} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '24px' }}>
                    No batches match the current filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editingBatch && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="section-header">
              <h3>Edit Batch — {editingBatch.batch_number || `#${editingBatch.id}`}</h3>
              <button className="btn btn-sm" type="button" onClick={() => setEditingBatch(null)}>
                Close
              </button>
            </div>
            <form onSubmit={saveEditBatch} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="form-grid">
                <label className="field">
                  Lot / Batch Number
                  <input
                    value={editForm.batch_number}
                    onChange={(e) => setEditForm({ ...editForm, batch_number: e.target.value })}
                  />
                </label>
                <label className="field">
                  Manufacturer
                  <input
                    value={editForm.manufacturer}
                    onChange={(e) => setEditForm({ ...editForm, manufacturer: e.target.value })}
                  />
                </label>
                <label className="field">
                  Shop Area
                  <select
                    value={editForm.area_id}
                    onChange={(e) => setEditForm({ ...editForm, area_id: e.target.value })}
                  >
                    <option value="">Unassigned</option>
                    {areas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Remaining Quantity
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={editForm.remaining_qty}
                    onChange={(e) => setEditForm({ ...editForm, remaining_qty: e.target.value })}
                  />
                </label>
                <label className="field">
                  Unit Cost ({settings.currency_symbol})
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={editForm.unit_cost}
                    onChange={(e) => setEditForm({ ...editForm, unit_cost: e.target.value })}
                  />
                </label>
                <label className="field">
                  Mfg Date
                  <input
                    type="date"
                    value={editForm.mfg_date}
                    onChange={(e) => setEditForm({ ...editForm, mfg_date: e.target.value })}
                  />
                </label>
                <label className="field">
                  Expiry Date
                  <input
                    type="date"
                    value={editForm.expiry_date}
                    onChange={(e) => setEditForm({ ...editForm, expiry_date: e.target.value })}
                  />
                </label>
                <label className="field">
                  Notes
                  <input
                    value={editForm.notes}
                    onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                  />
                </label>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button className="btn" type="button" onClick={() => setEditingBatch(null)}>
                  Cancel
                </button>
                <button className="btn btn-primary" type="submit">
                  Save Batch Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showAdd && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="section-header">
              <h3>Add Stock Batch</h3>
              <button className="btn btn-sm" type="button" onClick={() => setShowAdd(false)}>
                Close
              </button>
            </div>
            <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="form-grid">
                <label className="field">
                  Product *
                  <select
                    required
                    value={form.product_id}
                    onChange={(e) => {
                      const prod = products.find((p) => p.id === Number(e.target.value));
                      setForm({
                        ...form,
                        product_id: e.target.value,
                        unit_cost: prod ? String(prod.cost_price) : form.unit_cost,
                        manufacturer: prod?.manufacturer || form.manufacturer,
                      });
                    }}
                  >
                    <option value="">Select product...</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.sku})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Shop Area *
                  <select
                    required
                    value={form.area_id}
                    onChange={(e) => setForm({ ...form, area_id: e.target.value })}
                  >
                    {areas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Lot / Batch Number (leave blank if missing)
                  <input
                    value={form.batch_number}
                    onChange={(e) => setForm({ ...form, batch_number: e.target.value })}
                    placeholder="e.g. LOT-2026-A1"
                  />
                </label>
                <label className="field">
                  Manufacturer
                  <input
                    value={form.manufacturer}
                    onChange={(e) => setForm({ ...form, manufacturer: e.target.value })}
                    placeholder="Manufacturer name"
                  />
                </label>
                <label className="field">
                  Supplier
                  <select
                    value={form.supplier_id}
                    onChange={(e) => setForm({ ...form, supplier_id: e.target.value })}
                  >
                    <option value="">Not selected</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Quantity *
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.quantity}
                    onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                  />
                </label>
                <label className="field">
                  Unit Cost ({settings.currency_symbol}) *
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.unit_cost}
                    onChange={(e) => setForm({ ...form, unit_cost: e.target.value })}
                  />
                </label>
                <label className="field">
                  Manufacturing Date (when applicable)
                  <input
                    type="date"
                    value={form.mfg_date}
                    onChange={(e) => setForm({ ...form, mfg_date: e.target.value })}
                  />
                </label>
                <label className="field">
                  Expiry Date (when applicable)
                  <input
                    type="date"
                    value={form.expiry_date}
                    onChange={(e) => setForm({ ...form, expiry_date: e.target.value })}
                  />
                </label>
                <label className="field">
                  Date Received *
                  <input
                    type="date"
                    required
                    value={form.received_at}
                    onChange={(e) => setForm({ ...form, received_at: e.target.value })}
                  />
                </label>
              </div>
              <label className="field">
                Notes
                <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </label>
              <div className="toolbar" style={{ justifyContent: 'flex-end' }}>
                <button className="btn" type="button" onClick={() => setShowAdd(false)}>
                  Cancel
                </button>
                <button className="btn btn-primary" type="submit">
                  Save Batch &amp; Add Stock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
