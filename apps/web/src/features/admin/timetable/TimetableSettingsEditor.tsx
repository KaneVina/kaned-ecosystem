import { useEffect, useState } from 'react';
import { ClipboardPaste, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { DEFAULT_TIMETABLE_SETTINGS, WEEKDAY_SHORT, daysBetween, fmtDate, parseHolidaysPaste, parseRoom, weekdayIndex, roomLongLabel, timetableSettingsSchema, type TimetableSettings } from '@kaned/shared';
import { toApiError } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { useSaveTimetableSettings, useTimetableSettings } from './api';

/**
 * A school's slot table (class sessions are placed in rows by it) and its building letters (A506 is
 * "Toà Alpha · Tầng 5 · Phòng 06"; ON13 is online). Admins only; moderators can look.
 */
export function TimetableSettingsEditor({ universityId }: { universityId: string }) {
  const { data, isLoading } = useTimetableSettings(universityId);
  const save = useSaveTimetableSettings(universityId);
  const toast = useToast();
  const { user } = useAuth();
  const canEdit = user?.role === 'ADMIN';
  const [d, setD] = useState<TimetableSettings>(DEFAULT_TIMETABLE_SETTINGS);
  const [errors, setErrors] = useState<string[]>([]);
  const [sample, setSample] = useState('A506');
  useEffect(() => {
    if (data) setD({ ...data, holidays: data.holidays ?? [] });
  }, [data]);
  if (isLoading)
    return (
      <div style={{ padding: 18 }}>
        <div className="skel" style={{ height: 160 }} />
      </div>
    );
  const submit = () => {
    const r = timetableSettingsSchema.safeParse({ ...d, onlinePrefixes: d.onlinePrefixes.filter(Boolean) });
    if (!r.success) return setErrors([...new Set(r.error.issues.map((i) => i.message))]);
    setErrors([]);
    save.mutate(r.data, { onSuccess: () => toast.success('Đã lưu. Mọi lớp của trường thấy ngay.'), onError: (e) => toast.error('Chưa lưu được', toApiError(e).message) });
  };
  const room = parseRoom(sample, d);
  return (
    <div className="tts">
      <section>
        <h3>Bảng slot</h3>
        <p className="se-hint">Chỉ dùng cho lịch học: buổi có giờ đúng slot được xếp vào hàng slot đó, giờ khác thành một hàng riêng. Lịch thi giữ nguyên giờ thi.</p>
        <table className="tts-table">
          <thead>
            <tr>
              <th scope="col">Slot</th>
              <th scope="col">Bắt đầu</th>
              <th scope="col">Kết thúc</th>
              <th scope="col">
                <span className="sr-only">Xoá</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {d.slots.map((s, i) => (
              <tr key={i}>
                <td>
                  <input className="input input-sm tts-letter" inputMode="numeric" maxLength={2} value={String(s.no || '')} disabled={!canEdit} aria-label={`Số slot dòng ${i + 1}`} onChange={(e) => setD({ ...d, slots: d.slots.map((x, j) => (j === i ? { ...x, no: Number(e.target.value.replace(/\D/g, '')) || 0 } : x)) })} />
                </td>
                <td>
                  <input className="input input-sm" type="time" value={s.start} disabled={!canEdit} aria-label={`Slot ${s.no} bắt đầu`} onChange={(e) => setD({ ...d, slots: d.slots.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)) })} />
                </td>
                <td>
                  <input className="input input-sm" type="time" value={s.end} disabled={!canEdit} aria-label={`Slot ${s.no} kết thúc`} onChange={(e) => setD({ ...d, slots: d.slots.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)) })} />
                </td>
                <td>
                  {canEdit && (
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Xoá slot ${s.no}`} onClick={() => setD({ ...d, slots: d.slots.filter((_, j) => j !== i) })}>
                      <Trash2 className="ic" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {canEdit && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setD({ ...d, slots: [...d.slots, { no: Math.max(0, ...d.slots.map((s) => s.no)) + 1, start: '20:30', end: '22:45' }] })}>
            <Plus className="ic" />
            Thêm slot
          </button>
        )}
      </section>

      <section>
        <h3>Toà nhà</h3>
        <p className="se-hint">Chữ cái đầu mã phòng là toà; số đầu là tầng, hai số cuối là phòng. Chữ chưa có trong bảng thì hiện nguyên mã phòng.</p>
        <table className="tts-table">
          <thead>
            <tr>
              <th scope="col">Ký hiệu</th>
              <th scope="col">Tên toà</th>
              <th scope="col">
                <span className="sr-only">Xoá</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {d.buildings.map((b, i) => (
              <tr key={i}>
                <td>
                  <input className="input input-sm tts-letter" maxLength={3} value={b.prefix} disabled={!canEdit} aria-label={`Ký hiệu toà dòng ${i + 1}`} onChange={(e) => setD({ ...d, buildings: d.buildings.map((x, j) => (j === i ? { ...x, prefix: e.target.value.toUpperCase().replace(/[^A-Z]/g, '') } : x)) })} />
                </td>
                <td>
                  <input className="input input-sm" value={b.name} disabled={!canEdit} aria-label={`Tên toà ${b.prefix}`} onChange={(e) => setD({ ...d, buildings: d.buildings.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
                </td>
                <td>
                  {canEdit && (
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Xoá toà ${b.prefix}`} onClick={() => setD({ ...d, buildings: d.buildings.filter((_, j) => j !== i) })}>
                      <Trash2 className="ic" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {canEdit && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setD({ ...d, buildings: [...d.buildings, { prefix: '', name: '' }] })}>
            <Plus className="ic" />
            Thêm toà
          </button>
        )}
        <label className="tts-online">
          <span className="label">Mã phòng học online bắt đầu bằng</span>
          <input className="input input-sm" value={d.onlinePrefixes.join(', ')} disabled={!canEdit} onChange={(e) => setD({ ...d, onlinePrefixes: e.target.value.toUpperCase().split(/[,\s]+/).filter(Boolean) })} />
        </label>
        <label className="tts-try">
          <span className="label">Thử một mã phòng</span>
          <span className="tts-try-row">
            <input className="input input-sm" value={sample} onChange={(e) => setSample(e.target.value)} />
            <output aria-live="polite">{room ? roomLongLabel(room) : 'Chưa có phòng'}</output>
          </span>
        </label>
      </section>

      <HolidaysSection d={d} setD={setD} canEdit={canEdit} />

      {errors.length > 0 && (
        <ul className="tts-errors" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      {canEdit ? (
        <div className="tts-foot">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setD({ ...DEFAULT_TIMETABLE_SETTINGS, holidays: d.holidays })}>
            <RotateCcw className="ic" />
            Về mặc định
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={submit} disabled={save.isPending}>
            Lưu
          </button>
        </div>
      ) : (
        <p className="se-hint">Chỉ quản trị viên sửa được bảng này.</p>
      )}
    </div>
  );
}

