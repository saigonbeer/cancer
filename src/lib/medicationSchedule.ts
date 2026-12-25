/** Tiện ích dùng chung để tính "thuốc nào đang trong thời gian sử dụng hiện hành" cho 1 bệnh nhân. */

import { stripDiacritics } from '@/lib/text';

export const DAY_MS = 24 * 60 * 60 * 1000;

// Máy chủ chạy giờ UTC nên không dùng setHours(); Việt Nam cố định UTC+7, không đổi giờ mùa hè.
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/** 00:00 giờ Việt Nam của ngày chứa thời điểm d. */
export function startOfDay(d: Date) {
  return new Date(Math.floor((d.getTime() + VN_OFFSET_MS) / DAY_MS) * DAY_MS - VN_OFFSET_MS);
}

const DAYS_PER_UNIT: Record<string, number> = { ngay: 1, tuan: 7, thang: 30, nam: 365 };

/**
 * Số ngày dùng thuốc, ví dụ "2 tuần" → 14. Khoảng "10-14 ngày" lấy số lớn hơn.
 * Trả null khi không chắc chắn: thuốc được coi là còn dùng để không bị bỏ khỏi kiểm tra tương tác.
 */
export function activeDays(duration?: string | null): number | null {
  const text = stripDiacritics(duration || '').toLowerCase().replace(/(\d+)\s*[-–]\s*(\d+)/g, '$2').trim();
  if (/^\d+$/.test(text)) return Number(text);

  const parts = Array.from(text.matchAll(/(\d+(?:[.,]\d+)?)\s*([a-z]*)/g));
  if (parts.length === 0) return null;

  let total = 0;
  for (const [, amount, unit] of parts) {
    const perUnit = DAYS_PER_UNIT[unit];
    if (!perUnit) return null;
    total += Number(amount.replace(',', '.')) * perUnit;
  }
  return Math.ceil(total);
}

/** Số đầu tiên trong chuỗi, ví dụ "2 viên" → 2, "20 viên" → 20. */
export function leadingNumber(value?: string | null): number | null {
  const m = (value || '').match(/(\d+(?:[.,]\d+)?)/);
  return m ? Number(m[1].replace(',', '.')) : null;
}

export function timesOf(reminderTimes?: string | null) {
  const list = (reminderTimes || '').split(',').map((t) => t.trim()).filter(Boolean);
  return list.length > 0 ? list : ['08:00'];
}

export function isActiveOn(prescribedAt: Date, duration: string | null | undefined, day: Date) {
  const start = startOfDay(prescribedAt);
  if (day < start) return false;
  const days = activeDays(duration);
  if (days === null) return true;
  return day.getTime() < start.getTime() + days * DAY_MS;
}

export function atTime(day: Date, hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(startOfDay(day).getTime() + ((h || 0) * 60 + (m || 0)) * 60 * 1000);
}
