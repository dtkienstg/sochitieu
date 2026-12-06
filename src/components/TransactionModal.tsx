import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  type CurrencyCode,
  type TransactionInput,
  type TransactionRecord,
  type TransactionType,
} from '../types/ledger';
import { formatCurrency, getTodayISO } from '../utils/format';

interface TransactionModalProps {
  isOpen: boolean;
  editingTransaction: TransactionRecord | null;
  currency: CurrencyCode;
  defaultDate?: string;
  onClose: () => void;
  onSubmit: (input: TransactionInput, editingId?: string) => Promise<void>;
}

const QUICK_VND_AMOUNTS = [50000, 100000, 200000, 500000];
const QUICK_USD_AMOUNTS = [10, 25, 50, 100];

export function TransactionModal({
  isOpen,
  editingTransaction,
  currency,
  defaultDate,
  onClose,
  onSubmit,
}: TransactionModalProps) {
  const [type, setType] = useState<TransactionType>('expense');
  const [amountStr, setAmountStr] = useState('');
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [paymentMethod, setPaymentMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [date, setDate] = useState<string>(defaultDate || getTodayISO());
  const [note, setNote] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingTransaction) {
      setType(editingTransaction.type);
      setAmountStr(String(editingTransaction.amount));
      setCategory(editingTransaction.category);
      setPaymentMethod(editingTransaction.paymentMethod);
      setDate(editingTransaction.date);
      setNote(editingTransaction.note);
    } else {
      setType('expense');
      setAmountStr('');
      setCategory(EXPENSE_CATEGORIES[0]);
      setPaymentMethod(PAYMENT_METHODS[0]);
      setDate(defaultDate || getTodayISO());
      setNote('');
    }
    setError(null);
    setIsSaving(false);
  }, [isOpen, editingTransaction, defaultDate]);

  if (!isOpen) return null;

  const availableCategories = type === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    const nextList = nextType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
    if (!(nextList as readonly string[]).includes(category)) {
      setCategory(nextList[0]);
    }
  };

  const handleQuickAdd = (delta: number) => {
    const current = Number(amountStr.replace(/,/g, '')) || 0;
    const next = Math.min(BLUEPRINT_LIMITS.MAX_AMOUNT, current + delta);
    setAmountStr(String(next));
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedAmount = Number(amountStr.replace(/[,\s]/g, ''));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Vui lòng nhập số tiền hợp lệ lớn hơn 0.');
      return;
    }
    if (parsedAmount > BLUEPRINT_LIMITS.MAX_AMOUNT) {
      setError('Số tiền không được vượt quá 100 tỷ.');
      return;
    }
    if (!BLUEPRINT_LIMITS.DATE_PATTERN.test(date)) {
      setError('Ngày giao dịch không hợp lệ.');
      return;
    }

    setIsSaving(true);
    try {
      await onSubmit(
        {
          type,
          amount: parsedAmount,
          category,
          paymentMethod,
          date,
          note: note.slice(0, BLUEPRINT_LIMITS.NOTE_MAX_LENGTH),
        },
        editingTransaction?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu giao dịch. Vui lòng thử lại.');
    } finally {
      setIsSaving(false);
    }
  };

  const numericPreview = Number(amountStr.replace(/[,\s]/g, ''));
  const quickAmounts = currency === 'USD' ? QUICK_USD_AMOUNTS : QUICK_VND_AMOUNTS;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tx-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 id="tx-modal-title" className="text-base font-semibold text-slate-900">
            {editingTransaction ? 'Chỉnh sửa giao dịch' : 'Ghi giao dịch mới'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="p-2 -mr-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="p-6 space-y-5">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => handleTypeChange('expense')}
              className={`py-2 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                type === 'expense'
                  ? 'bg-white text-red-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Chi tiêu
            </button>
            <button
              type="button"
              onClick={() => handleTypeChange('income')}
              className={`py-2 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                type === 'income'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Thu nhập
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex items-baseline justify-between">
              <label htmlFor="tx-amount" className="text-sm font-medium text-slate-700">
                Số tiền ({currency})
              </label>
              {Number.isFinite(numericPreview) && numericPreview > 0 && (
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {formatCurrency(numericPreview, currency)}
                </span>
              )}
            </div>
            <input
              id="tx-amount"
              type="number"
              min="1"
              step={currency === 'USD' ? '0.01' : '1000'}
              max={BLUEPRINT_LIMITS.MAX_AMOUNT}
              required
              autoFocus
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              placeholder={currency === 'USD' ? '0.00' : '50000'}
              className="w-full px-3.5 py-2.5 text-lg font-mono tabular-nums font-medium border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
            <div className="flex flex-wrap gap-2 pt-1">
              {quickAmounts.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => handleQuickAdd(val)}
                  className="px-2.5 py-1 text-xs font-mono tabular-nums font-medium bg-slate-100 text-slate-700 rounded-md hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  +{val.toLocaleString('vi-VN')}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="tx-category" className="text-sm font-medium text-slate-700 block">
                Danh mục
              </label>
              <select
                id="tx-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              >
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="tx-payment" className="text-sm font-medium text-slate-700 block">
                Nguồn tiền
              </label>
              <select
                id="tx-payment"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              >
                {PAYMENT_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {method}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="tx-date" className="text-sm font-medium text-slate-700 block">
                Ngày giao dịch
              </label>
              <input
                id="tx-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="tx-note" className="text-sm font-medium text-slate-700">
                  Ghi chú
                </label>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {note.length}/{BLUEPRINT_LIMITS.NOTE_MAX_LENGTH}
                </span>
              </div>
              <input
                id="tx-note"
                type="text"
                maxLength={BLUEPRINT_LIMITS.NOTE_MAX_LENGTH}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="VD: Cơm trưa, tiền điện..."
                className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {isSaving ? 'Đang lưu...' : editingTransaction ? 'Cập nhật' : 'Lưu giao dịch'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
