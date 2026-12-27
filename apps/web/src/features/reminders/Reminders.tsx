import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellRing, Send, Smartphone, TriangleAlert, X } from 'lucide-react';
import { REMINDER_LEADS, WEEKDAY_LONG, addDays, fmtClock, fmtDayMonth, vnNow, weekdayIndex, type PushStateDto, type ReminderKind, type ReminderPrefs } from '@kaned/shared';
import { Button } from '@/components/ui/Button';
import { ErrorState, Skeleton } from '@/components/ui/Feedback';
import { Checkbox, Select } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { Panel, PanelHead } from '@/components/ui/Panel';
import { Toggle } from '@/components/ui/Toggle';
import { http, toApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { isAndroid, isIos } from '@/lib/pwa';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { REMINDERS_KEY, enablePush, forgetPush, isBlocked, pushSupport, useThisDevice } from './push';
import './reminders.css';

const KINDS: [ReminderKind, string][] = [
  ['class', 'Lịch học'],
  ['exam', 'Lịch thi'],
  ['task', 'Nhiệm vụ'],
];

/** "hôm nay", "ngày mai", "Thứ 3 29/12" */
function dayName(date: string, today: string): string {
  if (date === today) return 'hôm nay';
  if (date === addDays(today, 1)) return 'ngày mai';
  return `${WEEKDAY_LONG[weekdayIndex(date)]} ${fmtDayMonth(date)}`;
}

/** A notification as a phone shows it: the first event in bold, the others below, times down the left. */
export function NotificationPreview({ title, body, time }: { title: string; body: string; time: string }) {
  return (
    <div className="rem-note" role="img" aria-label={`Thông báo: ${title}. ${body.replace(/\n/g, '. ')}`}>
      <img src="/icons/icon-192.png" alt="" width={38} height={38} />
      <div>
        <p className="rem-note-app">
          <span>Kaned</span>
          <time>{time}</time>
        </p>
        <b>{title}</b>
        {body && <p className="rem-note-body">{body}</p>}
      </div>
    </div>
  );
}

/** Why reminders cannot be turned on here, and the way out. */
function Obstacle({ children, guide }: { children: ReactNode; guide?: boolean }) {
  return (
    <div className="rem-stop" role="note">
      <TriangleAlert className="ic" aria-hidden />
      <div>
        {children}
        {guide && (
          <Link className="link-inline" to="/install">
            Xem cách cài từng bước
          </Link>
        )}
      </div>
    </div>
  );
}

/** The time field saves itself once the person stops changing it. */
function TimeField({ value, onSave, disabled }: { value: number; onSave: (min: number) => void; disabled?: boolean }) {
  const [text, setText] = useState(fmtClock(value));
  const timer = useRef<number>();
  useEffect(() => setText(fmtClock(value)), [value]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <input
      type="time"
      className="input input-sm rem-time"
      aria-label="Giờ báo mỗi ngày"
      value={text}
      disabled={disabled}
      onChange={(e) => {
        const v = e.target.value;
        setText(v);
        window.clearTimeout(timer.current);
        const m = /^(\d{2}):(\d{2})/.exec(v);
        if (m) timer.current = window.setTimeout(() => onSave(Number(m[1]) * 60 + Number(m[2])), 700);
      }}
      onBlur={() => !text && setText(fmtClock(value))}
    />
  );
}

/** Kaned's clock: the server's, whatever this device's own clock or time zone says. */
function useKanedClock(serverNow: string | undefined, readAt: number) {
  const [, again] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => again((n) => n + 1), 10_000);
    return () => window.clearInterval(id);
  }, []);
  return vnNow(serverNow ? Date.parse(serverNow) + (Date.now() - readAt) : undefined);
}

