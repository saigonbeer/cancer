import { stripDiacritics } from '@/lib/text';

export type CatalogDrugNames = { id: string; name: string; abbreviation: string | null; alternateNames: string | null };

const TRAILING_STRENGTH = /\s\d+(?:[.,]\d+)?\s*(?:mg|mcg|g|ml|iu|ui|%)(?![a-z]).*$/;
const TRAILING_SALT = / (?:sodium|potassium|hydrochloride|hcl|citrate|sulfate|phosphate|mesylate|tartrate|maleate|acetate)$/;

/** Dạng so sánh của tên thuốc: không phân biệt hoa/thường, dấu, gạch nối, hàm lượng ghi kèm và gốc muối. */
export function normalizeDrugName(name: string) {
  const text = stripDiacritics(name).toLowerCase().replace(/\s+/g, ' ').trim().replace(TRAILING_STRENGTH, '');
  return text.replace(/[\s\-_]+/g, ' ').trim().replace(TRAILING_SALT, '');
}

/** Đối chiếu với tên chính, tên viết tắt và tên khác trong danh mục; trả về mã thuốc theo tên đã chuẩn hóa. */
export function matchDrugs(drugNames: string[], catalog: CatalogDrugNames[]) {
  const idsByName = new Map<string, Set<string>>();
  for (const drug of catalog) {
    const names = [drug.name, ...(drug.abbreviation || '').split(';'), ...(drug.alternateNames || '').split(';')];
    for (const name of names) {
      const key = normalizeDrugName(name);
      if (!key) continue;
      const ids = idsByName.get(key) ?? new Set<string>();
      ids.add(drug.id);
      idsByName.set(key, ids);
    }
  }

  const matched = new Map<string, Set<string>>();
  for (const drugName of drugNames) {
    const key = normalizeDrugName(drugName);
    const ids = idsByName.get(key);
    if (ids) matched.set(key, ids);
  }
  return matched;
}
