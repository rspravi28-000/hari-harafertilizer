import React, { useEffect, useState } from 'react';
import { apiRequest, formatMoney, todayISO } from '../api';
import type { Expense, ShopSettings, User } from '../types';

interface ExpensesPageProps {
  settings: ShopSettings;
  user: User;
}

export const ExpensesPage: React.FC<ExpensesPageProps> = ({ settings, user }) => {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    expense_date: todayISO(),
    category: settings.expense_categories[0] || 'Transport & Freight',
    amount: '',
    payment_method: settings.payment_methods[0] || 'Cash',
    vendor: '',
    notes: '',
  });

  const loadExpenses = async () => {
    try {
      const res = await apiRequest<{ expenses: Expense[] }>('/api/expenses');
      setExpenses(res.expenses);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load expenses.');
    }
  };

  useEffect(() => {
    loadExpenses();
  }, []);

  const saveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      if (editingId) {
        await apiRequest(`/api/expenses/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify({
            ...form,
            amount: Number(form.amount),
          }),
        });
        setNotice('Expense updated.');
        setEditingId(null);
      } else {
        await apiRequest('/api/expenses', {
          method: 'POST',
          body: JSON.stringify({
            ...form,
            amount: Number(form.amount),
          }),
        });
        setNotice('Expense recorded.');
      }
      setForm({ ...form, amount: '', vendor: '', notes: '' });
      await loadExpenses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save expense.');
    }
  };

  const startEdit = (ex: Expense) => {
    setEditingId(ex.id);
    setForm({
      expense_date: ex.expense_date,
      category: ex.category,
      amount: String(ex.amount),
      payment_method: ex.payment_method,
      vendor: ex.vendor,
      notes: ex.notes,
    });
  };

  const deleteExpense = async (id: number) => {
    try {
      await apiRequest(`/api/expenses/${id}`, { method: 'DELETE' });
      setNotice('Expense removed.');
      await loadExpenses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete expense.');
    }
  };

  const totalShown = expenses.reduce((s, e) => s + Number(e.amount), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div>
          <h2 style={{ fontSize: '1.45rem' }}>Shop Expenses</h2>
          <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
            Log transport, rent, wages, and shop overheads. Total logged: <strong>{formatMoney(totalShown, settings)}</strong>
          </div>
        </div>
      </div>

      {error && <div className="alert-error">{error}</div>}
      {notice && <div className="alert-success">{notice}</div>}

      <form className="holo-panel" onSubmit={saveExpense} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <h3 style={{ fontSize: '1.05rem' }}>{editingId ? 'Edit Expense' : 'Record New Expense'}</h3>
        <div className="form-grid">
          <label className="field">
            Date *
            <input
              type="date"
              required
              value={form.expense_date}
              onChange={(e) => setForm({ ...form, expense_date: e.target.value })}
            />
          </label>
          <label className="field">
            Category *
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {settings.expense_categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Amount ({settings.currency_symbol}) *
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              placeholder="0.00"
            />
          </label>
          <label className="field">
            Payment Method
            <select value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })}>
              {settings.payment_methods
                .filter((m) => !m.toLowerCase().includes('credit'))
                .map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
            </select>
          </label>
          <label className="field">
            Paid To / Vendor
            <input value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} placeholder="Optional" />
          </label>
          <label className="field">
            Notes
            <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Details..." />
          </label>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
          {editingId && (
            <button
              className="btn"
              type="button"
              onClick={() => {
                setEditingId(null);
                setForm({ ...form, amount: '', vendor: '', notes: '' });
              }}
            >
              Cancel Edit
            </button>
          )}
          <button className="btn btn-primary" type="submit">
            {editingId ? 'Save Expense Changes' : '+ Save Expense'}
          </button>
        </div>
      </form>

      <div className="holo-panel">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Category</th>
                <th>Vendor</th>
                <th>Payment</th>
                <th>Notes</th>
                <th className="num">Amount</th>
                <th>By</th>
                {user.role === 'owner' && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {expenses.map((ex) => (
                <tr key={ex.id}>
                  <td>{ex.expense_date}</td>
                  <td>
                    <span className="pill pill-cyan">{ex.category}</span>
                  </td>
                  <td>{ex.vendor || '—'}</td>
                  <td>{ex.payment_method}</td>
                  <td>{ex.notes || '—'}</td>
                  <td className="num" style={{ fontWeight: 600 }}>
                    {formatMoney(ex.amount, settings)}
                  </td>
                  <td>{ex.created_by}</td>
                  {user.role === 'owner' && (
                    <td>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button className="btn btn-sm" type="button" onClick={() => startEdit(ex)}>
                          Edit
                        </button>
                        <button className="btn btn-sm btn-danger" type="button" onClick={() => deleteExpense(ex.id)}>
                          Delete
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

