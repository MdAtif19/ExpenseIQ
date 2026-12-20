import { useEffect, useState } from 'react';

export const CATEGORIES = {
  expense: ['Food', 'Rent', 'Transport', 'Utilities', 'Shopping', 'Health', 'Entertainment', 'Education', 'Other'],
  income: ['Salary', 'Freelance', 'Business', 'Investment', 'Gift', 'Other'],
};

const today = () => new Date().toISOString().slice(0, 10);
const empty = { type: 'expense', amount: '', category: 'Food', description: '', date: today() };

export default function TransactionForm({ editing, onSubmit, onCancel }) {
  const [form, setForm] = useState(empty);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setForm(
      editing
        ? { ...editing, amount: String(editing.amount) }
        : empty,
    );
    setError('');
  }, [editing]);

  const set = (key) => (e) => {
    const value = e.target.value;
    setForm((f) => {
      const next = { ...f, [key]: value };
      // Keep the category valid for the selected type.
      if (key === 'type' && !CATEGORIES[value].includes(next.category)) {
        next.category = CATEGORIES[value][0];
      }
      return next;
    });
  };

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await onSubmit({ ...form, amount: Number(form.amount) });
      if (!editing) setForm({ ...empty, type: form.type, category: CATEGORIES[form.type][0] });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="stack">
      <div className="row">
        <label>
          Type
          <select value={form.type} onChange={set('type')}>
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </select>
        </label>
        <label>
          Amount (₹)
          <input type="number" min="0.01" step="0.01" value={form.amount} onChange={set('amount')} required />
        </label>
      </div>
      <div className="row">
        <label>
          Category
          <select value={form.category} onChange={set('category')}>
            {CATEGORIES[form.type].map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Date
          <input type="date" value={form.date} onChange={set('date')} required />
        </label>
      </div>
      <label>
        Description
        <input value={form.description} onChange={set('description')} maxLength={200} placeholder="e.g. Monthly groceries" />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row actions">
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Saving…' : editing ? 'Save changes' : 'Add transaction'}
        </button>
        {editing && (
          <button type="button" onClick={onCancel}>Cancel edit</button>
        )}
      </div>
    </form>
  );
}
