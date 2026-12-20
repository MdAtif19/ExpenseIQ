import { useCallback, useEffect, useState } from 'react';
import { api, session } from './api.js';
import AuthForm from './components/AuthForm.jsx';
import { CategoryChart, MonthlyChart, formatMoney } from './components/Charts.jsx';
import TransactionForm from './components/TransactionForm.jsx';
import TransactionList from './components/TransactionList.jsx';

const emptyFilters = { search: '', type: '', category: '', from: '', to: '' };

export default function App() {
  const [user, setUser] = useState(() => (session.token ? session.user : null));
  const [transactions, setTransactions] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [filters, setFilters] = useState(emptyFilters);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const logout = useCallback(() => {
    session.clear();
    setUser(null);
    setTransactions([]);
    setAnalytics(null);
    setEditing(null);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [list, stats] = await Promise.all([
        api.listTransactions(filters),
        api.analytics(),
      ]);
      setTransactions(list.transactions);
      setAnalytics(stats);
    } catch (err) {
      if (err.status === 401) logout();
      else setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters, logout]);

  useEffect(() => {
    if (user) refresh();
  }, [user, refresh]);

  if (!user) {
    return (
      <AuthForm
        onAuthenticated={(result) => {
          session.save(result);
          setUser(result.user);
        }}
      />
    );
  }

  async function handleSubmit(payload) {
    if (editing) {
      await api.updateTransaction(editing.id, payload);
      setEditing(null);
    } else {
      await api.createTransaction(payload);
    }
    await refresh();
  }

  async function handleDelete(tx) {
    if (!window.confirm(`Delete this ${tx.type} of ${formatMoney(tx.amount)} (${tx.category})?`)) return;
    try {
      await api.deleteTransaction(tx.id);
      if (editing?.id === tx.id) setEditing(null);
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="layout">
      <header className="topbar">
        <div>
          <h1>ExpenseIQ</h1>
          <p className="muted">Welcome back, {user.name}</p>
        </div>
        <button type="button" onClick={logout}>Log out</button>
      </header>

      {error && <p className="error banner" role="alert">{error}</p>}

      <section className="stats" aria-label="Summary">
        <article className="card stat">
          <span>Total income</span>
          <strong className="income">{formatMoney(analytics?.totalIncome ?? 0)}</strong>
        </article>
        <article className="card stat">
          <span>Total expenses</span>
          <strong className="expense">{formatMoney(analytics?.totalExpense ?? 0)}</strong>
        </article>
        <article className="card stat">
          <span>Balance</span>
          <strong>{formatMoney(analytics?.balance ?? 0)}</strong>
        </article>
        <article className="card stat">
          <span>Transactions</span>
          <strong>{analytics?.transactionCount ?? 0}</strong>
        </article>
      </section>

      <section className="grid">
        <article className="card">
          <h2>Spending by category</h2>
          <CategoryChart categoryWise={analytics?.categoryWise ?? []} />
        </article>
        <article className="card">
          <h2>Monthly income vs expenses</h2>
          <MonthlyChart monthly={analytics?.monthly ?? []} />
        </article>
      </section>

      <section className="grid">
        <article className="card">
          <h2>{editing ? 'Edit transaction' : 'Add transaction'}</h2>
          <TransactionForm
            editing={editing}
            onSubmit={handleSubmit}
            onCancel={() => setEditing(null)}
          />
        </article>
        <article className="card wide">
          <h2>Transactions {loading && <span className="muted">(loading…)</span>}</h2>
          <TransactionList
            transactions={transactions}
            filters={filters}
            onFiltersChange={setFilters}
            onEdit={setEditing}
            onDelete={handleDelete}
          />
        </article>
      </section>
    </div>
  );
}
