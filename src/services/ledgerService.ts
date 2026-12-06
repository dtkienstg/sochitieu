import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  inMemoryPersistence,
  sendPasswordResetEmail,
  setPersistence,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  BLUEPRINT_LIMITS,
  BOOTSTRAPPED_ADMIN_EMAIL,
  USERNAME_EMAIL_DOMAIN,
  type AccountRole,
  type CloudAccountRecord,
  type CurrencyCode,
  type MonthlyBudget,
  type TransactionInput,
  type TransactionRecord,
} from '../types/ledger';

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isSyntheticUsernameEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith(`@${USERNAME_EMAIL_DOMAIN}`);
}

export function extractUsernameFromEmail(email: string): string | undefined {
  const lower = email.trim().toLowerCase();
  if (lower.endsWith(`@${USERNAME_EMAIL_DOMAIN}`)) {
    const part = lower.slice(0, -(`@${USERNAME_EMAIL_DOMAIN}`.length));
    return BLUEPRINT_LIMITS.USERNAME_PATTERN.test(part) ? part : undefined;
  }
  return undefined;
}

export function resolveLoginIdentifier(identifier: string): {
  authEmail: string;
  username?: string;
  isEmail: boolean;
} {
  const trimmed = identifier.trim().toLowerCase();
  if (trimmed.includes('@')) {
    return {
      authEmail: trimmed,
      username: extractUsernameFromEmail(trimmed),
      isEmail: !isSyntheticUsernameEmail(trimmed),
    };
  }
  if (!BLUEPRINT_LIMITS.USERNAME_PATTERN.test(trimmed)) {
    throw new Error('Tên đăng nhập phải dài 3–32 ký tự (chữ thường, số, _, ., -).');
  }
  return {
    authEmail: `${trimmed}@${USERNAME_EMAIL_DOMAIN}`,
    username: trimmed,
    isEmail: false,
  };
}

export function formatFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const msg = error instanceof Error ? error.message : String(error);

  if (code === 'auth/operation-not-allowed' || msg.includes('operation-not-allowed')) {
    return 'Phương thức Email/Password trong Firebase Console chưa được bật. Vui lòng bật Email/Password trong Authentication > Sign-in method hoặc dùng nút Đăng nhập bằng Google.';
  }
  if (code === 'auth/email-already-in-use' || msg.includes('email-already-in-use')) {
    return 'Tên đăng nhập này đã tồn tại. Vui lòng chọn tên đăng nhập khác.';
  }
  if (code === 'auth/invalid-email' || msg.includes('invalid-email')) {
    return 'Tên đăng nhập chỉ được chứa chữ thường, số và các ký tự _, ., - (3–32 ký tự).';
  }
  if (code === 'auth/weak-password' || msg.includes('weak-password')) {
    return 'Mật khẩu quá yếu. Vui lòng sử dụng tối thiểu 6 ký tự.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    msg.includes('invalid-credential')
  ) {
    return 'Tên đăng nhập hoặc mật khẩu không chính xác.';
  }
  if (code === 'auth/too-many-requests' || msg.includes('too-many-requests')) {
    return 'Bạn đã thao tác quá nhiều lần liên tiếp. Vui lòng đợi ít phút rồi thử lại.';
  }
  if (code === 'auth/popup-closed-by-user' || msg.includes('popup-closed-by-user')) {
    return 'Bạn đã đóng cửa sổ đăng nhập Google. Vui lòng thử lại.';
  }
  if (code === 'auth/user-disabled') {
    return 'Tài khoản này đã bị vô hiệu hóa.';
  }
  return msg || 'Đã xảy ra lỗi xác thực. Vui lòng thử lại.';
}

