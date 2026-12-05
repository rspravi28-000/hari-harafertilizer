import React, { useEffect, useState } from 'react';
import { apiRequest, formatMoney, todayISO } from '../api';
import type { Customer, Sale, ShopSettings } from '../types';

interface CustomersPageProps {
  settings: ShopSettings;
  initialSearch?: string;
  jumpStamp?: number;
}

interface CustomerPayment {
  id: number;
  amount: number;
  payment_method: string;
  payment_date: string;
  notes: string;
  created_by: string;
}

export const CustomersPage: React.FC<CustomersPageProps> = ({ settings, initialSearch, jumpStamp }) => {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState(initialSearch || '');

  useEffect(() => {
    if (initialSearch !== undefined) {
      setSearch(initialSearch);
    }
  }, [initialSearch, jumpStamp]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Add/Edit modal
  const [editing, setEditing] = useState<Customer | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    address: '',
    credit_limit: '0',
    notes: '',
  });

  // Payment modal
  const [payTarget, setPayTarget] = useState<Customer | null>(null);
  const [payForm, setPayForm] = useState({
    amount: '',
    payment_method: settings.payment_methods.find((m) => !m.toLowerCase().includes('credit')) || 'Cash',
    payment_date: todayISO(),
    notes: '',
  });

  // Ledger modal
  const [ledger, setLedger] = useState<{ customer: Customer; sales: Sale[]; payments: CustomerPayment[] } | null>(null);

  const loadCustomers = async () => {
    try {
      const res = await apiRequest<{ customers: Customer[] }>('/api/customers');
      setCustomers(res.customers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load customers.');
    }
  };

  useEffect(() => {
    loadCustomers();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', phone: '', email: '', address: '', credit_limit: '0', notes: '' });
    setShowForm(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setForm({
      name: c.name,
      phone: c.phone,
      email: c.email,
      address: c.address,
      credit_limit: String(c.credit_limit),
      notes: c.notes,
    });
    setShowForm(true);
  };

  const saveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const payload = { ...form, credit_limit: Number(form.credit_limit) || 0 };
      if (editing) {
        await apiRequest(`/api/customers/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        setNotice(`Updated customer "${form.name}".`);
      } else {
        await apiRequest('/api/customers', { method: 'POST', body: JSON.stringify(payload) });
        setNotice(`Added customer "${form.name}".`);
      }
      setShowForm(false);
      await loadCustomers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save customer.');
    }
  };

  const deleteCustomer = async (c: Customer) => {
    if (!window.confirm(`Delete customer "${c.name}"?`)) return;
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/customers/${c.id}`, { method: 'DELETE' });
      setNotice(`Deleted customer "${c.name}".`);
      await loadCustomers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete customer.');
    }
  };

  const submitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/customers/${payTarget.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(payForm.amount),
          payment_method: payForm.payment_method,
          payment_date: payForm.payment_date,
          notes: payForm.notes,
        }),
      });
      setNotice(`Recorded payment of ${formatMoney(payForm.amount, settings)} from ${payTarget.name}.`);
      setPayTarget(null);
      await loadCustomers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment.');
    }
  };

  const openLedger = async (id: number) => {
    try {
      const res = await apiRequest<{ customer: Customer; sales: Sale[]; payments: CustomerPayment[] }>(
        `/api/customers/${id}`
      );
      setLedger(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load customer ledger.');
    }
  };

  const filtered = customers.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q) || c.address.toLowerCase().includes(q);
  });

  const totalOutstanding = customers.reduce((s, c) => s + Number(c.outstanding_balance || 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h2 style={{ fontSize: '1.45rem' }}>Customers &amp; Credit Accounts</h2>
          <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
            Total receivable balance: <strong style={{ color: 'var(--amber)' }}>{formatMoney(totalOutstanding, settings)}</strong>
          </div>
        </div>
        <button className="btn btn-primary" type="button" onClick={openCreate}>
          + Add Customer
        </button>
      </div>

      {error && <div className="alert-error">{error}</div>}
      {notice && <div className="alert-success">{notice}</div>}

      <div className="holo-panel">
        <input
          type="search"
          placeholder="Search customer by name, phone, or village/address..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ maxWidth: '380px', marginBottom: '14px' }}
        />

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Customer</th>
                <th>Phone &amp; Address</th>
                <th className="num">Credit Limit</th>
                <th className="num">Total Billed</th>
                <th className="num">Balance Due</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => {
                const due = Number(c.outstanding_balance || 0);
                return (
                  <tr key={c.id}>
                    <td style={{ fontWeight: 600 }}>{c.name}</td>
                    <td>
                      <div>{c.phone || '—'}</div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{c.address || ''}</div>
                    </td>
                    <td className="num">{formatMoney(c.credit_limit, settings)}</td>
                    <td className="num">{formatMoney(c.total_billed || 0, settings)}</td>
                    <td className="num">
                      {due > 0.005 ? (
                        <span className="pill pill-amber">{formatMoney(due, settings)}</span>
                      ) : (
                        <span className="pill pill-lime">Settled</span>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        {due > 0.005 && (
                          <button
                            className="btn btn-sm btn-primary"
                            type="button"
                            onClick={() => {
                              setPayTarget(c);
                              setPayForm({
                                amount: String(due),
                                payment_method:
                                  settings.payment_methods.find((m) => !m.toLowerCase().includes('credit')) || 'Cash',
                                payment_date: todayISO(),
                                notes: '',
                              });
                            }}
                          >
                            Record Payment
                          </button>
                        )}
                        <button className="btn btn-sm" type="button" onClick={() => openLedger(c.id)}>
                          Ledger
                        </button>
                        <button className="btn btn-sm" type="button" onClick={() => openEdit(c)}>
                          Edit
                        </button>
                        <button className="btn btn-sm btn-danger" type="button" onClick={() => deleteCustomer(c)}>
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Customer Modal */}
      {showForm && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="section-header">
              <h3>{editing ? `Edit ${editing.name}` : 'Add New Customer'}</h3>
              <button className="btn btn-sm" type="button" onClick={() => setShowForm(false)}>
                Close
              </button>
            </div>
            <form onSubmit={saveCustomer} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="form-grid">
                <label className="field">
                  Name / Farm Name *
                  <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                </label>
                <label className="field">
                  Phone
                  <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                </label>
                <label className="field">
                  Email
                  <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                </label>
                <label className="field">
                  Credit Limit ({settings.currency_symbol})
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.credit_limit}
                    onChange={(e) => setForm({ ...form, credit_limit: e.target.value })}
                  />
                </label>
              </div>
              <label className="field">
                Village / Address
                <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
              </label>
              <label className="field">
                Notes
                <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </label>
              <div className="toolbar" style={{ justifyContent: 'flex-end' }}>
                <button className="btn" type="button" onClick={() => setShowForm(false)}>
                  Cancel
                </button>
                <button className="btn btn-primary" type="submit">
                  Save Customer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Payment Modal */}
      {payTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="section-header">
              <h3>Collect Credit Payment — {payTarget.name}</h3>
              <button className="btn btn-sm" type="button" onClick={() => setPayTarget(null)}>
                Close
              </button>
            </div>
            <p style={{ marginTop: 0, color: 'var(--text-muted)', fontSize: '0.88rem' }}>
              Outstanding balance: <strong style={{ color: 'var(--amber)' }}>{formatMoney(payTarget.outstanding_balance || 0, settings)}</strong>. Payments automatically settle the oldest unpaid invoices first.
            </p>
            <form onSubmit={submitPayment} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="form-grid">
                <label className="field">
                  Amount ({settings.currency_symbol}) *
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={payForm.amount}
                    onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                  />
                </label>
                <label className="field">
                  Payment Method
                  <select
                    value={payForm.payment_method}
                    onChange={(e) => setPayForm({ ...payForm, payment_method: e.target.value })}
                  >
                    {settings.payment_methods
                      .filter((m) => !m.toLowerCase().includes('credit'))
                      .map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="field">
                  Payment Date
                  <input
                    type="date"
                    required
                    value={payForm.payment_date}
                    onChange={(e) => setPayForm({ ...payForm, payment_date: e.target.value })}
                  />
                </label>
              </div>
              <label className="field">
                Reference / Notes
                <input value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} />
              </label>
              <div className="toolbar" style={{ justifyContent: 'flex-end' }}>
                <button className="btn" type="button" onClick={() => setPayTarget(null)}>
                  Cancel
                </button>
                <button className="btn btn-primary" type="submit">
                  Save Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Customer Ledger Modal */}
      {ledger && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card" style={{ maxWidth: '760px' }}>
            <div className="section-header">
              <h3>Account Ledger — {ledger.customer.name}</h3>
              <button className="btn btn-sm" type="button" onClick={() => setLedger(null)}>
                Close
              </button>
            </div>
            <h4 style={{ fontSize: '0.96rem', marginBottom: '8px' }}>Invoices</h4>
            <div className="table-wrap" style={{ marginBottom: '16px' }}>
              <table>
                <thead>
                  <tr>
                    <th>Receipt #</th>
                    <th>Date</th>
                    <th className="num">Total</th>
                    <th className="num">Paid</th>
                    <th className="num">Balance Due</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.sales.map((s) => (
                    <tr key={s.id}>
                      <td className="mono">{s.receipt_no}</td>
                      <td>{s.sale_date}</td>
                      <td className="num">{formatMoney(s.total_amount, settings)}</td>
                      <td className="num">{formatMoney(s.paid_amount, settings)}</td>
                      <td className="num">{formatMoney(s.balance_due, settings)}</td>
                    </tr>
                  ))}
                  {ledger.sales.length === 0 && (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                        No sales recorded for this customer.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <h4 style={{ fontSize: '0.96rem', marginBottom: '8px' }}>Payment History</h4>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Method</th>
                    <th className="num">Amount</th>
                    <th>Notes</th>
                    <th>Recorded By</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.payments.map((p) => (
                    <tr key={p.id}>
                      <td>{p.payment_date}</td>
                      <td>{p.payment_method}</td>
                      <td className="num" style={{ color: 'var(--lime)' }}>
                        {formatMoney(p.amount, settings)}
                      </td>
                      <td>{p.notes || '—'}</td>
                      <td>{p.created_by}</td>
                    </tr>
                  ))}
                  {ledger.payments.length === 0 && (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                        No payments recorded yet.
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