/** School-wide days off: pasted from the school's notice or typed in; every class's calendar marks them. */
function HolidaysSection({ d, setD, canEdit }: { d: TimetableSettings; setD: (v: TimetableSettings) => void; canEdit: boolean }) {
  const [notice, setNotice] = useState('');
  const [pasting, setPasting] = useState(false);
  const r = parseHolidaysPaste(notice);
  const put = (i: number, patch: Partial<TimetableSettings['holidays'][number]>) => setD({ ...d, holidays: d.holidays.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  return (
    <section className="tts-holidays">
      <h3>Ngày nghỉ lễ của trường</h3>
      <p className="se-hint">Áp dụng cho mọi lớp: lịch của sinh viên đánh dấu những ngày này là ngày nghỉ.</p>
      {canEdit && (
        <div className="ase-actions">
          <button type="button" className="btn btn-secondary btn-sm" aria-expanded={pasting} onClick={() => setPasting((p) => !p)}>
            <ClipboardPaste className="ic ic-sm" />
            Dán thông báo nghỉ lễ
          </button>
        </div>
      )}
      {pasting && (
        <div className="tts-paste">
          <textarea
            className="textarea"
            rows={6}
            autoFocus
            value={notice}
            onChange={(e) => setNotice(e.target.value)}
            placeholder={'- Tết Âm lịch: Từ thứ Hai ngày 01/02/2027 đến hết thứ Bảy ngày 13/02/2027.\n- Ngày Quốc khánh (thứ Năm ngày 02/9/2027): Từ thứ Năm ngày 02/9/2027 đến hết thứ Bảy ngày 04/9/2027.'}
            aria-label="Thông báo nghỉ lễ"
          />
          <p className="se-hint">
            {notice.trim()
              ? `Đọc được ${r.holidays.length} kỳ nghỉ${r.skipped.length ? ` · bỏ qua: ${r.skipped.join(', ')} (chưa có ngày cụ thể)` : ''}. Dòng tiếng Anh tự bỏ qua.`
              : 'Dán nguyên thông báo của trường, mỗi kỳ nghỉ một dòng bắt đầu bằng “-”.'}
          </p>
          <div className="tts-foot">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => (setNotice(''), setPasting(false))}>
              Huỷ
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!r.holidays.length}
              onClick={() => {
                const key = (h: { from: string; to: string }) => `${h.from}|${h.to}`;
                const known = new Set(d.holidays.map(key));
                setD({ ...d, holidays: [...d.holidays, ...r.holidays.filter((h) => !known.has(key(h)))].sort((a, b) => a.from.localeCompare(b.from)) });
                setNotice('');
                setPasting(false);
              }}
            >
              Thêm {r.holidays.length} kỳ nghỉ vào bảng
            </button>
          </div>
        </div>
      )}
      {d.holidays.length > 0 ? (
        <table className="tts-table tts-hol">
          <thead>
            <tr>
              <th scope="col">Tên</th>
              <th scope="col">Từ ngày</th>
              <th scope="col">Đến hết ngày</th>
              <th scope="col">Số ngày</th>
              {canEdit && (
                <th scope="col">
                  <span className="sr-only">Xoá</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {d.holidays.map((h, i) => (
              <tr key={i}>
                <td>
                  <input className="input input-sm" value={h.name} disabled={!canEdit} aria-label={`Tên ngày nghỉ dòng ${i + 1}`} onChange={(e) => put(i, { name: e.target.value })} />
                </td>
                <td>
                  <input className="input input-sm" type="date" value={h.from} disabled={!canEdit} aria-label={`Từ ngày dòng ${i + 1}`} onChange={(e) => put(i, { from: e.target.value })} />
                  {h.from && <small className="tta-sub">{WEEKDAY_SHORT[weekdayIndex(h.from)]}</small>}
                </td>
                <td>
                  <input className="input input-sm" type="date" value={h.to} disabled={!canEdit} aria-label={`Đến ngày dòng ${i + 1}`} onChange={(e) => put(i, { to: e.target.value })} />
                  {h.to && <small className="tta-sub">{WEEKDAY_SHORT[weekdayIndex(h.to)]}</small>}
                </td>
                <td className="tts-days">{h.from && h.to && h.to >= h.from ? `${daysBetween(h.from, h.to) + 1} ngày` : '—'}</td>
                {canEdit && (
                  <td>
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Xoá ${h.name || 'ngày nghỉ'} ${h.from ? fmtDate(h.from) : ''}`} onClick={() => setD({ ...d, holidays: d.holidays.filter((_, j) => j !== i) })}>
                      <Trash2 className="ic" />
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="se-hint">Chưa có ngày nghỉ nào.</p>
      )}
      {canEdit && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setD({ ...d, holidays: [...d.holidays, { name: '', from: '', to: '' }] })}>
          <Plus className="ic" />
          Thêm ngày nghỉ
        </button>
      )}
    </section>
  );
}