export function validateTransactionInput(input: TransactionInput): {
  valid: boolean;
  error?: string;
  sanitized?: TransactionInput & { month: string };
} {
  if (input.type !== 'income' && input.type !== 'expense') {
    return { valid: false, error: 'Loại giao dịch không hợp lệ.' };
  }

  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > BLUEPRINT_LIMITS.MAX_AMOUNT) {
    return {
      valid: false,
      error: 'Số tiền phải lớn hơn 0 và không vượt quá 100 tỷ.',
    };
  }

  const category = input.category.trim().slice(0, BLUEPRINT_LIMITS.CATEGORY_MAX_LENGTH);
  if (category.length < 1) {
    return { valid: false, error: 'Vui lòng chọn danh mục.' };
  }

  const paymentMethod = input.paymentMethod
    .trim()
    .slice(0, BLUEPRINT_LIMITS.PAYMENT_METHOD_MAX_LENGTH);
  if (paymentMethod.length < 1) {
    return { valid: false, error: 'Vui lòng chọn phương thức thanh toán.' };
  }

  const date = input.date.trim();
  if (!BLUEPRINT_LIMITS.DATE_PATTERN.test(date)) {
    return { valid: false, error: 'Ngày giao dịch phải theo định dạng YYYY-MM-DD.' };
  }

  const month = date.slice(0, 7);
  if (!BLUEPRINT_LIMITS.MONTH_PATTERN.test(month)) {
    return { valid: false, error: 'Tháng giao dịch không hợp lệ.' };
  }

  const note = input.note.trim().slice(0, BLUEPRINT_LIMITS.NOTE_MAX_LENGTH);

  return {
    valid: true,
    sanitized: {
      type: input.type,
      amount: Math.round(amount * 100) / 100,
      category,
      paymentMethod,
      date,
      month,
      note,
    },
  };
}

