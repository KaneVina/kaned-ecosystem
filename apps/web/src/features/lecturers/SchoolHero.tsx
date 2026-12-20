import { useEffect, useState, type CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ChevronDown, ExternalLink, Globe, MapPin } from 'lucide-react';
import { UNIVERSITY_KIND_LABELS, termProgress, type AcademicTermDto, type SchoolOverviewDto, type UniversityKind } from '@kaned/shared';
import { Dropdown } from '@/components/ui/Dropdown';
import { http } from '@/lib/api';
import { cn } from '@/lib/cn';
import './schoolInfo.css';

/*
 * A school's identity: logo, names, facts, campuses and the current term, with
 * the overview query. The hero of /app/school-info; the subjects page's
 * overview card uses the same query, campus line and term state.
 */

export const schoolKeys = {
  overview: (id: string) => ['school-info', id, 'overview'] as const,
  departments: (id: string) => ['school-info', id, 'departments'] as const,
  resources: (id: string) => ['school-info', id, 'resources'] as const,
};

/** GET /school-info/:uni/overview, shared by the school page and the subjects page. */
export function useSchoolOverview(uni: string | null | undefined) {
  return useQuery({
    queryKey: schoolKeys.overview(uni ?? ''),
    queryFn: async () => (await http.get<SchoolOverviewDto>(`/school-info/${uni}/overview`)).data,
    enabled: Boolean(uni),
    staleTime: 60_000,
  });
}

export function Monogram({ code, color }: { code: string; color: string }) {
  return (
    <span className="si-mono" style={{ background: color }} aria-hidden>
      {code.slice(0, 4)}
    </span>
  );
}


/** The main campus, and every campus with its map in a menu. */
export function CampusLine({ o, menuId, sep = ' · ' }: { o: SchoolOverviewDto; menuId?: string; sep?: string }) {
  const u = o.university;
  const main = o.campuses.find((c) => c.isMain) ?? o.campuses[0];
  const others = o.campuses.length - (main ? 1 : 0);
  return (
      <div className="si-campus">
      {main ? (
        <>
          <MapPin className="ic ic-xs" />
          <span className="si-campus-main" title={main.address ?? main.name}>
            {main.name}
            {main.address ? `${sep}${main.address}` : ''}
          </span>
        </>
      ) : (
        <span className="si-muted">Trường chưa cập nhật cơ sở</span>
      )}
      {o.campuses.length > 0 && (
        <Dropdown
          className="si-campus-menu"
          portal
          trigger={(p) => (
            <button type="button" id={menuId} className="si-campus-more" {...p}>
              {others > 0 ? `+${others} cơ sở` : 'Xem bản đồ'}
              <ChevronDown className="ic ic-xs" />
            </button>
          )}
        >
          <p className="menu-label">Các cơ sở</p>
          {o.campuses.map((c) => (
            <a key={c.id} role="menuitem" href={c.mapUrl ?? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${u.nameVi} ${c.name}`)}`} target="_blank" rel="noopener noreferrer" className="si-campus-item">
              <MapPin className="ic ic-sm" />
              <span>
                <b>
                  {c.name}
                  {c.isMain ? ' (cơ sở chính)' : ''}
                </b>
                {c.address && <small>{c.address}</small>}
              </span>
              <ExternalLink className="ic ic-xs" />
            </a>
          ))}
        </Dropdown>
      )}
    </div>
  );
}

export const fmtD = (d: string) => d.split('-').reverse().join('/');

export function termState(t: AcademicTermDto) {
  const p = termProgress(t);
  const pill =
    p.state === 'running'
      ? { cls: 'is-running', text: 'Đang diễn ra' }
      : p.state === 'upcoming'
        ? { cls: 'is-upcoming', text: `Sắp bắt đầu · ${p.daysToStart} ngày` }
        : p.state === 'ended'
          ? { cls: 'is-ended', text: 'Đã kết thúc' }
          : { cls: 'is-ended', text: 'Chưa có ngày' };
  return { p, pill };
}

export function Hero({ o }: { o: SchoolOverviewDto }) {
  const u = o.university;
  const [logoOk, setLogoOk] = useState(true);
  useEffect(() => setLogoOk(true), [u.logoUrl]);
  const host = u.website ? (() => { try { return new URL(u.website).host.replace(/^www\./, ''); } catch { return u.website; } })() : null;
  return (
    <section className="si-hero" style={{ '--uc': u.color } as CSSProperties} aria-label={u.nameVi}>
      <div className="si-hero-id">
        {u.logoUrl && logoOk ? <img className="si-logo" src={u.logoUrl} alt={`Logo ${u.code}`} onError={() => setLogoOk(false)} /> : <Monogram code={u.code} color={u.color} />}
        <div className="si-hero-names">
          <h2 className="si-name" title={u.nameVi}>
            {u.nameVi}
          </h2>
          <p className="si-name-en" title={u.name}>
            {u.name}
          </p>
          <p className="si-facts">
            <span className="si-code">{u.code}</span>
            <span>{UNIVERSITY_KIND_LABELS[u.kind as UniversityKind] ?? u.kind}</span>
            {u.foundedYear && <span>Thành lập {u.foundedYear}</span>}
            {host && (
              <a href={u.website!} target="_blank" rel="noopener noreferrer" className="si-web">
                <Globe className="ic ic-xs" />
                {host}
              </a>
            )}
          </p>
          <CampusLine o={o} menuId="si-campus-btn" />
        </div>
      </div>
      <TermBox o={o} />
    </section>
  );
}

export function TermBox({ o }: { o: SchoolOverviewDto }) {
  const t = o.term;
  if (!t) {
    return (
      <div className="si-term is-empty">
        <CalendarDays className="ic" />
        <span>Trường chưa cập nhật kỳ học</span>
      </div>
    );
  }
  const { p, pill } = termState(t);
  return (
    <div className="si-term">
      <div className="si-term-top">
        <span className="si-term-year">{t.schoolYear}</span>
        <span className={cn('si-pill', pill.cls)}>{pill.text}</span>
      </div>
      <b className="si-term-name" title={t.name}>
        {t.name}
      </b>
      {t.startsOn && t.endsOn && (
        <>
          <span className="si-term-dates">
            {fmtD(t.startsOn)} – {fmtD(t.endsOn)}
          </span>
          <span className="si-term-bar" role="progressbar" aria-label="Tiến độ kỳ học" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p.elapsed * 100)}>
            <i style={{ width: `${p.elapsed * 100}%` }} />
          </span>
          <small className="si-term-cap">{p.state === 'running' ? `Đã qua ${Math.round(p.elapsed * 100)}% kỳ học` : p.state === 'upcoming' ? 'Kỳ học tiếp theo' : 'Kỳ học gần nhất'}</small>
        </>
      )}
    </div>
  );
}
