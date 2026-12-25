import { describe, it, expect } from 'vitest';
import { activeDays, atTime, isActiveOn, startOfDay } from '../medicationSchedule';

describe('activeDays', () => {
  it.each([
    ['7 ngày', 7],
    ['7', 7],
    ['2 tuần', 14],
    ['2 tuan', 14],
    ['1 tháng', 30],
    ['1 năm', 365],
    ['1 tháng 2 tuần', 44],
    ['10-14 ngày', 14],
    ['1,5 tháng', 45],
  ])('đọc "%s" thành %i ngày', (text, days) => {
    expect(activeDays(text)).toBe(days);
  });

  it.each(['', null, undefined, 'dùng lâu dài', '3 chu kỳ', '7 ngày x 3 chu kỳ'])(
    'trả null (coi như còn dùng) khi không xác định được số ngày: %s',
    (text) => {
      expect(activeDays(text)).toBeNull();
    }
  );
});

describe('giờ Việt Nam, không phụ thuộc múi giờ máy chủ', () => {
  it('ngày bắt đầu lúc 00:00 giờ Việt Nam', () => {
    // 18:30 UTC ngày 4 = 01:30 ngày 5 tại Việt Nam
    expect(startOfDay(new Date('2026-12-04T18:30:00Z')).toISOString()).toBe('2026-12-04T17:00:00.000Z');
    // 16:59 UTC ngày 4 = 23:59 ngày 4 tại Việt Nam
    expect(startOfDay(new Date('2026-12-04T16:59:00Z')).toISOString()).toBe('2026-12-03T17:00:00.000Z');
  });

  it('liều 08:00 là 01:00 UTC, tức 08:00 giờ Việt Nam', () => {
    expect(atTime(new Date('2026-12-05T03:00:00Z'), '08:00').toISOString()).toBe('2026-12-05T01:00:00.000Z');
    expect(atTime(new Date('2026-12-05T03:00:00Z'), '20:30').toISOString()).toBe('2026-12-05T13:30:00.000Z');
  });

  it('thuốc "2 tuần" còn hiệu lực tới hết ngày thứ 14', () => {
    const prescribedAt = new Date('2026-12-01T03:00:00Z');
    expect(isActiveOn(prescribedAt, '2 tuần', new Date('2026-12-14T16:00:00Z'))).toBe(true);
    expect(isActiveOn(prescribedAt, '2 tuần', new Date('2026-12-14T17:00:00Z'))).toBe(false);
  });
});
