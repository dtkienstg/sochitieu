import type { CurrencyCode } from '../types/ledger';

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthISO(): string {
  return getTodayISO().slice(0, 7);
}

export function shiftMonthISO(monthISO: string, delta: number): string {
  const [yStr, mStr] = monthISO.split('-');
  const date = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function formatMonthLabel(monthISO: string): string {
  const [yStr, mStr] = monthISO.split('-');
  return `Tháng ${Number(mStr)}/${yStr}`;
}

export function getDaysInMonth(monthISO: string): number {
  const [yStr, mStr] = monthISO.split('-');
  return new Date(Number(yStr), Number(mStr), 0).getDate();
}

export function formatCurrency(amount: number, currency: CurrencyCode = 'VND'): string {
  if (currency === 'USD') {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 2,
    }).format(amount);
  }
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatCompactCurrency(amount: number, currency: CurrencyCode = 'VND'): string {
  if (currency === 'USD') {
    if (amount >= 1000) return `$${(amount / 1000).toFixed(1)}k`;
    return `$${amount}`;
  }
  if (amount >= 1_000_000_000) {
    return `${(amount / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}tỷ`;
  }
  if (amount >= 1_000_000) {
    return `${(amount / 1_000_000).toFixed(1).replace(/\.0$/, '')}tr`;
  }
  if (amount >= 1_000) {
    return `${Math.round(amount / 1_000)}k`;
  }
  return String(Math.round(amount));
}

export function formatVietnameseDayHeading(dateISO: string, todayISO: string): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dateObj = new Date(y, m - 1, d);
  const formatted = `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;

  if (dateISO === todayISO) {
    return `Hôm nay · ${formatted}`;
  }

  const [ty, tm, td] = todayISO.split('-').map(Number);
  const yesterdayObj = new Date(ty, tm - 1, td - 1);
  const yISO = `${yesterdayObj.getFullYear()}-${String(yesterdayObj.getMonth() + 1).padStart(2, '0')}-${String(yesterdayObj.getDate()).padStart(2, '0')}`;
  if (dateISO === yISO) {
    return `Hôm qua · ${formatted}`;
  }

  const weekdays = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  const weekday = weekdays[dateObj.getDay()] ?? '';
  return `${weekday} · ${formatted}`;
}
