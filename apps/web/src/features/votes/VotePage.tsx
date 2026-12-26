import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useEntityTitle } from '@/lib/pageTitle';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  CalendarCheck,
  CalendarClock,
  CalendarPlus,
  Check,
  CircleAlert,
  ClipboardCopy,
  Clock3,
  Copy,
  Download,
  KeyRound,
  ListChecks,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  Search,
  Send,
  Star,
  Trash2,
  UserRound,
  Users,
  Vote as VoteIcon,
} from 'lucide-react';
import {
  NOT_LISTED,
  OTHER,
  VOTE_CHIP_LABELS,
  VOTE_QUESTION_LABELS,
  VOTE_TEXT_LONG_MAX,
  VOTE_TEXT_SHORT_MAX,
  answerText,
  checkAnswers,
  dayLabel,
  fmtDur,
  fmtMin,
  gridRows,
  timeLeft,
  voteChip,
  type MeetSlots,
  type QuestionResult,
  type VoteAnswer,
  type VoteAnswers,
  type VoteQuestion,
  type VoteStateDto,
} from '@kaned/shared';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { Wordmark } from '@/components/ui/Wordmark';
import { Skeleton } from '@/components/ui/Feedback';
import { toApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { fmtDateTime, fmtRelative } from '@/lib/format';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { ShareLink } from '@/features/meet/Share';
import { calendarLinks, colsOf, has, setCells, toMap, toSlots, whenText, type SlotMap } from '@/features/meet/model';
import { TimeGrid, type CellState, type GridOverlay, type PaintTool } from '@/features/meet/TimeGrid';
import { votesApi, voteLink } from './api';
import '@/features/meet/meet.css';
import './votes.css';
import { Picker } from '@/components/ui/Picker';
import { SkyBackdrop } from '@/features/dashboard/Sky';
import { BallotBox } from './BallotBox';

export default function VotePage() {
  const { slug = '' } = useParams();
  const { user, initialising } = useAuth();
  const qc = useQueryClient();
  const qk = useMemo(() => ['votes', 's', slug, user?.id ?? 'guest'], [slug, user?.id]);
  const q = useQuery({
    queryKey: qk,
    queryFn: () => votesApi.state(slug),
    enabled: !initialising && Boolean(slug),
    staleTime: Infinity,
    retry: (n, e) => toApiError(e).status !== 404 && n < 2,
  });
  useEntityTitle(q.data?.vote.title);
  const apply = useCallback((s: VoteStateDto) => qc.setQueryData(qk, s), [qc, qk]);

  if (initialising || q.isLoading)
    return (
      <Shell>
        <div className="vt-wrap" aria-busy="true">
          <Skeleton style={{ height: 150, borderRadius: 18 }} />
          <Skeleton style={{ height: 380, borderRadius: 18, marginTop: 18 }} />
        </div>
      </Shell>
    );
  if (q.isError || !q.data) {
    const e = toApiError(q.error);
    return (
      <Shell>
        <div className="mt-gone">
          <span className="mt-gone-ic">
            <VoteIcon className="ic" />
          </span>
          <h1>{e.status === 404 ? 'Không tìm thấy biểu quyết' : 'Chưa mở được biểu quyết'}</h1>
          <p>{e.status === 404 ? 'Liên kết có thể sai, biểu quyết chưa mở hoặc đã bị xoá. Hãy hỏi người tạo liên kết mới.' : e.message}</p>
          {e.status !== 404 && <Button onClick={() => q.refetch()}>Thử lại</Button>}
        </div>
      </Shell>
    );
  }
  return <Live key={slug} slug={slug} state={q.data} apply={apply} />;
}

function Shell({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mt-page">
      <header className="mt-top">
        <Link to="/" className="mt-top-brand" aria-label="Kaned">
          <Wordmark />
        </Link>
        <span className="mt-top-tool">Biểu quyết cộng đồng</span>
        <div className="mt-top-right">{right}</div>
      </header>
      {children}
    </div>
  );
}

/** Open pages check for changes every few seconds (slower in a background tab). */
function usePoll(slug: string, version: number, onState: (s: VoteStateDto) => void) {
  const v = useRef(version);
  v.current = Math.max(v.current, version);
  const cb = useRef(onState);
  cb.current = onState;
  const [online, setOnline] = useState(true);
  useEffect(() => {
    let stop = false;
    let busy = false;
    let t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (stop || busy) return;
      busy = true;
      clearTimeout(t);
      try {
        const r = await votesApi.poll(slug, v.current);
        if (r.changed && r.v >= v.current) {
          v.current = r.v;
          cb.current(r.state);
        }
        setOnline(true);
      } catch {
        setOnline(false);
      } finally {
        busy = false;
        if (!stop) t = setTimeout(tick, document.hidden ? 15000 : 3000);
      }
    };
    t = setTimeout(tick, 3000);
    const wake = () => !document.hidden && void tick();
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      stop = true;
      clearTimeout(t);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
    };
  }, [slug]);
  return online;
}

type Tab = 'vote' | 'results' | 'manage';

