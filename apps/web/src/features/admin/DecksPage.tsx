import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Activity, Award, Check, CircleAlert, Copy, KeyRound, Lock, X, Download, Users, Eye, EyeOff, FileText, FileUp, Layers, Pencil, Plus, Trash2, TriangleAlert, Upload } from 'lucide-react';
import { DECK_TEMPLATE, chapterTag, joinDeckSource, parseDeck, splitDeckSource, type AdminDeckDto, type DeckStatus } from '@kaned/shared';
import PE_GUIDE from '../../../../../docs/deck-format-pe.md?raw';
import { SearchSelect } from '@/components/ui/SearchSelect';
import { useSubjects, useUniversities } from '@/features/catalog/queries';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { toApiError } from '@/lib/api';
import { VisibilityFields } from './VisibilityFields';
import { DeckActivitySheet } from './DeckActivitySheet';
import { VisibilityBadge } from '@/components/library/VisibilityBadge';
import type { Visibility } from '@kaned/shared';
import { cn } from '@/lib/cn';
import { LatestTerm } from '@/features/decks/LatestTerm';
import { fmtDate, fmtDateTime, fmtInt, fmtRelative } from '@/lib/format';
import { Avatar } from '@/components/ui/Avatar';
import { useCreateDeck, useDeckAdmin, useDeckLearners, useDecksAdmin, useDeleteDeck, useUpdateDeck } from './api';
import { ActionMenu, AdminHead, ConfirmDialog, EmptyBlock, EmptyRow, SearchBox, Sheet, TableSkeleton, UniMark, useDebounced, type ConfirmState } from './ui';
import { useAdminCrumbs } from './AdminShell';
import { DeckKeyDialog, DeckKeyPanel } from './DeckKeyPanel';
import { peClashes, peStart, renumberPe } from './peNumbers';

type Part = 'fe' | 'pe';
/** A PE file written without its "# PE" heading: papers ("## Đề 1: …") and no chapters. */
const looksLikePe = (text: string) => /^##\s+đ[ềeế]\s*\d*\s*[:.\-–]/im.test(text) && !/^#\s+\S/m.test(text);
const PARTS: Array<{ key: Part; tag: string; label: string }> = [
  { key: 'fe', tag: 'FE', label: 'File FE' },
  { key: 'pe', tag: 'PE', label: 'File PE' },
];

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const fileName = (d: { subject: { code: string }; title: string }, part?: 'fe' | 'pe') =>
  `${d.subject.code}-${d.title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
    .slice(0, 50)}${part ? `-${part}` : ''}.md`;

/**
 * Bộ đề ôn tập: study decks for the "Luyện đề" module, each one a Kaned
 * deck file (.md) attached to a subject.
 */
