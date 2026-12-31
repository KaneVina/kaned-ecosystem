import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEntityTitle } from '@/lib/pageTitle';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, CircleCheckBig, Layers, LayoutDashboard, Lightbulb, RotateCcw, Search, Settings2, Sparkles, Timer } from 'lucide-react';
import { STAFF_ROLES, type CertificateDto, type CertificateKind, type DeckDetailDto } from '@kaned/shared';
import { CompletionCelebration } from '@/features/certificates/CompletionCelebration';
import { useCertificateClaims } from '@/features/certificates/api';
import { PageHead } from '@/components/ui/Panel';
import { ErrorState, Skeleton } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { useSettingsSyncStatus } from './settingsSync';
import { useCopyGuard } from './copyGuard';
import { track } from './track';
import { fmtInt } from '@/lib/format';
import { cn } from '@/lib/cn';
import { useSubjectColor } from './colors';
import { useDeck, useDecks } from './api';
import { DeckContext, MODES, type BrowseState, type DeckCtx, type Mode, type StartOptions } from './context';
import {
  countsOf,
  DEFAULT_SETTINGS,
  newExam,
  poolOf,
  NO_SLICE,
  orderIds,
  setStudySettings,
  sfx,
  tryKeys,
  SOUND_KEYS,
  type SoundKind,
  useDeckModel,
  useDeckProgress,
  useStudySettings,
  type ExamSession,
  type FlipSession,
  type PracticeSession,
} from './model';
import { Overview } from './Overview';
import { Practice } from './Practice';
import { FlipCards } from './FlipCards';
import { Exam } from './Exam';
import { TipsView } from './TipsView';
import { Browse } from './Browse';
import { UnlockPanel, isLocked } from './UnlockDeck';
import { KeepDeck } from '@/features/offline/OfflineButton';
import { VaultError } from '@/features/offline/vault/crypto';
import { DeckMetaRow, DeckTitle, OutOfSourceDonuts } from './DeckHeader';
import { useHeaderLine } from '@/components/layout/pill/line';
import './decks.css';
import { Picker } from '@/components/ui/Picker';

