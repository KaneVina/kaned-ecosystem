import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { AlertCircle, ArrowDown, ArrowUp, BookMarked, ChevronDown, ClipboardCopy, Copy, Download, FileCode2, FileText, Loader2, Pencil, Plus, Quote, Trash2 } from 'lucide-react';
import { citationInputKind, missingCitationFields, moveItem, parseAuthors } from '@kaned/shared';
import { PageHead } from '@/components/ui/Panel';
import { EmptyState } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { Dropdown, MenuButton } from '@/components/ui/Dropdown';
import { cn } from '@/lib/cn';
import { useToast } from '@/providers/ToastProvider';
import { sanitizeHtml } from '@/lib/sanitize';
import { saveBlob } from './DropZone';
import { enterAction, inputKindLabel, shortcutHint } from './citeInput';
import { wordDocument } from './wordExport';
import './tools.css';
import { isExpired } from '@/lib/toolStore';
import { logTool } from '@/lib/track';
import { Picker } from '@/components/ui/Picker';

/** A reference in CSL-JSON, the format citation-js reads and writes. */
interface Csl {
  id: string;
  type: string;
  title?: string;
  author?: { family?: string; given?: string; literal?: string }[];
  issued?: { 'date-parts'?: (number | string)[][] };
  'container-title'?: string;
  publisher?: string;
  volume?: string;
  issue?: string;
  page?: string;
  DOI?: string;
  URL?: string;
  accessed?: { 'date-parts'?: (number | string)[][] };
  [k: string]: unknown;
}

type Style = 'apa' | 'ieee';
const KEY = 'kaned.citations';
const TYPES: { id: string; label: string }[] = [
  { id: 'article-journal', label: 'Bài báo khoa học' },
  { id: 'book', label: 'Sách' },
  { id: 'chapter', label: 'Chương sách' },
  { id: 'webpage', label: 'Trang web' },
  { id: 'report', label: 'Báo cáo' },
  { id: 'thesis', label: 'Luận văn' },
];
const FIELD_VI: Record<string, string> = { title: 'Tiêu đề', author: 'Tác giả', issued: 'Năm', 'container-title': 'Tạp chí / trang', publisher: 'Nhà xuất bản', URL: 'Đường dẫn' };

/** When a reference was added: its id is `c` + the time in base 36 + four random characters. */
const madeAt = (c: Csl) => {
  const id = String((c as { id?: unknown }).id ?? '');
  const t = parseInt(id.slice(1, -4), 36);
  return Number.isFinite(t) && t > 1e12 ? t : 0;
};

/** The list in this browser; references older than 3 days are deleted for good (lib/toolStore). */
function load(): { items: Csl[]; style: Style } {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { items?: Csl[]; style?: Style } | null;
    const items = (Array.isArray(v?.items) ? v!.items : []).filter((c) => !isExpired(madeAt(c)));
    return { items, style: v?.style === 'ieee' ? 'ieee' : 'apa' };
  } catch {
    return { items: [], style: 'apa' };
  }
}

/** citation-js, loaded only when this tool needs it (see citeLib.ts). */
let lib: Promise<typeof import('./citeLib')> | null = null;
const citeLib = () => (lib ??= import('./citeLib'));

const uid = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const yearOf = (c: Csl) => String(c.issued?.['date-parts']?.[0]?.[0] ?? '');
const authorsText = (c: Csl) => (c.author ?? []).map((a) => (a.literal ? a.literal : [a.family, a.given].filter(Boolean).join(', '))).join('\n');

