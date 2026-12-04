import { Fragment, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * A small, safe Markdown for announcements: **đậm**, *nghiêng*, __gạch chân__, ~~gạch ngang~~,
 * `mã`, [chữ](https://…) and bare links, "- " bullet lists, "1. " numbered lists, blank line = new
 * paragraph. Built as React elements, never as HTML, so nothing typed can inject markup.
 */
const INLINE = /(\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|\*[^*\n]+\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]'])/g;

function inline(text: string, key = 'i'): ReactNode[] {
  return text.split(INLINE).map((p, i) => {
    const k = `${key}-${i}`;
    if (i % 2 === 0) return <Fragment key={k}>{p}</Fragment>;
    if (p.startsWith('**')) return <strong key={k}>{inline(p.slice(2, -2), k)}</strong>;
    if (p.startsWith('__')) return <u key={k}>{inline(p.slice(2, -2), k)}</u>;
    if (p.startsWith('~~')) return <s key={k}>{inline(p.slice(2, -2), k)}</s>;
    if (p.startsWith('`')) return <code key={k}>{p.slice(1, -1)}</code>;
    if (p.startsWith('*')) return <em key={k}>{inline(p.slice(1, -1), k)}</em>;
    const m = p.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
    const href = m ? m[2] : p;
    return (
      <a key={k} href={href} target="_blank" rel="noopener noreferrer nofollow ugc">
        {m ? m[1] : p}
      </a>
    );
  });
}

type Block = { t: 'p'; lines: string[] } | { t: 'ul' | 'ol'; items: string[]; start?: number };

export function MiniMd({ text, className }: { text: string; className?: string }) {
  const blocks: Block[] = [];
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    const last = blocks[blocks.length - 1];
    const ul = line.match(/^\s*[-*•]\s+(.*)$/);
    const ol = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
    if (!line.trim()) blocks.push({ t: 'p', lines: [] });
    else if (ul) last?.t === 'ul' ? last.items.push(ul[1]) : blocks.push({ t: 'ul', items: [ul[1]] });
    else if (ol) last?.t === 'ol' ? last.items.push(ol[2]) : blocks.push({ t: 'ol', items: [ol[2]], start: Number(ol[1]) });
    else if (last?.t === 'p') last.lines.push(line);
    else blocks.push({ t: 'p', lines: [line] });
  }
  return (
    <div className={cn('mini-md', className)}>
      {blocks.map((b, i) =>
        b.t === 'p' ? (
          b.lines.length ? (
            <p key={i}>
              {b.lines.map((l, j) => (
                <Fragment key={j}>
                  {inline(l, `${i}-${j}`)}
                  {j < b.lines.length - 1 && <br />}
                </Fragment>
              ))}
            </p>
          ) : null
        ) : b.t === 'ul' ? (
          <ul key={i}>
            {b.items.map((it, j) => (
              <li key={j}>{inline(it, `${i}-${j}`)}</li>
            ))}
          </ul>
        ) : (
          <ol key={i} start={b.start}>
            {b.items.map((it, j) => (
              <li key={j}>{inline(it, `${i}-${j}`)}</li>
            ))}
          </ol>
        ),
      )}
    </div>
  );
}

/** Formatting buttons above a textarea: wrap the selection (or the line, for lists). */
export function MdToolbar({ target, value, onChange }: { target: string; value: string; onChange: (v: string) => void }) {
  const apply = (kind: 'b' | 'i' | 'u' | 's' | 'ul' | 'ol' | 'link') => {
    const el = document.getElementById(target) as HTMLTextAreaElement | null;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const sel = value.slice(a, b);
    let next = value;
    let caretA = a;
    let caretB = b;
    if (kind === 'ul' || kind === 'ol') {
      const ls = value.lastIndexOf('\n', a - 1) + 1;
      const le = value.indexOf('\n', b);
      const end = le < 0 ? value.length : le;
      const lines = value.slice(ls, end).split('\n');
      const out = lines.map((l, i) => (kind === 'ul' ? `- ${l.replace(/^\s*([-*•]|\d+[.)])\s+/, '')}` : `${i + 1}. ${l.replace(/^\s*([-*•]|\d+[.)])\s+/, '')}`)).join('\n');
      next = value.slice(0, ls) + out + value.slice(end);
      caretA = ls;
      caretB = ls + out.length;
    } else if (kind === 'link') {
      const text = sel || 'chữ hiển thị';
      const ins = `[${text}](https://)`;
      next = value.slice(0, a) + ins + value.slice(b);
      caretA = a + text.length + 3;
      caretB = caretA + 8;
    } else {
      const mark = { b: '**', i: '*', u: '__', s: '~~' }[kind];
      const text = sel || { b: 'chữ đậm', i: 'chữ nghiêng', u: 'gạch chân', s: 'gạch ngang' }[kind];
      next = value.slice(0, a) + mark + text + mark + value.slice(b);
      caretA = a + mark.length;
      caretB = caretA + text.length;
    }
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(caretA, caretB);
    });
  };
  const B = ({ k, label, children }: { k: Parameters<typeof apply>[0]; label: string; children: ReactNode }) => (
    <button type="button" className="md-tb-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => apply(k)} aria-label={label} title={label}>
      {children}
    </button>
  );
  return (
    <div className="md-tb" role="toolbar" aria-label="Định dạng">
      <B k="b" label="In đậm (**chữ**)">
        <b>B</b>
      </B>
      <B k="i" label="In nghiêng (*chữ*)">
        <i style={{ fontFamily: 'Georgia, serif' }}>I</i>
      </B>
      <B k="u" label="Gạch chân (__chữ__)">
        <u>U</u>
      </B>
      <B k="s" label="Gạch ngang (~~chữ~~)">
        <s>S</s>
      </B>
      <span className="md-tb-sep" />
      <B k="ul" label="Danh sách gạch đầu dòng">
        • —
      </B>
      <B k="ol" label="Danh sách đánh số">
        1.
      </B>
      <B k="link" label="Chèn liên kết">
        🔗
      </B>
    </div>
  );
}
