import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Route } from 'lucide-react';
import type { SchoolOverviewDto, SubjectStatus } from '@kaned/shared';
import { CountUp } from '@/components/ui/CountUp';
import { cn } from '@/lib/cn';
import { CampusLine, Monogram, fmtD, termState, useSchoolOverview } from '@/features/lecturers/SchoolHero';
import { STATUS } from './status';
import { termLabel, termsFromNow, type Outlook } from './outlook';

/*
 * The top of /app/subjects, one card in two parts. Left: the student's school,
 * its current term, the student's cohort, when the graduation plan finishes and
 * the last term allowed on campus. Right: the programme's progress and the four
 * status filters for the list below.
 */

type Tile = Extract<SubjectStatus, 'available' | 'blocked' | 'failed' | 'in_progress'>;
const TILES: Tile[] = ['available', 'blocked', 'failed', 'in_progress'];

export interface OverviewUniversity {
  id: string;
  code: string;
  name: string;
  nameVi: string;
  color: string;
}

export function SubjectsOverview({
  university,
  outlook,
  progress,
  earned,
  total,
  counts,
  filter,
  onFilter,
  showPathway,
}: {
  university: OverviewUniversity | null | undefined;
  outlook: Outlook;
  progress: number;
  earned: number;
  total: number;
  counts: Record<Tile, number>;
  filter: string;
  onFilter: (st: Tile) => void;
  showPathway: boolean;
}) {
  const pct = Math.max(0, Math.min(100, progress));
  return (
    <section className={cn('sw-overview', !university && 'is-solo')} style={university ? ({ '--uc': university.color } as CSSProperties) : undefined} aria-label="Tổng quan học tập">
      {university && <School university={university} outlook={outlook} />}

      <div className="swo-prog">
        <div className="swo-prog-head">
          <h2>Tiến độ chương trình</h2>
          <p className="swo-prog-line">
            <b className="swo-pct">
              <CountUp value={pct} />%
            </b>
            <span className="swo-cr">
              {earned}/{total} tín chỉ đã qua
            </span>
          </p>
        </div>
        <span className="swo-bar" role="progressbar" aria-label="Tiến độ chương trình" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <i style={{ width: `${pct}%` }} />
        </span>
        <div className="swo-status" role="group" aria-label="Lọc danh sách theo trạng thái">
          {TILES.map((st) => {
            const S = STATUS[st];
            const on = filter === st;
            return (
              <button
                key={st}
                type="button"
                className={cn('swo-st', `st-${st}`, on && 'on', counts[st] === 0 && 'is-zero')}
                onClick={() => onFilter(st)}
                aria-pressed={on}
                title={S.hint}
              >
                <span className="swo-st-l">
                  <S.icon className="ic ic-xs" aria-hidden />
                  <span>{S.label}</span>
                </span>
                <b className="swo-st-n">{counts[st]}</b>
              </button>
            );
          })}
        </div>
        {showPathway && (
          <Link to="/app/tools/pathway" className="btn btn-primary btn-sm swo-path">
            <Route className="ic ic-sm" />
            Tư vấn lộ trình tốt nghiệp
          </Link>
        )}
      </div>
    </section>
  );
}

/** One fact under the school: a label, the value, and a muted note. */
function Fact({ label, value, note, tone, title }: { label: string; value: ReactNode; note?: ReactNode; tone?: 'warn' | 'ok'; title?: string }) {
  return (
    <div className={cn('swo-fact', tone && `is-${tone}`)} title={title}>
      <dt>{label}</dt>
      <dd>{value}</dd>
      {note && <small>{note}</small>}
    </div>
  );
}

function School({ university, outlook }: { university: OverviewUniversity; outlook: Outlook }) {
  const q = useSchoolOverview(university.id);
  const o: SchoolOverviewDto | undefined = q.data;
  const u = o?.university ?? university;
  const logo = o?.university.logoUrl ?? null;
  const [logoOk, setLogoOk] = useState(true);
  useEffect(() => setLogoOk(true), [logo]);
  const loading = q.isPending;

  const term = o?.term ?? null;
  const t = term ? termState(term) : null;
  const termNote = !t
    ? loading
      ? '\u00a0'
      : 'Trường chưa cập nhật'
    : t.p.state === 'running'
      ? 'Đang diễn ra'
      : t.pill.text;
  const termTip = term?.startsOn && term.endsOn ? `${term.schoolYear} - ${fmtD(term.startsOn)} – ${fmtD(term.endsOn)}` : term?.schoolYear;

  const { deadline, expected, onTime } = outlook;
  const left = deadline ? termsFromNow(deadline) : null;
  const slack = expected && deadline ? termsFromNow(deadline) - termsFromNow(expected) : null;

  return (
    <div className={cn('swo-school', loading && 'is-loading')} style={{ '--uc': u.color } as CSSProperties}>
      <div className="swo-id">
        {logo && logoOk ? <img className="swo-logo" src={logo} alt={`Logo ${u.code}`} onError={() => setLogoOk(false)} /> : <Monogram code={u.code} color={u.color} />}
        <div className="swo-id-text">
          <h2 title={u.nameVi}>
            <span className="swo-name">{u.nameVi}</span>
            <span className="si-code">{u.code}</span>
          </h2>
          {o ? <CampusLine o={o} sep=" - " /> : <p className="swo-id-sub">{loading ? '\u00a0' : u.name}</p>}
        </div>
        <Link to="/app/school-info" className="swo-link">
          Tra cứu thông tin
          <ArrowRight className="ic ic-xs" />
        </Link>
      </div>

      <dl className="swo-facts">
        <Fact label="Kỳ học" value={term ? term.name : loading ? <i className="swo-skel" /> : '—'} note={termNote} title={termTip ?? undefined} />
        <Fact
          label="Khoá"
          value={outlook.cohortLabel ?? '—'}
          note={
            outlook.cohortLabel ? (
              outlook.studentCode
            ) : (
              <Link className="link" to="/app/profile">
                Thêm mã số sinh viên
              </Link>
            )
          }
        />
        {deadline && (
          <>
            <Fact
              label="Dự kiến tốt nghiệp"
              value={expected ? termLabel(expected) : '—'}
              note={expected ? (slack! > 0 ? `Sớm hơn hạn chót ${slack} kỳ` : slack === 0 ? 'Đúng kỳ hạn chót' : `Trễ ${-slack!} kỳ so với hạn chót`) : 'Chưa tính được'}
              tone={onTime === false ? 'warn' : undefined}
              title="Theo lộ trình trong “Tư vấn lộ trình tốt nghiệp”"
            />
            <Fact
              label="Hạn chót tại trường"
              value={termLabel(deadline)}
              note={left! > 0 ? `Còn ${left} kỳ` : left === 0 ? 'Kỳ này' : 'Đã qua'}
              title={`${outlook.cohortLabel} phải học tại trường chậm nhất kỳ ${deadline}`}
            />
          </>
        )}
      </dl>
    </div>
  );
}