/** Everything about the daily reminder: on or off here, when, about what, and what the next one will say. */
export function ReminderSettings() {
  const { user } = useAuth();
  const toast = useToast();
  const cache = useQueryClient();
  const q = useQuery({ queryKey: REMINDERS_KEY, queryFn: async () => (await http.get<PushStateDto>('/reminders')).data, staleTime: 15_000 });
  const thisId = useThisDevice(user?.id);
  const support = pushSupport();
  const clock = useKanedClock(q.data?.now, q.dataUpdatedAt);
  const refresh = () => cache.invalidateQueries({ queryKey: REMINDERS_KEY });

  const turn = useMutation({
    mutationFn: async (on: boolean) => {
      if (on) await enablePush(user!.id, q.data!.publicKey);
      else await forgetPush();
      await refresh();
    },
    onSuccess: (_, on) => (on ? toast.success('Đã bật nhắc lịch', 'Bấm Gửi thử để xem thông báo trông thế nào.') : toast.info('Đã tắt nhắc lịch trên máy này')),
    onError: (e) => toast.error('Chưa bật được nhắc lịch', toApiError(e).message),
  });
  const save = useMutation({
    mutationFn: async (prefs: ReminderPrefs) => (await http.put<PushStateDto>('/reminders/prefs', prefs)).data,
    onMutate: async (prefs) => {
      await cache.cancelQueries({ queryKey: REMINDERS_KEY });
      const before = cache.getQueryData<PushStateDto>(REMINDERS_KEY);
      if (before) cache.setQueryData<PushStateDto>(REMINDERS_KEY, { ...before, prefs });
      return before;
    },
    onSuccess: (data) => cache.setQueryData(REMINDERS_KEY, data),
    onError: (e, _, before) => {
      cache.setQueryData(REMINDERS_KEY, before);
      toast.error('Chưa lưu được', toApiError(e).message);
    },
  });
  const test = useMutation({
    mutationFn: async (id: string) => (await http.post<{ sent: boolean }>(`/reminders/devices/${id}/test`)).data,
    onSuccess: ({ sent }) => (sent ? toast.success('Đã gửi thử', 'Thông báo sẽ hiện sau vài giây.') : toast.error('Chưa gửi được', 'Tắt rồi bật lại nhắc lịch trên máy này nhé.')),
    onError: (e) => toast.error('Chưa gửi được', toApiError(e).message),
  });
  const drop = useMutation({
    mutationFn: async (id: string) => {
      if (id === thisId) await forgetPush();
      else await http.delete(`/reminders/devices/${id}`);
      await refresh();
    },
    onError: (e) => toast.error('Chưa gỡ được máy này', toApiError(e).message),
  });

  if (q.isError) return <ErrorState title="Chưa tải được phần nhắc lịch" description={toApiError(q.error).message} onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton style={{ height: 320, borderRadius: 14, margin: 22 }} />;
  const { prefs, devices, next } = q.data;
  const on = devices.some((d) => d.id === thisId);
  const set = (patch: Partial<ReminderPrefs>) => save.mutate({ ...prefs, ...patch });
  const at = next ? vnNow(Date.parse(next.at)) : null;
  const eg = (start: number) => `Ví dụ học lúc ${fmtClock(start)} thì báo lúc ${fmtClock(start - prefs.lead)}.`;

  return (
    <div className="rem">
      <div className={cn('rem-switch', on && 'is-on')}>
        <span className="rem-bell" aria-hidden>
          {on ? <BellRing className="ic" /> : <Bell className="ic" />}
        </span>
        <div>
          <b>{on ? 'Máy này đang nhận nhắc lịch' : 'Nhắc lịch trên máy này'}</b>
          <p>Mỗi ngày một thông báo, gom hết lịch của ngày đó.</p>
        </div>
        <Toggle on={on} label="Nhắc lịch trên máy này" disabled={support !== 'ok' || turn.isPending} onChange={(v) => turn.mutate(v)} />
      </div>

      {support === 'install' && (
        <Obstacle guide>
          <p>iPhone và iPad chỉ nhận được thông báo khi Kaned nằm trên Màn hình chính. Cài xong, mở Kaned từ biểu tượng đó rồi bật ở đây.</p>
        </Obstacle>
      )}
      {support === 'update' && (
        <Obstacle guide>
          <p>Cần iOS 16.4 trở lên mới nhận được thông báo. Hãy cập nhật iOS trước.</p>
        </Obstacle>
      )}
      {support === 'none' && (
        <Obstacle guide>
          <p>Trình duyệt này không nhận được thông báo. Hãy mở Kaned bằng Chrome, Edge, Firefox hoặc Safari, không ở chế độ ẩn danh.</p>
        </Obstacle>
      )}
      {support === 'ok' && isBlocked() && (
        <Obstacle>
          <p>
            Thông báo của Kaned đang bị chặn. Mở lại ở{' '}
            {isIos() ? 'Cài đặt → Thông báo → Kaned' : isAndroid() ? 'Cài đặt → Ứng dụng → Kaned (hoặc Chrome) → Thông báo' : 'biểu tượng bên trái thanh địa chỉ → Thông báo → Cho phép'}, rồi quay lại đây.
          </p>
        </Obstacle>
      )}

      <fieldset className="rem-set">
        <legend>Báo lúc nào</legend>
        <div className={cn('rem-opt', prefs.mode === 'lead' && 'is-on')}>
          <Checkbox type="radio" name="rem-mode" label="Trước việc đầu tiên trong ngày" checked={prefs.mode === 'lead'} onChange={() => set({ mode: 'lead' })} />
          <Select sizeVariant="sm" aria-label="Báo trước bao lâu" value={String(prefs.lead)} onChange={(e) => set({ mode: 'lead', lead: Number(e.target.value) })}>
            {REMINDER_LEADS.map((m) => (
              <option key={m} value={m}>
                {m} phút
              </option>
            ))}
          </Select>
          <p>{eg(7 * 60)}</p>
        </div>
        <div className={cn('rem-opt', prefs.mode === 'time' && 'is-on')}>
          <Checkbox type="radio" name="rem-mode" label="Cùng một giờ mỗi ngày" checked={prefs.mode === 'time'} onChange={() => set({ mode: 'time' })} />
          <TimeField value={prefs.time} onSave={(time) => set({ mode: 'time', time })} />
          <p>Ngày nào có việc sớm hơn giờ này thì báo trước việc đó 20 phút.</p>
        </div>
        <p className="rem-clock">
          Tính theo giờ Kaned (giờ Việt Nam), bây giờ là <b>{fmtClock(clock.min)}</b>.
        </p>
      </fieldset>

      <fieldset className="rem-set">
        <legend>Báo về</legend>
        <div className="rem-kinds">
          {KINDS.map(([k, label]) => {
            const has = prefs.kinds.includes(k);
            const last = has && prefs.kinds.length === 1;
            return <Checkbox key={k} label={label} checked={has} disabled={last} title={last ? 'Cần giữ ít nhất một loại' : undefined} onChange={() => set({ kinds: has ? prefs.kinds.filter((x) => x !== k) : [...prefs.kinds, k] })} />;
          })}
        </div>
      </fieldset>

      <div className="rem-next">
        {next && at ? (
          <>
            <p>
              {on ? 'Thông báo tới:' : 'Nếu bật, thông báo tới là'} <b>{fmtClock(at.min)}</b> {dayName(at.date, clock.date)}
            </p>
            <NotificationPreview title={next.title} body={next.body} time={fmtClock(at.min)} />
          </>
        ) : (
          <p>Ba tuần tới chưa có lịch nào để báo. Khi có lịch, Kaned tự báo.</p>
        )}
        {on && (
          <Button variant="secondary" size="sm" icon={<Send className="ic ic-sm" />} loading={test.isPending} onClick={() => test.mutate(thisId!)}>
            Gửi thử tới máy này
          </Button>
        )}
      </div>

      {devices.some((d) => d.id !== thisId) && (
        <div className="rem-devices">
          <h3>Máy đang nhận nhắc lịch</h3>
          <ul>
            {devices.map((d) => (
              <li key={d.id}>
                <Smartphone className="ic ic-sm" aria-hidden />
                <span>
                  {d.label}
                  {d.id === thisId && <em>máy này</em>}
                </span>
                <button type="button" className="icon-btn" aria-label={`Gỡ ${d.label}`} title="Gỡ" disabled={drop.isPending} onClick={() => drop.mutate(d.id)}>
                  <X className="ic ic-sm" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** In the account settings. */
export function ReminderPanel() {
  return (
    <Panel>
      <PanelHead icon={<BellRing className="ic" />} title="Nhắc lịch mỗi ngày" description="Lịch học, lịch thi và nhiệm vụ trong ngày, báo thẳng ra màn hình khoá." />
      <ReminderSettings />
    </Panel>
  );
}

/** On the timetable page. */
export function ReminderButton({ open, onOpen, onClose }: { open: boolean; onOpen: () => void; onClose: () => void }) {
  const { user } = useAuth();
  const on = Boolean(useThisDevice(user?.id));
  return (
    <>
      <button type="button" className={cn('btn btn-secondary btn-sm rem-btn', on && 'is-on')} onClick={onOpen}>
        {on ? <BellRing className="ic ic-sm" /> : <Bell className="ic ic-sm" />}
        {on ? 'Đang nhắc lịch' : 'Nhắc lịch'}
      </button>
      <Modal open={open} onClose={onClose} title="Nhắc lịch mỗi ngày" className="rem-modal">
        <ReminderSettings />
      </Modal>
    </>
  );
}
