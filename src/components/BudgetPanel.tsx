import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { BLUEPRINT_LIMITS, type CurrencyCode, type MonthlyBudget } from '../types/ledger';
import { formatCurrency, formatMonthLabel, getCurrentMonthISO, getDaysInMonth } from '../utils/format';

interface BudgetPanelProps {
  monthISO: string;
  totalExpense: number;
  budget: MonthlyBudget | undefined;
  currency: CurrencyCode;
  onSaveBudget: (month: string, limitAmount: number, existsAlready: boolean) => Promise<void>;
  onDeleteBudget: (month: string) => Promise<void>;
}

const PRESET_VND = [5_000_000, 10_000_000, 15_000_000, 20_000_000];
const PRESET_USD = [500, 1000, 2000, 3000];

export function BudgetPanel({
  monthISO,
  totalExpense,
  budget,
  currency,
  onSaveBudget,
  onDeleteBudget,
}: BudgetPanelProps) {
  const [limitInput, setLimitInput] = useState(budget ? String(budget.limitAmount) : '');
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLimitInput(budget ? String(budget.limitAmount) : '');
    setFeedback(null);
    setError(null);
  }, [budget, monthISO]);

  const limitAmount = budget?.limitAmount ?? 0;
  const ratio = limitAmount > 0 ? totalExpense / limitAmount : 0;
  const remaining = limitAmount - totalExpense;

  const totalDays = getDaysInMonth(monthISO);
  const currentMonth = getCurrentMonthISO();
  const todayDay = new Date().getDate();
  const daysElapsed = monthISO === currentMonth ? todayDay : monthISO < currentMonth ? totalDays : 1;
  const daysRemaining =
    monthISO === currentMonth
      ? Math.max(1, totalDays - todayDay + 1)
      : monthISO > currentMonth
      ? totalDays
      : 1;
  const avgDailyExpense = daysElapsed > 0 ? totalExpense / daysElapsed : 0;
  const dailySafeAllowance = limitAmount > 0 ? Math.max(0, remaining) / daysRemaining : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);

    const parsed = Number(limitInput.replace(/[,\s]/g, ''));
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > BLUEPRINT_LIMITS.MAX_AMOUNT) {
      setError('Hạn mức phải lớn hơn 0 và không vượt quá 100 tỷ.');
      return;
    }

    setIsSaving(true);
    try {
      await onSaveBudget(monthISO, parsed, Boolean(budget));
      setFeedback('Đã lưu hạn mức chi tiêu lên đám mây.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu hạn mức.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemove = async () => {
    if (!budget) return;
    setIsSaving(true);
    setError(null);
    setFeedback(null);
    try {
      await onDeleteBudget(monthISO);
      setLimitInput('');
      setFeedback('Đã gỡ bỏ hạn mức tháng này.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gỡ hạn mức.');
    } finally {
      setIsSaving(false);
    }
  };

  const presets = currency === 'USD' ? PRESET_USD : PRESET_VND;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Tiến độ hạn mức · {formatMonthLabel(monthISO)}
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Theo dõi tốc độ chi tiêu hằng ngày so với ngân sách mục tiêu trong tháng.
          </p>
        </div>

        {limitAmount > 0 ? (
          <>
            <div className="space-y-2.5">
              <div className="flex items-baseline justify-between gap-4">
                <div className="font-mono tabular-nums">
                  <span className="text-2xl font-bold text-slate-900">
                    {formatCurrency(totalExpense, currency)}
                  </span>
                  <span className="text-sm text-slate-500 ml-2">
                    / {formatCurrency(limitAmount, currency)}
                  </span>
                </div>
                <span
                  className={`text-sm font-mono tabular-nums font-semibold ${
                    ratio >= 1
                      ? 'text-red-600'
                      : ratio >= 0.8
                      ? 'text-amber-600'
                      : 'text-emerald-700'
                  }`}
                >
                  {(ratio * 100).toFixed(1)}%
                </span>
              </div>

              <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    ratio >= 1
                      ? 'bg-red-600'
                      : ratio >= 0.8
                      ? 'bg-amber-500'
                      : 'bg-emerald-600'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(2, ratio * 100))}%` }}
                />
              </div>

              <div className="flex items-center gap-2 text-sm pt-1">
                {ratio >= 1 ? (
                  <>
                    <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
                    <span className="text-red-700 font-medium">
                      Vượt hạn mức {formatCurrency(Math.abs(remaining), currency)}
                    </span>
                  </>
                ) : ratio >= 0.8 ? (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="text-amber-700 font-medium">
                      Sắp chạm hạn mức · Còn lại {formatCurrency(remaining, currency)}
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span className="text-emerald-800 font-medium">
                      Trong ngưỡng an toàn · Còn lại {formatCurrency(remaining, currency)}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-100">
              <div>
                <p className="text-xs text-slate-500">Trung bình đã chi/ngày</p>
                <p className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900">
                  {formatCurrency(Math.round(avgDailyExpense), currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Mức chi an toàn/ngày tới</p>
                <p className="mt-1 text-base font-semibold font-mono tabular-nums text-emerald-700">
                  {formatCurrency(Math.round(dailySafeAllowance), currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Số ngày còn lại</p>
                <p className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900">
                  {daysRemaining} ngày
                </p>
              </div>
            </div>
          </>
        ) : (
          <div className="py-8 border border-dashed border-slate-200 rounded-lg text-center px-4">
            <p className="text-sm font-medium text-slate-700">
              Bạn chưa thiết lập hạn mức cho {formatMonthLabel(monthISO)}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Đặt hạn mức chi tiêu bên cạnh để ứng dụng tự động tính mức chi an toàn mỗi ngày.
            </p>
          </div>
        )}
      </div>

      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
        <h3 className="text-base font-semibold text-slate-900">Cài đặt hạn mức tháng</h3>
        <p className="text-xs text-slate-500 mt-1">
          Áp dụng riêng cho {formatMonthLabel(monthISO)} và đồng bộ trên đám mây.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="budget-limit" className="text-sm font-medium text-slate-700 block">
              Hạn mức tối đa ({currency})
            </label>
            <input
              id="budget-limit"
              type="number"
              min="1"
              step={currency === 'USD' ? '10' : '100000'}
              max={BLUEPRINT_LIMITS.MAX_AMOUNT}
              value={limitInput}
              onChange={(e) => setLimitInput(e.target.value)}
              placeholder={currency === 'USD' ? '1500' : '10000000'}
              className="w-full px-3.5 py-2.5 text-base font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {presets.map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => setLimitInput(String(val))}
                className="px-2.5 py-1 text-xs font-mono tabular-nums font-medium bg-slate-100 text-slate-700 rounded-md hover:bg-slate-200 transition-colors cursor-pointer"
              >
                {formatCurrency(val, currency)}
              </button>
            ))}
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}
          {feedback && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
              {feedback}
            </div>
          )}

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={isSaving}
              className="flex-1 py-2.5 px-4 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {isSaving ? 'Đang lưu...' : budget ? 'Cập nhật hạn mức' : 'Lưu hạn mức'}
            </button>
            {budget && (
              <button
                type="button"
                onClick={handleRemove}
                disabled={isSaving}
                className="py-2.5 px-3.5 bg-white border border-slate-200 text-slate-600 text-sm font-medium rounded-lg hover:bg-slate-50 hover:text-red-600 transition-colors cursor-pointer"
              >
                Gỡ
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
