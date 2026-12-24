import { useState } from 'react';
import { Check, Clock, DoorOpen, Flag, History, LockOpen, X, type LucideIcon } from 'lucide-react';
import type { CurriculumSubjectDto, RequirementCheck, SubjectStatus } from '@kaned/shared';
import { cn } from '@/lib/cn';
import { linkCodes } from './RequirementList';
import { STATUS } from './status';

const OPENS_SHOWN = 3;

function Need({ check, known, onPick }: { check: RequirementCheck; known: Set<string>; onPick: (c: string) => void }) {
  const Icon = check.ok ? Check : check.pending ? Clock : X;
  return (
    <div className="pt-node">
      <span className="pt-ic" aria-hidden>
        <Icon className="ic" />
      </span>
      <div>
        <p className="pt-main">{linkCodes(check.text, check.codes, known, onPick)}</p>
        {check.detail && (
          <p className="pt-sub">
            <span className="sr-only">{check.ok ? 'Đã đạt: ' : check.pending ? 'Đang chờ: ' : 'Chưa đạt: '}</span>
            {linkCodes(check.detail, check.codes, known, onPick)}
          </p>
        )}
        {check.children && check.children.length > 0 && (
          <ul className="pt-any">
            {check.children.map((c, i) => (
              <li key={i} className={c.ok ? 'is-ok' : c.pending ? 'is-wait' : 'is-no'}>
                {linkCodes(c.text, c.codes, known, onPick)}
                {c.detail && <span> {c.detail}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** Nothing on this side of the path, said as plainly as something. */
function End({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <div className="pt-node">
      <Icon className="ic pt-end" aria-hidden />
      <div>
        <p className="pt-main">{title}</p>
        <p className="pt-sub">{text}</p>
      </div>
    </div>
  );
}

/**
 * Where the subject sits on the way to graduation: what has to come first, the subject, what it opens.
 * Side by side with joining lines where there is room; one line running down on a phone.
 */
export function SubjectPath({
  code,
  checks,
  unlocks,
  statusByCode,
  subjectOf,
  onPick,
}: {
  code: string;
  checks: RequirementCheck[];
  unlocks: string[];
  statusByCode: Map<string, SubjectStatus>;
  subjectOf: (code: string) => CurriculumSubjectDto | undefined;
  onPick: (code: string) => void;
}) {
  const [all, setAll] = useState(false);
  const known = new Set(statusByCode.keys());
  const opens = all || unlocks.length <= OPENS_SHOWN + 1 ? unlocks : unlocks.slice(0, OPENS_SHOWN);
  return (
    <div className="pt">
      <h4 className="pt-h pt-h-need">
        <History className="ic" aria-hidden />
        Cần trước
      </h4>
      <ul className="pt-need">
        {checks.length ? (
          checks.map((c, i) => (
            <li key={i} className={c.ok ? 'is-ok' : c.pending ? 'is-wait' : 'is-no'}>
              <Need check={c} known={known} onPick={onPick} />
            </li>
          ))
        ) : (
          <li className="is-none">
            <End icon={DoorOpen} title="Không có điều kiện" text="Không cần học trước môn nào" />
          </li>
        )}
      </ul>
      <div className={cn('pt-here', !checks.length && 'no-need', !unlocks.length && 'no-open')}>
        <b>{code}</b>
        <span>môn này</span>
      </div>
      <h4 className="pt-h pt-h-open">
        <LockOpen className="ic" aria-hidden />
        Mở ra {unlocks.length > 0 && <small>{unlocks.length} môn</small>}</h4>
      <ul className="pt-open">
        {opens.map((c) => {
          const st = statusByCode.get(c);
          const s = subjectOf(c);
          return (
            <li key={c} className={st === 'passed' ? 'is-ok' : undefined}>
              <button type="button" className="pt-node" onClick={() => onPick(c)} title={st && STATUS[st].label}>
                <span>
                  <span className="pt-main">{c}</span>
                  {s && <span className="pt-sub">{s.nameVi}</span>}
                </span>
              </button>
            </li>
          );
        })}
        {opens.length < unlocks.length && (
          <li>
            <button type="button" className="pt-node pt-rest" onClick={() => setAll(true)}>
              Xem {unlocks.length - opens.length} môn nữa
            </button>
          </li>
        )}
        {!unlocks.length && (
          <li className="is-none">
            <End icon={Flag} title="Cuối nhánh" text="Không môn nào phải chờ môn này" />
          </li>
        )}
      </ul>
    </div>
  );
}
