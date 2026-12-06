import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  sendEmailVerification,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  ListOrdered,
  Lock,
  LogOut,
  MailCheck,
  Menu,
  Plus,
  RefreshCw,
  ShieldCheck,
  Target,
  TrendingDown,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { auth, googleProvider } from './firebase';
import {
  createTransaction,
  createTransactionBatch,
  deleteMonthlyBudget,
  deleteTransaction,
  ensureCloudAccount,
  formatFirebaseAuthError,
  seedSampleTransactions,
  subscribeCloudAccount,
  subscribeUserBudgets,
  subscribeUserTransactions,
  updateAccountCurrency,
  updateTransaction,
  upsertMonthlyBudget,
} from './services/ledgerService';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  type CloudAccountRecord,
  type CurrencyCode,
  type MonthlyBudget,
  type TransactionInput,
  type TransactionRecord,
} from './types/ledger';
import {
  formatCurrency,
  formatMonthLabel,
  getCurrentMonthISO,
  getDaysInMonth,
  getTodayISO,
  shiftMonthISO,
} from './utils/format';
import { SignInView } from './components/SignInView';
import { TransactionModal } from './components/TransactionModal';
import { CashflowChart } from './components/CashflowChart';
import { CategoryBreakdown } from './components/CategoryBreakdown';
import { TransactionList } from './components/TransactionList';
import { BudgetPanel } from './components/BudgetPanel';
import { AdminPanel } from './components/AdminPanel';
import { PhotoExpenseScanner } from './components/PhotoExpenseScanner';

type ActiveTab = 'overview' | 'scanner' | 'ledger' | 'budget' | 'admin';

