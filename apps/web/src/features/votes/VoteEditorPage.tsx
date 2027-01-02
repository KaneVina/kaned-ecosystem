import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Copy, GripVertical, Plus, Save, Send, Trash2, X } from 'lucide-react';
import {
  DEFAULT_VOTE_SETTINGS,
  VOTE_MAX_CHOICES,
  VOTE_MAX_QUESTIONS,
  VOTE_QUESTION_LABELS,
  VOTE_QUESTION_TYPES,
  VOTE_TITLE_MAX,
  isChoiceType,
  voteInputSchema,
  type VoteDto,
  type VoteInput,
  type VoteQuestion,
  type VoteQuestionType,
  type VoteSettings,
} from '@kaned/shared';
import { Button } from '@/components/ui/Button';
import { Field, Input } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { PageHead } from '@/components/ui/Panel';
import { ErrorState, Skeleton } from '@/components/ui/Feedback';
import { toApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useToast } from '@/providers/ToastProvider';
import { useTaskGroups } from '@/features/timetable/tasks/api';
import { MeetConfigEditor, freshMeetConfig } from '@/features/meet/MeetConfig';
import { votesApi } from './api';
import './votes.css';
import { Picker } from '@/components/ui/Picker';

const rid = () => Math.random().toString(36).slice(2, 10);
const DRAFT_KEY = (id: string) => `vote:draft:${id}`;

interface Draft {
  title: string;
  description: string;
  questions: VoteQuestion[];
  settings: VoteSettings;
  /** datetime-local value, Vietnam time as the person typed it. */
  deadline: string;
  communityId: string;
}

const newQuestion = (type: VoteQuestionType): VoteQuestion => ({
  id: `q${rid()}`,
  type,
  title: type === 'meet' ? 'Chọn thời gian họp' : type === 'who' ? 'Bạn là ai?' : '',
  description: '',
  required: type === 'meet' || type === 'who',
  choices: isChoiceType(type) ? [{ id: `c${rid()}`, label: '' }, { id: `c${rid()}`, label: '' }] : undefined,
  allowOther: false,
  maxPick: 0,
  meet: type === 'meet' ? freshMeetConfig() : undefined,
  names: type === 'who' ? [] : undefined,
  allowNotListed: false,
});

const fresh = (): Draft => ({ title: '', description: '', questions: [newQuestion('single')], settings: { ...DEFAULT_VOTE_SETTINGS }, deadline: '', communityId: '' });
const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '');
const fromVote = (v: VoteDto): Draft => ({ title: v.title, description: v.description, questions: v.questions, settings: v.settings, deadline: toLocal(v.deadline), communityId: v.communityId ?? '' });

export default function VoteEditorPage() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ['votes', 'edit', id], queryFn: () => votesApi.get(id!), enabled: Boolean(id) });
  if (id && q.isLoading)
    return (
      <div className="container" aria-busy="true">
        <Skeleton style={{ height: 420, marginTop: 24, borderRadius: 14 }} />
      </div>
    );
  if (id && (q.isError || !q.data))
    return (
      <div className="container">
        <ErrorState description={toApiError(q.error).message} onRetry={() => q.refetch()} />
      </div>
    );
  return <Editor key={id ?? 'new'} existing={q.data?.vote} locked={q.data?.locked ?? false} />;
}

