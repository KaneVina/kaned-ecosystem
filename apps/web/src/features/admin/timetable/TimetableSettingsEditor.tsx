import { useEffect, useState } from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { DEFAULT_TIMETABLE_SETTINGS, parseRoom, roomLongLabel, timetableSettingsSchema, type TimetableSettings } from '@kaned/shared';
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
    if (data) setD(data);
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
    save.mutate(r.data, { onSuccess: () => toast.success('Đã lưu bảng slot và toà nhà'), onError: (e) => toast.error('Chưa lưu được', toApiError(e).message) });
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

      {errors.length > 0 && (
        <ul className="tts-errors" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      {canEdit ? (
        <div className="tts-foot">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setD(DEFAULT_TIMETABLE_SETTINGS)}>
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
