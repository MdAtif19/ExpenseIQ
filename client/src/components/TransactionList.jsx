import { formatMoney } from './Charts.jsx';
import { CATEGORIES } from './TransactionForm.jsx';

export default function TransactionList({ transactions, filters, onFiltersChange, onEdit, onDelete }) {
  const set = (key) => (e) => onFiltersChange({ ...filters, [key]: e.target.value });
  const allCategories = [...new Set([...CATEGORIES.expense, ...CATEGORIES.income])];

  return (
    <div>
      <div className="filters">
        <input
          type="search"
          placeholder="Search description or category"
          value={filters.search}
          onChange={set('search')}
          aria-label="Search transactions"
        />
        <select value={filters.type} onChange={set('type')} aria-label="Filter by type">
          <option value="">All types</option>
          <option value="income">Income</option>
          <option value="expense">Expense</option>
        </select>
        <select value={filters.category} onChange={set('category')} aria-label="Filter by category">
          <option value="">All categories</option>
          {allCategories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <input type="date" value={filters.from} onChange={set('from')} aria-label="From date" />
        <input type="date" value={filters.to} onChange={set('to')} aria-label="To date" />
      </div>

      {transactions.length === 0 ? (
        <p className="muted">No transactions match. Add one to get started.</p>
      ) : (
        <table className="transactions">
          <thead>
            <tr>
              <th>Date</th>
              <th>Category</th>
              <th>Description</th>
              <th className="num">Amount</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {transactions.map((tx) => (
              <tr key={tx.id}>
                <td>{tx.date}</td>
                <td><span className="badge">{tx.category}</span></td>
                <td>{tx.description || '—'}</td>
                <td className={`num ${tx.type}`}>
                  {tx.type === 'income' ? '+' : '−'}{formatMoney(tx.amount)}
                </td>
                <td className="row-actions">
                  <button type="button" onClick={() => onEdit(tx)}>Edit</button>
                  <button type="button" className="danger" onClick={() => onDelete(tx)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
