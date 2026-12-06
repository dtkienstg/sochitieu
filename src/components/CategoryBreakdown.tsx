import { useMemo, useState } from 'react';
import type { CurrencyCode, TransactionRecord, TransactionType } from '../types/ledger';
import { formatCompactCurrency, formatCurrency } from '../utils/format';

interface CategoryBreakdownProps {
  transactions: TransactionRecord[];
  currency: CurrencyCode;
}

const EXPENSE_PALETTE = ['#E11D48', '#F97316', '#D97706', '#0284C7', '#4F46E5', '#64748B'];
const INCOME_PALETTE = ['#059669', '#0D9488', '#16A34A', '#0284C7', '#6366F1', '#64748B'];

export function CategoryBreakdown({ transactions, currency }: CategoryBreakdownProps) {
  const [activeType, setActiveType] = useState<TransactionType>('expense');

  const { items, total } = useMemo(() => {
    const map = new Map<string, { amount: number; count: number }>();
    let sum = 0;

    for (const tx of transactions) {
      if (tx.type !== activeType) continue;
      sum += tx.amount;
      const existing = map.get(tx.category) ?? { amount: 0, count: 0 };
      map.set(tx.category, {
        amount: existing.amount + tx.amount,
        count: existing.count + 1,
      });
    }

    const sorted = Array.from(map.entries())
      .map(([category, data]) => ({
        category,
        amount: data.amount,
        count: data.count,
        percent: sum > 0 ? (data.amount / sum) * 100 : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    return { items: sorted, total: sum };
  }, [transactions, activeType]);

  const palette = activeType === 'expense' ? EXPENSE_PALETTE : INCOME_PALETTE;
  const radius = 44;
  const circumference = 2 * Math.PI * radius;

  const segments = useMemo(() => {
    let offset = 0;
    return items.slice(0, 6).map((item, idx) => {
      const length = (item.percent / 100) * circumference;
      const seg = {
        ...item,
        color: palette[idx % palette.length],
        dasharray: `${Math.max(0, length - 2)} ${circumference}`,
        dashoffset: -offset,
      };
      offset += length;
      return seg;
    });
  }, [items, circumference, palette]);

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-6 flex flex-col h-full">
      <div className="flex items-center justify-between gap-3 mb-5">
        <h2 className="text-base font-semibold text-slate-900">Cơ cấu danh mục</h2>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveType('expense')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeType === 'expense'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Chi tiêu
          </button>
          <button
            type="button"
            onClick={() => setActiveType('income')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeType === 'income'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Thu nhập
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="flex-1 flex items-center justify-center py-12 text-center">
          <p className="text-sm text-slate-400">
            Chưa có khoản {activeType === 'expense' ? 'chi tiêu' : 'thu nhập'} nào trong tháng này.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-5 flex-1">
          <div className="flex items-center gap-5 pb-4 border-b border-slate-100">
            <div className="relative w-28 h-28 shrink-0">
              <svg viewBox="0 0 112 112" className="w-28 h-28 -rotate-90" aria-hidden="true">
                <circle
                  cx="56"
                  cy="56"
                  r={radius}
                  fill="none"
                  stroke="#F1F5F9"
                  strokeWidth="12"
                />
                {segments.map((seg) => (
                  <circle
                    key={seg.category}
                    cx="56"
                    cy="56"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="12"
                    strokeDasharray={seg.dasharray}
                    strokeDashoffset={seg.dashoffset}
                    strokeLinecap="butt"
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
                <span className="text-[10px] text-slate-400">Tổng</span>
                <span className="text-xs font-bold font-mono tabular-nums text-slate-900">
                  {formatCompactCurrency(total, currency)}
                </span>
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-xs text-slate-500">Danh mục lớn nhất</p>
              <p className="text-sm font-semibold text-slate-900 truncate">
                {items[0].category}
              </p>
              <p className="text-xs font-mono tabular-nums text-slate-600">
                {formatCurrency(items[0].amount, currency)} ({items[0].percent.toFixed(1)}%)
              </p>
            </div>
          </div>

          <div className="space-y-3 flex-1">
            {segments.map((item) => (
              <div key={item.category} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <div className="min-w-0 flex items-center gap-2">
                    <span
                      className="w-2 h-2 rounded-xs shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="font-medium text-slate-800 truncate">{item.category}</span>
                    <span className="text-xs text-slate-400 shrink-0">({item.count})</span>
                  </div>
                  <div className="flex items-baseline gap-2 shrink-0 font-mono tabular-nums">
                    <span className="text-xs text-slate-500">{item.percent.toFixed(1)}%</span>
                    <span className="text-xs font-semibold text-slate-900">
                      {formatCurrency(item.amount, currency)}
                    </span>
                  </div>
                </div>
                <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.max(3, item.percent)}%`,
                      backgroundColor: item.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
