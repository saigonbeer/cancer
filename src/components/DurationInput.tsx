'use client';

import { useState } from 'react';

const UNITS = ['ngày', 'tuần', 'tháng'];

/** Nhập thời gian dùng thuốc bằng số kèm đơn vị, trả về chuỗi như "2 tuần"; bỏ trống nghĩa là dùng lâu dài. */
export function DurationInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [amount = '', valueUnit] = value ? value.split(' ') : [];
  const [lastUnit, setLastUnit] = useState(UNITS[0]);
  const unit = valueUnit || lastUnit;

  return (
    <div style={{ display: 'flex', gap: 4 }}>
      <input
        type='text'
        inputMode='numeric'
        aria-label='Thời gian dùng'
        placeholder='Lâu dài'
        value={amount}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, '');
          onChange(digits ? `${digits} ${unit}` : '');
        }}
        style={{ minWidth: 0, flex: 1, padding: '10px 8px' }}
      />
      <select
        aria-label='Đơn vị thời gian dùng'
        value={unit}
        onChange={(e) => {
          setLastUnit(e.target.value);
          if (amount) onChange(`${amount} ${e.target.value}`);
        }}
        style={{ borderRadius: 8, border: '1px solid var(--line)', padding: '0 2px', width: 64, flexShrink: 0, background: '#fff', fontFamily: 'inherit' }}
      >
        {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
      </select>
    </div>
  );
}
