'use client';

import { useEffect, useRef, useState } from 'react';
import { DurationInput } from '@/components/DurationInput';
import { UncheckedDrugsNotice } from '@/components/UncheckedDrugsNotice';

type Tab = 'history' | 'new';

const emptyRow = () => ({ drugName: '', dose: '', unit: 'mg', frequency: '', duration: '', quantity: '', reminderTimes: '' });

const fmtDate = (d: string) => new Date(d).toLocaleDateString('vi-VN');

function Field({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div>
      <label className='field-label'>{label}</label>
      <input type='text' value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function DrugAutocomplete({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [suggestions, setSuggestions] = useState<Array<{ id: string; name: string; group: string | null; abbreviation: string | null }>>([]);
  const [open, setOpen] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  function search(q: string) {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (q.trim().length < 2) { setSuggestions([]); setOpen(false); return; }
    timerRef.current = setTimeout(async () => {
      const res = await fetch('/api/doctor/medications/search?q=' + encodeURIComponent(q.trim()));
      const data = await res.json();
      setSuggestions(data.drugs || []);
      setOpen((data.drugs || []).length > 0);
    }, 250);
  }

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      <label className='field-label'>Tên thuốc</label>
      <input
        type='text'
        value={value}
        placeholder='Nhập ≥2 ký tự để tìm thuốc NCI...'
        onChange={(e) => { onChange(e.target.value); search(e.target.value); }}
        onFocus={() => { if (suggestions.length > 0) setOpen(true); }}
      />
      {open && suggestions.length > 0 && (
        <div style={{
          position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 50,
          background: '#fff', border: '1px solid var(--line)', borderRadius: 8,
          maxHeight: 220, overflowY: 'auto', boxShadow: '0 4px 12px rgba(0,0,0,.1)'
        }}>
          {suggestions.map((d) => (
            <div
              key={d.id}
              style={{ padding: '8px 12px', cursor: 'pointer', fontSize: 13, borderBottom: '1px solid var(--line-soft)' }}
              onMouseDown={() => { onChange(d.name); setOpen(false); }}
            >
              <div style={{ fontWeight: 600 }}>{d.name}</div>
              {(d.group || d.abbreviation) && (
                <div style={{ fontSize: 11.5, color: 'var(--ink-soft)', marginTop: 2 }}>
                  {[d.abbreviation, d.group].filter(Boolean).join(' • ')}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function DoctorMedicationsPage() {
  const [patients, setPatients] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [prescriptions, setPrescriptions] = useState<any[]>([]);
  const [visits, setVisits] = useState<any[]>([]);
  const [myPrescriptions, setMyPrescriptions] = useState<any[]>([]);
  const [loadingMine, setLoadingMine] = useState(true);
  const [rxQuery, setRxQuery] = useState('');
  const [tab, setTab] = useState<Tab>('history');
  const [rows, setRows] = useState<any[]>([emptyRow()]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [pendingAck, setPendingAck] = useState<{ visitId: string; items: any[]; interactions: any[]; uncheckedDrugs: string[] } | null>(null);
  const [ackNote, setAckNote] = useState('');
  const [confirming, setConfirming] = useState(false);

  const selected = patients.find((p) => p.id === selectedId) || null;
  const results = patients
    .filter((p) => {
      const q = query.trim().toLowerCase();
      if (!q) return false;
      return (p.user?.name || '').toLowerCase().includes(q) || (p.patientCode || '').toLowerCase().includes(q);
    })
    .slice(0, 50);

  const filteredMyPrescriptions = myPrescriptions.filter((pr) => {
    const q = rxQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      (pr.visit?.patient?.user?.name || '').toLowerCase().includes(q) ||
      (pr.visit?.patient?.patientCode || '').toLowerCase().includes(q)
    );
  });

  async function loadPatients() {
    setLoading(true);
    const res = await fetch('/api/doctor/patients', { cache: 'no-store' });
    const data = await res.json();
    setPatients(data.patients || []);
    setLoading(false);
  }

  async function loadMyPrescriptions() {
    setLoadingMine(true);
    const res = await fetch('/api/doctor/medications', { cache: 'no-store' });
    const data = await res.json();
    setMyPrescriptions(data.prescriptions || []);
    setLoadingMine(false);
  }

  async function loadPatientData(pid: string) {
    const [rx, vs] = await Promise.all([
      fetch('/api/doctor/medications?patientId=' + pid, { cache: 'no-store' }).then((r) => r.json()),
      fetch('/api/doctor/visits?patientId=' + pid, { cache: 'no-store' }).then((r) => r.json()),
    ]);
    setPrescriptions(rx.prescriptions || []);
    setVisits(vs.visits || []);
  }

  useEffect(() => {
    loadPatients();
    loadMyPrescriptions();
  }, []);

  useEffect(() => {
    setRows([emptyRow()]);
    setMessage(null);
    setError(null);
    setWarnings([]);
    if (selectedId) loadPatientData(selectedId);
    else {
      setPrescriptions([]);
      setVisits([]);
    }
  }, [selectedId]);

  function updateRow(i: number, field: string, value: string) {
    setRows(rows.map((r, j) => (j === i ? { ...r, [field]: value } : r)));
  }

  async function savePrescription() {
    if (!selected || saving) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    setWarnings([]);
    const items = rows
      .map((r) => ({ ...r, drugName: r.drugName.trim() }))
      .filter((r) => r.drugName);
    if (items.length === 0) {
      setError('Vui lòng nhập ít nhất một thuốc.');
      setSaving(false);
      return;
    }

    try {
      let visitId = visits[0]?.id as string | undefined;
      if (!visitId) {
        const vr = await fetch('/api/doctor/visits', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ patientId: selected.id, type: 'FOLLOWUP', note: 'Kê đơn thuốc' }),
        });
        const vd = await vr.json().catch(() => ({}));
        if (!vr.ok) {
          setError(vd.error || 'Không tạo được lượt khám để gắn đơn thuốc.');
          return;
        }
        visitId = vd.visit.id;
      }

      const res = await fetch('/api/doctor/medications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitId, items }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Không lưu được đơn thuốc.');
        return;
      }
      if (data.needsAck) {
        setPendingAck({ visitId: visitId!, items, interactions: data.interactions || [], uncheckedDrugs: data.uncheckedDrugs || [] });
        setAckNote('');
        return;
      }
      if (data.interactions?.length) setWarnings(data.interactions);
      setMessage('Đã lưu đơn thuốc.');
      setRows([emptyRow()]);
      loadPatientData(selected.id);
      loadMyPrescriptions();
      setTab('history');
    } finally {
      setSaving(false);
    }
  }

  async function confirmAck() {
    if (!pendingAck || confirming) return;
    setConfirming(true);
    setError(null);
    try {
      const res = await fetch('/api/doctor/medications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          visitId: pendingAck.visitId,
          items: pendingAck.items,
          ackInteractions: true,
          ackNote: ackNote.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Không lưu được đơn thuốc.');
        return;
      }
      setWarnings(pendingAck.interactions);
      setPendingAck(null);
      setAckNote('');
      setMessage(pendingAck.interactions.length > 0 ? 'Đã lưu đơn thuốc (đã xác nhận tương tác thuốc).' : 'Đã lưu đơn thuốc.');
      setRows([emptyRow()]);
      if (selected) loadPatientData(selected.id);
      loadMyPrescriptions();
      setTab('history');
    } finally {
      setConfirming(false);
    }
  }

  const tabStyle = (on: boolean): React.CSSProperties => ({
    border: 'none', background: 'none', fontFamily: 'inherit', fontSize: 14, fontWeight: 600, padding: '12px 4px', cursor: 'pointer',
    borderBottom: on ? '3px solid var(--teal)' : '3px solid transparent', color: on ? 'var(--teal-deep)' : 'var(--ink-soft)',
  });

  return (
    <>
      <div>
        <div style={{ fontSize: 12.5, fontWeight: 600, letterSpacing: '0.08em', color: 'var(--teal)', textTransform: 'uppercase' }}>Khoa Xạ trị &amp; Xạ phẫu</div>
        <h1 style={{ margin: '4px 0 0', fontSize: 26, fontWeight: 700 }}>Thuốc</h1>
      </div>

      <section className='sec-card' style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ fontSize: 14, fontWeight: 700 }}>Tìm bệnh nhân</div>
        <input
          type='text'
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={loading ? 'Đang tải...' : 'Nhập tên hoặc mã BN, ví dụ: Nguyễn hoặc BN-0012'}
          style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--line)' }}
        />
        {query.trim() !== '' && (
          <div style={{ border: '1px solid var(--line)', borderRadius: 10, overflow: 'hidden' }}>
            {results.length === 0 && <div style={{ padding: 14, fontSize: 13, color: 'var(--ink-soft)' }}>Không tìm thấy bệnh nhân phù hợp.</div>}
            {results.map((p) => (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 14px', borderTop: '1px solid var(--line-soft)' }}>
                <div>
                  <div style={{ fontWeight: 600 }}>{p.user?.name}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-soft)' }}>
                    {p.patientCode} • {p.user?.dob ? 'Năm sinh ' + p.user.dob : 'Chưa có năm sinh'} • {p.user?.phone || 'Chưa có SĐT'}
                  </div>
                </div>
                <button type='button' className='addbtn' style={{ padding: '7px 16px', fontSize: 13 }} onClick={() => { setSelectedId(p.id); setQuery(''); }}>
                  Chọn
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {!selected && (
        <section className='sec-card'>
          <div className='sec-head' style={{ justifyContent: 'space-between' }}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Đơn thuốc đã kê gần đây</h2>
            <span style={{ fontSize: 12.5, color: 'var(--ink-soft)' }}>{filteredMyPrescriptions.length}/{myPrescriptions.length} đơn</span>
          </div>
          <div style={{ padding: '14px 22px 0' }}>
            <input
              type='text'
              value={rxQuery}
              onChange={(e) => setRxQuery(e.target.value)}
              placeholder='Tìm đơn thuốc theo tên hoặc mã bệnh nhân...'
              style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--line)' }}
            />
          </div>
          {loadingMine && <div style={{ padding: 22, color: 'var(--ink-soft)' }}>Đang tải...</div>}
          {!loadingMine && myPrescriptions.length === 0 && (
            <div style={{ padding: 22, color: 'var(--ink-soft)' }}>Bạn chưa kê đơn thuốc nào.</div>
          )}
          {!loadingMine && myPrescriptions.length > 0 && filteredMyPrescriptions.length === 0 && (
            <div style={{ padding: 22, color: 'var(--ink-soft)' }}>Không tìm thấy đơn thuốc phù hợp.</div>
          )}
          {!loadingMine && filteredMyPrescriptions.map((pr) => (
            <div key={pr.id} style={{ padding: '16px 22px', borderBottom: '1px solid var(--line-soft)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
                <button
                  type='button'
                  style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontWeight: 600, color: 'var(--teal-deep)', fontSize: 14 }}
                  onClick={() => setSelectedId(pr.visit?.patient?.id)}
                >
                  {pr.visit?.patient?.user?.name || 'Bệnh nhân'} ({pr.visit?.patient?.patientCode})
                </button>
                <span style={{ fontSize: 12.5, color: 'var(--ink-soft)' }}>Ngày kê: {fmtDate(pr.prescribedAt)}</span>
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ textAlign: 'left', color: 'var(--ink-soft)', fontSize: 12 }}>
                    <th style={{ padding: '6px 4px' }}>STT</th><th>Tên thuốc</th><th>Liều</th><th>Tần suất</th><th>Số lượng</th>
                  </tr>
                </thead>
                <tbody>
                  {pr.items?.map((it: any, idx: number) => (
                    <tr key={it.id} style={{ borderTop: '1px solid var(--line-soft)' }}>
                      <td style={{ padding: '6px 4px' }}>{idx + 1}</td>
                      <td style={{ fontWeight: 600 }}>{it.drugName}</td>
                      <td>{[it.dose, it.unit].filter(Boolean).join(' ') || '—'}</td>
                      <td>{it.frequency || '—'}</td>
                      <td>{it.quantity || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </section>
      )}

      {selected && (
        <>
          <section className='sec-card' style={{ padding: '18px 22px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 14 }}>
            <div><div style={{ fontSize: 12, color: 'var(--ink-soft)', fontWeight: 600 }}>Họ và tên</div><div style={{ fontWeight: 700, fontSize: 15 }}>{selected.user?.name}</div></div>
            <div><div style={{ fontSize: 12, color: 'var(--ink-soft)', fontWeight: 600 }}>Mã BN</div><div style={{ fontWeight: 600, color: 'var(--teal-deep)' }}>{selected.patientCode}</div></div>
            <div><div style={{ fontSize: 12, color: 'var(--ink-soft)', fontWeight: 600 }}>Năm sinh</div><div>{selected.user?.dob || 'Chưa cập nhật'}</div></div>
            <div><div style={{ fontSize: 12, color: 'var(--ink-soft)', fontWeight: 600 }}>Giới tính</div><div>{selected.gender || 'Chưa cập nhật'}</div></div>
            <div><div style={{ fontSize: 12, color: 'var(--ink-soft)', fontWeight: 600 }}>Số điện thoại</div><div>{selected.user?.phone || 'Chưa cập nhật'}</div></div>
          </section>

          <div style={{ display: 'flex', gap: 26, borderBottom: '1px solid var(--line)' }}>
            <button type='button' style={tabStyle(tab === 'history')} onClick={() => setTab('history')}>Lịch sử kê đơn ({prescriptions.length})</button>
            <button type='button' style={tabStyle(tab === 'new')} onClick={() => setTab('new')}>Kê đơn mới</button>
          </div>

          {message && <div style={{ color: 'var(--teal-deep)', fontSize: 13.5, fontWeight: 600 }}>{message}</div>}
          {error && <div style={{ color: 'var(--red)', fontSize: 13.5, fontWeight: 600 }}>{error}</div>}
          {warnings.length > 0 && (
            <div style={{ background: 'var(--red-tint)', border: '1px solid var(--red)', borderRadius: 10, padding: 14 }}>
              <div style={{ color: 'var(--red)', fontWeight: 700 }}>⚠ Phát hiện tương tác thuốc</div>
              {warnings.map((w: any, i: number) => (
                <div key={i} style={{ fontSize: 13, marginTop: 4 }}>
                  • <strong>{w.drugA?.name}</strong> với <strong>{w.drugB?.name}</strong>: {w.description} (Mức độ: {w.severity})
                </div>
              ))}
            </div>
          )}

          {tab === 'history' && (
            <section className='sec-card'>
              {prescriptions.length === 0 && <div style={{ padding: 22, color: 'var(--ink-soft)' }}>Bệnh nhân này chưa có đơn thuốc nào.</div>}
              {prescriptions.map((pr) => (
                <div key={pr.id} style={{ padding: '16px 22px', borderBottom: '1px solid var(--line-soft)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
                    <span style={{ fontWeight: 600 }}>Bác sĩ kê: {pr.prescribedByDoctor?.user?.name || 'Bác sĩ điều trị'}</span>
                    <span style={{ fontSize: 12.5, color: 'var(--ink-soft)' }}>Ngày kê: {fmtDate(pr.prescribedAt)}</span>
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead>
                      <tr style={{ textAlign: 'left', color: 'var(--ink-soft)', fontSize: 12 }}>
                        <th style={{ padding: '6px 4px' }}>STT</th><th>Tên thuốc</th><th>Liều</th><th>Tần suất</th><th>Số lượng</th><th>Giờ nhắc uống</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pr.items?.map((it: any, idx: number) => (
                        <tr key={it.id} style={{ borderTop: '1px solid var(--line-soft)' }}>
                          <td style={{ padding: '6px 4px' }}>{idx + 1}</td>
                          <td style={{ fontWeight: 600 }}>{it.drugName}</td>
                          <td>{[it.dose, it.unit].filter(Boolean).join(' ') || '—'}</td>
                          <td>{it.frequency || '—'}</td>
                          <td>{it.quantity || '—'}</td>
                          <td>{it.reminderTimes || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!pr.interactionAckAt && pr.interactionAckNote && (
                    <div style={{ marginTop: 8, fontSize: 12.5, color: 'var(--amber)', background: 'var(--amber-tint)', borderRadius: 8, padding: '8px 10px' }}>
                      ⚠ {pr.interactionAckNote}
                    </div>
                  )}
                  {pr.interactionAckAt && (
                    <div style={{ marginTop: 8, fontSize: 12.5, color: 'var(--red)', background: 'var(--red-tint)', borderRadius: 8, padding: '8px 10px' }}>
                      ⚠ Bác sĩ đã xác nhận kê đơn dù có tương tác thuốc ({fmtDate(pr.interactionAckAt)}){pr.interactionAckNote ? `: ${pr.interactionAckNote}` : '.'}
                    </div>
                  )}
                </div>
              ))}
            </section>
          )}

          {tab === 'new' && (
            <section className='sec-card'>
              <div className='sec-head'><h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Kê đơn thuốc mới</h2></div>
              <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                {rows.map((r, i) => (
                  <div key={i} style={{ display: 'grid', gridTemplateColumns: '1.5fr 0.6fr 0.6fr 0.9fr 1.6fr 0.7fr 1fr auto', gap: 8, alignItems: 'end' }}>
                    <DrugAutocomplete value={r.drugName} onChange={(v) => updateRow(i, 'drugName', v)} />
                    <Field label='Liều' value={r.dose} onChange={(v) => updateRow(i, 'dose', v)} placeholder='8' />
                    <Field label='Đơn vị' value={r.unit} onChange={(v) => updateRow(i, 'unit', v)} placeholder='mg' />
                    <Field label='Tần suất' value={r.frequency} onChange={(v) => updateRow(i, 'frequency', v)} placeholder='2 lần/ngày' />
                    <div>
                      <label className='field-label'>Thời gian dùng</label>
                      <DurationInput value={r.duration} onChange={(v) => updateRow(i, 'duration', v)} />
                    </div>
                    <Field label='Số lượng' value={r.quantity} onChange={(v) => updateRow(i, 'quantity', v)} placeholder='14' />
                    <Field label='Giờ nhắc uống' value={r.reminderTimes} onChange={(v) => updateRow(i, 'reminderTimes', v)} placeholder='08:00, 20:00' />
                    <button type='button' onClick={() => setRows(rows.length > 1 ? rows.filter((_, j) => j !== i) : rows)} style={{ border: 'none', background: 'none', color: 'var(--red)', cursor: 'pointer', fontSize: 16, paddingBottom: 10 }}>✕</button>
                  </div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <button type='button' className='ghostbtn' onClick={() => setRows([...rows, emptyRow()])}>+ Thêm thuốc</button>
                  <button type='button' className='addbtn' onClick={savePrescription} disabled={saving}>{saving ? 'Đang lưu...' : 'Lưu đơn thuốc'}</button>
                </div>
              </div>
            </section>
          )}
        </>
      )}

      {pendingAck && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <div className='sec-card' style={{ width: 520, maxWidth: '90vw', padding: 24 }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, marginTop: 0, color: 'var(--red)' }}>
              ⚠ {pendingAck.interactions.length > 0 ? 'Phát hiện tương tác thuốc' : 'Có thuốc chưa kiểm tra được tương tác'}
            </h2>
            <div style={{ fontSize: 13.5, color: 'var(--ink-soft)', marginBottom: 12 }}>
              Đơn thuốc <strong>chưa được lưu</strong>. Xác nhận bạn đã biết các cảnh báo dưới đây và vẫn muốn kê đơn.
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16, maxHeight: 220, overflowY: 'auto' }}>
              {pendingAck.interactions.map((w: any, i: number) => (
                <div key={i} style={{ border: '1px solid var(--red)', background: 'var(--red-tint)', borderRadius: 8, padding: 10, fontSize: 13 }}>
                  <strong>{w.drugA?.name}</strong> với <strong>{w.drugB?.name}</strong> — mức độ: <strong>{w.severity}</strong>
                  <div style={{ marginTop: 4 }}>{w.description}</div>
                </div>
              ))}
              <UncheckedDrugsNotice drugs={pendingAck.uncheckedDrugs} />
            </div>
            <label className='field-label'>Lý do vẫn kê đơn {pendingAck.interactions.length > 0 ? '(bắt buộc)' : '(tùy chọn)'}</label>
            <textarea
              rows={3}
              value={ackNote}
              onChange={(e) => setAckNote(e.target.value)}
              placeholder='VD: Đã cân nhắc lợi ích/nguy cơ, theo dõi sát chức năng gan...'
            />
            {error && <div style={{ color: 'var(--red)', fontSize: 13, marginTop: 8 }}>{error}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
              <button type='button' className='ghostbtn' onClick={() => { setPendingAck(null); setAckNote(''); }}>Hủy, không kê</button>
              <button type='button' className='addbtn' style={{ background: 'var(--red)', borderColor: 'var(--red)' }} onClick={confirmAck} disabled={confirming || (pendingAck.interactions.length > 0 && !ackNote.trim())}>
                {confirming ? 'Đang lưu...' : 'Xác nhận, vẫn kê đơn'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