function buildSparklinePath(values: number[], width = 120, height = 32): string {
  if (values.length === 0) return '';
  const max = Math.max(...values, 1);
  const step = values.length > 1 ? width / (values.length - 1) : width;
  return values
    .map((v, i) => {
      const x = (i * step).toFixed(1);
      const y = (height - 4 - (v / max) * (height - 8)).toFixed(1);
      return `${i === 0 ? 'M' : 'L'}${x},${y}`;
    })
    .join(' ');
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [emailVerifiedFlag, setEmailVerifiedFlag] = useState(false);
  const [account, setAccount] = useState<CloudAccountRecord | null>(null);
  const [accountLoaded, setAccountLoaded] = useState(false);

  const [isGoogleSigningIn, setIsGoogleSigningIn] = useState(false);
  const [googleAuthError, setGoogleAuthError] = useState<string | null>(null);

  // Email verification gate controls
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [isCheckingVerify, setIsCheckingVerify] = useState(false);
  const [isResendingVerify, setIsResendingVerify] = useState(false);

  // Shared ledger data from Cloud Firestore
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [budgets, setBudgets] = useState<Record<string, MonthlyBudget>>({});
  const [isDataLoading, setIsDataLoading] = useState(true);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthISO);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionRecord | null>(null);
  const [isSeeding, setIsSeeding] = useState(false);

  if (fatalError) {
    throw fatalError;
  }

  // Unified Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setFirebaseUser(nextUser);
      setVerifyNotice(null);

      if (!nextUser) {
        setEmailVerifiedFlag(false);
        setAccount(null);
        setAccountLoaded(true);
        setTransactions([]);
        setBudgets({});
        setIsDataLoading(false);
        setAuthReady(true);
        return;
      }

      setEmailVerifiedFlag(nextUser.emailVerified);

      if (!nextUser.emailVerified) {
        setAccount(null);
        setAccountLoaded(true);
        setIsDataLoading(false);
        setAuthReady(true);
        return;
      }

      try {
        setAccountLoaded(false);
        const ensured = await ensureCloudAccount(nextUser);
        setAccount(ensured);
      } catch (err) {
        setFatalError(err instanceof Error ? err : new Error(String(err)));
      } finally {
        setAccountLoaded(true);
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  const verifiedUid = firebaseUser && emailVerifiedFlag ? firebaseUser.uid : null;

  // Live subscription to user's own /accounts/{uid} doc (tracks isActive, role, currency, totals)
  useEffect(() => {
    if (!verifiedUid || !accountLoaded) return;

    const unsub = subscribeCloudAccount(
      verifiedUid,
      (nextAcc) => {
        if (nextAcc) {
          setAccount(nextAcc);
        }
      },
      (err) => setFatalError(err)
    );
    return unsub;
  }, [verifiedUid, accountLoaded]);

  const isAccountActive = account?.isActive === true;

  // Subscribe to transactions and monthly budgets only when verified and active
  useEffect(() => {
    if (!authReady || !verifiedUid || !accountLoaded) return;

    if (!isAccountActive) {
      setTransactions([]);
      setBudgets({});
      setIsDataLoading(false);
      return;
    }

    setIsDataLoading(true);
    let txLoaded = false;
    let budgetLoaded = false;
    const markLoaded = () => {
      if (txLoaded && budgetLoaded) setIsDataLoading(false);
    };

    const unsubTx = subscribeUserTransactions(
      verifiedUid,
      (items) => {
        setTransactions(items);
        txLoaded = true;
        markLoaded();
      },
      (err) => {
        setFatalError(err);
      }
    );

    const unsubBudgets = subscribeUserBudgets(
      verifiedUid,
      (map) => {
        setBudgets(map);
        budgetLoaded = true;
        markLoaded();
      },
      (err) => {
        setFatalError(err);
      }
    );

    return () => {
      unsubTx();
      unsubBudgets();
    };
  }, [authReady, verifiedUid, accountLoaded, isAccountActive]);

  const handleGoogleSignIn = async () => {
    setGoogleAuthError(null);
    setIsGoogleSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
      setActiveTab('overview');
    } catch (err) {
      setGoogleAuthError(formatFirebaseAuthError(err));
    } finally {
      setIsGoogleSigningIn(false);
    }
  };

  const handleCheckVerification = async () => {
    if (!auth.currentUser) return;
    setVerifyNotice(null);
    setIsCheckingVerify(true);
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      const refreshed = auth.currentUser;
      setFirebaseUser(refreshed);
      if (refreshed.emailVerified) {
        setEmailVerifiedFlag(true);
        setAccountLoaded(false);
        const ensured = await ensureCloudAccount(refreshed);
        setAccount(ensured);
        setAccountLoaded(true);
      } else {
        setVerifyNotice(
          'Email vẫn chưa được xác minh. Vui lòng mở liên kết trong hộp thư (kiểm tra cả mục Spam) rồi bấm lại.'
        );
      }
    } catch (err) {
      setVerifyNotice(formatFirebaseAuthError(err));
    } finally {
      setIsCheckingVerify(false);
    }
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) return;
    setVerifyNotice(null);
    setIsResendingVerify(true);
    try {
      await sendEmailVerification(auth.currentUser);
      setVerifyNotice(`Đã gửi lại email xác minh tới ${auth.currentUser.email}.`);
    } catch (err) {
      setVerifyNotice(formatFirebaseAuthError(err));
    } finally {
      setIsResendingVerify(false);
    }
  };

  const handleSignOut = async () => {
    setActiveTab('overview');
    await signOut(auth);
  };

  const currency: CurrencyCode = account?.currency ?? 'VND';
  const todayISO = getTodayISO();

  const monthTransactions = useMemo(
    () => transactions.filter((t) => t.month === selectedMonth),
    [transactions, selectedMonth]
  );

  const summary = useMemo(() => {
    let income = 0;
    let expense = 0;
    let incomeCount = 0;
    let expenseCount = 0;
    let todayIncome = 0;
    let todayExpense = 0;

    const totalDays = getDaysInMonth(selectedMonth);
    const dailyInc = new Array<number>(totalDays).fill(0);
    const dailyExp = new Array<number>(totalDays).fill(0);

    for (const tx of monthTransactions) {
      const dayIdx = Math.min(totalDays - 1, Math.max(0, Number(tx.date.slice(8, 10)) - 1));
      if (tx.type === 'income') {
        income += tx.amount;
        incomeCount += 1;
        dailyInc[dayIdx] += tx.amount;
        if (tx.date === todayISO) todayIncome += tx.amount;
      } else {
        expense += tx.amount;
        expenseCount += 1;
        dailyExp[dayIdx] += tx.amount;
        if (tx.date === todayISO) todayExpense += tx.amount;
      }
    }

    const net = income - expense;
    const savingsRate = income > 0 ? ((income - expense) / income) * 100 : 0;

    return {
      income,
      expense,
      net,
      incomeCount,
      expenseCount,
      todayIncome,
      todayExpense,
      savingsRate,
      incomeSpark: buildSparklinePath(dailyInc),
      expenseSpark: buildSparklinePath(dailyExp),
    };
  }, [monthTransactions, selectedMonth, todayISO]);

  const currentBudget = budgets[selectedMonth];

  const handleSaveTransaction = async (input: TransactionInput, editingId?: string) => {
    if (!verifiedUid) return;
    if (editingId) {
      await updateTransaction(verifiedUid, editingId, input);
    } else {
      await createTransaction(verifiedUid, input);
    }
  };

  const getScannerAuthToken = useCallback(async (): Promise<string | null> => {
    if (!auth.currentUser) return null;
    return await auth.currentUser.getIdToken();
  }, []);

  const handleSaveScannedEntries = async (entries: TransactionInput[]) => {
    if (!verifiedUid) return;
    await createTransactionBatch(verifiedUid, entries);
  };

  const handleDeleteTransaction = async (txId: string) => {
    if (!verifiedUid) return;
    await deleteTransaction(verifiedUid, txId);
  };

  const handleSaveBudget = async (month: string, limitAmount: number, existsAlready: boolean) => {
    if (!verifiedUid) return;
    await upsertMonthlyBudget(verifiedUid, month, limitAmount, existsAlready);
  };

  const handleDeleteBudget = async (month: string) => {
    if (!verifiedUid) return;
    await deleteMonthlyBudget(verifiedUid, month);
  };

  const handleCurrencyChange = async (next: CurrencyCode) => {
    if (!verifiedUid || next === currency) return;
    setAccount((prev) => (prev ? { ...prev, currency: next } : prev));
    await updateAccountCurrency(verifiedUid, next);
  };

  const handleSeedDemo = async () => {
    if (!verifiedUid || isSeeding || account?.seededDemo) return;
    setIsSeeding(true);
    try {
      const targetDate =
        selectedMonth === todayISO.slice(0, 7) ? todayISO : `${selectedMonth}-15`;
      await seedSampleTransactions(verifiedUid, targetDate);
    } finally {
      setIsSeeding(false);
    }
  };

  const openNewModal = () => {
    setEditingTx(null);
    setModalOpen(true);
  };

  const openEditModal = (tx: TransactionRecord) => {
    setEditingTx(tx);
    setModalOpen(true);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm text-slate-500">Đang khởi tạo kết nối Cloud...</div>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <SignInView
        onGoogleSignIn={handleGoogleSignIn}
        isGoogleSigningIn={isGoogleSigningIn}
        googleAuthError={googleAuthError}
      />
    );
  }

  // Email verification gate for Email/Password sign-ups
  if (!emailVerifiedFlag) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-7 space-y-5">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <MailCheck className="w-5 h-5" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-slate-900">Xác minh địa chỉ email</h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Để bảo vệ dữ liệu thu chi trên Cloud Firestore, vui lòng mở email xác minh đã gửi tới{' '}
              <strong className="font-mono text-slate-900">{firebaseUser.email}</strong> (kiểm tra cả mục Spam), sau đó nhấn nút bên dưới.
            </p>
          </div>

          {verifyNotice && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 leading-relaxed">
              {verifyNotice}
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={handleCheckVerification}
              disabled={isCheckingVerify}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-emerald-700 text-white text-sm font-medium rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isCheckingVerify ? 'animate-spin' : ''}`} />
              <span>{isCheckingVerify ? 'Đang kiểm tra...' : 'Tôi đã xác minh — Tiếp tục'}</span>
            </button>
            <button
              type="button"
              onClick={handleResendVerification}
              disabled={isResendingVerify}
              className="w-full py-2.5 px-4 bg-white border border-slate-300 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {isResendingVerify ? 'Đang gửi lại...' : 'Gửi lại email xác minh'}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full py-2 text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Đăng xuất / Dùng tài khoản khác
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Locked sub-account gate
  if (account && !account.isActive) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-7 space-y-5">
          <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-slate-900">Tài khoản đang tạm khóa</h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Tài khoản <strong className="font-mono text-slate-900">{account.email}</strong> hiện đã bị quản trị viên khóa quyền truy cập. Vui lòng liên hệ quản trị viên để được mở khóa lại.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </div>
    );
  }

  const isAdminUser =
    account?.role === 'admin' ||
    (firebaseUser.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  const navItems: { id: ActiveTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
    { id: 'scanner', label: 'Quét ảnh món hàng', icon: Camera },
    { id: 'ledger', label: 'Nhật ký thu chi', icon: ListOrdered },
    { id: 'budget', label: 'Hạn mức tháng', icon: Target },
    ...(isAdminUser ? [{ id: 'admin' as const, label: 'Quản lý tài khoản', icon: Users }] : []),
  ];

  const defaultModalDate =
    selectedMonth === todayISO.slice(0, 7) ? todayISO : `${selectedMonth}-01`;

  const totalDays = getDaysInMonth(selectedMonth);
  const currentMonth = getCurrentMonthISO();
  const daysRemaining =
    selectedMonth === currentMonth
      ? Math.max(1, totalDays - new Date().getDate() + 1)
      : totalDays;
  const budgetRemaining = currentBudget ? currentBudget.limitAmount - summary.expense : 0;
  const budgetRatio =
    currentBudget && currentBudget.limitAmount > 0
      ? summary.expense / currentBudget.limitAmount
      : 0;

  const canSeedDemo = !account?.seededDemo;
  const displayName = account?.displayName || firebaseUser.displayName || 'Người dùng';
  const accountSubLabel = `${firebaseUser.email || ''}${isAdminUser ? ' · Quản trị' : ''}`;

  return (
    <div className="min-h-screen bg-slate-100/70 text-slate-900 flex">
      {/* Dark Slate Executive Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-slate-950 text-slate-100 border-r border-slate-900">
        <div className="h-16 px-6 flex items-center justify-between border-b border-slate-800/80">
          <span className="text-lg font-bold tracking-tight text-white whitespace-nowrap">
            Sổ Thu Chi
          </span>
        </div>

        <nav className="flex-1 p-4 space-y-1" aria-label="Điều hướng chính">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm rounded-xl transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white font-semibold'
                    : 'text-slate-400 hover:text-white hover:bg-slate-900 font-medium'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-400">Đơn vị tiền</span>
            <div className="flex items-center gap-1 p-0.5 bg-slate-900 rounded-lg border border-slate-800">
              {(['VND', 'USD'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => handleCurrencyChange(code)}
                  className={`px-2 py-0.5 text-xs font-mono font-medium rounded-md transition-colors cursor-pointer ${
                    currency === code
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3">
            {firebaseUser.photoURL ? (
              <img
                src={firebaseUser.photoURL}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover border border-slate-700 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-emerald-600 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                {isAdminUser ? (
                  <ShieldCheck className="w-4 h-4" />
                ) : (
                  displayName.slice(0, 1).toUpperCase()
                )}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-white truncate">{displayName}</p>
              <p className="text-xs text-slate-400 truncate font-mono">{accountSubLabel}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-800 rounded-lg hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-slate-950 text-white h-full flex flex-col border-r border-slate-800 z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
              <span className="text-lg font-bold tracking-tight text-white">Sổ Thu Chi</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Đóng menu"
                className="p-2 text-slate-400 hover:text-white rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-4 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm rounded-xl transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-600 text-white font-semibold'
                        : 'text-slate-400 hover:text-white hover:bg-slate-900 font-medium'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Đơn vị tiền</span>
                <div className="flex items-center gap-1 p-0.5 bg-slate-900 rounded-lg">
                  {(['VND', 'USD'] as const).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => handleCurrencyChange(code)}
                      className={`px-2 py-0.5 text-xs font-mono font-medium rounded ${
                        currency === code ? 'bg-slate-700 text-white' : 'text-slate-400'
                      }`}
                    >
                      {code}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-xs text-slate-400 truncate font-mono">{accountSubLabel}</p>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-800 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Đăng xuất</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở menu điều hướng"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
              {activeTab === 'overview' && `Tổng quan · ${formatMonthLabel(selectedMonth)}`}
              {activeTab === 'scanner' && 'Chụp ảnh nhận diện món hàng'}
              {activeTab === 'ledger' && `Nhật ký thu chi · ${formatMonthLabel(selectedMonth)}`}
              {activeTab === 'budget' && `Hạn mức · ${formatMonthLabel(selectedMonth)}`}
              {activeTab === 'admin' && 'Quản trị tài khoản Cloud'}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeTab !== 'admin' && activeTab !== 'scanner' && (
              <div className="flex items-center bg-slate-100 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedMonth((m) => shiftMonthISO(m, -1))}
                  aria-label="Tháng trước"
                  className="p-1.5 text-slate-600 hover:text-slate-900 rounded-md hover:bg-white transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedMonth(getCurrentMonthISO())}
                  title="Quay về tháng hiện tại"
                  className="px-2.5 py-1 text-xs font-medium text-slate-800 whitespace-nowrap cursor-pointer"
                >
                  {formatMonthLabel(selectedMonth)}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedMonth((m) => shiftMonthISO(m, 1))}
                  aria-label="Tháng sau"
                  className="p-1.5 text-slate-600 hover:text-slate-900 rounded-md hover:bg-white transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={openNewModal}
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 bg-emerald-700 text-white text-sm font-medium rounded-lg hover:bg-emerald-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Ghi giao dịch</span>
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
          {activeTab === 'overview' && (
            <>
              {/* Asymmetric Executive KPI Row */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Featured Dark Net Balance Card */}
                <div className="lg:col-span-4 bg-slate-900 text-white rounded-2xl p-6 flex flex-col justify-between gap-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-medium text-slate-400">Số dư ròng tháng</p>
                      <p
                        className={`mt-2 text-2xl xl:text-3xl font-bold font-mono tabular-nums ${
                          summary.net >= 0 ? 'text-white' : 'text-rose-400'
                        }`}
                      >
                        {summary.net >= 0 ? '+' : '-'}
                        {formatCurrency(Math.abs(summary.net), currency)}
                      </p>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-emerald-400">
                      {summary.income > 0
                        ? `${summary.savingsRate >= 0 ? '+' : ''}${summary.savingsRate.toFixed(1)}%`
                        : '0.0%'}
                    </span>
                  </div>

                  <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                    <span className="text-slate-400">Hôm nay</span>
                    <div className="flex items-center gap-3">
                      <span className="text-emerald-400">
                        +{formatCurrency(summary.todayIncome, currency)}
                      </span>
                      <span className="text-rose-400">
                        -{formatCurrency(summary.todayExpense, currency)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Income Card with Sparkline */}
                <div className="lg:col-span-4 bg-white border border-slate-200/90 rounded-2xl p-5 flex flex-col justify-between gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-slate-500">Tổng thu nhập</p>
                      <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-700">
                        +{formatCurrency(summary.income, currency)}
                      </p>
                    </div>
                    <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0 mt-1" />
                  </div>
                  <div className="flex items-end justify-between gap-3 pt-2">
                    <span className="text-xs text-slate-500 font-mono tabular-nums">
                      {summary.incomeCount} khoản thu
                    </span>
                    <svg viewBox="0 0 120 32" className="w-24 h-7 shrink-0" aria-hidden="true">
                      <path
                        d={summary.incomeSpark}
                        fill="none"
                        stroke="#059669"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                </div>

                {/* Expense Card with Sparkline */}
                <div className="lg:col-span-4 bg-white border border-slate-200/90 rounded-2xl p-5 flex flex-col justify-between gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-slate-500">Tổng chi tiêu</p>
                      <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-rose-600">
                        -{formatCurrency(summary.expense, currency)}
                      </p>
                    </div>
                    <TrendingDown className="w-4 h-4 text-rose-500 shrink-0 mt-1" />
                  </div>
                  <div className="flex items-end justify-between gap-3 pt-2">
                    <span className="text-xs text-slate-500 font-mono tabular-nums">
                      {summary.expenseCount} khoản chi
                    </span>
                    <svg viewBox="0 0 120 32" className="w-24 h-7 shrink-0" aria-hidden="true">
                      <path
                        d={summary.expenseSpark}
                        fill="none"
                        stroke="#E11D48"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                </div>
              </div>

              {/* Monthly Budget Summary Strip */}
              <div className="bg-white border border-slate-200/90 rounded-2xl px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                {currentBudget ? (
                  <div className="flex-1 space-y-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                      <span className="font-medium text-slate-800">
                        Hạn mức chi tiêu tháng: {formatCurrency(currentBudget.limitAmount, currency)}
                      </span>
                      <span
                        className={`text-xs font-mono tabular-nums font-medium ${
                          budgetRatio >= 1
                            ? 'text-rose-600'
                            : budgetRatio >= 0.8
                            ? 'text-amber-600'
                            : 'text-emerald-700'
                        }`}
                      >
                        {budgetRemaining >= 0
                          ? `Còn ${formatCurrency(budgetRemaining, currency)} (${formatCurrency(
                              Math.round(budgetRemaining / daysRemaining),
                              currency
                            )}/ngày)`
                          : `Vượt ${formatCurrency(Math.abs(budgetRemaining), currency)}`}
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          budgetRatio >= 1
                            ? 'bg-rose-600'
                            : budgetRatio >= 0.8
                            ? 'bg-amber-500'
                            : 'bg-emerald-600'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(2, budgetRatio * 100))}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="text-sm text-slate-600">
                    Chưa đặt hạn mức chi tiêu cho {formatMonthLabel(selectedMonth)}.
                  </div>
                )}

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveTab('scanner')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Quét ảnh món hàng</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('budget')}
                    className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {currentBudget ? 'Điều chỉnh hạn mức' : 'Thiết lập hạn mức'}
                  </button>
                </div>
              </div>

              {/* Analytics Split */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                <div className="lg:col-span-7">
                  <CashflowChart
                    monthISO={selectedMonth}
                    transactions={monthTransactions}
                    currency={currency}
                  />
                </div>
                <div className="lg:col-span-5">
                  <CategoryBreakdown transactions={monthTransactions} currency={currency} />
                </div>
              </div>

              {/* Recent Daily Entries */}
              <TransactionList
                transactions={monthTransactions}
                currency={currency}
                isLoading={isDataLoading}
                canSeedDemo={canSeedDemo}
                isSeeding={isSeeding}
                compact
                onAddNew={openNewModal}
                onEdit={openEditModal}
                onDelete={handleDeleteTransaction}
                onSeedDemo={handleSeedDemo}
                onViewAll={() => setActiveTab('ledger')}
              />
            </>
          )}

          {activeTab === 'scanner' && (
            <PhotoExpenseScanner
              currency={currency}
              getAuthToken={getScannerAuthToken}
              onSaveEntries={handleSaveScannedEntries}
              onGoToLedger={() => setActiveTab('ledger')}
            />
          )}

          {activeTab === 'ledger' && (
            <TransactionList
              transactions={monthTransactions}
              currency={currency}
              isLoading={isDataLoading}
              canSeedDemo={canSeedDemo}
              isSeeding={isSeeding}
              onAddNew={openNewModal}
              onEdit={openEditModal}
              onDelete={handleDeleteTransaction}
              onSeedDemo={handleSeedDemo}
            />
          )}

          {activeTab === 'budget' && (
            <BudgetPanel
              monthISO={selectedMonth}
              totalExpense={summary.expense}
              budget={currentBudget}
              currency={currency}
              onSaveBudget={handleSaveBudget}
              onDeleteBudget={handleDeleteBudget}
            />
          )}

          {activeTab === 'admin' && isAdminUser && verifiedUid && (
            <AdminPanel currentUid={verifiedUid} />
          )}
        </main>
      </div>

      <TransactionModal
        isOpen={modalOpen}
        editingTransaction={editingTx}
        currency={currency}
        defaultDate={defaultModalDate}
        onClose={() => {
          setModalOpen(false);
          setEditingTx(null);
        }}
        onSubmit={handleSaveTransaction}
      />
    </div>
  );
}