/** Manual form: also where missing fields are filled. Nothing is guessed. */
function EditForm({ initial, onSave, onClose }: { initial: Csl; onSave: (c: Csl) => void; onClose: () => void }) {
  const [c, setC] = useState<Csl>(initial);
  const [authors, setAuthors] = useState(authorsText(initial));
  const [year, setYear] = useState(yearOf(initial));
  const draft: Csl = { ...c, author: parseAuthors(authors), issued: year ? { 'date-parts': [[Number(year) || year]] } : undefined };
  const missing = missingCitationFields(draft);
  const set = (k: string, v: string) => setC((x) => ({ ...x, [k]: v || undefined }));
  const field = (k: keyof Csl & string, label: string, extra?: { placeholder?: string; type?: string }) => (
    <label className="ct-field">
      <span>
        {label}
        {missing.includes(k) && <em> (bắt buộc)</em>}
      </span>
      <input className="input" value={(c[k] as string) ?? ''} onChange={(e) => set(k, e.target.value)} placeholder={extra?.placeholder} type={extra?.type} aria-invalid={missing.includes(k) || undefined} />
    </label>
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!missing.length) onSave(draft);
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={initial.title ? 'Sửa nguồn' : 'Nhập nguồn thủ công'}
      description={missing.length ? `Còn thiếu: ${missing.map((m) => FIELD_VI[m] ?? m).join(', ')}.` : 'Đủ thông tin để trích dẫn.'}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Huỷ
          </button>
          <button type="submit" form="ct-form" className="btn btn-primary" disabled={missing.length > 0}>
            Lưu nguồn
          </button>
        </>
      }
    >
      <form id="ct-form" className="ct-form" onSubmit={submit}>
        <label className="ct-field">
          <span>Loại nguồn</span>
          <Picker className="select" value={c.type} onChange={(e) => set('type', e.target.value)}>
            {TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </Picker>
        </label>
        {field('title', 'Tiêu đề')}
        <label className="ct-field">
          <span>
            Tác giả (mỗi dòng một người, dạng “Họ, Tên”; tổ chức thì ghi nguyên tên)
            {missing.includes('author') && <em> (bắt buộc)</em>}
          </span>
          <textarea className="input" rows={3} value={authors} onChange={(e) => setAuthors(e.target.value)} aria-invalid={missing.includes('author') || undefined} />
        </label>
        <label className="ct-field">
          <span>
            Năm{missing.includes('issued') && <em> (bắt buộc)</em>}
          </span>
          <input className="input" inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value.replace(/[^\d]/g, '').slice(0, 4))} aria-invalid={missing.includes('issued') || undefined} />
        </label>
        {field('container-title', c.type === 'webpage' ? 'Tên trang web' : 'Tạp chí / sách chứa')}
        <div className="ct-row">
          {field('volume', 'Tập')}
          {field('issue', 'Số')}
          {field('page', 'Trang')}
        </div>
        {field('publisher', 'Nhà xuất bản / đơn vị')}
        {field('DOI', 'DOI', { placeholder: '10.xxxx/...' })}
        {field('URL', 'Đường dẫn', { placeholder: 'https://', type: 'url' })}
      </form>
    </Modal>
  );
}

/**
 * "Trích dẫn": add sources by DOI, BibTeX or by hand; APA 7 and IEEE; reorder, copy, export .bib or text for Word.
 * Saved in this browser only. A web address without a DOI opens the manual form: metadata is never invented.
 */
