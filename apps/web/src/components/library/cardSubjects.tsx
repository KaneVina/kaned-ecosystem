import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { contextSubjectIndex, type DocumentSummaryDto, type SubjectSummaryDto } from '@kaned/shared';
import { subjectTone } from '@/components/paper/profiles';
import { cn } from '@/lib/cn';

/** What the list around a card is about: the subjects filtered or browsed, and the search text. */
export interface CardSubjectContext {
  subjectIds?: string[] | null;
  q?: string | null;
}
const Ctx = createContext<CardSubjectContext>({});
export function CardSubjectProvider({ value, children }: { value: CardSubjectContext; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/**
 * A document's subjects as a card shows them: the one in context first (it gives the card its colour and name),
 * then the others in their order.
 */
export function useCardSubjects(doc: Pick<DocumentSummaryDto, 'subject' | 'subjects'>) {
  const ctx = useContext(Ctx);
  const list: SubjectSummaryDto[] = doc.subjects?.length ? doc.subjects : [doc.subject];
  const i = contextSubjectIndex(list, ctx);
  const main = list[i] ?? doc.subject;
  const ordered = [main, ...list.filter((_, k) => k !== i)];
  return { main, ordered, tone: subjectTone(main.code) };
}

/** "+N": the other subjects, opened by click, tap or keyboard (not colour or hover alone). */
export function MoreSubjects({ subjects, className }: { subjects: SubjectSummaryDto[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', off);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', off);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  if (!subjects.length) return null;
  const names = subjects.map((s) => `${s.code} ${s.nameVi}`).join(', ');
  return (
    <span className={cn('more-subj', className)} ref={ref}>
      <button
        type="button"
        className="more-subj-btn"
        aria-expanded={open}
        aria-label={`Thêm ${subjects.length} môn: ${names}`}
        title={names}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((o) => !o);
        }}
      >
        +{subjects.length}
      </button>
      {open && (
        <span className="more-subj-pop" role="list">
          {subjects.map((s) => (
            <span key={s.id} role="listitem" className="more-subj-item">
              <i style={{ background: subjectTone(s.code).c }} aria-hidden />
              <b>{s.code}</b> {s.nameVi}
            </span>
          ))}
        </span>
      )}
    </span>
  );
}