export function DecksPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const query = useDebounced(q);
  const { data = [], isLoading } = useDecksAdmin({ q: query || undefined });
  const update = useUpdateDeck();
  const remove = useDeleteDeck();
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [learnersOf, setLearnersOf] = useState<AdminDeckDto | null>(null);
  const [activityOf, setActivityOf] = useState<AdminDeckDto | null>(null);
  const editing = params.get('edit');
  const creating = params.get('new') === '1';
  const [keyOf, setKeyOf] = useState<AdminDeckDto | null>(null);
  useAdminCrumbs([{ label: 'Bộ đề ôn tập' }]);

  const close = () => setParams({}, { replace: true });
  const learners = data.reduce((s, d) => s + d.learners, 0);

  return (
    <>
      <AdminHead
        title="Bộ đề ôn tập"
        count={data.length}
        description="Bộ đề cho mục Luyện đề. Mỗi bộ đề là một file .md theo định dạng Kaned, gắn với một môn học."
        actions={
          <>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => download('mau-bo-de-kaned.md', DECK_TEMPLATE)}>
              <Download className="ic ic-sm" />
              Tải file mẫu
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => download('huong-dan-viet-PE-kaned.md', PE_GUIDE)} title="Đưa file này cho AI kèm đề PE gốc để soạn phần PE">
              <Download className="ic ic-sm" />
              Hướng dẫn viết PE
            </button>
            {isAdmin && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setParams({ new: '1' })}>
                <Plus className="ic ic-sm" />
                Nhập bộ đề
              </button>
            )}
          </>
        }
      />

      <div className="adm-stats">
        <div className="adm-stat">
          <span className="adm-stat-top">
            Bộ đề
            <Layers className="ic" />
          </span>
          <b>{fmtInt(data.length)}</b>
          <small>{fmtInt(data.filter((d) => d.status === 'PUBLISHED').length)} đang hiện cho sinh viên</small>
        </div>
        <div className="adm-stat">
          <span className="adm-stat-top">
            Câu hỏi
            <FileText className="ic" />
          </span>
          <b>{fmtInt(data.reduce((s, d) => s + d.questionCount, 0))}</b>
          <small>{fmtInt(data.reduce((s, d) => s + d.tipCount, 0))} mẹo nhớ</small>
        </div>
        <div className="adm-stat">
          <span className="adm-stat-top">
            Lượt người học
            <Eye className="ic" />
          </span>
          <b>{fmtInt(learners)}</b>
          <small>Tài khoản đã mở ít nhất một bộ đề</small>
        </div>
      </div>

      <section className="adm-panel">
        <div className="adm-toolbar">
          <SearchBox value={q} onChange={setQ} placeholder="Tìm theo tên bộ đề, mã môn…" />
        </div>
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th>Bộ đề</th>
                <th>Môn</th>
                <th className="num">Câu</th>
                <th className="num">Mẹo</th>
                <th className="num">Người học</th>
                <th className="w-status">Trạng thái</th>
                <th className="w-date">Cập nhật</th>
                <th aria-label="Thao tác" />
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <TableSkeleton cols={8} bare />
              ) : !data.length ? (
                <EmptyRow cols={8}>
                  <EmptyBlock
                    icon={Layers}
                    title={query ? 'Không có bộ đề nào khớp' : 'Chưa có bộ đề nào'}
                    text={query ? undefined : 'Tải file mẫu, viết câu hỏi theo mẫu rồi bấm “Nhập bộ đề”.'}
                  />
                </EmptyRow>
              ) : (
                data.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <b className="clamp-1">
                        {d.title} <VisibilityBadge value={d.visibility} />
                      </b>
                      {(d.lock || d.description || d.latestTerm) && (
                        <div className="dke-meta">
                          <LatestTerm term={d.latestTerm} className="muted" />
                          {d.lock && (
                            <span className="dke-locks" title="Người học cần một trong các điều kiện này để mở">
                              <Lock className="ic ic-xs" aria-label="Đang khoá" />
                              {d.lock.certSubjects.map((x) => (
                                <span key={x.id} className="dke-lock-chip-sm" title={`Chứng chỉ ${x.code}: ${x.nameVi}`}>
                                  <Award className="ic ic-xs" />
                                  {x.code}
                                </span>
                              ))}
                              {d.lock.key && (
                                <button type="button" className="dke-lock-chip-sm is-key" onClick={() => setKeyOf(d)} title="Xem K-Key">
                                  <KeyRound className="ic ic-xs" />
                                  K-Key
                                </button>
                              )}
                            </span>
                          )}
                          {d.description && <small className="muted clamp-1">{d.description}</small>}
                        </div>
                      )}
                    </td>
                    <td>
                      <span className="dke-subj">
                        <UniMark u={d.subject.university} size={20} />
                        <b>{d.subject.code}</b>
                      </span>
                    </td>
                    <td className="num">{fmtInt(d.questionCount)}</td>
                    <td className="num">{fmtInt(d.tipCount)}</td>
                    <td className="num">
                      {d.learners > 0 ? (
                        <button type="button" className="dke-learners" onClick={() => setLearnersOf(d)} title="Xem ai đã học">
                          <b>{fmtInt(d.learners)}</b>
                          <small>{fmtInt(d.sessions)} lượt</small>
                        </button>
                      ) : (
                        <span className="muted">0</span>
                      )}
                    </td>
                    <td className="w-status">
                      <span className={cn('badge', d.status === 'PUBLISHED' ? 'badge-green' : 'badge-amber')}>{d.status === 'PUBLISHED' ? 'Đang hiện' : 'Bản nháp'}</span>
                    </td>
                    <td className="w-date">{fmtDate(d.updatedAt)}</td>
                    <td className="w-menu">
                      <ActionMenu
                        items={[
                          { label: 'Xem người học', icon: Users, onSelect: () => setLearnersOf(d), hidden: !d.learners },
                          { label: 'Hoạt động người học', icon: Activity, onSelect: () => setActivityOf(d) },
                          { label: 'Xem K-Key', icon: KeyRound, onSelect: () => setKeyOf(d), hidden: !d.lock?.key },
                          { label: 'Mở như sinh viên', icon: Eye, onSelect: () => navigate(`/app/flashcards/${d.id}`) },
                          { label: 'Sửa / thay file', icon: Pencil, onSelect: () => setParams({ edit: d.id }), hidden: !isAdmin },
                          { label: 'Tải file .md', icon: Download, onSelect: () => void exportDeck(d) },
                          {
                            label: d.status === 'PUBLISHED' ? 'Ẩn khỏi sinh viên' : 'Hiện cho sinh viên',
                            icon: d.status === 'PUBLISHED' ? EyeOff : Eye,
                            hidden: !isAdmin,
                            onSelect: () =>
                              update
                                .mutateAsync({ id: d.id, input: { status: d.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED' } })
                                .then(() => toast.success(d.status === 'PUBLISHED' ? 'Đã ẩn bộ đề' : 'Đã hiện bộ đề'))
                                .catch((e) => toast.error('Không đổi được', toApiError(e).message)),
                          },
                          'separator',
                          {
                            label: 'Xoá bộ đề',
                            icon: Trash2,
                            danger: true,
                            hidden: !isAdmin,
                            onSelect: () =>
                              setConfirm({
                                title: `Xoá “${d.title}”?`,
                                body: `Bộ đề và tiến độ học của ${fmtInt(d.learners)} người sẽ bị xoá. Nên tải file .md về trước để giữ bản gốc.`,
                                confirmLabel: 'Xoá bộ đề',
                                typeToConfirm: d.subject.code,
                                run: () => remove.mutateAsync(d.id).then(() => toast.success('Đã xoá bộ đề')),
                              }),
                          },
                        ]}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <DeckEditor open={creating || Boolean(editing)} id={editing} onClose={close} />
      <LearnersSheet deck={learnersOf} onClose={() => setLearnersOf(null)} />
      <DeckActivitySheet deck={activityOf} onClose={() => setActivityOf(null)} />
      <DeckKeyDialog deck={keyOf} onClose={() => setKeyOf(null)} />
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );

  async function exportDeck(d: AdminDeckDto) {
    try {
      const { http } = await import('@/lib/api');
      const full = (await http.get<{ source: string }>(`/admin/decks/${d.id}`)).data;
      download(fileName(d), full.source);
    } catch (e) {
      toast.error('Không tải được file', toApiError(e).message);
    }
  }
}

/* ─────────────────────────────── editor ─────────────────────────────── */

function DeckEditor({ open, id, onClose }: { open: boolean; id: string | null; onClose: () => void }) {
  const toast = useToast();
  const guideRef = useRef<HTMLUListElement>(null);
  const [guideCopied, setGuideCopied] = useState(false);
  const copyGuide = (e: React.MouseEvent) => {
    // Inside <summary>: copying must not also open or close the guide.
    e.preventDefault();
    e.stopPropagation();
    const ul = guideRef.current;
    if (!ul) return;
    const md = (n: Node): string => (n.nodeName === 'CODE' ? `\`${n.textContent}\`` : n.nodeType === Node.TEXT_NODE ? (n.textContent ?? '') : [...n.childNodes].map(md).join(''));
    const text = ['# Cách viết file bộ đề Kaned', '', ...[...ul.children].map((li) => `- ${md(li).replace(/\s+/g, ' ').trim()}`)].join('\n');
    navigator.clipboard
      .writeText(`${text}\n`)
      .then(() => {
        setGuideCopied(true);
        window.setTimeout(() => setGuideCopied(false), 1800);
      })
      .catch(() => toast.error('Không chép được', 'Trình duyệt chặn quyền ghi bộ nhớ tạm.'));
  };
  const { data: existing, isLoading } = useDeckAdmin(id ?? undefined);
  const create = useCreateDeck();
  const update = useUpdateDeck();
  // FE and PE are edited as two files and saved as one deck, PE as its last chapter.
  const [fe, setFe] = useState('');
  const [pe, setPe] = useState('');
  const [part, setPart] = useState<Part>('fe');
  const [fileLabel, setFileLabel] = useState<Record<Part, string>>({ fe: '', pe: '' });
  const loaded = useRef<{ fe: string; pe: string; source: string } | null>(null);
  const [universityId, setUniversityId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<DeckStatus>('PUBLISHED');
  const [visibility, setVisibility] = useState<Visibility>('public');
  const [lockCerts, setLockCerts] = useState<string[]>([]);
  const [lockKey, setLockKey] = useState(false);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const touched = useRef({ title: false, description: false, subject: false });

  // Reset when opened; fill from the deck when editing.
  useEffect(() => {
    if (!open) return;
    touched.current = { title: false, description: false, subject: false };
    setFileLabel({ fe: '', pe: '' });
    setDrag(false);
    setPart('fe');
    loaded.current = null;
    if (!id) {
      setFe('');
      setPe('');
      setUniversityId('');
      setSubjectId('');
      setTitle('');
      setDescription('');
      setStatus('PUBLISHED');
      setVisibility('public');
      setLockCerts([]);
      setLockKey(false);
    }
  }, [open, id]);
  useEffect(() => {
    if (!open || !existing) return;
    touched.current = { title: true, description: true, subject: true };
    const split = splitDeckSource(existing.source);
    loaded.current = { ...split, source: existing.source };
    setFe(split.fe);
    setPe(split.pe);
    setUniversityId(existing.subject.university.id);
    setSubjectId(existing.subject.id);
    setTitle(existing.title);
    setDescription(existing.description ?? '');
    setStatus(existing.status);
    setVisibility(existing.visibility ?? 'public');
    setLockCerts(existing.lock?.certSubjects.map((x) => x.id) ?? []);
    setLockKey(existing.lock?.key ?? false);
  }, [open, existing]);

  const joined = useMemo(() => joinDeckSource(fe, pe), [fe, pe]);
  const clash = useMemo(() => {
    if (!fe.trim() || !pe.trim()) return null;
    const c = peClashes(fe, pe);
    return c.questions.length || c.tips.length ? c : null;
  }, [fe, pe]);
  // Untouched, an old file is saved exactly as it was (FE and PE in one, in its own order).
  const source = loaded.current && fe === loaded.current.fe && pe === loaded.current.pe ? loaded.current.source : joined.source;
  const lineOf = (line: number) => {
    const inPe = joined.peLine(line);
    return inPe == null ? `FE · dòng ${line}` : `PE · dòng ${inPe}`;
  };

  // Parsing a large file on every keystroke would lag; wait for a pause.
  const [parsedSource, setParsedSource] = useState('');
  useEffect(() => {
    const t = window.setTimeout(() => setParsedSource(joined.source), joined.source.length > 50_000 ? 350 : 120);
    return () => window.clearTimeout(t);
  }, [joined.source]);
  const parsed = useMemo(() => (parsedSource.trim() ? parseDeck(parsedSource) : null), [parsedSource]);
  const errors = parsed?.issues.filter((i) => i.level === 'error') ?? [];
  const warnings = parsed?.issues.filter((i) => i.level === 'warning') ?? [];

  // The file's own "môn:", "tên:", "mô tả:" fill the form unless already set by hand.
  const { data: universities = [] } = useUniversities();
  const metaCode = parsed?.meta.subject?.trim();
  const { data: codeMatches } = useSubjects({ q: metaCode, pageSize: 20 }, { enabled: Boolean(open && metaCode && !touched.current.subject) });
  useEffect(() => {
    if (!parsed) return;
    if (!touched.current.title && parsed.meta.title) setTitle(parsed.meta.title);
    if (!touched.current.description && parsed.meta.description) setDescription(parsed.meta.description);
  }, [parsed]);
  useEffect(() => {
    if (touched.current.subject || !metaCode || !codeMatches) return;
    const exact = codeMatches.items.filter((s) => s.code.toLowerCase() === metaCode.toLowerCase());
    if (exact.length === 1) {
      setUniversityId(exact[0].universityId);
      setSubjectId(exact[0].id);
    }
  }, [codeMatches, metaCode]);
  const { data: subjectPage } = useSubjects({ universityId: universityId || undefined, pageSize: 200 }, { enabled: Boolean(universityId) });

  /**
   * A file dropped on either part: one that holds both FE and PE (the old way) fills both; one that
   * is only PE goes to PE wherever it was dropped; anything else fills the part it was dropped on.
   */
  const readFile = async (file: File, into: Part) => {
    if (file.size > 950_000) return toast.error('File quá lớn', 'Tối đa khoảng 900 KB. Hãy tách thành nhiều bộ đề.');
    const text = await file.text();
    const label = `${file.name} · ${fmtInt(Math.max(1, Math.round(file.size / 1024)))} KB`;
    const split = splitDeckSource(text);
    const feBody = /^#{1,2}\s+\S/m.test(split.fe);
    if (split.pe && feBody) {
      setFe(split.fe);
      setPe(split.pe);
      setFileLabel({ fe: label, pe: label });
      toast.success('Đã tách thành 2 file', 'File có cả FE và PE: phần trắc nghiệm vào File FE, phần thực hành vào File PE.');
    } else if (split.pe || into === 'pe' || looksLikePe(text)) {
      setPe(split.pe || text);
      setFileLabel((l) => ({ ...l, pe: label }));
      if (into === 'fe') toast.success('Đây là file PE', 'Đã đưa vào File PE.');
      setPart('pe');
    } else {
      setFe(text);
      setFileLabel((l) => ({ ...l, fe: label }));
    }
  };

  const busy = create.isPending || update.isPending;
  const save = async () => {
    if (!parsed || errors.length) return toast.error('File còn lỗi', 'Sửa các dòng được đánh dấu đỏ rồi lưu lại.');
    if (!subjectId) return toast.error('Chưa chọn môn', 'Chọn trường và môn mà bộ đề thuộc về.');
    if (title.trim().length < 3) return toast.error('Thiếu tên bộ đề', 'Đặt tên cho bộ đề, ví dụ “Ôn thi cuối kỳ MLN122”.');
    try {
      if (id && existing) {
        await update.mutateAsync({
          id,
          input: {
            subjectId,
            title: title.trim(),
            description: description.trim() || null,
            status,
            visibility,
            lock: { certSubjectIds: lockCerts, key: lockKey },
            ...(source !== existing.source ? { source } : {}),
          },
        });
        toast.success('Đã lưu bộ đề', `${fmtInt(parsed.content.questions.length)} câu, ${fmtInt(parsed.content.tips.length)} mẹo.`);
      } else {
        await create.mutateAsync({ subjectId, source, title: title.trim(), description: description.trim() || null, status, visibility, lock: { certSubjectIds: lockCerts, key: lockKey } });
        toast.success('Đã nhập bộ đề', `${fmtInt(parsed.content.questions.length)} câu, ${fmtInt(parsed.content.tips.length)} mẹo — ${status === 'PUBLISHED' ? 'sinh viên đã thấy trong Luyện đề' : 'đang là bản nháp'}.`);
      }
      onClose();
    } catch (e) {
      toast.error('Không lưu được', toApiError(e).message);
    }
  };

  const c = parsed?.content;
  const peChapters = new Set(c?.chapters.filter((ch) => ch.pe).map((ch) => ch.n) ?? []);
  const feQs = c?.questions.filter((q) => !peChapters.has(q.chapter)).length ?? 0;
  const feCount = c ? `${fmtInt(feQs)} câu · ${fmtInt(c.tips.filter((t) => !peChapters.has(t.chapter)).length)} mẹo` : '…';
  const peCount = c ? `${fmtInt(c.papers?.length ?? 0)} đề · ${fmtInt((c.questions.length ?? 0) - feQs)} câu` : '…';
  const multi = c?.questions.filter((q) => q.answers.length > 1).length ?? 0;
  const warn = c?.questions.filter((q) => q.warning).length ?? 0;
  const variants = c?.questions.filter((q) => q.parent).length ?? 0;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      size="lg"
      title={id ? 'Sửa bộ đề' : 'Nhập bộ đề'}
      description={id ? existing?.title : 'Chọn file .md theo định dạng Kaned, hoặc dán nội dung vào ô bên dưới.'}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Huỷ
          </button>
          <button type="button" className={cn('btn btn-primary', busy && 'is-loading')} onClick={save} disabled={busy || !parsed || errors.length > 0}>
            {id ? 'Lưu thay đổi' : 'Nhập bộ đề'}
          </button>
        </>
      }
    >
      {id && isLoading ? (
        <p className="muted">Đang tải bộ đề…</p>
      ) : (
        <div className="dke">
          <div className="dke-parts">
            <div className="dke-tabs" role="tablist" aria-label="File của bộ đề">
              {PARTS.map((x) => {
                const n = x.key === 'fe' ? feCount : peCount;
                const text = x.key === 'fe' ? fe : pe;
                return (
                  <button
                    key={x.key}
                    type="button"
                    role="tab"
                    aria-selected={part === x.key}
                    className={cn('dke-tab', part === x.key && 'is-on')}
                    onClick={() => setPart(x.key)}
                  >
                    <span className={cn('dke-tab-tag', `is-${x.key}`)}>{x.tag}</span>
                    <span className="dke-tab-text">
                      <b>{x.label}</b>
                      <small>{text.trim() ? n : 'Chưa có'}</small>
                    </span>
                  </button>
                );
              })}
              {id && existing && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm dke-old"
                  onClick={() => download(fileName(existing), existing.source)}
                  title="Tải file đang lưu, FE và PE chung một file như trước"
                >
                  <Download className="ic ic-sm" />
                  Tải file cũ
                </button>
              )}
            </div>

            <div
              className={cn('dke-drop', drag && 'is-drag')}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                const f = e.dataTransfer.files[0];
                if (f) void readFile(f, part);
              }}
            >
              <FileUp className="ic" />
              <div>
                <b>{fileLabel[part] || (part === 'fe' ? (fe.trim() ? 'Thay File FE' : 'Kéo file FE vào đây') : pe.trim() ? 'Thay File PE' : 'Kéo file PE vào đây')}</b>
                <small>{part === 'fe' ? 'Các chương trắc nghiệm, mẹo. File cũ có cả PE sẽ tự tách làm 2.' : 'Đề thực hành và câu hỏi của đề. Được xếp thành chương PE của bộ đề.'}</small>
              </div>
              {(part === 'fe' ? fe : pe).trim() && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => download(fileName({ subject: { code: subjectPage?.items.find((x) => x.id === subjectId)?.code ?? existing?.subject.code ?? 'bo-de' }, title: title || existing?.title || 'bo-de' }, part), part === 'fe' ? `${fe.trim()}\n` : `${pe.trim()}\n`)}
                >
                  <Download className="ic ic-sm" />
                  Tải về
                </button>
              )}
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => input.current?.click()}>
                <Upload className="ic ic-sm" />
                Chọn file
              </button>
              <input
                ref={input}
                type="file"
                accept=".md,.markdown,.txt,text/markdown,text/plain"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void readFile(f, part);
                  e.target.value = '';
                }}
              />
            </div>

            {clash && (
              <div className="dke-clash" role="alert">
                <TriangleAlert className="ic ic-sm" />
                <span>
                  File PE trùng số với File FE ({[clash.questions.length ? `câu ${clash.questions.slice(0, 4).join(', ')}${clash.questions.length > 4 ? '…' : ''}` : '', clash.tips.length ? `mẹo ${clash.tips.slice(0, 4).join(', ')}` : ''].filter(Boolean).join('; ')}).
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setPe(renumberPe(fe, pe));
                    setPart('pe');
                    toast.success('Đã đánh số lại File PE', `Câu PE bắt đầu từ ${peStart(fe)}.`);
                  }}
                >
                  Đánh số lại câu PE từ {peStart(fe)}
                </button>
              </div>
            )}

            <textarea
              id="dke-src"
              aria-label={part === 'fe' ? 'Nội dung File FE' : 'Nội dung File PE'}
              className="textarea dke-src"
              spellCheck={false}
              value={part === 'fe' ? fe : pe}
              onChange={(e) => (part === 'fe' ? setFe : setPe)(e.target.value)}
              placeholder={part === 'fe' ? splitDeckSource(DECK_TEMPLATE).fe.slice(0, 420) + '…' : splitDeckSource(DECK_TEMPLATE).pe + '\n'}
            />
          </div>

          {parsed && (
            <div className={cn('dke-check', errors.length ? 'is-bad' : 'is-ok')}>
              <div className="dke-sum">
                {errors.length ? <CircleAlert className="ic" /> : <Layers className="ic" />}
                <div>
                  <b>{errors.length ? `${fmtInt(errors.length)} lỗi cần sửa trước khi lưu` : 'File hợp lệ'}</b>
                  <span>
                    {fmtInt(c!.questions.length)} câu
                    {variants ? ` (${fmtInt(variants)} kiểu hỏi khác)` : ''} · {fmtInt(c!.tips.length)} mẹo · {fmtInt(c!.chapters.length)} chương
                    {c!.papers?.length ? ` · PE: ${fmtInt(c!.papers.length)} đề, ${fmtInt(c!.questions.filter((q) => q.paper != null).length)} câu (${fmtInt(c!.questions.filter((q) => !q.options.length).length)} tự luận)` : ''}
                    {multi ? ` · ${fmtInt(multi)} câu nhiều đáp án` : ''}
                    {warn ? ` · ${fmtInt(warn)} lưu ý đáp án` : ''}
                  </span>
                </div>
              </div>
              {(errors.length > 0 || warnings.length > 0) && (
                <ul className="dke-issues">
                  {[...errors, ...warnings].slice(0, 60).map((x, i) => (
                    <li key={i} className={x.level === 'error' ? 'is-err' : 'is-warn'}>
                      {x.level === 'error' ? <CircleAlert className="ic ic-xs" /> : <TriangleAlert className="ic ic-xs" />}
                      <button type="button" className="dke-line" onClick={() => setPart(joined.peLine(x.line) == null ? 'fe' : 'pe')}>
                        {lineOf(x.line)}
                      </button>
                      {x.message.replace(/dòng (\d+)/g, (_, n: string) => lineOf(Number(n)).replace(' · ', ', '))}
                    </li>
                  ))}
                  {errors.length + warnings.length > 60 && <li className="muted">… và {errors.length + warnings.length - 60} dòng khác</li>}
                </ul>
              )}
              {c!.chapters.length > 0 && !errors.length && (
                <ol className="dke-chapters">
                  {c!.chapters.map((ch) => (
                    <li key={ch.n}>
                      <span>{chapterTag(ch) || '—'}</span>
                      {ch.name}
                      <small>
                        {fmtInt(c!.questions.filter((q) => q.chapter === ch.n).length)} câu · {fmtInt(c!.tips.filter((t) => t.chapter === ch.n).length)} mẹo
                      </small>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}

          <div className="form-grid">
            <div className="field">
              <label className="label" htmlFor="dke-uni">
                Trường <span className="req">*</span>
              </label>
              <SearchSelect
                id="dke-uni"
                value={universityId}
                placeholder="Chọn trường"
                searchPlaceholder="Gõ tên hoặc mã trường…"
                options={universities.map((u) => ({ value: u.id, code: u.code, label: u.nameVi, keywords: u.name }))}
                onChange={(v) => {
                  touched.current.subject = true;
                  setUniversityId(v);
                  setSubjectId('');
                }}
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="dke-subject">
                Môn học <span className="req">*</span>
              </label>
              <SearchSelect
                id="dke-subject"
                value={subjectId}
                disabled={!universityId}
                placeholder={universityId ? 'Chọn môn' : 'Chọn trường trước'}
                searchPlaceholder="Gõ mã môn, vd. MLN122"
                options={(subjectPage?.items ?? []).map((s) => ({ value: s.id, code: s.code, label: s.nameVi, keywords: s.name }))}
                onChange={(v) => {
                  touched.current.subject = true;
                  setSubjectId(v);
                }}
              />
              {metaCode && !subjectId && <p className="hint">File ghi môn “{metaCode}” nhưng chưa tìm thấy đúng một môn có mã này — hãy chọn tay.</p>}
            </div>
          </div>
          <div className="field">
            <label className="label" htmlFor="dke-title">
              Tên bộ đề <span className="req">*</span>
            </label>
            <input
              id="dke-title"
              className="input"
              value={title}
              maxLength={160}
              onChange={(e) => {
                touched.current.title = true;
                setTitle(e.target.value);
              }}
              placeholder="Ôn thi cuối kỳ MLN122"
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="dke-desc">
              Mô tả
            </label>
            <textarea
              id="dke-desc"
              className="textarea"
              rows={2}
              maxLength={600}
              value={description}
              onChange={(e) => {
                touched.current.description = true;
                setDescription(e.target.value);
              }}
              placeholder="Bộ đề gồm những gì, dùng cho kỳ thi nào"
            />
          </div>
          <div className="field">
            <span className="label">Hiển thị</span>
            <div className="seg">
              <button type="button" aria-pressed={status === 'PUBLISHED'} onClick={() => setStatus('PUBLISHED')}>
                Hiện cho sinh viên
              </button>
              <button type="button" aria-pressed={status === 'DRAFT'} onClick={() => setStatus('DRAFT')}>
                Bản nháp
              </button>
            </div>
            {id && <p className="hint">Tiến độ của người học được giữ theo số câu. Đổi số của một câu thì tiến độ của câu đó bắt đầu lại.</p>}
          </div>
          <div className="field">
            <span className="label">Ai được xem</span>
            <VisibilityFields value={visibility} onChange={setVisibility} kind="deck" itemId={id} />
          </div>
          <div className="field">
            <span className="label">Điều kiện mở</span>
            <div className="dke-lock">
              <div className="dke-lock-row">
                <span className="dke-lock-ic is-cert" aria-hidden>
                  <Award className="ic ic-sm" />
                </span>
                <div className="dke-lock-body">
                  <b>Có chứng chỉ môn khác</b>
                  <small>Người học có chứng chỉ (Hoàn thành hoặc Chuyên gia) của mọi môn dưới đây thì bộ này tự mở.</small>
                  {lockCerts.length > 0 && (
                    <div className="dke-lock-chips">
                      {lockCerts.map((cid) => {
                        const sub = subjectPage?.items.find((x) => x.id === cid) ?? existing?.lock?.certSubjects.find((x) => x.id === cid);
                        return (
                          <span key={cid} className="dke-lock-chip">
                            <b>{sub?.code ?? '…'}</b>
                            <button type="button" aria-label={`Bỏ ${sub?.code ?? 'môn này'}`} onClick={() => setLockCerts((l) => l.filter((x) => x !== cid))}>
                              <X className="ic ic-xs" />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  )}
                  <SearchSelect
                    id="dke-lock-subject"
                    value=""
                    disabled={!universityId}
                    placeholder={universityId ? 'Thêm môn cần chứng chỉ' : 'Chọn trường trước'}
                    searchPlaceholder="Gõ mã môn, vd. PRF192"
                    options={(subjectPage?.items ?? [])
                      .filter((x) => x.id !== subjectId && !lockCerts.includes(x.id))
                      .map((x) => ({ value: x.id, code: x.code, label: x.nameVi, keywords: x.name }))}
                    onChange={(v) => v && setLockCerts((l) => (l.includes(v) ? l : [...l, v]))}
                  />
                </div>
              </div>
              <label className="dke-lock-row is-check">
                <span className="dke-lock-ic is-key" aria-hidden>
                  <KeyRound className="ic ic-sm" />
                </span>
                <span className="dke-lock-body">
                  <b>Mở bằng K-Key</b>
                  <small>Admin đọc mã 6 ký tự cho người học. Mỗi mã dùng 3 phút, một lần.</small>
                </span>
                <input type="checkbox" className="dke-lock-toggle" checked={lockKey} onChange={(e) => setLockKey(e.target.checked)} />
              </label>
              <p className="hint">
                {lockCerts.length || lockKey
                  ? lockCerts.length && lockKey
                    ? 'Có cả hai: người học chỉ cần một trong hai là mở được.'
                    : 'Bộ này sẽ khoá với người học chưa đủ điều kiện. Họ vẫn thấy thẻ trong trang Ôn tập.'
                  : 'Không đặt điều kiện: ai được xem cũng học được ngay.'}
              </p>
              {id && lockKey && existing?.lock?.key && <DeckKeyPanel deckId={id} />}
              {lockKey && !(id && existing?.lock?.key) && <p className="hint">Lưu bộ đề rồi mở lại (hoặc chọn “Xem K-Key” trong danh sách) để thấy mã.</p>}
            </div>
          </div>

          <details className="dke-guide">
            <summary>
              Cách viết file bộ đề
              <button type="button" className="btn btn-secondary btn-sm dke-guide-copy" onClick={copyGuide} title="Chép toàn bộ hướng dẫn (dạng Markdown) để dán cho AI">
                {guideCopied ? <Check className="ic ic-sm" /> : <Copy className="ic ic-sm" />}
                {guideCopied ? 'Đã chép' : 'Sao chép'}
              </button>
            </summary>
            <ul ref={guideRef}>
              <li>
                Phần đầu file giữa hai dòng <code>---</code>: <code>môn:</code> mã môn, <code>tên:</code>, <code>mô tả:</code>.
              </li>
              <li>
                <code># Chương 3: Tên chương</code> mở một chương. Không có chương cũng được.
              </li>
              <li>
                <code>## Câu 12</code> mở một câu; dòng sau là câu hỏi. Mỗi phương án một dòng <code>- [ ]</code>, đáp án đúng là <code>- [x]</code> (nhiều đáp án thì đánh dấu nhiều dòng).
              </li>
              <li>
                <code>## Câu 12.1</code> là kiểu hỏi khác của câu 12.
              </li>
              <li>
                Câu đúng/sai luôn bắt đầu bằng <code>True or False:</code>, ví dụ <code>True or False: A Project is defined as being unique and temporary, with an undefined start and finish.</code>, hai phương án <code>True</code> và <code>False</code>.
              </li>
              <li>
                Câu có bảng số liệu: chép đủ bảng vào câu hỏi bằng bảng markdown, đặt giữa câu hỏi và phương án. Mỗi hàng một dòng dạng <code>| Define | 8/1 | $1,000 |</code>, hàng thứ hai là <code>|---|---|---|</code>. Không bỏ sót hàng, cột hay con số; sơ đồ thì chuyển thành bảng đủ dữ liệu để tự tính.
              </li>
              <li>
                Câu điền khuyết: chỗ trống luôn viết là <code>_____</code> (5 dấu gạch dưới), không dùng <code>...</code> hay <code>( )</code>.
              </li>
              <li>
                Dòng bắt đầu bằng <code>&gt;</code>: <code>&gt; Ghi chú:</code>, <code>&gt; Đề khác:</code> (đề khác dùng đáp án khác), <code>&gt; Hỏi cách khác: câu hỏi → đáp án</code>,{' '}
                <code>&gt; Lưu ý đáp án:</code> (luôn hiện cho người học).
              </li>
              <li>
                <code>## Mẹo 4: Tên mẹo</code> rồi nội dung, <code>**chữ đậm**</code> cho từ khoá. Câu dùng mẹo ghi <code>Mẹo: 4</code>; câu dễ nhầm ghi <code>Dễ nhầm: 8, 9</code>.
              </li>
              <li>
                Hai câu chỉ khác nhau một chữ, ví dụ <code>True or False: Project quality focuses on the goods and services.</code> (False) và <code>True or False: Product quality focuses on the goods and services.</code> (True): viết một mẹo chỉ ra chữ khác nhau và đáp án theo chữ đó, ví dụ <code>Gặp **product** → True, gặp **project** → False.</code> Cả hai câu ghi <code>Mẹo:</code> số mẹo đó, và mỗi câu ghi câu kia ở <code>Dễ nhầm:</code>: câu product ghi số câu project, câu project ghi số câu product.
              </li>
              <li>
                Mã kỳ thi đặt trước câu hỏi, ví dụ <code>[SP26_B10][SU23_B10] True or False: …</code>; mỗi mã là một lần câu đó ra đề. Câu ra lại ở kỳ khác mà giống y câu hỏi, phương án và đáp án, chỉ đổi thứ tự phương án, thì không tạo câu mới: chỉ thêm mã kỳ vào trước câu đã có.
              </li>
              <li>
                Soát trùng trước khi xong: câu nào giống hệt một câu khác (câu hỏi, phương án và đáp án như nhau, chỉ khác thứ tự phương án) thì xoá, gộp mã kỳ của nó vào câu giữ lại, chuyển dòng <code>Mẹo:</code> và <code>Dễ nhầm:</code> của nó sang câu giữ lại, rồi đánh lại số các câu phía sau cho liền. Sửa luôn mọi chỗ dùng số câu: <code>Dễ nhầm:</code> (số câu bị xoá đổi thành số câu giữ lại), <code>## Câu n.1</code>, chữ “câu n” trong mẹo và ghi chú, số câu trong <code>mô tả:</code>. Mẹo không còn câu nào dùng thì xoá và đánh lại số mẹo, sửa các dòng <code>Mẹo:</code> theo. Kaned cũng báo câu trùng và cặp câu chỉ khác một chữ khi nhập file.
              </li>
              <li>
                Thi thực hành: <code># PE</code> mở chương PE, <code>## Đề 1: Tên đề</code> rồi nội dung đề (dòng đầu ghi mã kỳ <code>[SU26_B10]</code>), các <code>## Câu</code> bên dưới thuộc đề đó. Câu tự luận không có phương án, thay bằng <code>Lời giải:</code> và code mẫu.
              </li>
            </ul>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => download('huong-dan-viet-PE-kaned.md', PE_GUIDE)}>
              <Download className="ic ic-sm" />
              Hướng dẫn viết PE (đưa cho AI)
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => download('mau-bo-de-kaned.md', DECK_TEMPLATE)}>
              <Download className="ic ic-sm" />
              Tải file mẫu
            </button>
          </details>
        </div>
      )}
    </Sheet>
  );
}

/** Who studied a deck: sessions, answers, how far they got, first and last time. */
function LearnersSheet({ deck, onClose }: { deck: AdminDeckDto | null; onClose: () => void }) {
  const { data, isLoading } = useDeckLearners(deck?.id ?? null);
  return (
    <Sheet
      open={Boolean(deck)}
      onClose={onClose}
      size="lg"
      title={deck ? `Người học · ${deck.subject.code}` : ''}
      description={deck ? `${fmtInt(deck.learners)} người, ${fmtInt(deck.sessions)} lượt học. Một lượt là một lần mở học; nghỉ từ 30 phút trở lên tính là lượt mới.` : undefined}
    >
      {isLoading ? (
        <p className="muted">Đang tải…</p>
      ) : !data?.length ? (
        <p className="muted">Chưa có ai học bộ đề này.</p>
      ) : (
        <ul className="dke-lr">
          {data.map((l) => {
            const pct = deck?.questionCount ? Math.round((l.ok / deck.questionCount) * 100) : 0;
            return (
              <li key={l.user.id}>
                <Avatar name={l.user.name} src={l.user.avatarUrl} size="sm" />
                <div className="dke-lr-who">
                  <b className="clamp-1">{l.user.name}</b>
                  <small className="clamp-1">{l.user.email}</small>
                </div>
                <div className="dke-lr-stat">
                  <b>{fmtInt(l.sessions)}</b>
                  <small>lượt học</small>
                </div>
                <div className="dke-lr-stat">
                  <b>{fmtInt(l.answers)}</b>
                  <small>lần trả lời</small>
                </div>
                <div className="dke-lr-stat">
                  <b>
                    {fmtInt(l.seen)}/{fmtInt(deck?.questionCount ?? 0)}
                  </b>
                  <small>
                    đã làm · thuộc {pct}%
                  </small>
                </div>
                <div className="dke-lr-when" title={`Bắt đầu ${fmtDateTime(l.firstAt)} · Lần cuối ${fmtDateTime(l.lastAt)}`}>
                  <b>{fmtRelative(l.lastAt)}</b>
                  <small>từ {fmtDate(l.firstAt)}</small>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}
