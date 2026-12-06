import { useMemo, useState } from 'react';
import { Download, Pencil, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import type { CurrencyCode, TransactionRecord, TransactionType } from '../types/ledger';
import { formatCurrency, formatVietnameseDayHeading, getTodayISO } from '../utils/format';

interface TransactionListProps {
  transactions: TransactionRecord[];
  currency: CurrencyCode;
  isLoading: boolean;
  canSeedDemo: boolean;
  isSeeding: boolean;
  compact?: boolean;
  onAddNew: () => void;
  onEdit: (tx: TransactionRecord) => void;
  onDelete: (txId: string) => Promise<void>;
  onSeedDemo: () => Promise<void>;
  onViewAll?: () => void;
}

export function TransactionList({
  transactions,
  currency,
  isLoading,
  canSeedDemo,
  isSeeding,
  compact = false,
  onAddNew,
  onEdit,
  onDelete,
  onSeedDemo,
  onViewAll,
}: TransactionListProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const todayISO = getTodayISO();

  const uniqueCategories = useMemo(() => {
    const set = new Set<string>();
    for (const tx of transactions) {
      set.add(tx.category);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [transactions]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (categoryFilter !== 'all' && tx.category !== categoryFilter) return false;
      if (q) {
        const hay = `${tx.category} ${tx.note} ${tx.paymentMethod}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, typeFilter, categoryFilter, searchQuery]);

  const visibleItems = compact ? filtered.slice(0, 8) : filtered;

  const groupedByDay = useMemo(() => {
    const groups: {
      date: string;
      dayIncome: number;
      dayExpense: number;
      items: TransactionRecord[];
    }[] = [];
    const map = new Map<string, (typeof groups)[number]>();

    for (const tx of visibleItems) {
      let group = map.get(tx.date);
      if (!group) {
        group = { date: tx.date, dayIncome: 0, dayExpense: 0, items: [] };
        map.set(tx.date, group);
        groups.push(group);
      }
      group.items.push(tx);
      if (tx.type === 'income') group.dayIncome += tx.amount;
      else group.dayExpense += tx.amount;
    }

    return groups;
  }, [visibleItems]);

  const handleConfirmDelete = async (txId: string) => {
    setDeletingId(txId);
    try {
      await onDelete(txId);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportCSV = () => {
    const header = ['Ngay', 'Loai', 'Danh muc', 'Phuong thuc', 'So tien', 'Ghi chu'];
    const rows = filtered.map((tx) => [
      tx.date,
      tx.type === 'income' ? 'Thu nhap' : 'Chi tieu',
      tx.category,
      tx.paymentMethod,
      String(tx.amount),
      tx.note.replace(/"/g, '""'),
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((cell) => `"${cell}"`).join(','))
      .join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `so-thu-chi-${todayISO}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (isLoading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="h-5 w-44 bg-slate-100 rounded animate-pulse" />
        <div className="space-y-3">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-11 bg-slate-100 rounded-lg animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            {compact ? 'Giao dịch gần đây' : 'Nhật ký thu chi theo ngày'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {filtered.length} giao dịch được hiển thị
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!compact && (
            <>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm ghi chú, danh mục..."
                  aria-label="Tìm kiếm giao dịch"
                  className="pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600 w-52"
                />
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setTypeFilter('all')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    typeFilter === 'all'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tất cả
                </button>
                <button
                  type="button"
                  onClick={() => setTypeFilter('expense')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    typeFilter === 'expense'
                      ? 'bg-white text-red-600 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Chi tiêu
                </button>
                <button
                  type="button"
                  onClick={() => setTypeFilter('income')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    typeFilter === 'income'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Thu nhập
                </button>
              </div>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Lọc theo danh mục"
                className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                <option value="all">Mọi danh mục</option>
                {uniqueCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              {filtered.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Xuất CSV
                </button>
              )}
            </>
          )}

          {compact && onViewAll && transactions.length > 0 && (
            <button
              type="button"
              onClick={onViewAll}
              className="text-xs font-medium text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer whitespace-nowrap"
            >
              Xem toàn bộ nhật ký
            </button>
          )}
        </div>
      </div>

      {transactions.length === 0 ? (
        <div className="px-6 py-12 text-center space-y-4">
          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-800">
              Chưa có giao dịch nào trong tháng này
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Bắt đầu ghi lại khoản thu nhập hoặc chi tiêu đầu tiên của bạn. Mọi dữ liệu sẽ được lưu trữ an toàn trên đám mây.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onAddNew}
              className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-700 text-white text-sm font-medium rounded-lg hover:bg-emerald-800 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Ghi giao dịch đầu tiên
            </button>
            {canSeedDemo && (
              <button
                type="button"
                onClick={onSeedDemo}
                disabled={isSeeding}
                className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-slate-500" />
                {isSeeding ? 'Đang tạo...' : 'Tạo 6 giao dịch mẫu'}
              </button>
            )}
          </div>
        </div>
      ) : groupedByDay.length === 0 ? (
        <div className="px-6 py-10 text-center">
          <p className="text-sm text-slate-500">
            Không tìm thấy giao dịch phù hợp với bộ lọc hiện tại.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200">
          {groupedByDay.map((group) => (
            <div key={group.date}>
              <div className="px-5 py-2.5 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-700">
                  {formatVietnameseDayHeading(group.date, todayISO)}
                </span>
                <div className="flex items-center gap-3 font-mono tabular-nums">
                  {group.dayIncome > 0 && (
                    <span className="text-emerald-700">
                      Thu +{formatCurrency(group.dayIncome, currency)}
                    </span>
                  )}
                  {group.dayExpense > 0 && (
                    <span className="text-red-600">
                      Chi -{formatCurrency(group.dayExpense, currency)}
                    </span>
                  )}
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {group.items.map((tx) => {
                  const isConfirming = confirmDeleteId === tx.id;
                  const isBusy = deletingId === tx.id;

                  return (
                    <div
                      key={tx.id}
                      className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-slate-900 truncate">
                          {tx.note ? tx.note : tx.category}
                        </p>
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5 truncate">
                          <span>{tx.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{tx.paymentMethod}</span>
                          <span aria-hidden="true">·</span>
                          <span className={tx.type === 'income' ? 'text-emerald-700' : 'text-red-600'}>
                            {tx.type === 'income' ? 'Thu' : 'Chi'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span
                          className={`text-sm font-mono tabular-nums font-semibold whitespace-nowrap ${
                            tx.type === 'income' ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {tx.type === 'income' ? '+' : '-'}
                          {formatCurrency(tx.amount, currency)}
                        </span>

                        {isConfirming ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleConfirmDelete(tx.id)}
                              disabled={isBusy}
                              className="px-2.5 py-1 text-xs font-medium bg-red-600 text-white rounded-md hover:bg-red-700 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              {isBusy ? 'Đang xóa' : 'Xóa'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-xs font-medium text-slate-600 bg-slate-100 rounded-md hover:bg-slate-200 transition-colors cursor-pointer"
                            >
                              Hủy
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onEdit(tx)}
                              aria-label={`Sửa giao dịch ${tx.note || tx.category}`}
                              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(tx.id)}
                              aria-label={`Xóa giao dịch ${tx.note || tx.category}`}
                              className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
