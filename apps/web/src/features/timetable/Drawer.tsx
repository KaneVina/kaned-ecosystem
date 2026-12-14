import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { BookOpen, CalendarDays, Clock, ExternalLink, FileCheck2, GraduationCap, Hash, Layers, MapPin, MessageSquareText, User, Users, X } from 'lucide-react';
import { WEEKDAY_LONG, WEEKDAY_SHORT, daysBetween, examFormLabel, examTypeLabel, fmtCountdown, fmtDate, fmtRange, isRetakeType, roomLongLabel, slotFor, timeState, weekdayIndex, type TimetableSettings } from '@kaned/shared';
import { cn } from '@/lib/cn';
import { useScrollLock } from '@/lib/scrollLock';
import { ItemCard, RoomBadge, StateChip } from './ItemCard';
import { MyExamRoom } from './ExamRoom';
import type { CalItem } from './model';

type Now = { date: string; min: number };

const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A side panel on wide screens and a bottom sheet on phones, with focus kept inside and Escape to close. */
export function Drawer({ open, onClose, label, children, footer, wide }: { open: boolean; onClose: () => void; label: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  useScrollLock(open);
  useEffect(() => {
    if (open) {
      returnTo.current = document.activeElement as HTMLElement;
      setMounted(true);
      const raf = requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          setShown(true);
          panel.current?.focus({ preventScroll: true });
        }),
      );
      return () => cancelAnimationFrame(raf);
    }
    setShown(false);
    const t = window.setTimeout(() => setMounted(false), reduceMotion() ? 0 : 220);
    returnTo.current?.focus?.({ preventScroll: true });
    return () => window.clearTimeout(t);
  }, [open]);
  // Escape closes the drawer wherever focus is (a dialog opened over it closes first).
  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('.modal-wrap')) return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [open, onClose]);
  const onKey = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') return;
      if (e.key !== 'Tab' || !panel.current) return;
      const items = panel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])');
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    },
    [onClose],
  );
  if (!mounted) return null;
  return createPortal(
    <div className={cn('tt-drawer-wrap', shown && 'is-shown')} onKeyDown={onKey}>
      <div className="tt-drawer-backdrop" onClick={onClose} aria-hidden />
      <div className={cn('tt-drawer', wide && 'is-wide')} role="dialog" aria-modal="true" aria-label={label} ref={panel} tabIndex={-1}>
        <button type="button" className="btn btn-ghost btn-icon tt-drawer-x" onClick={onClose} aria-label="Đóng">
          <X className="ic" />
        </button>
        <div className="tt-drawer-body">{children}</div>
        {footer && <div className="tt-drawer-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

function Row({ icon: Icon, label, children }: { icon: typeof Clock; label: string; children: ReactNode }) {
  return (
    <div className="tt-row">
      <dt>
        <Icon className="ic ic-sm" aria-hidden />
        {label}
      </dt>
      <dd>{children}</dd>
    </div>
  );
}

const longDate = (d: string) => `${WEEKDAY_LONG[weekdayIndex(d)]}, ${fmtDate(d)}`;

/** Everything about one class session or exam, and what to do with it. */
export function ItemDetail({ it, now, settings }: { it: CalItem; now: Now; settings: TimetableSettings }) {
  const t = timeState(it.date, it.start, it.end, now);
  const slot = it.kind === 'class' ? slotFor(it.start, it.end, settings.slots) : null;
  const s = it.session;
  const e = it.exam;
  return (
    <article className={cn('tt-detail', `is-${it.kind}`)} style={{ '--h': it.hue } as CSSProperties}>
      <header className="tt-detail-head">
        <span className="tt-detail-tile" aria-hidden>
          <small>{WEEKDAY_SHORT[weekdayIndex(it.date)]}</small>
          <b>{Number(it.date.slice(8))}</b>
          <small>Th{Number(it.date.slice(5, 7))}</small>
        </span>
        <div className="tt-detail-title">
        <span className="tt-detail-kind">
          {it.kind === 'exam' ? <FileCheck2 className="ic ic-sm" aria-hidden /> : <BookOpen className="ic ic-sm" aria-hidden />}
          {it.kind === 'exam' ? 'Lịch thi' : 'Buổi học'}
        </span>
        <h2>
          {it.code}
          {it.classCode && <span> · {it.classCode}</span>}
        </h2>
        <p>{it.title}</p>
        <StateChip it={it} now={now} />
        </div>
      </header>
      <dl className="tt-rows">
        <Row icon={CalendarDays} label="Ngày">
          {longDate(it.date)}
        </Row>
        <Row icon={Clock} label="Giờ">
          {fmtRange(it.start, it.end)}
          {slot ? <span className="tt-muted"> · Slot {slot}</span> : it.kind === 'class' ? <span className="tt-muted"> · ngoài giờ slot</span> : null}
        </Row>
        <Row icon={MapPin} label={it.kind === 'exam' ? 'Phòng thi' : 'Phòng'}>
          {it.exam ? (
            <>
              <MyExamRoom it={it} />
              {it.room && <span className="tt-muted tt-room-long">{roomLongLabel(it.room)}</span>}
              {!it.exam.myRoom && <span className="tt-hint">Phòng thi chia theo danh sách: xem phòng của bạn rồi nhập vào đây.</span>}
            </>
          ) : it.room ? (
            <>
              <RoomBadge it={it} /> <span className="tt-muted">{roomLongLabel(it.room)}</span>
            </>
          ) : (
            <>
              <span className="tt-muted">Chưa có phòng.</span>
              {e && isRetakeType(e.examType) && <span className="tt-hint">Lần thi sau chỉ có phòng khi bạn phải thi lại.</span>}
            </>
          )}
        </Row>
        {s && (
          <Row icon={User} label="Giảng viên">
            {!s.lecturer ? (
              <span className="tt-muted">Chưa rõ</span>
            ) : s.lecturer.id ? (
              <Link to={`/app/school-info/lecturers/${s.lecturer.id}`} className="tt-link">
                {s.lecturer.name ?? s.lecturer.code}
                <span className="tt-muted"> ({s.lecturer.code})</span>
              </Link>
            ) : (
              <span>{s.lecturer.code}</span>
            )}
          </Row>
        )}
        {e && (
          <>
            <Row icon={GraduationCap} label="Hình thức">
              <span title={e.form}>{examFormLabel(e.form) || '—'}</span>
              {e.form && examFormLabel(e.form) !== e.form && <span className="tt-muted"> ({e.form})</span>}
            </Row>
            <Row icon={Layers} label="Loại thi">
              {e.examType ? (
                <>
                  {examTypeLabel(e.examType)}
                  {examTypeLabel(e.examType) !== e.examType && <span className="tt-muted"> ({e.examType})</span>}
                </>
              ) : (
                '—'
              )}
            </Row>
            <Row icon={CalendarDays} label="Công bố điểm">
              {e.gradeDate ? (
                <>
                  {longDate(e.gradeDate)}
                  <span className="tt-muted"> · {gradeCountdown(e.gradeDate, now.date)}</span>
                </>
              ) : (
                <span className="tt-muted">Chưa có ngày</span>
              )}
            </Row>
            {e.attendanceNote && (
              <Row icon={MessageSquareText} label="Ghi chú điểm danh">
                {e.attendanceNote}
              </Row>
            )}
          </>
        )}
        <Row icon={Users} label="Lớp">
          {it.classCode ?? '—'}
        </Row>
        <Row icon={Hash} label="Học kỳ">
          {s?.termCode ?? e?.termCode ?? '—'}
        </Row>
        {(s?.note || e?.note) && (
          <Row icon={MessageSquareText} label="Ghi chú">
            {s?.note ?? e?.note}
          </Row>
        )}
      </dl>
      {t.state === 'soon' && <p className="tt-hint">Bắt đầu {fmtCountdown(t.startsInMin)}.</p>}
    </article>
  );
}

function gradeCountdown(date: string, today: string) {
  const d = daysBetween(today, date);
  if (d < 0) return 'đã công bố';
  if (d === 0) return 'hôm nay';
  return `còn ${d} ngày`;
}

/** The main action of a class session: open its learning link, emphasised when it is today or tomorrow. */
export function JoinButton({ it, now }: { it: CalItem; now: Now }) {
  const link = it.session?.link;
  const t = timeState(it.date, it.start, it.end, now);
  const hot = t.live || t.state === 'today' || t.state === 'soon';
  if (it.kind !== 'class') return null;
  if (!link)
    return (
      <p className="tt-hint" role="note">
        Chưa có link vào học cho buổi này.
      </p>
    );
  return (
    <a className={cn('btn', hot ? 'btn-primary' : 'btn-secondary', 'tt-join')} href={link} target="_blank" rel="noopener noreferrer">
      <ExternalLink className="ic ic-sm" aria-hidden />
      Vào học
      <span className="sr-only"> (mở trong tab mới)</span>
    </a>
  );
}

/** Everything on one day, from the month view's "+N" or a day header. */
export function DayList({ date, items, now, onOpen }: { date: string; items: CalItem[]; now: Now; onOpen: (it: CalItem) => void }) {
  return (
    <section className="tt-daylist" aria-label={longDate(date)}>
      <h2>
        {longDate(date)}
        {date === now.date && <span className="tt-today-pill">Hôm nay</span>}
      </h2>
      {items.length ? (
        <div className="tt-agenda">
          {items.map((it) => (
            <ItemCard key={`${it.kind}-${it.id}`} it={it} now={now} onOpen={onOpen} />
          ))}
        </div>
      ) : (
        <p className="tt-muted">Không có lịch trong ngày này.</p>
      )}
    </section>
  );
}