const TABS: Array<{ mode: Mode; label: string; icon: typeof Layers }> = [
  { mode: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
  { mode: 'practice', label: 'Luyện tập', icon: CircleCheckBig },
  { mode: 'flip', label: 'Lật thẻ', icon: Layers },
  { mode: 'exam', label: 'Thi thử', icon: Timer },
  { mode: 'tips', label: 'Mẹo nhớ', icon: Lightbulb },
  { mode: 'browse', label: 'Tra cứu', icon: Search },
];


/** Pages that have study settings, in tab order. */
type SetMode = 'practice' | 'flip' | 'browse';
type SetFor = 'all' | SetMode;
const SET_FOR: Array<[SetMode, string]> = [
  ['practice', 'Luyện tập'],
  ['flip', 'Lật thẻ'],
  ['browse', 'Tra cứu'],
];
/** Seconds the learner can pick before a flip card turns over by itself. */
const FLIP_DELAYS = [3, 5, 8, 10, 15, 20] as const;
const SET_LABEL: Record<SetMode, string> = { practice: 'Luyện tập', flip: 'Lật thẻ', browse: 'Tra cứu' };

/** What happens after you answer, and which pages each one changes. */
const AFTER = [
  ['srs', 'Ôn lặp ngắt quãng', 'Chọn Chắc, Phân vân hoặc Đoán sau mỗi câu đúng. Câu chắc được hẹn ôn thưa dần, câu đoán hoặc sai quay lại sau 10 phút.', ['practice']],
  ['retry', 'Cho thử lại câu sai', 'Trả lời sai thì được chọn lại, chưa hiện đáp án đúng ngay.', ['practice']],
  ['tips', 'Hiện mẹo nhớ', 'Mẹo ghi nhớ và từ khoá nhận ra đáp án. Lưu ý về đáp án luôn hiện.', ['practice', 'flip', 'browse']],
  ['sim', 'Hiện câu dễ nhầm', 'Các câu gần giống kèm đáp án để so sánh.', ['practice', 'browse']],
] as const satisfies ReadonlyArray<readonly [string, string, string, readonly SetMode[]]>;

/** Each study sound, with what it is for. */
const SOUNDS: Array<[SoundKind, string, string]> = [
  ['ok', 'Trả lời đúng', 'Hai nốt sáng khi bạn chọn đúng.'],
  ['bad', 'Trả lời sai', 'Hai nốt trầm khi bạn chọn sai.'],
  ['flip', 'Lật thẻ', 'Tiếng sột soạt nhẹ khi thẻ lật.'],
  ['mark', 'Đánh dấu', 'Tiếng tách khi đánh dấu hoặc bỏ đánh dấu câu.'],
  ['key', 'Gõ phím bài PE', 'Tiếng gõ phím cơ khi viết câu trả lời PE.'],
  ['finish', 'Hoàn thành lượt học', 'Một đoạn nhạc ngắn khi bạn làm xong một lượt.'],
  ['cert', 'Nhận chứng nhận', 'Đoạn nhạc riêng, rộn ràng hơn khi bạn nhận chứng nhận.'],
];

/** The pages a setting changes, as small labels beside its name. */
function Where({ modes }: { modes: readonly SetMode[] }) {
  return (
    <span className="dk-where" aria-label={`Áp dụng cho ${modes.map((x) => SET_LABEL[x]).join(', ')}`}>
      {modes.map((x) => (
        <i key={x}>{SET_LABEL[x]}</i>
      ))}
    </span>
  );
}

const HINT_DECK = 'kd.setHint.deck.';
const HINT_SESSION = 'kd.setHint.session';
const readStore = (st: () => Storage, k: string) => {
  try {
    return st().getItem(k);
  } catch {
    return '1';
  }
};
const writeStore = (st: () => Storage, k: string) => {
  try {
    st().setItem(k, '1');
  } catch {
    /* storage blocked: the hint just shows again next time */
  }
};

/**
 * Points at the settings button the first time you open a deck, and once again
 * each new browser session, until you open the settings or put it off.
 */
function useSettingsHint(deckId: string) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!deckId) return;
    const fresh = !readStore(() => localStorage, HINT_DECK + deckId) || !readStore(() => sessionStorage, HINT_SESSION);
    if (!fresh) return;
    const t = window.setTimeout(() => setShow(true), 900);
    return () => window.clearTimeout(t);
  }, [deckId]);
  const dismiss = useCallback(() => {
    setShow(false);
    writeStore(() => localStorage, HINT_DECK + deckId);
    writeStore(() => sessionStorage, HINT_SESSION);
  }, [deckId]);
  return { show, dismiss };
}

export function DeckPage() {
  const { id = '', mode: rawMode } = useParams();
  const { data, isLoading, isError, error, refetch } = useDeck(id);
  useEntityTitle(data?.title);

  if (isLoading) {
    return (
      <div className="container dk-loading">
        <Skeleton style={{ height: 28, width: 260 }} />
        <Skeleton style={{ height: 40, width: '60%', marginTop: 14 }} />
        <Skeleton style={{ height: 320, marginTop: 28, borderRadius: 14 }} />
      </div>
    );
  }
  if (isError && (error as { code?: string } | null)?.code === 'DECK_LOCKED') return <LockedDeck id={id} onOpened={() => void refetch()} />;
  if (isError || !data) {
    return (
      <div className="container" style={{ paddingTop: 48 }}>
        <ErrorState title="Không mở được bộ đề" description={error instanceof VaultError ? `${error.message} Kết nối mạng rồi thử lại.` : 'Bộ đề có thể đã bị ẩn hoặc xoá.'} onRetry={() => void refetch()} />
      </div>
    );
  }
  const mode = (MODES as readonly string[]).includes(rawMode ?? '') ? (rawMode as Mode) : 'overview';
  // Keyed by deck: switching decks starts fresh sessions.
  return <DeckStudy key={data.id} deck={data} mode={mode} />;
}

/** A locked deck opened by link: the unlock screen in the page, the deck read from the list. */
function LockedDeck({ id, onOpened }: { id: string; onOpened: () => void }) {
  const { data: list, isLoading } = useDecks();
  const d = list?.find((x) => x.id === id);
  return (
    <div className="container dk-locked-page">
      <Link to="/app/flashcards" className="link dk-locked-back">
        <ChevronLeft className="ic ic-sm" />
        Ôn tập
      </Link>
      {isLoading ? (
        <Skeleton style={{ height: 360, borderRadius: 18 }} />
      ) : d && isLocked(d) ? (
        <div className="dk-locked-card">
          <UnlockPanel d={d} onOpened={onOpened} />
        </div>
      ) : (
        <ErrorState title="Bộ ôn tập đang khoá" description="Mở bằng chứng chỉ hoặc K-Key từ admin." onRetry={onOpened} />
      )}
    </div>
  );
}

