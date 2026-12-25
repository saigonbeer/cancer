/** Báo các thuốc ngoài danh mục hoặc chưa có dữ liệu, nên hệ thống không kiểm tra được tương tác. */
export function UncheckedDrugsNotice({ drugs }: { drugs: string[] }) {
  if (drugs.length === 0) return null;
  return (
    <div style={{ border: '1px solid var(--amber)', background: 'var(--amber-tint)', borderRadius: 8, padding: 12, fontSize: 13 }}>
      Chưa kiểm tra được tương tác của: <strong>{drugs.join(', ')}</strong>.
      <div style={{ marginTop: 4 }}>Thuốc không có trong danh mục hoặc chưa có dữ liệu tương tác. Hãy kiểm tra lại tên, hoặc tự đối chiếu trước khi kê.</div>
    </div>
  );
}
