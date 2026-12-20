import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';

ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

const PALETTE = [
  '#2563eb', '#16a34a', '#f59e0b', '#dc2626', '#7c3aed',
  '#0891b2', '#db2777', '#65a30d', '#ea580c', '#4f46e5',
];

export const formatMoney = (n) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(n);

const moneyTooltip = {
  callbacks: { label: (ctx) => ` ${ctx.dataset.label || ctx.label}: ${formatMoney(ctx.parsed.y ?? ctx.parsed)}` },
};

export function CategoryChart({ categoryWise }) {
  if (!categoryWise.length) {
    return <p className="muted">Add an expense to see your category breakdown.</p>;
  }
  const data = {
    labels: categoryWise.map((c) => c.category),
    datasets: [
      {
        data: categoryWise.map((c) => c.total),
        backgroundColor: categoryWise.map((_, i) => PALETTE[i % PALETTE.length]),
        borderWidth: 2,
        borderColor: '#ffffff',
      },
    ],
  };
  return (
    <div className="chart-box">
      <Doughnut data={data} options={{ maintainAspectRatio: false, plugins: { legend: { position: 'bottom' }, tooltip: moneyTooltip } }} />
    </div>
  );
}

export function MonthlyChart({ monthly }) {
  if (!monthly.length) {
    return <p className="muted">Add transactions to see monthly income vs expenses.</p>;
  }
  const data = {
    labels: monthly.map((m) => m.month),
    datasets: [
      { label: 'Income', data: monthly.map((m) => m.income), backgroundColor: '#16a34a', borderRadius: 4 },
      { label: 'Expense', data: monthly.map((m) => m.expense), backgroundColor: '#dc2626', borderRadius: 4 },
    ],
  };
  return (
    <div className="chart-box">
      <Bar
        data={data}
        options={{
          maintainAspectRatio: false,
          plugins: { legend: { position: 'bottom' }, tooltip: moneyTooltip },
          scales: { y: { ticks: { callback: (v) => formatMoney(v) } } },
        }}
      />
    </div>
  );
}
