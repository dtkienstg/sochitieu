export type TransactionType = 'income' | 'expense';
export type CurrencyCode = 'VND' | 'USD';
export type AccountRole = 'admin' | 'member';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'kienm3525002@gstudent.ctu.edu.vn';
export const USERNAME_EMAIL_DOMAIN = 'sothuchi.local';

export const BLUEPRINT_LIMITS = {
  UID_PATTERN: /^[a-zA-Z0-9_\-]+$/,
  USERNAME_PATTERN: /^[a-z0-9_.\-]{3,32}$/,
  DATE_PATTERN: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  MONTH_PATTERN: /^[0-9]{4}-[0-9]{2}$/,
  NOTE_MAX_LENGTH: 200,
  CATEGORY_MAX_LENGTH: 50,
  PAYMENT_METHOD_MAX_LENGTH: 40,
  DISPLAY_NAME_MAX_LENGTH: 100,
  EMAIL_MAX_LENGTH: 160,
  PHOTO_URL_MAX_LENGTH: 500,
  MAX_AMOUNT: 100_000_000_000,
} as const;

export const EXPENSE_CATEGORIES = [
  'Ăn uống',
  'Di chuyển',
  'Mua sắm',
  'Hóa đơn & Nhà ở',
  'Giải trí',
  'Sức khỏe',
  'Giáo dục',
  'Gia đình',
  'Khác',
] as const;

export const INCOME_CATEGORIES = [
  'Lương',
  'Thưởng',
  'Kinh doanh',
  'Đầu tư',
  'Thu nhập phụ',
  'Quà tặng',
  'Hoàn tiền',
  'Khác',
] as const;

export const PAYMENT_METHODS = [
  'Tiền mặt',
  'Chuyển khoản',
  'Ví điện tử',
  'Thẻ tín dụng',
] as const;

export interface CloudAccountRecord {
  userId: string;
  username?: string;
  displayName: string;
  email: string;
  photoURL?: string;
  role: AccountRole;
  isActive: boolean;
  currency: CurrencyCode;
  seededDemo: boolean;
  txCount: number;
  totalIncome: number;
  totalExpense: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TransactionRecord {
  id: string;
  userId: string;
  type: TransactionType;
  amount: number;
  category: string;
  paymentMethod: string;
  date: string; // YYYY-MM-DD
  month: string; // YYYY-MM
  note: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TransactionInput {
  type: TransactionType;
  amount: number;
  category: string;
  paymentMethod: string;
  date: string;
  note: string;
}

export interface MonthlyBudget {
  id: string; // YYYY-MM
  userId: string;
  month: string; // YYYY-MM
  limitAmount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RecognizedExpenseItem {
  id: string;
  selected: boolean;
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  category: string;
  isEstimatedPrice: boolean;
}

export interface RecognizeItemsResponse {
  summary: string;
  items: Array<{
    name: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    category: string;
    isEstimatedPrice: boolean;
  }>;
}