function Editor({ existing, locked }: { existing?: VoteDto; locked: boolean }) {
  const toast = useToast();
  const nav = useNavigate();
  const qc = useQueryClient();
  const groups = useTaskGroups();
  const key = DRAFT_KEY(existing?.id ?? 'new');
  const initial = useMemo(() => (existing ? fromVote(existing) : fresh()), [existing]);
  const [d, setD] = useState<Draft>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) return { ...initial, ...(JSON.parse(raw) as Partial<Draft>) };
    } catch {
      /* storage off */
    }
    return initial;
  });
  const [restored] = useState(() => {
    try {
      return Boolean(localStorage.getItem(key));
    } catch {
      return false;
    }
  });
  const [busy, setBusy] = useState<'' | 'draft' | 'open'>('');
  const [showErrors, setShowErrors] = useState(false);
  const [discard, setDiscard] = useState(false);
  const saved = useRef(false);
  const dirty = JSON.stringify(d) !== JSON.stringify(initial);

  // Draft autosave on this device.
  useEffect(() => {
    if (!dirty) return;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(key, JSON.stringify(d));
      } catch {
        /* storage off */
      }
    }, 400);
    return () => clearTimeout(t);
  }, [d, dirty, key]);
  // Closing the tab does not ask: what is not written yet is written on the way out, and is there on coming back.
  useEffect(() => {
    if (!dirty) return;
    const keep = () => {
      try {
        if (!saved.current) localStorage.setItem(key, JSON.stringify(d));
      } catch {
        /* storage off */
      }
    };
    window.addEventListener('pagehide', keep);
    return () => window.removeEventListener('pagehide', keep);
  }, [d, dirty, key]);

  const patch = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const setQ = (i: number, p: Partial<VoteQuestion>) => setD((x) => ({ ...x, questions: x.questions.map((q, k) => (k === i ? { ...q, ...p } : q)) }));
  const moveQ = (i: number, by: number) =>
    setD((x) => {
      const qs = [...x.questions];
      const j = i + by;
      if (j < 0 || j >= qs.length) return x;
      [qs[i], qs[j]] = [qs[j]!, qs[i]!];
      return { ...x, questions: qs };
    });
  const lockedIds = new Set(locked ? (existing?.questions ?? []).map((q) => q.id) : []);

  const input = (status: 'draft' | 'open'): VoteInput => ({
    title: d.title,
    description: d.description,
    questions: d.questions.map((q) => ({
      ...q,
      choices: isChoiceType(q.type) ? q.choices : undefined,
      meet: q.type === 'meet' ? q.meet : undefined,
      names: q.type === 'who' ? (q.names ?? []).filter((n) => n.label.trim()) : undefined,
    })),
    settings: d.settings,
    deadline: d.deadline ? new Date(d.deadline).toISOString() : null,
    communityId: d.communityId || null,
    status,
  });
  const parsed = voteInputSchema.safeParse(input('open'));
  const issues = parsed.success ? [] : parsed.error.issues;
  const issueAt = (path: Array<string | number>) => issues.find((i) => path.every((p, k) => i.path[k] === p))?.message;
  const pastDeadline = d.deadline && new Date(d.deadline).getTime() <= Date.now();

  const save = async (status: 'draft' | 'open') => {
    setShowErrors(true);
    if (!parsed.success && status === 'open') {
      toast.error('Còn chỗ chưa hợp lệ', issues[0]?.message);
      document.querySelector('.vt-ed .field.invalid, .vt-ed .vt-ed-err')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (pastDeadline) return toast.error('Hạn chót phải ở tương lai');
    setBusy(status);
    try {
      const body = input(status);
      const out = existing ? await votesApi.update(existing.id, body) : await votesApi.create(body);
      saved.current = true;
      localStorage.removeItem(key);
      void qc.invalidateQueries({ queryKey: ['votes'] });
      toast.success(status === 'draft' ? 'Đã lưu bản nháp' : existing && existing.status !== 'draft' ? 'Đã lưu thay đổi' : 'Đã mở biểu quyết', status === 'open' ? 'Gửi liên kết cho mọi người để bình chọn.' : undefined);
      nav(out.status === 'draft' ? '/app/tools/votes' : `/m/${out.slug}`);
    } catch (e) {
      toast.error(toApiError(e).message);
    } finally {
      setBusy('');
    }
  };

  const isDraft = !existing || existing.status === 'draft';
  return (
    <>
      <PageHead
        crumbs={[{ label: 'Công cụ' }, { label: 'Biểu quyết cộng đồng', to: '/app/tools/votes' }, { label: existing ? 'Sửa biểu quyết' : 'Tạo biểu quyết' }]}
        title={existing ? 'Sửa biểu quyết' : 'Tạo biểu quyết'}
        description="Thêm câu hỏi như Google Forms: một hay nhiều lựa chọn, trả lời ngắn, đánh giá sao, chọn thời gian họp hoặc “Bạn là ai”. Biểu quyết tự xóa vĩnh viễn sau 7 ngày kể từ khi tạo."
      />
      <div className="container vt-ed">
        {restored && (
          <p className="vt-note">
            Đã khôi phục bản nháp chưa lưu trên máy này.{' '}
            <button
              type="button"
              className="vt-linkbtn"
              onClick={() => {
                localStorage.removeItem(key);
                setD(initial);
              }}
            >
              Bỏ bản nháp
            </button>
          </p>
        )}
        {locked && <p className="vt-note">Đã có người bình chọn: chỉ sửa được chữ và thêm phương án mới, không xoá hay đổi loại câu hỏi.</p>}
        <div className="vt-ed-grid">
          <div className="vt-ed-main">
            <section className="vt-ed-card">
              <Field label="Tiêu đề" required error={showErrors ? issueAt(['title']) : undefined}>
                <Input value={d.title} onChange={(e) => patch({ title: e.target.value })} maxLength={VOTE_TITLE_MAX} placeholder="Ví dụ: Chọn địa điểm đi chơi cuối kỳ" />
              </Field>
              <small className={cn('vt-count', d.title.length > VOTE_TITLE_MAX * 0.9 && 'is-near')}>
                {d.title.length}/{VOTE_TITLE_MAX}
              </small>
              <Field label="Mô tả" hint="Không bắt buộc">
                <textarea className="textarea" rows={3} maxLength={2000} value={d.description} onChange={(e) => patch({ description: e.target.value })} placeholder="Thêm thông tin cho người bình chọn" />
              </Field>
            </section>

            <ol className="vt-ed-qs">
              {d.questions.map((q, i) => (
                <QuestionEditor
                  key={q.id}
                  q={q}
                  i={i}
                  total={d.questions.length}
                  locked={lockedIds.has(q.id)}
                  original={existing?.questions.find((x) => x.id === q.id)}
                  error={showErrors ? issues.find((x) => x.path[0] === 'questions' && x.path[1] === i)?.message : undefined}
                  onChange={(p) => setQ(i, p)}
                  onMove={(by) => moveQ(i, by)}
                  onDuplicate={() => setD((x) => ({ ...x, questions: [...x.questions.slice(0, i + 1), { ...q, id: `q${rid()}`, choices: q.choices?.map((c) => ({ ...c, id: `c${rid()}` })), names: q.names?.map((n) => ({ ...n, id: `n${rid()}` })) }, ...x.questions.slice(i + 1)] }))}
                  onDelete={() => setD((x) => ({ ...x, questions: x.questions.filter((_, k) => k !== i) }))}
                />
              ))}
            </ol>
            {!locked && d.questions.length < VOTE_MAX_QUESTIONS && <AddQuestion has={d.questions} onAdd={(t) => setD((x) => ({ ...x, questions: [...x.questions, newQuestion(t)] }))} />}
          </div>

          <aside className="vt-ed-side">
            <section className="vt-ed-card">
              <h3>Hạn chót</h3>
              <Field label="Tự đóng lúc" hint="Để trống nếu không có hạn" error={pastDeadline ? 'Chọn thời điểm sau bây giờ' : undefined}>
                <input type="datetime-local" className="input" value={d.deadline} onChange={(e) => patch({ deadline: e.target.value })} min={toLocal(new Date().toISOString())} />
              </Field>
              <div className="mt-chips">
                {[
                  ['1 ngày', 1],
                  ['3 ngày', 3],
                  ['1 tuần', 7],
                ].map(([l, n]) => (
                  <button key={l} type="button" className="mt-chip" onClick={() => patch({ deadline: toLocal(new Date(Date.now() + Number(n) * 86_400_000).toISOString()) })}>
                    {l}
                  </button>
                ))}
                {d.deadline && (
                  <button type="button" className="mt-chip" onClick={() => patch({ deadline: '' })}>
                    Bỏ hạn
                  </button>
                )}
              </div>
            </section>
            <section className="vt-ed-card">
              <h3>Nhóm</h3>
              <Field label="Gửi cho nhóm" hint="Thành viên nhóm được thông báo và bạn biết ai chưa bình chọn.">
                <Picker className="input" value={d.communityId} onChange={(e) => patch({ communityId: e.target.value })}>
                  <option value="">Không gắn nhóm (chỉ chia sẻ liên kết)</option>
                  {(groups.data ?? []).map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </Picker>
              </Field>
            </section>
            <section className="vt-ed-card">
              <h3>Cài đặt</h3>
              {(
                [
                  ['pinned', 'Ghim lên đầu danh sách', 'Hiện trước các biểu quyết khác của nhóm.'],
                  ['votersAddOptions', 'Cho thêm phương án', 'Người bình chọn thêm được phương án mới.'],
                  ['hideResultsUntilVoted', 'Ẩn kết quả khi chưa bình chọn', 'Chỉ thấy kết quả sau khi đã bình chọn.'],
                  ['showResults', 'Cho mọi người xem kết quả', 'Tắt: chỉ bạn xem được kết quả.'],
                  ['anonymous', 'Ẩn danh', 'Không ai, kể cả bạn, biết ai chọn gì. Không thể tắt sau khi có bình chọn.'],
                  ['allowChange', 'Cho đổi bình chọn', 'Đổi được đến khi biểu quyết đóng.'],
                ] as Array<[keyof VoteSettings, string, string]>
              ).map(([k, t, h]) => (
                <label key={k} className="vt-set-row">
                  <span>
                    <b>{t}</b>
                    <small>{h}</small>
                  </span>
                  <input type="checkbox" className="switch" checked={d.settings[k]} disabled={k === 'anonymous' && locked && existing?.settings.anonymous} onChange={(e) => patch({ settings: { ...d.settings, [k]: e.target.checked } })} />
                </label>
              ))}
              <p className="vt-hint">Giới hạn số phương án mỗi người được chọn nằm trong từng câu “Nhiều lựa chọn”.</p>
            </section>
          </aside>
        </div>
        <div className="vt-ed-bar">
          <span className="vt-ed-bar-info">{dirty ? 'Chưa lưu · bản nháp được giữ trên máy này' : 'Không có thay đổi'}</span>
          <Button variant="ghost" onClick={() => (dirty ? setDiscard(true) : nav(-1))}>
            Huỷ
          </Button>
          {isDraft && (
            <Button variant="secondary" icon={<Save className="ic ic-sm" />} loading={busy === 'draft'} disabled={!d.title.trim() || Boolean(busy)} onClick={() => save('draft')}>
              Lưu nháp
            </Button>
          )}
          <Button icon={<Send className="ic ic-sm" />} loading={busy === 'open'} disabled={Boolean(busy)} onClick={() => save('open')}>
            {isDraft ? 'Đăng biểu quyết' : 'Lưu thay đổi'}
          </Button>
        </div>
      </div>

      <Modal
        open={discard}
        onClose={() => setDiscard(false)}
        size="sm"
        title="Bỏ các thay đổi?"
        description="Những gì bạn vừa nhập sẽ không được lưu lên Kaned."
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setDiscard(false)}
            >
              Ở lại
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                localStorage.removeItem(key);
                saved.current = true;
                setDiscard(false);
                nav('/app/tools/votes');
              }}
            >
              Bỏ thay đổi
            </Button>
          </>
        }
      />
    </>
  );
}

