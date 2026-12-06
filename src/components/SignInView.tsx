import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import {
  ArrowRight,
  CalendarDays,
  Cloud,
  Eye,
  EyeOff,
  Lock,
  PieChart,
  UserPlus,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  ensureCloudAccount,
  formatFirebaseAuthError,
  normalizeUsername,
  resolveLoginIdentifier,
} from '../services/ledgerService';
import {
  BLUEPRINT_LIMITS,
  BOOTSTRAPPED_ADMIN_EMAIL,
  USERNAME_EMAIL_DOMAIN,
} from '../types/ledger';
import editorialLedgerImg from '../assets/images/finance_ledger_editorial_1796534437497.jpg';

interface SignInViewProps {
  onGoogleSignIn: () => void;
  isGoogleSigningIn: boolean;
  googleAuthError: string | null;
}

type AuthTab = 'login' | 'register';

export function SignInView({
  onGoogleSignIn,
  isGoogleSigningIn,
  googleAuthError,
}: SignInViewProps) {
  const [tab, setTab] = useState<AuthTab>('login');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const { authEmail } = resolveLoginIdentifier(identifier);
      await signInWithEmailAndPassword(auth, authEmail, password);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanName = displayName.trim();
    const cleanUsername = normalizeUsername(username);

    if (!cleanName) {
      setError('Vui lòng nhập tên hiển thị.');
      return;
    }
    if (!BLUEPRINT_LIMITS.USERNAME_PATTERN.test(cleanUsername)) {
      setError('Tên đăng nhập phải dài 3–32 ký tự (chữ thường, số, _, ., -).');
      return;
    }
    if (cleanUsername === 'admin') {
      setError('Tên đăng nhập "admin" thuộc quyền quản trị. Vui lòng chọn tên đăng nhập khác.');
      return;
    }
    if (password.length < 6) {
      setError('Mật khẩu phải có tối thiểu 6 ký tự.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }

    setIsSubmitting(true);
    try {
      const syntheticEmail = `${cleanUsername}@${USERNAME_EMAIL_DOMAIN}`;
      const cred = await createUserWithEmailAndPassword(auth, syntheticEmail, password);
      await updateProfile(cred.user, { displayName: cleanName });
      await ensureCloudAccount(cred.user, {
        username: cleanUsername,
        displayName: cleanName,
      });
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-900 grid grid-cols-1 lg:grid-cols-12">
      {/* Left Editorial Showcase */}
      <div className="lg:col-span-6 bg-slate-950 text-white px-6 sm:px-10 lg:px-14 py-10 flex flex-col justify-between gap-10">
        <div className="flex items-center justify-between gap-4">
          <span className="text-lg font-bold tracking-tight text-white whitespace-nowrap">
            Sổ Thu Chi
          </span>
          <span className="text-xs text-slate-400">Lưu trữ đám mây miễn phí</span>
        </div>

        <div className="space-y-8 max-w-xl">
          <div className="space-y-4">
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white leading-[1.16] [text-wrap:balance]">
              Ghi chép chi thu mỗi ngày, đồng bộ đám mây hoàn toàn miễn phí.
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              Tạo tài khoản nhanh chỉ với tên đăng nhập và mật khẩu (không cần email), chụp ảnh món hàng để mở bảng nhập liệu thu chi và đồng bộ trực tiếp trên Cloud Firestore.
            </p>
          </div>

          <div className="relative rounded-2xl overflow-hidden border border-slate-800 bg-slate-900 aspect-4/3 max-h-72 w-full">
            {!imageFailed ? (
              <img
                src={editorialLedgerImg}
                alt="Sổ ghi chép tài chính cá nhân tối giản trên bàn đá"
                referrerPolicy="no-referrer"
                onError={() => setImageFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 flex flex-col items-center justify-center p-6 text-center">
                <CalendarDays className="w-8 h-8 text-emerald-400 mb-2" />
                <p className="text-sm font-medium text-slate-200">Sổ Thu Chi Hằng Ngày</p>
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent flex items-end p-5">
              <div className="flex items-center justify-between w-full gap-4 text-xs">
                <span className="text-slate-200 font-medium">
                  Quản trị Admin & Tài khoản con trên Cloud
                </span>
                <span className="font-mono tabular-nums text-emerald-400">VND · USD</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-800/90 text-xs">
            <div className="space-y-1">
              <CalendarDays className="w-4 h-4 text-emerald-400" />
              <p className="font-semibold text-white">Nhật ký theo ngày</p>
              <p className="text-slate-400">Tự động gom nhóm và tính thu chi từng ngày.</p>
            </div>
            <div className="space-y-1">
              <PieChart className="w-4 h-4 text-emerald-400" />
              <p className="font-semibold text-white">Đăng ký nhanh</p>
              <p className="text-slate-400">Chỉ cần tên đăng nhập, bỏ qua xác thực email.</p>
            </div>
            <div className="space-y-1">
              <Cloud className="w-4 h-4 text-emerald-400" />
              <p className="font-semibold text-white">100% Cloud Firestore</p>
              <p className="text-slate-400">Đồng bộ tức thời trên mọi thiết bị, gói miễn phí.</p>
            </div>
          </div>
        </div>

        <div className="text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
          <span>Sổ Thu Chi</span>
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" />
            Bảo mật qua Firebase Authentication & Firestore Rules
          </span>
        </div>
      </div>

      {/* Right Interactive Auth Panel */}
      <div className="lg:col-span-6 bg-slate-50 px-6 sm:px-10 py-10 flex items-center justify-center">
        <div className="w-full max-w-md space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 space-y-5">
            <div className="space-y-1.5">
              <h2 className="text-xl font-bold text-slate-900">Bắt đầu với Sổ Thu Chi</h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                Tạo tài khoản ngay bằng tên đăng nhập, hoặc đăng nhập Google ({BOOTSTRAPPED_ADMIN_EMAIL} vào thẳng quyền Admin).
              </p>
            </div>

            {googleAuthError && (
              <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {googleAuthError}
              </div>
            )}

            <button
              type="button"
              onClick={onGoogleSignIn}
              disabled={isGoogleSigningIn}
              className="w-full inline-flex items-center justify-center gap-2.5 py-2.5 px-4 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-60 cursor-pointer"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
                />
              </svg>
              <span>
                {isGoogleSigningIn ? 'Đang kết nối Google...' : 'Đăng nhập bằng Google'}
              </span>
            </button>

            <div className="relative py-1">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="bg-white px-3 text-slate-400">hoặc dùng Tên đăng nhập</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setTab('login');
                  setError(null);
                }}
                className={`py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                  tab === 'login'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Đăng nhập
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('register');
                  setError(null);
                }}
                className={`py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                  tab === 'register'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tạo tài khoản
              </button>
            </div>

            {tab === 'login' ? (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="login-identifier" className="text-xs font-medium text-slate-700 block">
                    Tên đăng nhập
                  </label>
                  <input
                    id="login-identifier"
                    type="text"
                    required
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="vd: minhkien"
                    className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="login-password" className="text-xs font-medium text-slate-700 block">
                    Mật khẩu
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Nhập mật khẩu"
                      className="w-full pl-3.5 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {error && (
                  <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-emerald-700 text-white text-sm font-medium rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <span>{isSubmitting ? 'Đang đăng nhập...' : 'Đăng nhập'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegisterSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="reg-display" className="text-xs font-medium text-slate-700 block">
                    Tên hiển thị
                  </label>
                  <input
                    id="reg-display"
                    type="text"
                    required
                    maxLength={100}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="VD: Nguyễn Minh Kiên"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="reg-username" className="text-xs font-medium text-slate-700 block">
                    Tên đăng nhập (không cần email)
                  </label>
                  <input
                    id="reg-username"
                    type="text"
                    required
                    minLength={3}
                    maxLength={32}
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="vd: minhkien (chữ thường, số, _, ., -)"
                    className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor="reg-pass" className="text-xs font-medium text-slate-700 block">
                      Mật khẩu
                    </label>
                    <input
                      id="reg-pass"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      maxLength={128}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Tối thiểu 6 ký tự"
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="reg-confirm" className="text-xs font-medium text-slate-700 block">
                      Xác nhận mật khẩu
                    </label>
                    <input
                      id="reg-confirm"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      maxLength={128}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Nhập lại mật khẩu"
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                    />
                  </div>
                </div>

                {error && (
                  <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-emerald-700 text-white text-sm font-medium rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{isSubmitting ? 'Đang tạo tài khoản...' : 'Tạo tài khoản & Bắt đầu ngay'}</span>
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
