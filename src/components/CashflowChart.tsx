import { useMemo, useState } from 'react';
import type { CurrencyCode, TransactionRecord } from '../types/ledger';
import { formatCompactCurrency, formatCurrency, getDaysInMonth } from '../utils/format';

interface CashflowChartProps {
  monthISO: string;
  transactions: TransactionRecord[];
  currency: CurrencyCode;
}

export function CashflowChart({ monthISO, transactions, currency }: CashflowChartProps) {
  const [hoveredDay, setHoveredDay] = useState<number | null>(null);

  const daysData = useMemo(() => {
    const totalDays = getDaysInMonth(monthISO);
    const arr = Array.from({ length: totalDays }, (_, idx) => ({
      day: idx + 1,
      income: 0,
      expense: 0,
    }));

    for (const tx of transactions) {
      if (tx.month !== monthISO) continue;
      const dayNum = Number(tx.date.slice(8, 10));
      if (dayNum >= 1 && dayNum <= totalDays) {
        if (tx.type === 'income') {
          arr[dayNum - 1].income += tx.amount;
        } else {
          arr[dayNum - 1].expense += tx.amount;
        }
      }
    }
    return arr;
  }, [monthISO, transactions]);

  const { maxValue, avgDailyExpense } = useMemo(() => {
    let max = 0;
    let totalExp = 0;
    let activeExpDays = 0;
    for (const d of daysData) {
      if (d.income > max) max = d.income;
      if (d.expense > max) max = d.expense;
      if (d.expense > 0) {
        totalExp += d.expense;
        activeExpDays += 1;
      }
    }
    return {
      maxValue: max > 0 ? max * 1.15 : 1000000,
      avgDailyExpense: activeExpDays > 0 ? totalExp / activeExpDays : 0,
    };
  }, [daysData]);

  const activePoint = hoveredDay !== null ? daysData[hoveredDay - 1] : null;
  const chartHeight = 216;
  const chartWidth = 640;
  const padLeft = 50;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 28;
  const plotWidth = chartWidth - padLeft - padRight;
  const plotHeight = chartHeight - padTop - padBottom;
  const groupWidth = plotWidth / daysData.length;
  const barWidth = Math.max(3.5, Math.min(8.5, groupWidth * 0.36));

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
    value: maxValue * ratio,
    y: padTop + plotHeight - ratio * plotHeight,
  }));

  const avgY =
    avgDailyExpense > 0
      ? padTop + plotHeight - (avgDailyExpense / maxValue) * plotHeight
      : null;

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-6 flex flex-col justify-between h-full">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Biểu đồ thu chi theo ngày</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Di chuột vào cột ngày để đối chiếu thu, chi và chênh lệch
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
            Thu nhập
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-rose-500 inline-block" />
            Chi tiêu
          </span>
        </div>
      </div>

      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="w-full h-56 overflow-visible"
          role="img"
          aria-label="Biểu đồ thu chi từng ngày trong tháng"
        >
          {yTicks.map((t, i) => (
            <g key={i}>
              <line
                x1={padLeft}
                x2={chartWidth - padRight}
                y1={t.y}
                y2={t.y}
                stroke={i === 0 ? '#CBD5E1' : '#F1F5F9'}
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={t.y + 3.5}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono tabular-nums"
              >
                {t.value === 0 ? '0' : formatCompactCurrency(t.value, currency)}
              </text>
            </g>
          ))}

          {avgY !== null && avgY > padTop && avgY < padTop + plotHeight && (
            <line
              x1={padLeft}
              x2={chartWidth - padRight}
              y1={avgY}
              y2={avgY}
              stroke="#FDA4AF"
              strokeWidth="1"
              strokeDasharray="4 4"
            />
          )}

          {daysData.map((d, index) => {
            const xCenter = padLeft + index * groupWidth + groupWidth / 2;
            const incomeH = (d.income / maxValue) * plotHeight;
            const expenseH = (d.expense / maxValue) * plotHeight;
            const isHovered = hoveredDay === d.day;

            return (
              <g
                key={d.day}
                onMouseEnter={() => setHoveredDay(d.day)}
                onMouseLeave={() => setHoveredDay(null)}
                className="cursor-pointer"
              >
                <rect
                  x={padLeft + index * groupWidth}
                  y={padTop}
                  width={groupWidth}
                  height={plotHeight}
                  fill={isHovered ? '#F8FAFC' : 'transparent'}
                  rx="3"
                />
                {d.income > 0 && (
                  <rect
                    x={xCenter - barWidth - 0.75}
                    y={padTop + plotHeight - incomeH}
                    width={barWidth}
                    height={Math.max(3, incomeH)}
                    rx="2"
                    className={`transition-colors ${
                      isHovered ? 'fill-emerald-700' : 'fill-emerald-600'
                    }`}
                  />
                )}
                {d.expense > 0 && (
                  <rect
                    x={xCenter + 0.75}
                    y={padTop + plotHeight - expenseH}
                    width={barWidth}
                    height={Math.max(3, expenseH)}
                    rx="2"
                    className={`transition-colors ${
                      isHovered ? 'fill-rose-600' : 'fill-rose-500'
                    }`}
                  />
                )}

                {(d.day === 1 || d.day % 5 === 0 || d.day === daysData.length) && (
                  <text
                    x={xCenter}
                    y={chartHeight - 6}
                    textAnchor="middle"
                    className={`text-[10px] font-mono tabular-nums ${
                      isHovered ? 'fill-slate-900 font-semibold' : 'fill-slate-400'
                    }`}
                  >
                    {String(d.day).padStart(2, '0')}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="mt-4 pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs min-h-[30px]">
        {activePoint ? (
          <>
            <span className="font-semibold text-slate-800 font-mono tabular-nums">
              Ngày {String(activePoint.day).padStart(2, '0')}/{monthISO.slice(5, 7)}/{monthISO.slice(0, 4)}
            </span>
            <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
              <span className="text-emerald-700 font-medium">
                Thu +{formatCurrency(activePoint.income, currency)}
              </span>
              <span className="text-rose-600 font-medium">
                Chi -{formatCurrency(activePoint.expense, currency)}
              </span>
              <span className="text-slate-600">
                Ròng {activePoint.income - activePoint.expense >= 0 ? '+' : '-'}
                {formatCurrency(Math.abs(activePoint.income - activePoint.expense), currency)}
              </span>
            </div>
          </>
        ) : (
          <div className="w-full flex flex-wrap items-center justify-between gap-2 text-slate-500">
            <span>
              {daysData.filter((d) => d.income > 0 || d.expense > 0).length} ngày có phát sinh giao dịch
            </span>
            {avgDailyExpense > 0 && (
              <span className="font-mono tabular-nums">
                Trung bình ngày chi: {formatCurrency(Math.round(avgDailyExpense), currency)}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