function AddQuestion({ has, onAdd }: { has: VoteQuestion[]; onAdd: (t: VoteQuestionType) => void }) {
  return (
    <div className="vt-ed-add" role="group" aria-label="Thêm câu hỏi">
      <span>
        <Plus className="ic ic-sm" />
        Thêm câu hỏi
      </span>
      {VOTE_QUESTION_TYPES.filter((t) => t !== 'who' || !has.some((q) => q.type === 'who')).map((t) => (
        <button key={t} type="button" className="mt-chip" onClick={() => onAdd(t)}>
          {VOTE_QUESTION_LABELS[t]}
        </button>
      ))}
    </div>
  );
}

function QuestionEditor({
  q,
  i,
  total,
  locked,
  original,
  error,
  onChange,
  onMove,
  onDuplicate,
  onDelete,
}: {
  q: VoteQuestion;
  i: number;
  total: number;
  locked: boolean;
  original?: VoteQuestion;
  error?: string;
  onChange: (p: Partial<VoteQuestion>) => void;
  onMove: (by: number) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const keptChoices = new Set(locked ? (original?.choices ?? []).map((c) => c.id) : []);
  const keptNames = new Set(locked ? (original?.names ?? []).map((c) => c.id) : []);
  const setType = (t: VoteQuestionType) => {
    if (t === q.type) return;
    const base = newQuestion(t);
    onChange({ type: t, choices: isChoiceType(t) ? (q.choices?.length ? q.choices : base.choices) : undefined, meet: t === 'meet' ? (q.meet ?? base.meet) : undefined, names: t === 'who' ? (q.names ?? []) : undefined, maxPick: t === 'multiple' ? q.maxPick : 0 });
  };
  const [namesText, setNamesText] = useState('');
  return (
    <li className={cn('vt-ed-card vt-ed-q', error && 'has-err')}>
      <div className="vt-ed-q-head">
        <GripVertical className="ic ic-sm vt-grip" aria-hidden />
        <b>Câu {i + 1}</b>
        <Picker className="input vt-ed-type" aria-label="Loại câu hỏi" value={q.type} disabled={locked} onChange={(e) => setType(e.target.value as VoteQuestionType)}>
          {VOTE_QUESTION_TYPES.map((t) => (
            <option key={t} value={t}>
              {VOTE_QUESTION_LABELS[t]}
            </option>
          ))}
        </Picker>
        <span className="spacer" />
        <button type="button" className="icon-btn" aria-label="Chuyển lên" disabled={i === 0} onClick={() => onMove(-1)}>
          <ArrowUp className="ic ic-sm" />
        </button>
        <button type="button" className="icon-btn" aria-label="Chuyển xuống" disabled={i === total - 1} onClick={() => onMove(1)}>
          <ArrowDown className="ic ic-sm" />
        </button>
        <button type="button" className="icon-btn" aria-label="Nhân bản câu hỏi" disabled={locked} onClick={onDuplicate}>
          <Copy className="ic ic-sm" />
        </button>
        <button type="button" className="icon-btn" aria-label="Xoá câu hỏi" disabled={locked || total === 1} onClick={onDelete}>
          <Trash2 className="ic ic-sm" />
        </button>
      </div>
      <Input value={q.title} onChange={(e) => onChange({ title: e.target.value })} maxLength={300} placeholder="Nội dung câu hỏi" aria-label={`Câu hỏi ${i + 1}`} invalid={Boolean(error && !q.title.trim())} />
      <Input value={q.description ?? ''} onChange={(e) => onChange({ description: e.target.value })} maxLength={1000} placeholder="Mô tả thêm (không bắt buộc)" aria-label="Mô tả câu hỏi" sizeVariant="sm" />

      {isChoiceType(q.type) && (
        <div className="vt-ed-choices">
          {(q.choices ?? []).map((c, k) => (
            <div key={c.id} className="vt-ed-choice">
              <span className={cn('vt-ed-mark', q.type === 'multiple' && 'is-box')} aria-hidden />
              <Input
                value={c.label}
                onChange={(e) => onChange({ choices: q.choices!.map((x) => (x.id === c.id ? { ...x, label: e.target.value } : x)) })}
                maxLength={200}
                placeholder={`Phương án ${k + 1}`}
                aria-label={`Phương án ${k + 1}`}
                sizeVariant="sm"
              />
              <button type="button" className="icon-btn" aria-label="Lên" disabled={k === 0} onClick={() => {
                const cs = [...q.choices!];
                [cs[k - 1], cs[k]] = [cs[k]!, cs[k - 1]!];
                onChange({ choices: cs });
              }}>
                <ArrowUp className="ic ic-xs" />
              </button>
              <button type="button" className="icon-btn" aria-label={`Xoá phương án ${k + 1}`} disabled={(q.choices?.length ?? 0) <= 2 || keptChoices.has(c.id)} onClick={() => onChange({ choices: q.choices!.filter((x) => x.id !== c.id) })}>
                <X className="ic ic-sm" />
              </button>
            </div>
          ))}
          <div className="vt-ed-choice-acts">
            {(q.choices?.length ?? 0) < VOTE_MAX_CHOICES && (
              <button type="button" className="vt-linkbtn" onClick={() => onChange({ choices: [...(q.choices ?? []), { id: `c${rid()}`, label: '' }] })}>
                <Plus className="ic ic-xs" />
                Thêm phương án
              </button>
            )}
            <label className="vt-check">
              <input type="checkbox" checked={Boolean(q.allowOther)} disabled={locked && original?.allowOther} onChange={(e) => onChange({ allowOther: e.target.checked })} />
              Thêm lựa chọn “Khác”
            </label>
            {q.type === 'multiple' && (
              <label className="vt-check">
                Chọn tối đa
                <Picker className="input vt-ed-max" value={q.maxPick ?? 0} onChange={(e) => onChange({ maxPick: Number(e.target.value) })} aria-label="Số phương án tối đa mỗi người được chọn">
                  <option value={0}>Không giới hạn</option>
                  {Array.from({ length: Math.max(1, (q.choices?.length ?? 2) + (q.allowOther ? 1 : 0)) }, (_, n) => n + 1).map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </Picker>
              </label>
            )}
          </div>
        </div>
      )}

      {q.type === 'meet' && q.meet && <MeetConfigEditor idPrefix={q.id} value={q.meet} locked={locked} onChange={(meet) => onChange({ meet })} />}

      {q.type === 'who' && (
        <div className="vt-ed-who">
          <p className="vt-hint">Mỗi người chọn tên mình và đặt mã PIN. Mỗi tên chỉ một người nhận; bạn nhả tên được trong phần quản lý.</p>
          <ul className="vt-ed-names">
            {(q.names ?? []).map((n) => (
              <li key={n.id}>
                <Input value={n.label} onChange={(e) => onChange({ names: q.names!.map((x) => (x.id === n.id ? { ...x, label: e.target.value } : x)) })} maxLength={60} aria-label="Tên" sizeVariant="sm" />
                <button type="button" className="icon-btn" aria-label={`Xoá ${n.label}`} disabled={keptNames.has(n.id)} onClick={() => onChange({ names: q.names!.filter((x) => x.id !== n.id) })}>
                  <X className="ic ic-sm" />
                </button>
              </li>
            ))}
          </ul>
          <textarea className="textarea" rows={3} value={namesText} onChange={(e) => setNamesText(e.target.value)} placeholder="Dán danh sách tên, mỗi dòng một người" aria-label="Thêm tên, mỗi dòng một người" />
          <Button
            size="sm"
            variant="secondary"
            icon={<Plus className="ic ic-sm" />}
            disabled={!namesText.trim()}
            onClick={() => {
              const have = new Set((q.names ?? []).map((n) => n.label.trim().toLowerCase()));
              const add = namesText
                .split(/\r?\n|,/)
                .map((x) => x.trim().slice(0, 60))
                .filter((x) => x && !have.has(x.toLowerCase()) && (have.add(x.toLowerCase()), true));
              onChange({ names: [...(q.names ?? []), ...add.map((label) => ({ id: `n${rid()}`, label }))] });
              setNamesText('');
            }}
          >
            Thêm vào danh sách
          </Button>
          <label className="vt-check">
            <input type="checkbox" checked={Boolean(q.allowNotListed)} onChange={(e) => onChange({ allowNotListed: e.target.checked })} />
            Cho chọn “Tên của tôi không có trong danh sách”
          </label>
        </div>
      )}

      <div className="vt-ed-q-foot">
        <label className="vt-check">
          <input type="checkbox" checked={q.required} onChange={(e) => onChange({ required: e.target.checked })} />
          Bắt buộc
        </label>
        {error && (
          <span className="vt-ed-err" role="alert">
            {error}
          </span>
        )}
      </div>
    </li>
  );
}