function normalizeAccountDoc(uid: string, raw: DocumentData): CloudAccountRecord {
  const email = String(raw.email ?? '');
  const username =
    typeof raw.username === 'string' && raw.username
      ? raw.username
      : extractUsernameFromEmail(email);

  return {
    userId: String(raw.userId ?? uid),
    username,
    displayName: String(raw.displayName ?? username ?? 'Người dùng'),
    email,
    photoURL: typeof raw.photoURL === 'string' && raw.photoURL ? raw.photoURL : undefined,
    role: raw.role === 'admin' ? 'admin' : 'member',
    isActive: raw.isActive !== false,
    currency: raw.currency === 'USD' ? 'USD' : 'VND',
    seededDemo: Boolean(raw.seededDemo),
    txCount: Math.max(0, Math.trunc(Number(raw.txCount ?? 0))),
    totalIncome: Math.max(0, Number(raw.totalIncome ?? 0)),
    totalExpense: Math.max(0, Number(raw.totalExpense ?? 0)),
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

export async function ensureCloudAccount(
  user: User,
  overrides?: { username?: string; displayName?: string }
): Promise<CloudAccountRecord> {
  const path = `accounts/${user.uid}`;
  const accountRef = doc(db, 'accounts', user.uid);

  try {
    const snap = await getDoc(accountRef);
    const safeEmail = (user.email || `${user.uid}@${USERNAME_EMAIL_DOMAIN}`)
      .trim()
      .toLowerCase()
      .slice(0, BLUEPRINT_LIMITS.EMAIL_MAX_LENGTH);
    const derivedUsername = overrides?.username || extractUsernameFromEmail(safeEmail);
    const safeName = (
      overrides?.displayName ||
      user.displayName ||
      derivedUsername ||
      safeEmail.split('@')[0] ||
      'Người dùng'
    )
      .trim()
      .slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX_LENGTH);
    const safePhoto =
      user.photoURL && user.photoURL.length <= BLUEPRINT_LIMITS.PHOTO_URL_MAX_LENGTH
        ? user.photoURL
        : undefined;

    const isBootstrappedAdmin =
      safeEmail === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() && user.emailVerified;

    if (!snap.exists()) {
      const initialRole: AccountRole = isBootstrappedAdmin ? 'admin' : 'member';
      const payload: Record<string, unknown> = {
        userId: user.uid,
        displayName: safeName,
        email: safeEmail,
        role: initialRole,
        isActive: true,
        currency: 'VND',
        seededDemo: false,
        txCount: 0,
        totalIncome: 0,
        totalExpense: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (derivedUsername) {
        payload.username = derivedUsername;
      }
      if (safePhoto) {
        payload.photoURL = safePhoto;
      }
      await setDoc(accountRef, payload);

      return {
        userId: user.uid,
        username: derivedUsername,
        displayName: safeName,
        email: safeEmail,
        photoURL: safePhoto,
        role: initialRole,
        isActive: true,
        currency: 'VND',
        seededDemo: false,
        txCount: 0,
        totalIncome: 0,
        totalExpense: 0,
      };
    }

    const normalized = normalizeAccountDoc(user.uid, snap.data());
    const patch: Record<string, unknown> = {};
    if (isBootstrappedAdmin && normalized.role !== 'admin') {
      patch.role = 'admin';
    }
    if (overrides?.displayName && overrides.displayName.trim() !== normalized.displayName) {
      patch.displayName = safeName;
    }
    if (derivedUsername && derivedUsername !== normalized.username) {
      patch.username = derivedUsername;
    }

    if (Object.keys(patch).length > 0) {
      patch.updatedAt = serverTimestamp();
      await updateDoc(accountRef, patch);
      return {
        ...normalized,
        role: isBootstrappedAdmin ? 'admin' : normalized.role,
        displayName: (patch.displayName as string) || normalized.displayName,
        username: (patch.username as string) || normalized.username,
      };
    }

    return normalized;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeCloudAccount(
  uid: string,
  onData: (account: CloudAccountRecord | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `accounts/${uid}`;
  const accountRef = doc(db, 'accounts', uid);
  return onSnapshot(
    accountRef,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(normalizeAccountDoc(uid, snap.data()));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function updateAccountCurrency(uid: string, currency: CurrencyCode): Promise<void> {
  const path = `accounts/${uid}`;
  const accountRef = doc(db, 'accounts', uid);
  try {
    await updateDoc(accountRef, {
      currency,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function mapTransactionSnapshot(uid: string, id: string, raw: DocumentData): TransactionRecord {
  return {
    id,
    userId: String(raw.userId ?? uid),
    type: raw.type === 'income' ? 'income' : 'expense',
    amount: Number(raw.amount ?? 0),
    category: String(raw.category ?? 'Khác'),
    paymentMethod: String(raw.paymentMethod ?? 'Tiền mặt'),
    date: String(raw.date ?? ''),
    month: String(raw.month ?? ''),
    note: String(raw.note ?? ''),
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

function sortTransactionsDesc(records: TransactionRecord[]): TransactionRecord[] {
  return records.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    const aSec = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
    const bSec = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
    if (aSec !== bSec) return bSec - aSec;
    return b.id.localeCompare(a.id);
  });
}

export function subscribeUserTransactions(
  uid: string,
  onData: (items: TransactionRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/transactions`;
  const q = query(
    collection(db, 'users', uid, 'transactions'),
    where('userId', '==', uid),
    limit(500)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const records = snapshot.docs.map((d) => mapTransactionSnapshot(uid, d.id, d.data()));
      onData(sortTransactionsDesc(records));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeUserBudgets(
  uid: string,
  onData: (budgets: Record<string, MonthlyBudget>) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/budgets`;
  const q = query(
    collection(db, 'users', uid, 'budgets'),
    where('userId', '==', uid),
    limit(36)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const map: Record<string, MonthlyBudget> = {};
      for (const d of snapshot.docs) {
        const raw = d.data();
        map[d.id] = {
          id: d.id,
          userId: String(raw.userId ?? uid),
          month: String(raw.month ?? d.id),
          limitAmount: Number(raw.limitAmount ?? 0),
          createdAt: raw.createdAt,
          updatedAt: raw.updatedAt,
        };
      }
      onData(map);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createTransaction(uid: string, input: TransactionInput): Promise<void> {
  const validation = validateTransactionInput(input);
  if (!validation.valid || !validation.sanitized) {
    throw new Error(validation.error || 'Dữ liệu giao dịch không hợp lệ.');
  }
  const clean = validation.sanitized;
  const path = `users/${uid}/transactions`;

  try {
    await runTransaction(db, async (tx) => {
      const accountRef = doc(db, 'accounts', uid);
      const accSnap = await tx.get(accountRef);
      const txRef = doc(collection(db, 'users', uid, 'transactions'));

      tx.set(txRef, {
        userId: uid,
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (accSnap.exists()) {
        const prev = accSnap.data();
        const prevCount = Math.max(0, Math.trunc(Number(prev.txCount ?? 0)));
        const prevInc = Math.max(0, Number(prev.totalIncome ?? 0));
        const prevExp = Math.max(0, Number(prev.totalExpense ?? 0));
        tx.update(accountRef, {
          txCount: prevCount + 1,
          totalIncome:
            clean.type === 'income'
              ? Math.round((prevInc + clean.amount) * 100) / 100
              : prevInc,
          totalExpense:
            clean.type === 'expense'
              ? Math.round((prevExp + clean.amount) * 100) / 100
              : prevExp,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createTransactionBatch(uid: string, inputs: TransactionInput[]): Promise<void> {
  const sanitizedList = inputs.map((input) => {
    const validation = validateTransactionInput(input);
    if (!validation.valid || !validation.sanitized) {
      throw new Error(validation.error || 'Dữ liệu giao dịch không hợp lệ.');
    }
    return validation.sanitized;
  });

  if (sanitizedList.length === 0) return;

  const path = `users/${uid}/transactions`;
  try {
    await runTransaction(db, async (tx) => {
      const accountRef = doc(db, 'accounts', uid);
      const accSnap = await tx.get(accountRef);

      let addedIncome = 0;
      let addedExpense = 0;

      for (const item of sanitizedList) {
        const ref = doc(collection(db, 'users', uid, 'transactions'));
        tx.set(ref, {
          userId: uid,
          ...item,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (item.type === 'income') {
          addedIncome += item.amount;
        } else {
          addedExpense += item.amount;
        }
      }

      if (accSnap.exists()) {
        const prev = accSnap.data();
        const prevCount = Math.max(0, Math.trunc(Number(prev.txCount ?? 0)));
        const prevInc = Math.max(0, Number(prev.totalIncome ?? 0));
        const prevExp = Math.max(0, Number(prev.totalExpense ?? 0));
        tx.update(accountRef, {
          txCount: prevCount + sanitizedList.length,
          totalIncome: Math.round((prevInc + addedIncome) * 100) / 100,
          totalExpense: Math.round((prevExp + addedExpense) * 100) / 100,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTransaction(
  uid: string,
  transactionId: string,
  input: TransactionInput
): Promise<void> {
  const validation = validateTransactionInput(input);
  if (!validation.valid || !validation.sanitized) {
    throw new Error(validation.error || 'Dữ liệu giao dịch không hợp lệ.');
  }
  const clean = validation.sanitized;
  const path = `users/${uid}/transactions/${transactionId}`;

  try {
    await runTransaction(db, async (tx) => {
      const txRef = doc(db, 'users', uid, 'transactions', transactionId);
      const accountRef = doc(db, 'accounts', uid);
      const [txSnap, accSnap] = await Promise.all([tx.get(txRef), tx.get(accountRef)]);

      if (!txSnap.exists()) {
        throw new Error('Không tìm thấy giao dịch để cập nhật.');
      }

      const oldData = txSnap.data();
      const oldType = oldData.type === 'income' ? 'income' : 'expense';
      const oldAmount = Math.max(0, Number(oldData.amount ?? 0));

      tx.update(txRef, {
        ...clean,
        updatedAt: serverTimestamp(),
      });

      if (accSnap.exists()) {
        const prev = accSnap.data();
        let nextInc = Math.max(0, Number(prev.totalIncome ?? 0));
        let nextExp = Math.max(0, Number(prev.totalExpense ?? 0));

        if (oldType === 'income') {
          nextInc = Math.max(0, nextInc - oldAmount);
        } else {
          nextExp = Math.max(0, nextExp - oldAmount);
        }

        if (clean.type === 'income') {
          nextInc += clean.amount;
        } else {
          nextExp += clean.amount;
        }

        tx.update(accountRef, {
          totalIncome: Math.round(nextInc * 100) / 100,
          totalExpense: Math.round(nextExp * 100) / 100,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTransaction(uid: string, transactionId: string): Promise<void> {
  const path = `users/${uid}/transactions/${transactionId}`;
  try {
    await runTransaction(db, async (tx) => {
      const txRef = doc(db, 'users', uid, 'transactions', transactionId);
      const accountRef = doc(db, 'accounts', uid);
      const [txSnap, accSnap] = await Promise.all([tx.get(txRef), tx.get(accountRef)]);

      if (!txSnap.exists()) {
        return;
      }

      const oldData = txSnap.data();
      const oldType = oldData.type === 'income' ? 'income' : 'expense';
      const oldAmount = Math.max(0, Number(oldData.amount ?? 0));

      tx.delete(txRef);

      if (accSnap.exists()) {
        const prev = accSnap.data();
        const prevCount = Math.max(0, Math.trunc(Number(prev.txCount ?? 0)));
        const prevInc = Math.max(0, Number(prev.totalIncome ?? 0));
        const prevExp = Math.max(0, Number(prev.totalExpense ?? 0));

        tx.update(accountRef, {
          txCount: Math.max(0, prevCount - 1),
          totalIncome:
            oldType === 'income'
              ? Math.max(0, Math.round((prevInc - oldAmount) * 100) / 100)
              : prevInc,
          totalExpense:
            oldType === 'expense'
              ? Math.max(0, Math.round((prevExp - oldAmount) * 100) / 100)
              : prevExp,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function upsertMonthlyBudget(
  uid: string,
  month: string,
  limitAmount: number,
  existsAlready: boolean
): Promise<void> {
  if (!BLUEPRINT_LIMITS.MONTH_PATTERN.test(month)) {
    throw new Error('Tháng không hợp lệ (YYYY-MM).');
  }
  const cleanAmount = Math.round(Number(limitAmount) * 100) / 100;
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0 || cleanAmount > BLUEPRINT_LIMITS.MAX_AMOUNT) {
    throw new Error('Hạn mức phải lớn hơn 0 và không vượt quá 100 tỷ.');
  }

  const path = `users/${uid}/budgets/${month}`;
  const budgetRef = doc(db, 'users', uid, 'budgets', month);

  try {
    if (existsAlready) {
      await updateDoc(budgetRef, {
        limitAmount: cleanAmount,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(budgetRef, {
        userId: uid,
        month,
        limitAmount: cleanAmount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, existsAlready ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteMonthlyBudget(uid: string, month: string): Promise<void> {
  const path = `users/${uid}/budgets/${month}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'budgets', month));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedSampleTransactions(
  uid: string,
  todayStr: string
): Promise<void> {
  if (!BLUEPRINT_LIMITS.DATE_PATTERN.test(todayStr)) {
    throw new Error('Ngày hiện tại không hợp lệ.');
  }

  const month = todayStr.slice(0, 7);
  const dayNum = Math.min(28, Math.max(1, Number(todayStr.slice(8, 10))));
  const padDay = (d: number) => `${month}-${String(Math.max(1, d)).padStart(2, '0')}`;

  const samples: TransactionInput[] = [
    {
      type: 'income',
      amount: 18500000,
      category: 'Lương',
      paymentMethod: 'Chuyển khoản',
      date: padDay(Math.min(dayNum, 1)),
      note: 'Lương tháng cố định',
    },
    {
      type: 'expense',
      amount: 3200000,
      category: 'Hóa đơn & Nhà ở',
      paymentMethod: 'Chuyển khoản',
      date: padDay(Math.max(1, dayNum - 3)),
      note: 'Tiền phòng, điện nước và internet',
    },
    {
      type: 'expense',
      amount: 65000,
      category: 'Ăn uống',
      paymentMethod: 'Ví điện tử',
      date: padDay(Math.max(1, dayNum - 1)),
      note: 'Cơm trưa văn phòng & cà phê',
    },
    {
      type: 'expense',
      amount: 180000,
      category: 'Di chuyển',
      paymentMethod: 'Tiền mặt',
      date: padDay(Math.max(1, dayNum - 1)),
      note: 'Đổ xăng và gửi xe tháng',
    },
    {
      type: 'income',
      amount: 2400000,
      category: 'Thu nhập phụ',
      paymentMethod: 'Chuyển khoản',
      date: todayStr,
      note: 'Dự án thiết kế ngoài giờ',
    },
    {
      type: 'expense',
      amount: 420000,
      category: 'Mua sắm',
      paymentMethod: 'Thẻ tín dụng',
      date: todayStr,
      note: 'Đồ dùng sinh hoạt siêu thị',
    },
  ];

  const path = `users/${uid}/transactions`;
  try {
    await runTransaction(db, async (tx) => {
      const accountRef = doc(db, 'accounts', uid);
      const budgetRef = doc(db, 'users', uid, 'budgets', month);
      const [accSnap, budgetSnap] = await Promise.all([tx.get(accountRef), tx.get(budgetRef)]);

      let addedIncome = 0;
      let addedExpense = 0;

      for (const item of samples) {
        const ref = doc(collection(db, 'users', uid, 'transactions'));
        tx.set(ref, {
          userId: uid,
          type: item.type,
          amount: item.amount,
          category: item.category,
          paymentMethod: item.paymentMethod,
          date: item.date,
          month: item.date.slice(0, 7),
          note: item.note,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (item.type === 'income') addedIncome += item.amount;
        else addedExpense += item.amount;
      }

      if (!budgetSnap.exists()) {
        tx.set(budgetRef, {
          userId: uid,
          month,
          limitAmount: 10000000,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (accSnap.exists()) {
        const prev = accSnap.data();
        const prevCount = Math.max(0, Math.trunc(Number(prev.txCount ?? 0)));
        const prevInc = Math.max(0, Number(prev.totalIncome ?? 0));
        const prevExp = Math.max(0, Number(prev.totalExpense ?? 0));

        tx.update(accountRef, {
          seededDemo: true,
          txCount: prevCount + samples.length,
          totalIncome: Math.round((prevInc + addedIncome) * 100) / 100,
          totalExpense: Math.round((prevExp + addedExpense) * 100) / 100,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Cloud Admin Operations ---

export function subscribeAllCloudAccounts(
  onData: (accounts: CloudAccountRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'accounts';
  const q = query(collection(db, 'accounts'), limit(200));

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => normalizeAccountDoc(d.id, d.data()));
      list.sort((a, b) => {
        if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
        const aSec = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
        const bSec = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
        if (aSec !== bSec) return bSec - aSec;
        return a.displayName.localeCompare(b.displayName, 'vi');
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function adminToggleAccountActive(
  targetUid: string,
  isActive: boolean
): Promise<void> {
  const path = `accounts/${targetUid}`;
  try {
    await updateDoc(doc(db, 'accounts', targetUid), {
      isActive,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminUpdateAccountRole(
  targetUid: string,
  nextRole: AccountRole,
  adminUid: string
): Promise<void> {
  const path = `accounts/${targetUid}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'accounts', targetUid), {
      role: nextRole,
      updatedAt: serverTimestamp(),
    });
    const adminRef = doc(db, 'admins', targetUid);
    if (nextRole === 'admin') {
      batch.set(adminRef, {
        userId: targetUid,
        grantedBy: adminUid,
        createdAt: serverTimestamp(),
      });
    } else {
      batch.delete(adminRef);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminFetchAccountTransactions(
  targetUid: string
): Promise<TransactionRecord[]> {
  const path = `users/${targetUid}/transactions`;
  try {
    const q = query(collection(db, 'users', targetUid, 'transactions'), limit(200));
    const snapshot = await getDocs(q);
    const records = snapshot.docs.map((d) => mapTransactionSnapshot(targetUid, d.id, d.data()));
    return sortTransactionsDesc(records);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminDeleteAccountRecord(targetUid: string): Promise<void> {
  const path = `accounts/${targetUid}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'accounts', targetUid));
    batch.delete(doc(db, 'admins', targetUid));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminCreateSubAccount(input: {
  username: string;
  displayName: string;
  password: string;
  currency: CurrencyCode;
}): Promise<string> {
  const cleanUsername = normalizeUsername(input.username);
  if (!BLUEPRINT_LIMITS.USERNAME_PATTERN.test(cleanUsername)) {
    throw new Error('Tên đăng nhập phải dài 3–32 ký tự (chữ thường, số, _, ., -).');
  }
  if (cleanUsername === 'admin') {
    throw new Error('Tên đăng nhập "admin" thuộc quyền quản trị hệ thống.');
  }

  const cleanName = input.displayName.trim().slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX_LENGTH);
  if (!cleanName) {
    throw new Error('Vui lòng nhập tên hiển thị.');
  }
  if (input.password.length < 6 || input.password.length > 128) {
    throw new Error('Mật khẩu tài khoản con cần tối thiểu 6 ký tự.');
  }

  const syntheticEmail = `${cleanUsername}@${USERNAME_EMAIL_DOMAIN}`;
  let secondaryApp: FirebaseApp | null = null;
  let newUid = '';

  try {
    secondaryApp = initializeApp(firebaseConfig, `subAccountCreator_${Date.now()}`);
    const secondaryAuth = getAuth(secondaryApp);
    await setPersistence(secondaryAuth, inMemoryPersistence);

    const cred = await createUserWithEmailAndPassword(
      secondaryAuth,
      syntheticEmail,
      input.password
    );
    await updateProfile(cred.user, { displayName: cleanName });
    newUid = cred.user.uid;
    await signOut(secondaryAuth);
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  } finally {
    if (secondaryApp) {
      await deleteApp(secondaryApp).catch(() => undefined);
    }
  }

  const path = `accounts/${newUid}`;
  try {
    await setDoc(doc(db, 'accounts', newUid), {
      userId: newUid,
      username: cleanUsername,
      displayName: cleanName,
      email: syntheticEmail,
      role: 'member',
      isActive: true,
      currency: input.currency,
      seededDemo: false,
      txCount: 0,
      totalIncome: 0,
      totalExpense: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newUid;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function sendAccountPasswordReset(email: string): Promise<void> {
  try {
    await sendPasswordResetEmail(auth, email.trim());
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
}