function DeckStudy({ deck, mode }: { deck: DeckDetailDto; mode: Mode }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  useCopyGuard('.dk-page, main', user?.role !== 'ADMIN' && user?.role !== 'MODERATOR');
  const m = useDeckModel(deck);
  const progress = useDeckProgress(deck);
  const state = progress.state;
  const toast = useToast();
  const [settings, setSettingRaw] = useStudySettings();
  const syncStatus = useSettingsSyncStatus();
  const setSetting: typeof setSettingRaw = useCallback(
    (k, v) => {
      setSettingRaw(k, v);
      track(deck.id, 'setting', { key: k, value: v as string | number | boolean });
    },
    [setSettingRaw, deck.id],
  );
  // Which modes learners open, in order.
  useEffect(() => {
    track(deck.id, 'mode', { to: mode });
  }, [deck.id, mode]);
  // All questions green: the completion certificate, and the expert one once the subject is passed.
  const finished = useMemo(() => {
    const k = countsOf(m, state, settings.srs);
    return k.all > 0 && k.ok === k.all;
  }, [m, state, settings.srs]);
  const [won, setWon] = useState<{ created: CertificateKind[]; items: CertificateDto[] } | null>(null);
  useCertificateClaims(deck.id, finished, state, (r) => {
    if (r.created.length) sfx('cert');
    setWon(r);
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Which page the settings are shown for: the one you are on when it has settings, else all of them.
  const [setFor, setSetFor] = useState<SetFor>('all');
  const openSettings = () => {
    setSetFor(SET_FOR.some(([v]) => v === mode) ? (mode as SetFor) : 'all');
    setSettingsOpen(true);
    hint.dismiss();
  };
  const hint = useSettingsHint(deck.id);
  // The pointer opens towards whichever side has room: under a button on the right it opens leftwards.
  const hintAnchor = useRef<HTMLSpanElement>(null);
  const [hintLeft, setHintLeft] = useState(false);
  useEffect(() => {
    if (!hint.show) return;
    const r = hintAnchor.current?.getBoundingClientRect();
    // Open rightwards when the popover fits to the right of the button's left edge, else leftwards.
    if (r) setHintLeft(r.left + Math.min(330, window.innerWidth - 32) <= window.innerWidth - 12);
  }, [hint.show]);
  const vis = (md: readonly SetMode[]) => setFor === 'all' || md.includes(setFor);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetCode, setResetCode] = useState('');
  const resetOk = resetCode.trim().toLowerCase() === deck.subject.code.toLowerCase();

  const buildPractice = useCallback(
    (o: StartOptions = {}): PracticeSession => {
      const ch = o.ch ?? 0;
      const scope = o.scope ?? 'all';
      const order = o.order ?? 'seq';
      const slice = o.slice ?? NO_SLICE;
      const custom = o.custom ?? null;
      const ids = orderIds(m, custom ? custom.ids.slice() : poolOf(m, progress.state, ch, scope, settings.srs, slice), order);
      const idx = o.startId && ids.includes(o.startId) ? ids.indexOf(o.startId) : 0;
      return { ch, scope, slice, order, ids, idx, perm: {}, res: {}, custom, finished: false };
    },
    [m, progress.state, settings.srs],
  );
  const buildFlip = useCallback(
    (o: StartOptions = {}): FlipSession => {
      const ch = o.ch ?? 0;
      const scope = o.scope ?? 'all';
      const order = o.order ?? 'rand';
      const slice = o.slice ?? NO_SLICE;
      const custom = o.custom ?? null;
      const ids = orderIds(m, custom ? custom.ids.slice() : poolOf(m, progress.state, ch, scope, settings.srs, slice), order);
      return { ch, scope, slice, order, ids, idx: 0, know: [], again: [], perm: {}, custom };
    },
    [m, progress.state, settings.srs],
  );

  // Practice picks up where it stopped last time.
  const [practice, setPractice] = useState<PracticeSession>(() => {
    const pr = deck.state?.pr;
    return buildPractice(pr && m.QI.has(pr.id) ? { ch: pr.ch, startId: pr.id } : {});
  });
  const [flip, setFlip] = useState<FlipSession>(() => buildFlip());
  const [exam, setExam] = useState<ExamSession>(newExam);
  const [browse, setBrowse] = useState<BrowseState>({ q: '', ch: 0, scope: 'all', hide: false, limit: 40 });

  const go = useCallback(
    (next: Mode) => {
      // Keys like Space and A–D belong to the study card, not the tab just clicked.
      (document.activeElement as HTMLElement | null)?.blur?.();
      navigate(`/app/flashcards/${deck.id}${next === 'overview' ? '' : `/${next}`}`);
      window.scrollTo({ top: 0 });
    },
    [navigate, deck.id],
  );
  const startPractice = useCallback(
    (o?: StartOptions) => {
      const p = buildPractice(o);
      track(deck.id, 'filter', {
        ch: p.ch,
        scope: p.scope,
        order: p.order,
        term: p.slice.term ? `${p.slice.term.mode}:${p.slice.term.code}` : null,
        min: p.slice.min,
        kw: p.slice.kw?.trim() ? `${p.slice.kw.trim().slice(0, 60)}${p.slice.cs ? ' [Aa]' : ''}${p.slice.ww ? ' [ab]' : ''}${p.slice.kwIn === 'q' ? ' [đề bài]' : p.slice.kwIn === 'a' ? ' [đáp án]' : ''}` : null,
        tf: p.slice.tf ?? null,
        multi: p.slice.multi ?? null,
        custom: p.custom ? p.custom.ids.length : null,
        pool: p.ids.length,
      });
      setPractice(p);
    },
    [buildPractice, deck.id],
  );
  const startFlip = useCallback((o?: StartOptions) => setFlip(buildFlip(o)), [buildFlip]);

  // An exam in progress survives switching tabs, not closing the page.
  useEffect(() => {
    if (exam.phase !== 'run') return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
  return () => window.removeEventListener('beforeunload', warn);
  }, [exam.phase]);

  // A short fanfare when a session ends: practice finished, the last flip card rated, an exam handed in.
  const ended = useRef({ practice: practice.finished, flip: flip.ids.length > 0 && flip.idx >= flip.ids.length, exam: exam.phase });
  useEffect(() => {
    const flipDone = flip.ids.length > 0 && flip.idx >= flip.ids.length;
    const was = ended.current;
    if ((practice.finished && !was.practice) || (flipDone && !was.flip) || (exam.phase === 'result' && was.exam === 'run')) sfx('finish');
    ended.current = { practice: practice.finished, flip: flipDone, exam: exam.phase };
  }, [practice.finished, flip.idx, flip.ids.length, exam.phase]);

  // While studying, the header counts questions instead of the time.
  const at = mode === 'practice' && !practice.finished ? practice : mode === 'flip' && flip.idx < flip.ids.length ? flip : null;
  const total = at?.ids.length ?? 0;
  useHeaderLine(at && total ? { text: at === practice ? 'Câu' : 'Thẻ', strong: `${at.idx + 1}/${total}`, ring: (at.idx + 1) / total } : null);

  const ctx: DeckCtx = {
    deck,
    m,
    state,
    progress,
    settings,
    setSetting,
    practice,
    setPractice,
    flip,
    setFlip,
    exam,
    setExam,
    browse,
    setBrowse,
    startPractice,
    startFlip,
    go,
  };

  const counts = useMemo(() => countsOf(m, state, settings.srs), [m, state, settings.srs]);
  const staff = user && STAFF_ROLES.includes(user.role);
  const tipTotal = m.tips.size + m.warnings.length;
  const subject = deck.subject;
  const subjectTint = useSubjectColor(deck.subject.code);

  /** The "Hoàn tác" toast that is open, so it can be closed when the person leaves the deck or uses it. */
  const undoToast = useRef<number | null>(null);
  const closeUndo = useCallback(() => {
    if (undoToast.current !== null) toast.dismiss(undoToast.current);
    undoToast.current = null;
  }, [toast]);
  useEffect(() => closeUndo, [closeUndo]);

  const doReset = () => {
    // What the deck looked like before, so "Hoàn tác" can put it all back.
    const before = { state: progress.state, practice, flip, exam };
    track(deck.id, 'reset');
    progress.reset();
    setPractice(buildPractice());
    setFlip(buildFlip());
    setExam(newExam());
    setResetOpen(false);
    setResetCode('');
    setSettingsOpen(false);
    closeUndo();
    undoToast.current = toast.toast({
      tone: 'success',
      title: 'Đã xoá tiến độ bộ đề',
      description: 'Bạn có 10 giây để hoàn tác.',
      duration: 10_000,
      action: {
        label: 'Hoàn tác',
        onClick: () => {
          undoToast.current = null;
          progress.restore(before.state);
          setPractice(before.practice);
          setFlip(before.flip);
          setExam(before.exam);
          track(deck.id, 'reset_undo');
          toast.success('Đã khôi phục tiến độ');
        },
      },
    });
  };

  const atDefaults = (Object.keys(DEFAULT_SETTINGS) as Array<keyof typeof DEFAULT_SETTINGS>).every((k) => settings[k] === DEFAULT_SETTINGS[k]);
  const resetSettings = () => {
    const previous = settings;
    setStudySettings({ ...DEFAULT_SETTINGS });
    track(deck.id, 'setting', { key: 'defaults', value: true });
    toast.toast({
      tone: 'success',
      title: 'Đã đặt lại cài đặt',
      duration: 10_000,
      action: {
        label: 'Hoàn tác',
        onClick: () => {
          setStudySettings(previous);
          track(deck.id, 'setting', { key: 'defaults', value: false });
        },
      },
    });
  };

  return (
    <DeckContext.Provider value={ctx}>
      {won && <CompletionCelebration created={won.created} items={won.items} onClose={() => setWon(null)} />}
      <PageHead
        crumbs={[{ label: 'Tổng quan', to: '/app' }, { label: 'Luyện đề', to: '/app/flashcards' }, { label: subject.code }]}
        title={<DeckTitle title={deck.title} editTo={staff ? `/admin/decks?edit=${deck.id}` : null} />}
        description={
          <>
            <DeckMetaRow deck={deck} tint={subjectTint} />
            {deck.description && <span className="dk-desc clamp-2">{deck.description}</span>}
          </>
        }
        actions={
          <OutOfSourceDonuts deck={deck} />
        }
      >
        <div className="dk-tabrow">
          <div className="tabs dk-tabs" role="tablist" aria-label="Chế độ học">
            {TABS.map((t) => (
              <button key={t.mode} type="button" role="tab" aria-selected={mode === t.mode} onClick={() => go(t.mode)}>
                <t.icon className="ic ic-sm" />
                {t.label}
                {t.mode === 'practice' && counts.bad > 0 && <span className="count dk-count-bad">{fmtInt(counts.bad)}</span>}
                {t.mode === 'exam' && exam.phase === 'run' && <span className="count dk-count-live">Đang thi</span>}
                {t.mode === 'tips' && tipTotal > 0 && <span className="count">{fmtInt(tipTotal)}</span>}
                {t.mode === 'browse' && <span className="count">{fmtInt(m.Q.length)}</span>}
              </button>
            ))}
          </div>
          <KeepDeck id={deck.id} />
          <span ref={hintAnchor} className={cn('dk-settings-anchor', hint.show && 'is-hinting', hintLeft && 'is-left')}>
            <button type="button" className="btn btn-sm dk-settings-btn" onClick={openSettings} aria-label="Tùy chỉnh trải nghiệm" aria-describedby={hint.show ? 'dk-set-hint' : undefined}>
              <span className="dk-settings-ic" aria-hidden>
                <Settings2 className="ic ic-sm" />
              </span>
              <span className="dk-settings-label">Tùy chỉnh trải nghiệm</span>
            </button>
            {hint.show && (
              <span id="dk-set-hint" className="dk-set-hint" role="status">
                <span className="dk-set-hint-ic" aria-hidden>
                  <Sparkles className="ic ic-sm" />
                </span>
                <span className="dk-set-hint-txt">
                  <b>Chỉnh cách học ở đây</b>
                  <small>Kiểu màn hình, chế độ tập trung, mẹo nhớ, âm thanh, tự chuyển câu… Lưu theo tài khoản của bạn.</small>
                </span>
                <span className="dk-set-hint-acts">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={hint.dismiss}>
                    Để sau
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={openSettings}>
                    Mở tùy chỉnh
                  </button>
                </span>
              </span>
            )}
          </span>
        </div>
      </PageHead>

      <div className="container dk-body" key={mode}>
        {mode === 'overview' && <Overview />}
        {mode === 'practice' && <Practice />}
        {mode === 'flip' && <FlipCards />}
        {mode === 'exam' && <Exam />}
        {mode === 'tips' && <TipsView />}
        {mode === 'browse' && <Browse />}
      </div>

      <Modal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        size="xl"
        className="dk-set-modal"
        title="Tùy chỉnh trải nghiệm"
        description={
          user ? (
            <>
              Đồng bộ theo tài khoản của bạn trên mọi thiết bị.
              <span className={cn('dk-sync', syncStatus === 'offline' && 'is-off')} role="status" aria-live="polite">
                {syncStatus === 'saving' ? 'Đang lưu…' : syncStatus === 'synced' ? 'Đã đồng bộ' : syncStatus === 'offline' ? 'Chưa đồng bộ, sẽ thử lại' : ''}
              </span>
            </>
          ) : (
            'Áp dụng cho mọi bộ đề trên thiết bị này.'
          )
        }
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={resetSettings} disabled={atDefaults}>
              <RotateCcw className="ic ic-sm" />
              Đặt lại mặc định
            </button>
            <span className="spacer" />
            <button type="button" className="btn btn-primary" onClick={() => setSettingsOpen(false)}>
              Xong
            </button>
          </>
        }
      >
        <div className="dk-set-for" role="radiogroup" aria-label="Xem cài đặt cho">
          <span>Xem cài đặt cho</span>
          <span className="seg dk-seg">
            {(
              [['all', 'Tất cả'], ...SET_FOR] as Array<[SetFor, string]>
            ).map(([v, l]) => (
              <button key={v} type="button" role="radio" aria-checked={setFor === v} aria-pressed={setFor === v} onClick={() => setSetFor(v)}>
                {l}
                {v === mode && <i className="dk-set-here" title="Trang bạn đang mở" />}
              </button>
            ))}
          </span>
        </div>
        <div className="dk-settings">
          <div className="dk-set-col">
            {(vis(['practice', 'flip']) || vis(['practice'])) && (
              <section className="dk-set-group">
                <h4>Giao diện</h4>
                {vis(['practice', 'flip']) && (
                  <div className="dk-set-row">
                    <span>
                      <b>
                        Kiểu màn hình <Where modes={['practice', 'flip']} />
                      </b>
                      <small>Tối giản gom bộ lọc vào một nút, gộp tiến độ lên một thanh và thu gọn mẹo nhớ.</small>
                    </span>
                    <span className="dk-look-ctl">
                      <span className={settings.look === 'minimal' ? undefined : 'is-on'}>Nguyên bản</span>
                      <input
                        type="checkbox"
                        className="switch"
                        role="switch"
                        aria-label="Giao diện tối giản"
                        checked={settings.look === 'minimal'}
                        onChange={(e) => setSetting('look', e.target.checked ? 'minimal' : 'classic')}
                      />
                      <span className={settings.look === 'minimal' ? 'is-on' : undefined}>Tối giản</span>
                    </span>
                  </div>
                )}
                {vis(['flip']) && (
                  <div className="dk-set-row">
                    <span>
                      <b>
                        Mặt trước <Where modes={['flip']} />
                      </b>
                      <small>Mặt thẻ hiện ra trước. Chọn Đáp án để nhìn đáp án đúng rồi nhớ lại câu hỏi.</small>
                    </span>
                    <span className="dk-pill-select">
                      <Picker aria-label="Mặt trước của thẻ" value={settings.flipFront} onChange={(e) => setSetting('flipFront', e.target.value === 'a' ? 'a' : 'q')}>
                        <option value="q">Câu hỏi</option>
                        <option value="a">Đáp án</option>
                      </Picker>
                    </span>
                  </div>
                )}
                {vis(['practice']) && (
                  <label className="dk-set-row">
                    <span>
                      <b>
                        Chế độ EOS <Where modes={['practice']} />
                      </b>
                      <small>Câu tự luận PE chia đôi màn hình như phòng thi EOS: đề bên trái, câu hỏi và khung trả lời bên phải. Câu trắc nghiệm vẫn hiện như thường.</small>
                    </span>
                    <input type="checkbox" className="switch" checked={settings.eos} onChange={(e) => setSetting('eos', e.target.checked)} />
                  </label>
                )}
                {vis(['practice']) && (
                  <label className="dk-set-row">
                    <span>
                      <b>
                        Chế độ tập trung <Where modes={['practice']} />
                      </b>
                      <small>Thẻ câu hỏi nằm trên nền tối, ánh màu của nhãn và đáp án loang ra xung quanh như đèn nền.</small>
                    </span>
                    <input type="checkbox" className="switch" checked={settings.focus} onChange={(e) => setSetting('focus', e.target.checked)} />
                  </label>
                )}
              </section>
            )}

            {AFTER.some(([, , , md]) => vis(md)) && (
              <section className="dk-set-group">
                <h4>Sau khi trả lời</h4>
                {AFTER.filter(([, , , md]) => vis(md)).map(([k, t, d, md]) => (
                  <label key={k} className="dk-set-row">
                    <span>
                      <b>
                        {t} <Where modes={md} />
                      </b>
                      <small>{d}</small>
                    </span>
                    <input type="checkbox" className="switch" checked={settings[k]} onChange={(e) => setSetting(k, e.target.checked)} />
                  </label>
                ))}
              </section>
            )}

          </div>
          <div className="dk-set-col">
            {(vis(['practice']) || vis(['flip'])) && (
              <section className="dk-set-group">
                <h4>Tự động</h4>
                {vis(['practice']) && (
                  [
                    ['auto', 'autoDelay', 'Tự chuyển khi trả lời đúng', settings.srs ? 'Chuyển sau khi bạn chọn độ chắc chắn.' : 'Chuyển sang câu tiếp theo sau thời gian đã chọn.', [0.5, 1, 2, 3, 5]],
                    ['autoBad', 'autoBadDelay', 'Tự chuyển khi trả lời sai', 'Để đủ thời gian đọc đáp án đúng trước khi chuyển.', [2, 3, 4, 6, 8, 10]],
                  ] as const
                ).map(([k, dk, t, d, opts]) => (
                  <div key={k} className={cn('dk-set-row is-delay', settings[k] && 'is-open')}>
                    <b className="dk-set-t">
                      {t} <Where modes={['practice']} />
                    </b>
                    <input type="checkbox" className="switch" aria-label={t} checked={settings[k]} onChange={(e) => setSetting(k, e.target.checked)} />
                    <small className="dk-set-d">{k === 'autoBad' && settings.retry ? 'Cho thử lại câu sai đang bật: chỉ bắt đầu đếm sau khi bạn bấm Xem đáp án.' : d}</small>
                    <div className="dk-delay-wrap">
                      <span className="dk-delay" role="radiogroup" aria-label={`Thời gian chờ ${t.toLowerCase()}`}>
                        {opts.map((n) => (
                          <button key={n} type="button" role="radio" aria-checked={settings[dk] === n} className={cn(settings[dk] === n && 'is-on')} onClick={() => setSetting(dk, n)}>
                            {String(n).replace('.', ',')}s
                          </button>
                        ))}
                      </span>
                    </div>
                  </div>
                ))}
                {vis(['flip']) && (
                  <div className={cn('dk-set-row is-delay', settings.autoFlip && 'is-open')}>
                    <b className="dk-set-t">
                      Tự lật thẻ <Where modes={['flip']} />
                    </b>
                    <input type="checkbox" className="switch" aria-label="Tự lật thẻ" checked={settings.autoFlip} onChange={(e) => setSetting('autoFlip', e.target.checked)} />
                    <small className="dk-set-d">Thẻ tự lật sang mặt đáp án sau thời gian đã chọn. Bấm vào thẻ để lật sớm hơn.</small>
                    <div className="dk-delay-wrap">
                      <span className="dk-delay" role="radiogroup" aria-label="Thời gian chờ trước khi lật thẻ">
                        {FLIP_DELAYS.map((n) => (
                          <button key={n} type="button" role="radio" aria-checked={settings.autoFlipDelay === n} className={cn(settings.autoFlipDelay === n && 'is-on')} onClick={() => setSetting('autoFlipDelay', n)}>
                            {n}s
                          </button>
                        ))}
                      </span>
                    </div>
                  </div>
                )}
                {vis(['practice']) && (
                <label className="dk-set-row">
                  <span>
                    <b>
                      Giữ để chuyển câu <Where modes={['practice']} />
                    </b>
                    <small>Giữ chuột trái 0,5 giây trên thẻ câu hỏi: nửa trái về câu trước, nửa phải sang câu tiếp. Mỗi lần giữ chỉ chuyển 1 câu.</small>
                  </span>
                  <input type="checkbox" className="switch" checked={settings.holdNav} onChange={(e) => setSetting('holdNav', e.target.checked)} />
                </label>
                )}
                {vis(['practice']) && <p className="dk-set-note">Khi đang đếm để tự chuyển, bấm Ở lại câu này để dừng.</p>}
              </section>
            )}

            <section className="dk-set-group dk-sound">
              <h4>Âm thanh</h4>
              <label className="dk-set-row">
                <span>
                  <b>Bật âm thanh</b>
                  <small>Âm thanh nhỏ khi học. Không phát trước khi bạn bấm hoặc gõ phím trên trang.</small>
                </span>
                <input type="checkbox" className="switch" checked={settings.sound} onChange={(e) => setSetting('sound', e.target.checked)} />
              </label>
              <div className={cn('dk-set-row dk-vol', !settings.sound && 'is-off')}>
                <label htmlFor="dk-vol">
                  <b>Âm lượng</b>
                </label>
                <input
                  id="dk-vol"
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  disabled={!settings.sound}
                  value={Math.round(settings.soundVolume * 100)}
                  onChange={(e) => setSetting('soundVolume', Number(e.target.value) / 100)}
                  aria-valuetext={`${Math.round(settings.soundVolume * 100)}%`}
                />
                <output htmlFor="dk-vol">{Math.round(settings.soundVolume * 100)}%</output>
              </div>
              {SOUNDS.map(([k, t, d]) => (
                <div key={k} className={cn('dk-set-row dk-snd', !settings.sound && 'is-off')}>
                  <span>
                    <b>{t}</b>
                    <small>{d}</small>
                  </span>
                  <button type="button" className="btn btn-ghost btn-sm dk-snd-try" onClick={() => (k === 'key' ? tryKeys() : sfx(k, { force: true }))} aria-label={`Nghe thử: ${t}`}>
                    Nghe thử
                  </button>
                  <input
                    type="checkbox"
                    className="switch"
                    aria-label={t}
                    disabled={!settings.sound}
                    checked={settings[SOUND_KEYS[k]]}
                    onChange={(e) => setSetting(SOUND_KEYS[k], e.target.checked)}
                  />
                </div>
              ))}
            </section>

            <section className="dk-set-group is-danger">
              <h4>Dữ liệu</h4>
              <div className="dk-set-row">
                <span>
                  <b>Xoá tiến độ bộ đề này</b>
                  <small>Xoá câu đã làm, câu đánh dấu và lịch sử thi thử. Bạn có 10 giây để hoàn tác sau khi xoá.</small>
                </span>
                <button type="button" className="btn btn-danger btn-sm" onClick={() => setResetOpen(true)}>
                  Xoá tiến độ
                </button>
              </div>
            </section>
          </div>
        </div>
      </Modal>

      <Modal
        open={resetOpen}
        onClose={() => {
          setResetOpen(false);
          setResetCode('');
        }}
        size="sm"
        title="Xoá tiến độ bộ đề?"
        description="Câu đã làm, câu đánh dấu và lịch sử thi thử của bộ đề này sẽ bị xoá. Chứng chỉ đã nhận vẫn được giữ nguyên. Bạn có 10 giây để hoàn tác sau khi xoá."
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setResetOpen(false);
                setResetCode('');
              }}
            >
              Huỷ
            </button>
            <button type="button" className="btn btn-danger" disabled={!resetOk} onClick={doReset}>
              Xoá tiến độ
            </button>
          </>
        }
      >
        <form
          className="dk-reset-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (resetOk) doReset();
          }}
        >
          <label htmlFor="dk-reset-code">
            Nhập mã môn <b>{deck.subject.code}</b> để xác nhận
          </label>
          <input
            id="dk-reset-code"
            className="input"
            autoComplete="off"
            autoFocus
            value={resetCode}
            onChange={(e) => setResetCode(e.target.value)}
            placeholder={deck.subject.code}
          />
        </form>
      </Modal>
    </DeckContext.Provider>
  );
}
