/** Bỏ dấu tiếng Việt và dấu phụ Latin, ví dụ "tuần" → "tuan". */
export function stripDiacritics(s: string) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
}
