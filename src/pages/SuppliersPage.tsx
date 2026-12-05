import React, { useEffect, useState } from 'react';
import { apiRequest, formatMoney } from '../api';
import type { Purchase, ShopSettings, Supplier } from '../types';

interface SuppliersPageProps {
  settings: ShopSettings;
}

export const SuppliersPage: React.FC<SuppliersPageProps> = ({ settings }) => {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [historySupplier, setHistorySupplier] = useState<Supplier | null>(null);
  const [historyPurchases, setHistoryPurchases] = useState<Purchase[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [form, setForm] = useState({
    name: '',
    contact_person: '',
    phone: '',
    email: '',
    address: '',
    notes: '',
  });

  const loadSuppliers = async () => {
    try {
      const res = await apiRequest<{ suppliers: Supplier[] }>('/api/suppliers');
      setSuppliers(res.suppliers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load suppliers.');
    }
  };

  useEffect(() => {
    loadSuppliers();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', contact_person: '', phone: '', email: '', address: '', notes: '' });
    setShowModal(true);
  };

  const openEdit = (s: Supplier) => {
    setEditing(s);
    setForm({
      name: s.name,
      contact_person: s.contact_person,
      phone: s.phone,
      email: s.email,
      address: s.address,
      notes: s.notes,
    });
    setShowModal(true);
  };

  const saveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      if (editing) {
        await apiRequest(`/api/suppliers/${editing.id}`, { method: 'PUT', body: JSON.stringify(form) });
        setNotice(`Updated supplier "${form.name}".`);
      } else {
        await apiRequest('/api/suppliers', { method: 'POST', body: JSON.stringify(form) });
        setNotice(`Added supplier "${form.name}".`);
      }
      setShowModal(false);
      await loadSuppliers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save supplier.');
    }
  };

  const deleteSupplier = async (s: Supplier) => {
    if (!window.confirm(`Delete supplier "${s.name}"?`)) return;
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/suppliers/${s.id}`, { method: 'DELETE' });
      setNotice(`Deleted supplier "${s.name}".`);
      await loadSuppliers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete supplier.');
    }
  };

  const viewHistory = async (s: Supplier) => {
    try {
      const res = await apiRequest<{ purchases: Purchase[] }>(`/api/purchases?supplier_id=${s.id}`);
      setHistorySupplier(s);
      setHistoryPurchases(res.purchases);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load supplier purchases.');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h2 style={{ fontSize: '1.45rem' }}>Suppliers &amp; Distributors</h2>
          <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
            Keep fertilizer supplier contacts and review purchase history per vendor.
          </div>
        </div>
        <button className="btn btn-primary" type="button" onClick={openCreate}>
          + Add Supplier
        </button>
      </div>

      {error && <div className="alert-error">{error}</div>}
      {notice && <div className="alert-success">{notice}</div>}

      <div className="holo-panel">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Supplier</th>
                <th>Contact</th>
                <th>Phone / Email</th>
                <th>Address</th>
                <th className="num">Orders</th>
                <th className="num">Total Purchased</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {suppliers.map((s) => (
                <tr key={s.id}>
                  <td style={{ fontWeight: 600 }}>{s.name}</td>
                  <td>{s.contact_person || '—'}</td>
                  <td>
                    <div>{s.phone || '—'}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{s.email}</div>
                  </td>
                  <td>{s.address || '—'}</td>
                  <td className="num">{s.purchase_count || 0}</td>
                  <td className="num">{formatMoney(s.total_purchased || 0, settings)}</td>
                  <td>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button className="btn btn-sm" type="button" onClick={() => viewHistory(s)}>
                        Purchase History
                      </button>
                      <button className="btn btn-sm" type="button" onClick={() => openEdit(s)}>
                        Edit
                      </button>
                      <button className="btn btn-sm btn-danger" type="button" onClick={() => deleteSupplier(s)}>
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="section-header">
              <h3>{editing ? `Edit ${editing.name}` : 'Add Supplier'}</h3>
              <button className="btn btn-sm" type="button" onClick={() => setShowModal(false)}>
                Close
              </button>
            </div>
            <form onSubmit={saveSupplier} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="form-grid">
                <label className="field">
                  Supplier Name *
                  <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                </label>
                <label className="field">
                  Contact Person
                  <input
                    value={form.contact_person}
                    onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
                  />
                </label>
                <label className="field">
                  Phone
                  <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                </label>
                <label className="field">
                  Email
                  <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                </label>
              </div>
              <label className="field">
                Address
                <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
              </label>
              <label className="field">
                Notes
                <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </label>
              <div className="toolbar" style={{ justifyContent: 'flex-end' }}>
                <button className="btn" type="button" onClick={() => setShowModal(false)}>
                  Cancel
                </button>
                <button className="btn btn-primary" type="submit">
                  Save Supplier
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {historySupplier && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card" style={{ maxWidth: '760px' }}>
            <div className="section-header">
              <h3>Purchase History — {historySupplier.name}</h3>
              <button className="btn btn-sm" type="button" onClick={() => setHistorySupplier(null)}>
                Close
              </button>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Invoice #</th>
                    <th>Date</th>
                    <th>Items</th>
                    <th className="num">Total</th>
                    <th className="num">Paid</th>
                  </tr>
                </thead>
                <tbody>
                  {historyPurchases.map((pu) => (
                    <tr key={pu.id}>
                      <td className="mono">{pu.invoice_no}</td>
                      <td>{pu.purchase_date}</td>
                      <td>
                        {(pu.items || []).map((it, idx) => (
                          <div key={idx} style={{ fontSize: '0.8rem' }}>
                            {it.product_name} (+{it.quantity} {it.unit})
                          </div>
                        ))}
                      </td>
                      <td className="num">{formatMoney(pu.total_amount, settings)}</td>
                      <td className="num">{formatMoney(pu.paid_amount, settings)}</td>
                    </tr>
                  ))}
                  {historyPurchases.length === 0 && (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                        No purchase orders recorded from this supplier yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