export function CitationPage() {
  const toast = useToast();
  const [{ items, style }, setState] = useState(load);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Csl | null>(null);
  const [rendered, setRendered] = useState<{ html: string[]; text: string[] } | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const hintId = useId();
  const [tall, setTall] = useState(false);
  // The box grows with its text up to about 8 lines, then scrolls.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    const max = parseFloat(getComputedStyle(el).lineHeight) * 8 + 20;
    const h = Math.min(el.scrollHeight, max);
    el.style.height = `${h}px`;
    el.style.overflowY = el.scrollHeight > max ? 'auto' : 'hidden';
    setTall(h > parseFloat(getComputedStyle(el).lineHeight) * 1.5 + 20);
  }, [input]);
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (enterAction({ key: e.key, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, isComposing: e.nativeEvent.isComposing, keyCode: e.keyCode }, input) !== 'submit') return;
    e.preventDefault();
    if (!busy && input.trim()) formRef.current?.requestSubmit();
  };
  const kindLabel = inputKindLabel(input);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ items, style }));
    } catch {
      /* storage full or off: the list lasts for this visit */
    }
  }, [items, style]);

  useEffect(() => {
    let alive = true;
    if (!items.length) return setRendered({ html: [], text: [] });
    void citeLib().then(({ Cite }) => {
      if (!alive) return;
      const fmt = (c: Csl, format: 'html' | 'text') => {
        try {
          return String(new Cite(c).format('bibliography', { format, template: style, lang: 'en-US' })).trim();
        } catch {
          return c.title ?? '';
        }
      };
      // Titles and names come from doi.org or pasted BibTeX: untrusted, so the HTML is sanitized.
      setRendered({ html: items.map((c) => sanitizeHtml(fmt(c, 'html'))), text: items.map((c) => fmt(c, 'text')) });
    });
    return () => {
      alive = false;
    };
  }, [items, style]);

  const setItems = (fn: (i: Csl[]) => Csl[]) => setState((s) => ({ ...s, items: fn(s.items) }));
  const upsert = (c: Csl) => {
    setItems((list) => (list.some((x) => x.id === c.id) ? list.map((x) => (x.id === c.id ? c : x)) : [...list, c]));
    setEditing(null);
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const { kind, value } = citationInputKind(input);
    setError(null);
    if (!value) return;
    logTool('citation', 'add', { kind, input: value.slice(0, 300), style });
    if (kind === 'url' || kind === 'text') {
      setEditing({ id: uid(), type: kind === 'url' ? 'webpage' : 'article-journal', ...(kind === 'url' ? { URL: value } : { title: value }) });
      setInput('');
      return;
    }
    setBusy(true);
    try {
      const { Cite } = await citeLib();
      const cite = await Cite.async(value);
      const found = (cite.data as Csl[]).map((c) => ({ ...c, id: uid() }));
      if (!found.length) throw new Error('empty');
      setInput('');
      const incomplete = found.filter((c) => missingCitationFields(c).length);
      setItems((list) => [...list, ...found.filter((c) => !missingCitationFields(c).length)]);
      // Missing fields: the user fills them (first one now).
      if (incomplete.length) setEditing(incomplete[0]!);
    } catch (err) {
      console.warn('[citation]', err);
      setError(kind === 'doi' ? 'Không tìm thấy DOI này hoặc chưa kết nối được doi.org. Bạn có thể nhập thủ công.' : 'BibTeX chưa đúng định dạng.');
    } finally {
      setBusy(false);
    }
  };

  const allText = rendered?.text ?? [];
  const copyAll = async () => {
    const html = `<div>${(rendered?.html ?? []).join('')}</div>`;
    const text = allText.join('\n');
    try {
      if ('ClipboardItem' in window) await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
      else await navigator.clipboard.writeText(text);
      logTool('citation', 'copy', { items: items.length, style });
      toast.success('Đã sao chép', 'Dán vào Word sẽ giữ định dạng (chữ nghiêng, thụt dòng).');
    } catch {
      toast.error('Trình duyệt chặn sao chép');
    }
  };
  const exportBib = async () => {
    logTool('citation', 'export_bibtex', { items: items.length });
    const { Cite } = await citeLib();
    saveBlob(new Blob([String(new Cite(items).format('bibtex'))], { type: 'application/x-bibtex' }), 'tai-lieu-tham-khao.bib');
  };
  const exportWord = () => {
    logTool('citation', 'export_word', { items: items.length, style });
    // HTML in Word's own markup, saved as .doc: Word opens it as a document (UTF-8, BOM for older versions).
    saveBlob(new Blob(['\ufeff', wordDocument(rendered?.html ?? [], style)], { type: 'application/msword' }), 'tai-lieu-tham-khao.doc');
  };

  return (
    <div className="container bt-page ct-page">
      <PageHead
        crumbs={[{ label: 'Công cụ' }, { label: 'Trích dẫn' }]}
        title="Trích dẫn"
        description="Tạo danh mục tài liệu tham khảo theo APA 7 hoặc IEEE từ DOI, BibTeX hay nhập tay. Danh sách lưu trên trình duyệt này và tự xóa sau 3 ngày."
      />
      <form ref={formRef} className={cn('ct-card', tall && 'is-tall', busy && 'is-busy')} onSubmit={add} aria-busy={busy}>
        <label htmlFor="ct-in" className="sr-only">
          DOI, BibTeX hoặc đường dẫn
        </label>
        <Quote className="ic ct-card-ic" aria-hidden />
        <textarea
          id="ct-in"
          ref={box}
          rows={1}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            if (error) setError(null);
          }}
          onKeyDown={onKey}
          aria-describedby={hintId}
          placeholder="Dán DOI (10.xxxx/…), BibTeX (@article{…}) hoặc đường dẫn trang web"
        />
        <button type="submit" className="btn btn-primary ct-go" disabled={busy || !input.trim()}>
          {busy ? <Loader2 className="ic ic-sm spin" /> : <Plus className="ic ic-sm" />}
          {busy ? 'Đang tìm…' : 'Thêm'}
        </button>
        <div className="ct-hint" id={hintId}>
          <span className={cn('ct-kind', kindLabel && 'is-on')} aria-live="polite">
            {kindLabel && (
              <>
                <span className="sr-only">Nhận dạng: </span>
                {kindLabel}
              </>
            )}
          </span>
          <span className="ct-keys">{shortcutHint(input)}</span>
          <button type="button" className="btn btn-ghost btn-sm ct-manual" onClick={() => setEditing({ id: uid(), type: 'article-journal' })}>
            <Pencil className="ic ic-sm" /> Nhập thủ công
          </button>
        </div>
        <div className={cn('ct-err', error && 'is-on')}>
          <div>
            {error && (
              <p role="alert">
                <AlertCircle className="ic ic-sm" aria-hidden />
                {error}
              </p>
            )}
          </div>
        </div>
      </form>

      <div className="bt-bar ct-bar">
        <div className="ct-bar-l">
          <div className="seg ct-seg" role="radiogroup" aria-label="Kiểu trích dẫn">
            {(['apa', 'ieee'] as Style[]).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={style === s} className={style === s ? 'is-on' : undefined} onClick={() => setState((x) => ({ ...x, style: s }))}>
                {s === 'apa' ? 'APA 7' : 'IEEE'}
              </button>
            ))}
          </div>
          {items.length > 0 && <span className="bt-count">{items.length} nguồn</span>}
        </div>
        {items.length > 0 && (
          <div className="ct-bar-r">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copyAll()}>
              <ClipboardCopy className="ic ic-sm" /> Sao chép tất cả
            </button>
            <Dropdown
              className="ct-export-menu"
              trigger={(p) => (
                <button type="button" className="btn btn-secondary btn-sm" {...p}>
                  <Download className="ic ic-sm" /> Xuất
                  <ChevronDown className="ic ic-xs" />
                </button>
              )}
            >
              <MenuButton icon={<FileCode2 className="ic ic-sm" />} onClick={() => void exportBib()}>
                BibTeX (.bib)
              </MenuButton>
              <MenuButton icon={<FileText className="ic ic-sm" />} onClick={exportWord}>
                Tệp Word (.doc)
              </MenuButton>
            </Dropdown>
          </div>
        )}
      </div>

      {!items.length ? (
        <EmptyState compact art={<BookMarked className="ic" style={{ width: 40, height: 40, color: 'var(--brand)' }} />} title="Chưa có nguồn nào" description="Thêm một DOI hoặc nhập tay để bắt đầu." />
      ) : (
        <ol className={`ct-list is-${style}`}>
          {items.map((c, i) => (
            <li key={c.id}>
              {rendered ? <div className="ct-ref" dangerouslySetInnerHTML={{ __html: rendered.html[i] ?? '' }} /> : <div className="ct-ref">{c.title}</div>}
              <div className="ct-acts">
                <button type="button" className="icon-btn" aria-label="Lên" disabled={i === 0} onClick={() => setItems((l) => moveItem(l, i, i - 1))}>
                  <ArrowUp className="ic ic-sm" />
                </button>
                <button type="button" className="icon-btn" aria-label="Xuống" disabled={i === items.length - 1} onClick={() => setItems((l) => moveItem(l, i, i + 1))}>
                  <ArrowDown className="ic ic-sm" />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Sao chép"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(rendered?.text[i] ?? '');
                      toast.success('Đã sao chép');
                    } catch {
                      toast.error('Trình duyệt chặn sao chép');
                    }
                  }}
                >
                  <Copy className="ic ic-sm" />
                </button>
                <button type="button" className="icon-btn" aria-label="Sửa" onClick={() => setEditing(c)}>
                  <Pencil className="ic ic-sm" />
                </button>
                <button type="button" className="icon-btn" aria-label="Xoá" onClick={() => setItems((l) => l.filter((x) => x.id !== c.id))}>
                  <Trash2 className="ic ic-sm" />
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className="bt-note">Kiểu IEEE theo tệp CSL của Citation Style Language (CC BY-SA 3.0). Kiểm tra lại trước khi nộp bài.</p>
      {editing && <EditForm initial={editing} onSave={upsert} onClose={() => setEditing(null)} />}
    </div>
  );
}

export default CitationPage;
