import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  KeyRound,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  type CloudAccountRecord,
  type CurrencyCode,
  type TransactionRecord,
} from '../types/ledger';
import {
  adminCreateSubAccount,
  adminDeleteAccountRecord,
  adminFetchAccountTransactions,
  adminToggleAccountActive,
  adminUpdateAccountRole,
  isSyntheticUsernameEmail,
  sendAccountPasswordReset,
  subscribeAllCloudAccounts,
} from '../services/ledgerService';
import { formatCurrency } from '../utils/format';

interface AdminPanelProps {
  currentUid: string;
}

export function AdminPanel({ currentUid }: AdminPanelProps) {
  const [accounts, setAccounts] = useState<CloudAccountRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Create sub-account modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newCurrency, setNewCurrency] = useState<CurrencyCode>('VND');
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Inspect sub-account transactions modal
  const [inspectTarget, setInspectTarget] = useState<{
    account: CloudAccountRecord;
    transactions: TransactionRecord[];
  } | null>(null);
  const [isInspectLoading, setIsInspectLoading] = useState(false);

  // Inline delete confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    setIsLoading(true);
    const unsub = subscribeAllCloudAccounts(
      (list) => {
        setAccounts(list);
        setIsLoading(false);
        setError(null);
      },
      (err) => {
        setError(err.message || 'Không thể tải danh sách tài khoản trên Cloud Firestore.');
        setIsLoading(false);
      }
    );
    return unsub;
  }, []);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter(
      (a) =>
        (a.username || '').toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.displayName.toLowerCase().includes(q)
    );
  }, [accounts, searchQuery]);

  const totals = useMemo(() => {
    let activeCount = 0;
    let adminCount = 0;
    let totalIncome = 0;
    let totalExpense = 0;
    for (const a of accounts) {
      if (a.isActive) activeCount += 1;
      if (a.role === 'admin') adminCount += 1;
      totalIncome += a.totalIncome;
      totalExpense += a.totalExpense;
    }
    return {
      totalCount: accounts.length,
      activeCount,
      lockedCount: accounts.length - activeCount,
      adminCount,
      totalIncome,
      totalExpense,
    };
  }, [accounts]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setToastMessage(null);
    setIsCreating(true);
    try {
      await adminCreateSubAccount({
        username: newUsername,
        displayName: newDisplayName,
        password: newPassword,
        currency: newCurrency,
      });
      setToastMessage(`Đã tạo tài khoản con @${newUsername.trim().toLowerCase()} sẵn sàng sử dụng ngay.`);
      setCreateOpen(false);
      setNewUsername('');
      setNewDisplayName('');
      setNewPassword('');
      setNewCurrency('VND');
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Không thể tạo tài khoản con.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleToggleLock = async (acc: CloudAccountRecord) => {
    setError(null);
    setToastMessage(null);
    setBusyId(acc.userId);
    try {
      await adminToggleAccountActive(acc.userId, !acc.isActive);
      setToastMessage(
        acc.isActive
          ? `Đã khóa tài khoản ${acc.displayName}.`
          : `Đã mở khóa tài khoản ${acc.displayName}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleRole = async (acc: CloudAccountRecord) => {
    setError(null);
    setToastMessage(null);
    setBusyId(acc.userId);
    const nextRole = acc.role === 'admin' ? 'member' : 'admin';
    try {
      await adminUpdateAccountRole(acc.userId, nextRole, currentUid);
      setToastMessage(
        nextRole === 'admin'
          ? `Đã cấp quyền Quản trị cho ${acc.displayName}.`
          : `Đã chuyển ${acc.displayName} về Thành viên.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật phân quyền.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSendPasswordReset = async (acc: CloudAccountRecord) => {
    setError(null);
    setToastMessage(null);
    setBusyId(acc.userId);
    try {
      await sendAccountPasswordReset(acc.email);
      setToastMessage(`Đã gửi email đặt lại mật khẩu tới ${acc.email}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi email đặt lại mật khẩu.');
    } finally {
      setBusyId(null);
    }
  };

  const handleInspect = async (acc: CloudAccountRecord) => {
    setError(null);
    setIsInspectLoading(true);
    try {
      const transactions = await adminFetchAccountTransactions(acc.userId);
      setInspectTarget({ account: acc, transactions });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải nhật ký tài khoản con.');
    } finally {
      setIsInspectLoading(false);
    }
  };

  const handleDelete = async (userId: string) => {
    setError(null);
    setToastMessage(null);
    setBusyId(userId);
    try {
      await adminDeleteAccountRecord(userId);
      setConfirmDeleteId(null);
      setToastMessage('Đã xóa hồ sơ tài khoản khỏi danh bạ Cloud Firestore.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa hồ sơ tài khoản.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Admin KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900 text-white rounded-2xl p-5">
          <p className="text-xs text-slate-400">Tổng tài khoản Cloud</p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums">{totals.totalCount}</p>
          <p className="mt-1.5 text-xs text-emerald-400 font-mono tabular-nums">
            {totals.activeCount} hoạt động · {totals.lockedCount} khóa · {totals.adminCount} admin
          </p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Tổng thu toàn hệ thống</p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            +{formatCurrency(totals.totalIncome, 'VND')}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">Tổng hợp trên Cloud Firestore</p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Tổng chi toàn hệ thống</p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-rose-600">
            -{formatCurrency(totals.totalExpense, 'VND')}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">Tổng hợp trên Cloud Firestore</p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5">
          <p className="text-xs font-medium text-slate-500">Cân đối hệ thống</p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {totals.totalIncome - totals.totalExpense >= 0 ? '+' : '-'}
            {formatCurrency(Math.abs(totals.totalIncome - totals.totalExpense), 'VND')}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">Chênh lệch thu chi</p>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {toastMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center justify-between gap-3">
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-emerald-700 hover:text-emerald-950 p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sub-Account Directory */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Danh sách tài khoản Cloud</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tạo nhanh tài khoản con bằng tên đăng nhập, xem nhật ký giao dịch, cấp quyền quản trị hoặc khóa truy cập.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tên hoặc username..."
                aria-label="Tìm kiếm tài khoản"
                className="pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600 w-56"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setCreateError(null);
                setCreateOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Tạo tài khoản con</span>
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-14 bg-slate-100 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-3">
            <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
              <Users className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-slate-800">
                {accounts.length === 0
                  ? 'Chưa có tài khoản nào trên Cloud Firestore'
                  : 'Không tìm thấy tài khoản phù hợp'}
              </p>
              <p className="text-xs text-slate-500">
                Bấm “Tạo tài khoản con” để cấp tài khoản mới hoặc người dùng tự đăng ký ngoài màn hình chính.
              </p>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">Tài khoản</th>
                  <th className="py-3 px-4">Vai trò</th>
                  <th className="py-3 px-4">Trạng thái</th>
                  <th className="py-3 px-4 text-right">Giao dịch</th>
                  <th className="py-3 px-4 text-right">Tổng thu</th>
                  <th className="py-3 px-4 text-right">Tổng chi</th>
                  <th className="py-3 px-6 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((acc) => {
                  const isBusy = busyId === acc.userId;
                  const isConfirming = confirmDeleteId === acc.userId;
                  const isSelf = acc.userId === currentUid;
                  const isBootstrappedAdmin =
                    acc.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
                  const isProtected = isSelf || isBootstrappedAdmin;
                  const accountIdentifier = acc.username ? `@${acc.username}` : acc.email;
                  const hasRealEmail = !isSyntheticUsernameEmail(acc.email);

                  return (
                    <tr key={acc.userId} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3.5 px-6">
                        <div className="flex items-center gap-3">
                          {acc.photoURL ? (
                            <img
                              src={acc.photoURL}
                              alt={acc.displayName}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-slate-900 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                              {acc.displayName.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 truncate">
                              {acc.displayName}
                              {isSelf ? ' (Bạn)' : ''}
                            </p>
                            <p className="text-xs text-slate-500 font-mono truncate">
                              {accountIdentifier} · {acc.currency}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-xs font-medium">
                        {acc.role === 'admin' ? (
                          <span className="inline-flex items-center gap-1.5 text-slate-900">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                            Quản trị viên
                          </span>
                        ) : (
                          <span className="text-slate-500">Thành viên</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {acc.isActive ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Hoạt động
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600">
                            <Lock className="w-3.5 h-3.5" />
                            Đã khóa
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {acc.txCount}
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-emerald-700 font-medium whitespace-nowrap">
                        +{formatCurrency(acc.totalIncome, acc.currency)}
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-rose-600 font-medium whitespace-nowrap">
                        -{formatCurrency(acc.totalExpense, acc.currency)}
                      </td>

                      <td className="py-3.5 px-6">
                        <div className="flex items-center justify-end gap-1">
                          {isConfirming ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleDelete(acc.userId)}
                                disabled={isBusy}
                                className="px-2.5 py-1 text-xs font-medium bg-red-600 text-white rounded-md hover:bg-red-700 cursor-pointer"
                              >
                                {isBusy ? 'Đang xóa' : 'Xác nhận xóa'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2.5 py-1 text-xs font-medium bg-slate-100 text-slate-600 rounded-md hover:bg-slate-200 cursor-pointer"
                              >
                                Hủy
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => handleInspect(acc)}
                                disabled={isInspectLoading}
                                title="Xem giao dịch của tài khoản này"
                                aria-label={`Xem giao dịch ${accountIdentifier}`}
                                className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              {hasRealEmail && (
                                <button
                                  type="button"
                                  onClick={() => handleSendPasswordReset(acc)}
                                  disabled={isBusy}
                                  title="Gửi email đặt lại mật khẩu"
                                  aria-label={`Gửi đặt lại mật khẩu ${acc.email}`}
                                  className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                                >
                                  <KeyRound className="w-4 h-4" />
                                </button>
                              )}
                              {!isProtected && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleRole(acc)}
                                    disabled={isBusy}
                                    title={
                                      acc.role === 'admin'
                                        ? 'Thu hồi quyền quản trị'
                                        : 'Cấp quyền quản trị'
                                    }
                                    aria-label={
                                      acc.role === 'admin'
                                        ? `Thu hồi quyền admin ${accountIdentifier}`
                                        : `Cấp quyền admin ${accountIdentifier}`
                                    }
                                    className="p-2 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                                  >
                                    {acc.role === 'admin' ? (
                                      <ShieldOff className="w-4 h-4" />
                                    ) : (
                                      <ShieldCheck className="w-4 h-4" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleLock(acc)}
                                    disabled={isBusy}
                                    title={acc.isActive ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}
                                    aria-label={
                                      acc.isActive
                                        ? `Khóa ${accountIdentifier}`
                                        : `Mở khóa ${accountIdentifier}`
                                    }
                                    className={`p-2 rounded-lg transition-colors cursor-pointer ${
                                      acc.isActive
                                        ? 'text-slate-500 hover:text-amber-700 hover:bg-amber-50'
                                        : 'text-emerald-700 hover:bg-emerald-50'
                                    }`}
                                  >
                                    {acc.isActive ? (
                                      <Lock className="w-4 h-4" />
                                    ) : (
                                      <Unlock className="w-4 h-4" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(acc.userId)}
                                    title="Xóa hồ sơ tài khoản"
                                    aria-label={`Xóa ${accountIdentifier}`}
                                    className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Sub-Account Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Tạo tài khoản con trên Cloud</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSubmit} className="p-6 space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="admin-new-display" className="text-xs font-medium text-slate-700 block">
                  Tên hiển thị
                </label>
                <input
                  id="admin-new-display"
                  type="text"
                  required
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  placeholder="VD: Nhân viên A / Thành viên gia đình"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="admin-new-user" className="text-xs font-medium text-slate-700 block">
                  Tên đăng nhập (không cần email)
                </label>
                <input
                  id="admin-new-user"
                  type="text"
                  required
                  minLength={3}
                  maxLength={32}
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="vd: user01 (chữ thường, số, _, ., -)"
                  className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="admin-new-pass" className="text-xs font-medium text-slate-700 block">
                    Mật khẩu khởi tạo
                  </label>
                  <input
                    id="admin-new-pass"
                    type="password"
                    required
                    minLength={6}
                    maxLength={128}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Tối thiểu 6 ký tự"
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="admin-new-curr" className="text-xs font-medium text-slate-700 block">
                    Tiền tệ mặc định
                  </label>
                  <select
                    id="admin-new-curr"
                    value={newCurrency}
                    onChange={(e) => setNewCurrency(e.target.value === 'USD' ? 'USD' : 'VND')}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    <option value="VND">VND (₫)</option>
                    <option value="USD">USD ($)</option>
                  </select>
                </div>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Tài khoản con sau khi tạo có thể đăng nhập ngay lập tức bằng tên đăng nhập và mật khẩu vừa cấp, không cần xác thực email.
              </p>
              {createError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
                  {createError}
                </div>
              )}
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  {isCreating ? 'Đang tạo...' : 'Tạo tài khoản'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Inspect Sub-Account Transactions Modal */}
      {inspectTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl max-h-[82vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Nhật ký của {inspectTarget.account.displayName}
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  {inspectTarget.account.username
                    ? `@${inspectTarget.account.username}`
                    : inspectTarget.account.email}{' '}
                  · {inspectTarget.transactions.length} giao dịch gần nhất
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectTarget(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {inspectTarget.transactions.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-400">
                  Tài khoản này chưa phát sinh giao dịch nào trên Cloud.
                </div>
              ) : (
                inspectTarget.transactions.map((tx) => (
                  <div key={tx.id} className="px-6 py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {tx.note || tx.category}
                      </p>
                      <p className="text-xs text-slate-500">
                        {tx.date} · {tx.category} · {tx.paymentMethod}
                      </p>
                    </div>
                    <span
                      className={`text-sm font-mono tabular-nums font-semibold whitespace-nowrap ${
                        tx.type === 'income' ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '-'}
                      {formatCurrency(tx.amount, inspectTarget.account.currency)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