function Live({ slug, state, apply }: { slug: string; state: VoteStateDto; apply: (s: VoteStateDto) => void }) {
  const { user } = useAuth();
  const online = usePoll(slug, state.vote.version, apply);
  const v = state.vote;
  const leader = state.role === 'leader';
  const [tab, setTab] = useState<Tab>(() => (leader && v.status !== 'open' ? 'manage' : 'vote'));
  const chip = voteChip(v);
  const left = v.status === 'open' ? timeLeft(v.deadline) : null;
  const finals = v.questions.filter((q) => q.type === 'meet' && v.final[q.id]);
  const tabs: Array<[Tab, string, ReactNode]> = [
    ['vote', state.myAnswers ? 'Bình chọn của bạn' : 'Bình chọn', <VoteIcon key="v" className="ic ic-sm" />],
    ['results', 'Kết quả', <BarChart3 key="r" className="ic ic-sm" />],
    ...(leader ? ([['manage', 'Theo dõi & quản lý', <ListChecks key="m" className="ic ic-sm" />]] as Array<[Tab, string, ReactNode]>) : []),
  ];

  return (
    <Shell
      right={
        <>
          {!online && <span className="vt-offline">Mất kết nối, đang thử lại…</span>}
          {user ? (
            <Link className="btn btn-ghost btn-sm" to="/app/tools/votes">
              Biểu quyết của tôi
            </Link>
          ) : (
            <Link className="btn btn-ghost btn-sm" to={`/login?next=${encodeURIComponent(`/m/${slug}`)}`}>
              Đăng nhập
            </Link>
          )}
        </>
      }
    >
      <div className="page-head has-scene page-head-tabs vt-head">
        <SkyBackdrop />
        <div className="vt-wrap">
          <div className="vt-head-grid">
            <div className="vt-head-text">
              <div className="vt-hero-top">
                <span className={cn('vt-chip', `is-${chip}`)}>{VOTE_CHIP_LABELS[chip]}</span>
                {left && (
                  <span className="vt-left">
                    <Clock3 className="ic ic-xs" />
                    {left}
                  </span>
                )}
                {v.settings.anonymous && (
                  <span className="vt-tag">
                    <Lock className="ic ic-xs" />
                    Ẩn danh
                  </span>
                )}
                {v.community && (
                  <span className="vt-tag">
                    <Users className="ic ic-xs" />
                    {v.community.name}
                  </span>
                )}
              </div>
              <h1 className="vt-title">{v.title}</h1>
              {v.description && <p className="vt-desc">{v.description}</p>}
              <ul className="vt-facts">
                <li>
                  <UserRound className="ic ic-sm" aria-hidden />
                  <span>
                    Tạo bởi <b>{v.ownerName}</b>
                  </span>
                </li>
                <li>
                  <Users className="ic ic-sm" aria-hidden />
                  <span>
                    <b>{v.voters}</b> người đã bình chọn
                  </span>
                </li>
                {v.deadline && (
                  <li>
                    <CalendarClock className="ic ic-sm" aria-hidden />
                    <span>
                      Hạn <b>{fmtDateTime(v.deadline)}</b>
                    </span>
                  </li>
                )}
              </ul>
            </div>
            <BallotBox count={v.voters} closed={v.status !== 'open'} />
          </div>
          <div className="tabs vt-tabs" role="tablist" aria-label="Biểu quyết">
            {tabs.map(([k, label, icon]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
                {icon}
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="vt-wrap vt-body">
        {finals.map((q) => (
          <FinalBanner key={q.id} q={q} state={state} />
        ))}

        {tab === 'vote' && <VoteForm slug={slug} state={state} apply={apply} onDone={() => setTab('results')} />}
        {tab === 'results' && <Results slug={slug} state={state} />}
        {tab === 'manage' && leader && <Manage slug={slug} state={state} />}
      </div>
    </Shell>
  );
}

function FinalBanner({ q, state }: { q: VoteQuestion; state: VoteStateDto }) {
  const f = state.vote.final[q.id]!;
  const cal = calendarLinks({ title: state.vote.title, description: state.vote.description, location: q.meet?.location ?? '', slug: state.vote.slug }, f.day, f.start, f.end);
  const ics = `data:text/calendar;charset=utf-8,${encodeURIComponent(cal.ics)}`;
  return (
    <section className="vt-final" aria-label="Giờ họp đã chốt">
      <span className="vt-final-ic">
        <CalendarCheck className="ic" />
      </span>
      <div className="vt-final-text">
        <b>Đã chốt giờ họp: {whenText(f.day, f.start, f.end)}</b>
        <small>
          {f.note ? `${f.note} · ` : ''}
          {q.meet?.location ? `${q.meet.location} · ` : ''}
          {f.by ? `${f.by} chốt ` : 'Chốt '}
          {fmtRelative(new Date(f.at).toISOString())}
        </small>
      </div>
      <div className="vt-final-acts">
        <a className="btn btn-primary btn-sm" href={cal.google} target="_blank" rel="noopener noreferrer">
          <CalendarPlus className="ic ic-sm" />
          Thêm vào lịch
        </a>
        <a className="btn btn-ghost btn-sm" href={ics} download={`${state.vote.slug}.ics`}>
          Tải .ics
        </a>
      </div>
    </section>
  );
}

/* ───────────────────────────── voting ───────────────────────────── */

/** What the voter is asked to do, in their words. */
function askOf(q: VoteQuestion) {
  switch (q.type) {
    case 'single':
      return 'Chọn 1 phương án';
    case 'multiple':
      return q.maxPick > 0 ? `Chọn tối đa ${q.maxPick} phương án` : 'Chọn một hoặc nhiều phương án';
    case 'dropdown':
      return 'Chọn 1 trong danh sách';
    case 'rating':
      return 'Chấm từ 1 đến 5 sao';
    case 'short':
    case 'long':
      return 'Viết câu trả lời';
    case 'meet':
      return 'Tô các giờ bạn rảnh';
    case 'who':
      return 'Chọn tên của bạn';
    default:
      return VOTE_QUESTION_LABELS[q.type];
  }
}

const DRAFT = (slug: string) => `vote:answers:${slug}`;

function VoteForm({ slug, state, apply, onDone }: { slug: string; state: VoteStateDto; apply: (s: VoteStateDto) => void; onDone: () => void }) {
  const toast = useToast();
  const { user } = useAuth();
  const v = state.vote;
  const open = v.status === 'open';
  const voted = Boolean(state.myAnswers);
  const [editing, setEditing] = useState(!voted);
  const [answers, setAnswers] = useState<VoteAnswers>(() => {
    if (state.myAnswers) return state.myAnswers;
    try {
      return JSON.parse(sessionStorage.getItem(DRAFT(slug)) ?? '{}') as VoteAnswers;
    } catch {
      return {};
    }
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const firstErr = useRef<string | null>(null);

  useEffect(() => {
    if (voted) return;
    try {
      sessionStorage.setItem(DRAFT(slug), JSON.stringify(answers));
    } catch {
      /* storage off */
    }
  }, [answers, slug, voted]);
  // A save elsewhere (another tab, the PIN on another device) brings the saved answers back.
  useEffect(() => {
    if (state.myAnswers && !editing) setAnswers(state.myAnswers);
  }, [state.myAnswers, editing]);

  const set = (qid: string, a: VoteAnswer | undefined) => {
    setAnswers((x) => {
      const n = { ...x };
      if (a) n[qid] = a;
      else delete n[qid];
      return n;
    });
    setErrors((e) => {
      if (!e[qid]) return e;
      const n = { ...e };
      delete n[qid];
      return n;
    });
  };

  const needJoin = !state.me && !user;
  if (needJoin && open) return <JoinGate slug={slug} onJoined={apply} />;

  const readOnly = !open || (voted && !editing);
  const required = v.questions.filter((q) => q.required).length;
  const doneRequired = v.questions.filter((q) => q.required && answers[q.id]).length;

  const submit = async () => {
    const check = checkAnswers(v.questions, answers as Record<string, unknown>);
    if (Object.keys(check.errors).length) {
      setErrors(check.errors);
      firstErr.current = Object.keys(check.errors)[0]!;
      document.getElementById(`vq-${firstErr.current}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setBusy(true);
    try {
      const s = await votesApi.respond(slug, check.answers);
      apply(s);
      sessionStorage.removeItem(DRAFT(slug));
      setEditing(false);
      toast.success(voted ? 'Đã cập nhật bình chọn' : 'Đã gửi bình chọn', 'Cảm ơn bạn!');
      onDone();
    } catch (e) {
      const a = toApiError(e);
      if (a.fields) setErrors(a.fields);
      toast.error(a.message);
    } finally {
      setBusy(false);
    }
  };

  const withdraw = async () => {
    setBusy(true);
    try {
      apply(await votesApi.withdraw(slug));
      setAnswers({});
      setEditing(true);
      toast.success('Đã rút bình chọn');
    } catch (e) {
      toast.error(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="vt-form">
      {state.me && (
        <p className="vt-me">
          <UserRound className="ic ic-sm" />
          Bạn bình chọn với tên <b>{state.me.name}</b>
          {voted && state.myAt ? ` · đã gửi ${fmtRelative(new Date(state.myAt).toISOString())}` : ' · chưa gửi'}
          {!state.me.account && <PinButton slug={slug} name={state.me.name} hasPin={state.me.hasPin} />}
        </p>
      )}
      {!open && (
        <p className="vt-note">
          <Lock className="ic ic-sm" />
          {v.status === 'closed' ? 'Biểu quyết đã đóng, không nhận thêm bình chọn.' : 'Biểu quyết chưa mở.'}
          {!voted && v.status === 'closed' ? ' Bạn chưa bình chọn.' : ''}
        </p>
      )}
      {voted && !editing && open && (
        <div className="vt-note is-ok">
          <Check className="ic ic-sm" />
          <span>Bạn đã bình chọn.</span>
          {v.settings.allowChange && (
            <span className="vt-note-acts">
              <Button size="sm" variant="secondary" icon={<Pencil className="ic ic-sm" />} onClick={() => setEditing(true)}>
                Đổi bình chọn
              </Button>
              <Button size="sm" variant="ghost" onClick={withdraw} loading={busy}>
                Rút bình chọn
              </Button>
            </span>
          )}
        </div>
      )}

      <div className="vt-layout">
      <ol className="vt-qs">
        {v.questions.map((q, i) => {
          const done = Boolean(answers[q.id]);
          return (
            <li key={q.id} id={`vq-${q.id}`} className={cn('vt-q', errors[q.id] && 'has-err', done && 'is-done')}>
              <header className="vt-q-head">
                <span className="vt-q-n" aria-hidden>
                  {done ? <Check className="ic ic-sm" /> : i + 1}
                </span>
                <div>
                  <h3>
                    <span className="sr-only">Câu {i + 1}: </span>
                    {q.title}
                  </h3>
                  {q.description && <p>{q.description}</p>}
                  <p className="vt-q-ask">
                    {askOf(q)}
                    {q.required && <span className="vt-req">Bắt buộc</span>}
                  </p>
                </div>
              </header>
              <QuestionInput slug={slug} q={q} state={state} value={answers[q.id]} onChange={(a) => set(q.id, a)} readOnly={readOnly} apply={apply} />
              {errors[q.id] && (
                <p className="vt-err" role="alert">
                  <CircleAlert className="ic ic-xs" />
                  {errors[q.id]}
                </p>
              )}
            </li>
          );
        })}
      </ol>

      <aside className="vt-side" aria-label="Phiếu của bạn">
        <div className="vt-side-card">
          <div className="vt-side-head">
            <Ring done={required ? doneRequired : Object.keys(answers).length} total={required || v.questions.length} />
            <div>
              <h2>Phiếu của bạn</h2>
              <p>
                {readOnly
                  ? voted
                    ? 'Đã gửi'
                    : 'Không nhận bình chọn'
                  : required
                    ? doneRequired === required
                      ? 'Đủ câu bắt buộc, gửi được'
                      : `Còn ${required - doneRequired} câu bắt buộc`
                    : `${Object.keys(answers).length}/${v.questions.length} câu đã trả lời`}
              </p>
            </div>
          </div>
          <ol className="vt-side-list">
            {v.questions.map((q, i) => (
              <li key={q.id} className={cn(answers[q.id] && 'is-done', errors[q.id] && 'has-err')}>
                <button type="button" onClick={() => document.getElementById(`vq-${q.id}`)?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' })}>
                  <i aria-hidden>{answers[q.id] ? <Check className="ic" /> : i + 1}</i>
                  <span>{q.title}</span>
                  {q.required && !answers[q.id] && <small>Bắt buộc</small>}
                </button>
              </li>
            ))}
          </ol>
          {!readOnly && (
            <div className="vt-side-acts">
              <Button icon={<Send className="ic ic-sm" />} loading={busy} onClick={submit}>
                {voted ? 'Cập nhật bình chọn' : 'Gửi bình chọn'}
              </Button>
              {voted && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setAnswers(state.myAnswers ?? {});
                    setErrors({});
                    setEditing(false);
                  }}
                >
                  Huỷ
                </Button>
              )}
            </div>
          )}
          {v.settings.allowChange && open && !readOnly && <p className="vt-side-note">Bạn đổi được bình chọn đến khi biểu quyết đóng.</p>}
        </div>
      </aside>
      </div>

      {!readOnly && (
        <div className="vt-submit" role="region" aria-label="Gửi bình chọn">
          <span className="vt-submit-count">
            {required ? `${doneRequired}/${required} câu bắt buộc` : `${Object.keys(answers).length}/${v.questions.length} câu đã trả lời`}
          </span>
          {voted && (
            <Button
              variant="ghost"
              onClick={() => {
                setAnswers(state.myAnswers ?? {});
                setErrors({});
                setEditing(false);
              }}
            >
              Huỷ
            </Button>
          )}
          <Button icon={<Send className="ic ic-sm" />} loading={busy} onClick={submit}>
            {voted ? 'Cập nhật bình chọn' : 'Gửi bình chọn'}
          </Button>
        </div>
      )}
    </div>
  );
}

/** How much of the ballot is filled, as a ring. */
function Ring({ done, total }: { done: number; total: number }) {
  const p = total ? Math.min(1, done / total) : 0;
  const R = 22;
  const L = 2 * Math.PI * R;
  return (
    <span className={cn('vt-ring', p === 1 && 'is-full')} role="img" aria-label={`Đã trả lời ${done} trên ${total}`}>
      <svg viewBox="0 0 54 54" aria-hidden>
        <circle cx="27" cy="27" r={R} className="vt-ring-bg" />
        <circle cx="27" cy="27" r={R} className="vt-ring-fg" strokeDasharray={`${L * p} ${L}`} />
      </svg>
      <b>
        {done}/{total}
      </b>
    </span>
  );
}

function PinButton({ slug, name, hasPin }: { slug: string; name: string; hasPin: boolean }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <>
      <button type="button" className="vt-linkbtn" onClick={() => (setPin(''), setOpen(true))}>
        <KeyRound className="ic ic-xs" />
        {hasPin ? 'Đổi mã PIN' : 'Đặt mã PIN'}
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        size="sm"
        title={hasPin ? 'Đổi mã PIN' : 'Đặt mã PIN'}
        description={`Trên máy khác, nhập tên "${name}" cùng mã này để sửa bình chọn của bạn.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Huỷ
            </Button>
            <Button
              loading={busy}
              disabled={!/^\d{4}$/.test(pin)}
              onClick={async () => {
                setBusy(true);
                try {
                  await votesApi.setPin(slug, pin);
                  toast.success('Đã đặt mã PIN');
                  setOpen(false);
                } catch (e) {
                  toast.error(toApiError(e).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Lưu mã
            </Button>
          </>
        }
      >
        <Input icon={<KeyRound className="ic" />} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" placeholder="4 chữ số" autoFocus aria-label="Mã PIN" />
      </Modal>
    </>
  );
}

function JoinGate({ slug, onJoined }: { slug: string; onJoined: (s: VoteStateDto) => void }) {
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [wantPin, setWantPin] = useState(false);
  const [need, setNeed] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setErr('Nhập tên để mọi người biết bạn là ai.');
    if ((wantPin || need) && pin && !/^\d{4}$/.test(pin)) return setErr('Mã PIN gồm đúng 4 chữ số.');
    setBusy(true);
    setErr('');
    try {
      onJoined(await votesApi.join(slug, name.trim(), wantPin || need ? pin || undefined : undefined));
    } catch (x) {
      const a = toApiError(x);
      if (a.code === 'PIN_REQUIRED' || a.code === 'PIN_WRONG') setNeed(true);
      setErr(a.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-card mt-join vt-join">
      <h2>Bạn là ai?</h2>
      <p>Nhập tên để bình chọn, không cần tài khoản. Người tạo biểu quyết sẽ thấy tên này{''}.</p>
      <form onSubmit={submit} className="mt-join-form" noValidate>
        <Input
          icon={<UserRound className="ic" />}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setNeed(false);
            setErr('');
          }}
          maxLength={40}
          placeholder="Tên của bạn, ví dụ Minh Anh"
          aria-label="Tên của bạn"
        />
        {need ? (
          <Input icon={<KeyRound className="ic" />} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" placeholder="Mã PIN 4 số của bạn" aria-label="Mã PIN" autoFocus />
        ) : (
          <>
            <label className="mt-check">
              <input type="checkbox" checked={wantPin} onChange={(e) => setWantPin(e.target.checked)} />
              <span>Đặt mã PIN để sửa bình chọn trên máy khác</span>
            </label>
            {wantPin && <Input icon={<KeyRound className="ic" />} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" placeholder="4 chữ số" aria-label="Mã PIN mới" />}
          </>
        )}
        {err && (
          <p className="mt-err" role="alert">
            {err}
          </p>
        )}
        <Button type="submit" size="lg" block loading={busy} icon={<VoteIcon className="ic" />}>
          Vào bình chọn
        </Button>
      </form>
      <p className="mt-join-foot">Có tài khoản Kaned? Đăng nhập để bình chọn bằng tên tài khoản.</p>
    </div>
  );
}

function QuestionInput({ slug, q, state, value, onChange, readOnly, apply }: { slug: string; q: VoteQuestion; state: VoteStateDto; value: VoteAnswer | undefined; onChange: (a: VoteAnswer | undefined) => void; readOnly: boolean; apply: (s: VoteStateDto) => void }) {
  const name = `vq-${q.id}-in`;
  if (q.type === 'single' || q.type === 'multiple') {
    const multi = q.type === 'multiple';
    const picked = value ? ('choices' in value ? value.choices : 'choice' in value ? [value.choice] : []) : [];
    const other = value && 'other' in value ? (value.other ?? '') : '';
    const full = multi && q.maxPick > 0 && picked.length >= q.maxPick;
    const toggle = (id: string) => {
      if (multi) {
        const next = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id];
        onChange(next.length ? { choices: next, ...(next.includes(OTHER) ? { other } : {}) } : undefined);
      } else onChange(id === OTHER ? { choice: OTHER, other } : { choice: id });
    };
    const opts = [...(q.choices ?? []), ...(q.allowOther ? [{ id: OTHER, label: 'Khác', byVoter: false }] : [])];
    return (
      <div className="vt-choices" role={multi ? 'group' : 'radiogroup'} aria-label={q.title}>
        {opts.map((c) => {
          const on = picked.includes(c.id);
          return (
            <label key={c.id} className={cn('vt-choice', on && 'is-on', readOnly && 'is-ro', !on && full && 'is-full')}>
              <input className="sr-only" type={multi ? 'checkbox' : 'radio'} name={name} checked={on} disabled={readOnly || (!on && full)} onChange={() => toggle(c.id)} />
              <span className={cn('vt-key', multi && 'is-multi')} aria-hidden>
                {on ? <Check className="ic" /> : c.id === OTHER ? '…' : String.fromCharCode(65 + Math.min(25, opts.indexOf(c)))}
              </span>
              <span className="vt-choice-label">{c.label}</span>
              {c.byVoter && <small className="vt-added">thêm bởi người bình chọn</small>}
            </label>
          );
        })}
        {picked.includes(OTHER) && (
          <Input
            value={other}
            disabled={readOnly}
            maxLength={200}
            placeholder="Nhập lựa chọn khác"
            aria-label="Lựa chọn khác"
            onChange={(e) => onChange(multi ? { choices: picked, other: e.target.value } : { choice: OTHER, other: e.target.value })}
          />
        )}
        {state.vote.settings.votersAddOptions && !readOnly && <AddOption slug={slug} q={q} apply={apply} />}
      </div>
    );
  }
  if (q.type === 'dropdown') {
    const cur = value && 'choice' in value ? value.choice : '';
    return (
      <div className="vt-choices">
        <Picker className="input" id={name} aria-label={q.title} value={cur} disabled={readOnly} onChange={(e) => onChange(e.target.value ? (e.target.value === OTHER ? { choice: OTHER, other: '' } : { choice: e.target.value }) : undefined)}>
          <option value="">— Chọn —</option>
          {(q.choices ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
          {q.allowOther && <option value={OTHER}>Khác</option>}
        </Picker>
        {cur === OTHER && (
          <Input value={value && 'other' in value ? (value.other ?? '') : ''} disabled={readOnly} maxLength={200} placeholder="Nhập lựa chọn khác" aria-label="Lựa chọn khác" onChange={(e) => onChange({ choice: OTHER, other: e.target.value })} />
        )}
        {state.vote.settings.votersAddOptions && !readOnly && <AddOption slug={slug} q={q} apply={apply} />}
      </div>
    );
  }
  if (q.type === 'short' || q.type === 'long') {
    const max = q.type === 'short' ? VOTE_TEXT_SHORT_MAX : VOTE_TEXT_LONG_MAX;
    const t = value && 'text' in value ? value.text : '';
    const Tag = q.type === 'short' ? 'input' : 'textarea';
    return (
      <div className="vt-text">
        <Tag className={q.type === 'short' ? 'input' : 'textarea'} id={name} aria-label={q.title} value={t} maxLength={max} disabled={readOnly} rows={q.type === 'long' ? 4 : undefined} placeholder="Câu trả lời của bạn" onChange={(e) => onChange(e.target.value ? { text: e.target.value } : undefined)} />
        <small className={cn('vt-count', t.length > max * 0.9 && 'is-near')}>
          {t.length}/{max}
        </small>
      </div>
    );
  }
  if (q.type === 'rating') {
    const cur = value && 'value' in value ? value.value : 0;
    return (
      <div className="vt-stars" role="radiogroup" aria-label={q.title}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={cur === n} aria-label={`${n} sao`} disabled={readOnly} className={cn('vt-star', n <= cur && 'is-on')} onClick={() => onChange(cur === n ? undefined : { value: n })}>
            <Star className="ic" />
          </button>
        ))}
        <small>{cur ? `${cur}/5` : 'Chưa chọn'}</small>
      </div>
    );
  }
  if (q.type === 'meet') return <MeetInput q={q} value={value as Extract<VoteAnswer, { free: MeetSlots }> | undefined} onChange={onChange} readOnly={readOnly} />;
  if (q.type === 'who') return <WhoInput slug={slug} q={q} state={state} value={value as { name: string } | undefined} onChange={onChange} readOnly={readOnly} apply={apply} />;
  return null;
}

function AddOption({ slug, q, apply }: { slug: string; q: VoteQuestion; apply: (s: VoteStateDto) => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  if (!open)
    return (
      <button type="button" className="vt-linkbtn" onClick={() => setOpen(true)}>
        <Plus className="ic ic-xs" />
        Thêm phương án
      </button>
    );
  return (
    <form
      className="vt-addopt"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!label.trim()) return;
        setBusy(true);
        try {
          apply(await votesApi.addOption(slug, q.id, label.trim()));
          setLabel('');
          setOpen(false);
        } catch (x) {
          toast.error(toApiError(x).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={200} placeholder="Phương án mới" aria-label="Phương án mới" autoFocus />
      <Button type="submit" size="sm" loading={busy} disabled={!label.trim()}>
        Thêm
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
        Huỷ
      </Button>
    </form>
  );
}

function MeetInput({ q, value, onChange, readOnly }: { q: VoteQuestion; value: { free: MeetSlots; maybe: MeetSlots; busy: MeetSlots; busyNote?: string } | undefined; onChange: (a: VoteAnswer | undefined) => void; readOnly: boolean }) {
  const m = q.meet!;
  const [tool, setTool] = useState<PaintTool>('free');
  const cols = colsOf(m.days);
  const rows = gridRows(m.days, m.slotMin);
  const maps = useMemo(() => ({ free: toMap(value?.free), maybe: toMap(value?.maybe), busy: toMap(value?.busy) }), [value]);
  const blocked = useMemo(() => toMap(m.blocked), [m.blocked]);
  const stateOf = useCallback((day: string, t: number): CellState => (has(maps.busy, day, t) ? 'busy' : has(maps.maybe, day, t) ? 'maybe' : has(maps.free, day, t) ? 'free' : null), [maps]);
  const paint = (cells: Array<[string, number]>, to: CellState) => {
    const next: Record<'free' | 'maybe' | 'busy', SlotMap> = { free: setCells(maps.free, cells, false), maybe: setCells(maps.maybe, cells, false), busy: setCells(maps.busy, cells, false) };
    if (to === 'free' || to === 'maybe' || to === 'busy') next[to] = setCells(next[to], cells, true);
    const out = { free: toSlots(next.free), maybe: toSlots(next.maybe), busy: toSlots(next.busy), busyNote: value?.busyNote ?? '' };
    const any = Object.keys(out.free).length + Object.keys(out.maybe).length + Object.keys(out.busy).length;
    onChange(any ? out : undefined);
  };
  return (
    <div className="vt-meet">
      <p className="vt-hint">
        {fmtDur(m.durationMin)} · mỗi ô {m.slotMin} phút{m.location ? ` · ${m.location}` : ''}. Chọn công cụ rồi kéo trên lưới.
      </p>
      {!readOnly && (
        <div className="mt-seg is-sm vt-tools" role="radiogroup" aria-label="Công cụ tô">
          {(
            [
              ['free', 'Rảnh'],
              ['maybe', 'Có thể'],
              ['busy', 'Bận'],
              ['erase', 'Xoá'],
            ] as Array<[PaintTool, string]>
          ).map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={tool === k} className={cn(tool === k && 'is-on', `vt-tool-${k}`)} onClick={() => setTool(k)}>
              <i aria-hidden />
              {l}
            </button>
          ))}
        </div>
      )}
      <div className="mt-gridwrap">
        <TimeGrid label={q.title} variant="paint" readOnly={readOnly} cols={cols} rows={rows} slotMin={m.slotMin} tool={tool} stateOf={stateOf} onPaint={paint} lockedOf={(d, t) => has(blocked, d, t)} />
      </div>
      {!readOnly && (
        <Input
          value={value?.busyNote ?? ''}
          maxLength={80}
          placeholder="Ghi chú lý do bận (không bắt buộc)"
          aria-label="Ghi chú lý do bận"
          onChange={(e) => value && onChange({ ...value, busyNote: e.target.value })}
          disabled={!value}
        />
      )}
    </div>
  );
}

function WhoInput({ slug, q, state, value, onChange, readOnly, apply }: { slug: string; q: VoteQuestion; state: VoteStateDto; value: { name: string } | undefined; onChange: (a: VoteAnswer | undefined) => void; readOnly: boolean; apply: (s: VoteStateDto) => void }) {
  const toast = useToast();
  const taken = new Set(state.taken[q.id] ?? []);
  const mine = state.mine[q.id];
  const [ask, setAsk] = useState<{ id: string; label: string; taken: boolean } | null>(null);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('');
  const names = (q.names ?? []).filter((n) => !filter || n.label.toLowerCase().includes(filter.toLowerCase()));
  return (
    <div className="vt-who">
      {(q.names?.length ?? 0) > 8 && <Input icon={<Search className="ic" />} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Tìm tên của bạn" aria-label="Tìm tên" />}
      <ul className="vt-who-list">
        {names.map((n) => {
          const isMine = mine === n.id;
          const isTaken = taken.has(n.id) && !isMine;
          const picked = value?.name === n.id;
          return (
            <li key={n.id}>
              <button
                type="button"
                className={cn('vt-who-name', picked && 'is-on', isTaken && 'is-taken')}
                disabled={readOnly}
                aria-pressed={picked}
                onClick={() => {
                  if (isMine) return onChange({ name: n.id });
                  setPin('');
                  setAsk({ id: n.id, label: n.label, taken: isTaken });
                }}
              >
                <span>{n.label}</span>
                <small>{isMine ? 'Tên của bạn' : isTaken ? 'Đã có người nhận' : 'Đây là tôi'}</small>
              </button>
            </li>
          );
        })}
      </ul>
      {q.allowNotListed && (
        <label className={cn('vt-choice', value?.name === NOT_LISTED && 'is-on')}>
          <input type="radio" name={`who-${q.id}`} disabled={readOnly} checked={value?.name === NOT_LISTED} onChange={() => onChange({ name: NOT_LISTED })} />
          <span className="vt-choice-label">Tên của tôi không có trong danh sách</span>
        </label>
      )}
      <Modal
        open={Boolean(ask)}
        onClose={() => setAsk(null)}
        size="sm"
        title={ask?.taken ? `Nhận lại tên "${ask?.label}"` : `Bạn là ${ask?.label}?`}
        description={ask?.taken ? 'Tên này đã được nhận. Nếu là bạn, nhập mã PIN đã đặt khi nhận tên.' : 'Đặt mã PIN 4 số. Dùng mã này để nhận lại tên trên máy khác. Mỗi tên chỉ một người nhận.'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setAsk(null)}>
              Huỷ
            </Button>
            <Button
              loading={busy}
              disabled={!/^\d{4}$/.test(pin)}
              onClick={async () => {
                if (!ask) return;
                setBusy(true);
                try {
                  const s = await votesApi.claim(slug, q.id, ask.id, pin);
                  apply(s);
                  onChange({ name: ask.id });
                  setAsk(null);
                } catch (e) {
                  toast.error(toApiError(e).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {ask?.taken ? 'Nhận lại' : 'Đây là tôi'}
            </Button>
          </>
        }
      >
        <Input icon={<KeyRound className="ic" />} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" placeholder="4 chữ số" autoFocus aria-label="Mã PIN" />
      </Modal>
    </div>
  );
}

/* ───────────────────────────── results ───────────────────────────── */

function Results({ slug, state }: { slug: string; state: VoteStateDto }) {
  const v = state.vote;
  if (!state.results) {
    return (
      <div className="vt-empty">
        <Lock className="ic" />
        <p>{state.resultsHidden === 'not-voted' ? 'Kết quả hiện sau khi bạn bình chọn.' : 'Người tạo đã ẩn kết quả với người bình chọn.'}</p>
      </div>
    );
  }
  return (
    <div className="vt-results" aria-live="polite">
      <p className="vt-res-sum">
        <Users className="ic ic-sm" />
        {v.voters} người đã bình chọn
        {v.settings.anonymous ? ' · ẩn danh' : ''}
      </p>
      {v.questions.map((q, i) => {
        const r = state.results!.find((x) => x.id === q.id);
        if (!r) return null;
        return (
          <section key={q.id} className="vt-res">
            <h3>
              <span className="vt-q-n">{i + 1}</span>
              {q.title}
            </h3>
            <small className="vt-res-n">{r.answered} người trả lời</small>
            <ResultBody slug={slug} q={q} r={r} state={state} />
          </section>
        );
      })}
    </div>
  );
}

function ResultBody({ slug, q, r, state }: { slug: string; q: VoteQuestion; r: QuestionResult; state: VoteStateDto }) {
  if (r.choices) {
    const max = Math.max(1, ...r.choices.map((c) => c.count));
    return (
      <>
        <ul className="vt-bars">
          {r.choices.map((c) => (
            <li key={c.id} className={cn(c.count === max && c.count > 0 && 'is-top')}>
              <div className="vt-bar-line">
                <span className="vt-bar-label">{c.label}</span>
                <span className="vt-bar-num">
                  {c.count} · {Math.round(c.share * 100)}%
                </span>
              </div>
              <div className="vt-bar" role="img" aria-label={`${c.label}: ${c.count} phiếu, ${Math.round(c.share * 100)}%`}>
                <i style={{ width: `${c.share * 100}%` }} />
              </div>
              {c.voters && c.voters.length > 0 && (
                <details className="vt-who-voted">
                  <summary>Ai chọn</summary>
                  <p>{c.voters.join(', ')}</p>
                </details>
              )}
            </li>
          ))}
        </ul>
        {r.others && r.others.length > 0 && (
          <details className="vt-who-voted">
            <summary>{r.others.length} câu trả lời "Khác"</summary>
            <ul className="vt-texts">
              {r.others.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          </details>
        )}
      </>
    );
  }
  if (r.rating) {
    const max = Math.max(1, ...r.rating.counts);
    return (
      <div className="vt-rating">
        <b className="vt-rating-avg">
          {r.rating.avg.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}
          <small>/5</small>
        </b>
        <ul>
          {[5, 4, 3, 2, 1].map((n) => (
            <li key={n}>
              <span>{n} ★</span>
              <div className="vt-bar">
                <i style={{ width: `${(r.rating!.counts[n - 1]! / max) * 100}%` }} />
              </div>
              <span>{r.rating!.counts[n - 1]}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (q.type === 'short' || q.type === 'long') {
    if (!r.texts) return <p className="vt-hint">Chỉ người tạo xem được các câu trả lời viết.</p>;
    if (!r.texts.length) return <p className="vt-hint">Chưa có câu trả lời.</p>;
    return (
      <ul className="vt-texts">
        {r.texts.map((t, i) => (
          <li key={i}>
            {t.name && <b>{t.name}: </b>}
            {t.text}
          </li>
        ))}
      </ul>
    );
  }
  if (r.meet && q.meet) return <MeetResult slug={slug} q={q} r={r} state={state} />;
  if (r.who) {
    return (
      <p className="vt-hint">
        {r.who.claimed}/{r.who.total} tên trong danh sách đã bình chọn{r.who.notListed ? `, ${r.who.notListed} người không có trong danh sách` : ''}.
      </p>
    );
  }
  return null;
}

function MeetResult({ slug, q, r, state }: { slug: string; q: VoteQuestion; r: QuestionResult; state: VoteStateDto }) {
  const toast = useToast();
  const qc = useQueryClient();
  const m = q.meet!;
  const leader = state.role === 'leader';
  const [busy, setBusy] = useState<number | null>(null);
  const cols = colsOf(m.days);
  const rows = gridRows(m.days, m.slotMin);
  const blocked = useMemo(() => toMap(m.blocked), [m.blocked]);
  const heat = useMemo(() => {
    const h = new Map<string, { free: number; busy: number }>();
    for (const [k, c] of Object.entries(r.meet!.heat)) h.set(k, { free: c.free + c.maybe, busy: c.busy });
    return h;
  }, [r.meet]);
  const fin = state.vote.final[q.id];
  const overlays: GridOverlay[] = [
    ...r.meet!.ranked.map((s, i) => ({ day: s.day, start: s.start, end: s.end, kind: 'suggest' as const, label: `#${i + 1}` })),
    ...(fin ? [{ day: fin.day, start: fin.start, end: fin.end, kind: 'final' as const, label: 'Đã chốt' }] : []),
  ];
  const confirm = async (i: number) => {
    const s = r.meet!.ranked[i]!;
    setBusy(i);
    try {
      await votesApi.confirm(state.vote.id, { questionId: q.id, day: s.day, start: s.start, end: s.end });
      toast.success('Đã chốt giờ họp', 'Mọi người sẽ nhận thông báo.');
      void qc.invalidateQueries({ queryKey: ['votes', 's', slug] });
    } catch (e) {
      toast.error(toApiError(e).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="vt-meet-res">
      {r.meet!.ranked.length > 0 ? (
        <ol className="vt-ranked">
          {r.meet!.ranked.map((s, i) => (
            <li key={`${s.day}${s.start}`} className={cn(i === 0 && 'is-best')}>
              <span className="vt-rank">#{i + 1}</span>
              <div>
                <b>
                  {dayLabel(s.day).long}
                  {dayLabel(s.day).date ? `, ${dayLabel(s.day).date}` : ''} · {fmtMin(s.start)}–{fmtMin(s.end)}
                </b>
                <small>
                  {s.free.length}/{r.meet!.people} người đến được ({s.sure} chắc chắn rảnh{s.maybeIds.length ? `, ${s.maybeIds.length} có thể` : ''}){s.busy.length ? ` · ${s.busy.length} bận` : ''}
                  {s.flexEnd - s.flexStart > s.end - s.start ? ` · có thể dời trong ${fmtMin(s.flexStart)}–${fmtMin(s.flexEnd)}` : ''}
                </small>
              </div>
              {leader && (
                <Button size="sm" variant={i === 0 ? 'primary' : 'secondary'} loading={busy === i} icon={<CalendarCheck className="ic ic-sm" />} onClick={() => confirm(i)}>
                  Chốt giờ họp
                </Button>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="vt-hint">Chưa có ai đánh dấu giờ.</p>
      )}
      <div className="mt-gridwrap">
        <TimeGrid label={`Lịch chung: ${q.title}`} variant="heat" cols={cols} rows={rows} slotMin={m.slotMin} heat={heat} total={r.meet!.people} lockedOf={(d, t) => has(blocked, d, t)} overlays={overlays} />
      </div>
      <p className="vt-hint">Màu càng đậm càng nhiều người đến được (Rảnh hoặc Có thể).</p>
    </div>
  );
}

/* ───────────────────────────── creator: tracking & management ───────────────────────────── */

function Manage({ slug, state }: { slug: string; state: VoteStateDto }) {
  const toast = useToast();
  const nav = useNavigate();
  const qc = useQueryClient();
  const v = state.vote;
  const mg = state.manage!;
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  const expected = mg.expected;
  const rate = expected ? Math.min(100, Math.round((mg.voted.length / expected) * 100)) : null;
  const left = timeLeft(v.deadline);
  const s = search.trim().toLowerCase();
  const match = (n: string) => !s || n.toLowerCase().includes(s);
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ['votes', 's', slug] });
  };
  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try {
      await fn();
      toast.success(ok);
      await refresh();
    } catch (e) {
      toast.error(toApiError(e).message);
    } finally {
      setBusy('');
    }
  };
  const reminder = `Nhắc bình chọn "${v.title}"${v.deadline ? ` (hạn ${fmtDateTime(v.deadline)})` : ''}: ${mg.notVoted.map((p) => p.name).join(', ') || 'mọi người'} ơi, bình chọn tại ${voteLink(slug)}`;
  const download = async () => {
    try {
      const blob = await votesApi.exportCsv(v.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `bieu-quyet-${v.slug}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e) {
      toast.error(toApiError(e).message);
    }
  };

  return (
    <div className="vt-manage">
      <section className="vt-kpis" aria-label="Tổng quan">
        <div>
          <small>Tham gia</small>
          <b>{rate != null ? `${rate}%` : mg.voted.length}</b>
          <span>{expected ? `${mg.voted.length}/${expected} người` : 'người đã bình chọn'}</span>
        </div>
        <div>
          <small>Thời gian còn lại</small>
          <b>{v.status === 'open' ? (left ?? 'Không hạn') : '—'}</b>
          <span>{v.deadline ? fmtDateTime(v.deadline) : 'Chưa đặt hạn chót'}</span>
        </div>
        <div>
          <small>Trạng thái</small>
          <b>{VOTE_CHIP_LABELS[voteChip(v)]}</b>
          <span>{v.closedAt ? `đóng ${fmtRelative(v.closedAt)}` : `tạo ${fmtRelative(v.createdAt)}`}</span>
        </div>
      </section>

      <section className="vt-actions" aria-label="Thao tác">
        <Link className="btn btn-secondary btn-sm" to={`/app/tools/votes/${v.id}/edit`}>
          <Pencil className="ic ic-sm" />
          Sửa
        </Link>
        {v.status === 'open' ? (
          <Button size="sm" variant="secondary" loading={busy === 'close'} icon={<Lock className="ic ic-sm" />} onClick={() => act('close', () => votesApi.close(v.id), 'Đã đóng biểu quyết')}>
            Đóng
          </Button>
        ) : (
          v.status === 'closed' && (
            <Button size="sm" variant="secondary" loading={busy === 'open'} icon={<LockOpen className="ic ic-sm" />} onClick={() => act('open', () => votesApi.reopen(v.id), 'Đã mở lại biểu quyết')}>
              Mở lại
            </Button>
          )
        )}
        <Button
          size="sm"
          variant="secondary"
          loading={busy === 'dup'}
          icon={<Copy className="ic ic-sm" />}
          onClick={async () => {
            setBusy('dup');
            try {
              const d = await votesApi.duplicate(v.id);
              toast.success('Đã tạo bản sao (bản nháp)');
              nav(`/app/tools/votes/${d.id}/edit`);
            } catch (e) {
              toast.error(toApiError(e).message);
            } finally {
              setBusy('');
            }
          }}
        >
          Nhân bản
        </Button>
        <Button size="sm" variant="secondary" icon={<Download className="ic ic-sm" />} onClick={download}>
          Xuất CSV
        </Button>
        <Button size="sm" variant="ghost" icon={<Trash2 className="ic ic-sm" />} onClick={() => setConfirmDel(true)}>
          Xoá
        </Button>
      </section>

      <section className="vt-panel">
        <h3>Chia sẻ</h3>
        <ShareLink slug={v.slug} title={v.title} compact />
      </section>

      <section className="vt-panel">
        <div className="vt-panel-head">
          <h3>Ai đã bình chọn</h3>
          <Input icon={<Search className="ic" />} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tìm tên" aria-label="Tìm người" />
        </div>
        {v.settings.anonymous && <p className="vt-hint">Biểu quyết ẩn danh: bạn thấy ai đã bình chọn nhưng không thấy ai chọn gì.</p>}
        <div className="vt-cols">
          <div>
            <h4>
              Đã bình chọn <span>{mg.voted.length}</span>
            </h4>
            <ul className="vt-people">
              {mg.voted.filter((p) => match(p.name)).map((p) => (
                <li key={p.id}>
                  <span className="vt-dot is-ok" />
                  <span className="vt-person">{p.name}</span>
                  {p.at && <small>{fmtRelative(new Date(p.at).toISOString())}</small>}
                </li>
              ))}
              {!mg.voted.length && <li className="vt-hint">Chưa có ai.</li>}
            </ul>
          </div>
          <div>
            <h4>
              Chưa bình chọn <span>{mg.notVoted.length}</span>
            </h4>
            {mg.notVoted.length === 0 && !expected ? (
              <p className="vt-hint">Gắn biểu quyết với một nhóm hoặc thêm câu "Bạn là ai" để biết ai chưa bình chọn.</p>
            ) : (
              <ul className="vt-people">
                {mg.notVoted.filter((p) => match(p.name)).map((p) => (
                  <li key={p.id}>
                    <span className="vt-dot" />
                    <span className="vt-person">{p.name}</span>
                    {p.account && <small>tài khoản</small>}
                  </li>
                ))}
              </ul>
            )}
            {v.status === 'open' && (
              <div className="vt-remind">
                <Button size="sm" icon={<Bell className="ic ic-sm" />} loading={busy === 'remind'} disabled={!mg.notVoted.some((p) => p.account)} onClick={() => act('remind', () => votesApi.remind(v.id), 'Đã gửi lời nhắc')}>
                  Nhắc
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<ClipboardCopy className="ic ic-sm" />}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(reminder);
                      toast.success('Đã sao chép lời nhắc', 'Dán vào nhóm chat để nhắc người chưa có tài khoản.');
                    } catch {
                      toast.error('Không sao chép được');
                    }
                  }}
                >
                  Sao chép lời nhắc
                </Button>
                {mg.lastRemindAt && <small className="vt-hint">Nhắc lần cuối {fmtRelative(new Date(mg.lastRemindAt).toISOString())}</small>}
              </div>
            )}
          </div>
        </div>
      </section>

      {mg.claims.length > 0 && (
        <section className="vt-panel">
          <h3>Tên đã được nhận</h3>
          <ul className="vt-people">
            {mg.claims.map((c) => {
              const q = v.questions.find((x) => x.id === c.questionId);
              const label = q?.names?.find((n) => n.id === c.entryId)?.label ?? c.entryId;
              return (
                <li key={`${c.questionId}${c.entryId}`}>
                  <span className="vt-person">{label}</span>
                  {c.voterName && <small>bởi {c.voterName}</small>}
                  <button type="button" className="vt-linkbtn" onClick={() => act(`rel${c.entryId}`, () => votesApi.release(v.id, c.questionId, c.entryId), 'Đã nhả tên')}>
                    Nhả tên
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {!v.settings.anonymous && (
        <section className="vt-panel">
          <h3>Câu trả lời theo từng người</h3>
          {mg.answers.length ? (
            <div className="vt-table-wrap">
              <table className="vt-table">
                <thead>
                  <tr>
                    <th scope="col">Người bình chọn</th>
                    {v.questions.map((q) => (
                      <th key={q.id} scope="col" title={q.title}>
                        {q.title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {mg.answers.filter((a) => match(a.name)).map((a) => (
                    <tr key={a.voterId}>
                      <th scope="row">
                        {a.name}
                        <small>{fmtDateTime(new Date(a.at).toISOString())}</small>
                      </th>
                      {v.questions.map((q) => (
                        <td key={q.id}>{answerText(q, a.answers[q.id]) || '—'}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="vt-hint">Chưa có câu trả lời.</p>
          )}
        </section>
      )}

      <section className="vt-panel">
        <h3>Hoạt động</h3>
        {!mg.timeline.length && <p className="vt-hint">Chưa có hoạt động nào.</p>}
        <ol className="vt-timeline">
          {mg.timeline.map((t, i) => (
            <li key={i}>
              <time dateTime={new Date(t.at).toISOString()}>{fmtDateTime(new Date(t.at).toISOString())}</time>
              <span>{t.text}</span>
            </li>
          ))}
        </ol>
      </section>

      <Modal
        open={confirmDel}
        onClose={() => setConfirmDel(false)}
        size="sm"
        title="Xoá biểu quyết?"
        description="Biểu quyết và mọi bình chọn sẽ bị xoá vĩnh viễn, liên kết không mở được nữa."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDel(false)}>
              Huỷ
            </Button>
            <Button
              variant="danger"
              loading={busy === 'del'}
              onClick={async () => {
                setBusy('del');
                try {
                  await votesApi.remove(v.id);
                  toast.success('Đã xoá biểu quyết');
                  void qc.invalidateQueries({ queryKey: ['votes', 'list'] });
                  nav('/app/tools/votes');
                } catch (e) {
                  toast.error(toApiError(e).message);
                  setBusy('');
                }
              }}
            >
              Xoá vĩnh viễn
            </Button>
          </>
        }
      />
    </div>
  );
}
