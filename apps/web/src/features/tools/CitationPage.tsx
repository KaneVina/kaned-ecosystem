import { useEffect, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, BookMarked, ClipboardCopy, Copy, Download, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { citationInputKind, missingCitationFields, moveItem, parseAuthors } from '@kaned/shared';
import { PageHead } from '@/components/ui/Panel';
import { EmptyState } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/providers/ToastProvider';
import { sanitizeHtml } from '@/lib/sanitize';
import { saveBlob } from './DropZone';
import './tools.css';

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

function load(): { items: Csl[]; style: Style } {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { items?: Csl[]; style?: Style } | null;
    return { items: Array.isArray(v?.items) ? v!.items : [], style: v?.style === 'ieee' ? 'ieee' : 'apa' };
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
          <select className="select" value={c.type} onChange={(e) => set('type', e.target.value)}>
            {TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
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
      toast.success('Đã sao chép', 'Dán vào Word sẽ giữ định dạng (chữ nghiêng, thụt dòng).');
    } catch {
      toast.error('Trình duyệt chặn sao chép');
    }
  };
  const exportBib = async () => {
    const { Cite } = await citeLib();
    saveBlob(new Blob([String(new Cite(items).format('bibtex'))], { type: 'application/x-bibtex' }), 'tai-lieu-tham-khao.bib');
  };
  const exportWord = () => {
    const doc = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Tài liệu tham khảo</title></head><body><h1>Tài liệu tham khảo</h1>${(rendered?.html ?? []).join('')}</body></html>`;
    saveBlob(new Blob([doc], { type: 'text/html;charset=utf-8' }), 'tai-lieu-tham-khao.html');
  };

  return (
    <div className="container bt-page">
      <PageHead
        crumbs={[{ label: 'Công cụ' }, { label: 'Trích dẫn' }]}
        title="Trích dẫn"
        description="Tạo danh mục tài liệu tham khảo theo APA 7 hoặc IEEE từ DOI, BibTeX hay nhập tay. Danh sách lưu trên trình duyệt này."
      />
      <form className="ct-add" onSubmit={add}>
        <label htmlFor="ct-in" className="sr-only">
          DOI, BibTeX hoặc đường dẫn
        </label>
        <textarea id="ct-in" className="input" rows={input.includes('\n') ? 5 : 1} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Dán DOI (10.xxxx/…), BibTeX (@article{…}) hoặc đường dẫn trang web" />
        <div className="ct-add-acts">
          <button type="submit" className="btn btn-primary" disabled={busy || !input.trim()}>
            {busy ? <Loader2 className="ic ic-sm spin" /> : <Plus className="ic ic-sm" />} Thêm
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => setEditing({ id: uid(), type: 'article-journal' })}>
            <Pencil className="ic ic-sm" /> Nhập thủ công
          </button>
        </div>
        {error && (
          <p className="bt-field-err" role="alert">
            {error}
          </p>
        )}
      </form>

      <div className="bt-bar">
        <div className="seg" role="radiogroup" aria-label="Kiểu trích dẫn">
          {(['apa', 'ieee'] as Style[]).map((s) => (
            <button key={s} type="button" role="radio" aria-checked={style === s} className={style === s ? 'is-on' : undefined} onClick={() => setState((x) => ({ ...x, style: s }))}>
              {s === 'apa' ? 'APA 7' : 'IEEE'}
            </button>
          ))}
        </div>
        <span className="spacer" />
        <button type="button" className="btn btn-secondary btn-sm" disabled={!items.length} onClick={() => void copyAll()}>
          <ClipboardCopy className="ic ic-sm" /> Sao chép tất cả
        </button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={!items.length} onClick={() => void exportBib()}>
          <Download className="ic ic-sm" /> .bib
        </button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={!items.length} onClick={exportWord}>
          <Download className="ic ic-sm" /> Cho Word
        </button>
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
