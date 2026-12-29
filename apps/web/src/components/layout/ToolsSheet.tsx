import { useEffect, useMemo, useState, type CSSProperties, type MouseEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Search, ShieldCheck, X } from 'lucide-react';
import { STAFF_ROLES } from '@kaned/shared';
import { ToolArt } from '@/components/illustrations/ToolArt';
import { fold } from '@/lib/exactSearch';
import { cn } from '@/lib/cn';
import { useAuth } from '@/providers/AuthProvider';
import { Sheet } from './Sheet';
import { TOOLS, TOOL_GROUPS, type Tool } from './tools';

/** Everything but Môn học, which has its own tab. Thời khoá biểu lives here on phones. */
const SHEET_TOOLS = TOOLS.filter((t) => t.to !== '/app/subjects');

const isHere = (t: Tool, pathname: string) => Boolean(t.to && (pathname === t.to || pathname.startsWith(`${t.to}/`)));

/** One tool as an app on a home screen: a tinted tile with its icon, the name under it. */
function AppTile({ tool, i, current }: { tool: Tool; i: number; current: boolean }) {
  const inner = (
    <>
      <span className="ts-app-ic">
        <tool.icon className="ic" aria-hidden />
        {tool.to && tool.tag && <i className={cn('ts-app-tag', `is-${tool.tag.tone}`)}>{tool.tag.text}</i>}
      </span>
      <span className="ts-app-name">{tool.short ?? tool.label}</span>
    </>
  );
  const style = { '--i': i } as CSSProperties;
  return tool.to ? (
    <Link to={tool.to} className={cn('ts-app', `ts-tone-${tool.tone}`, current && 'is-current')} style={style} aria-current={current ? 'page' : undefined} aria-label={tool.label} title={tool.description}>
      {inner}
    </Link>
  ) : (
    <span className={cn('ts-app', `ts-tone-${tool.tone}`, 'is-soon')} style={style} aria-disabled="true" aria-label={`${tool.label} (sắp có)`}>
      {inner}
    </span>
  );
}

/**
 * The phone "Công cụ" sheet: a launcher, not a menu. The featured tools as two picture cards, the rest
 * as an app grid in their groups, a search that narrows the grid as you type and hands over to the
 * site-wide search for anything else. Staff find the way to the admin area at its top.
 */
export function ToolsSheet({ open, onClose, onSearch }: { open: boolean; onClose: () => void; onSearch: (q: string) => void }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [q, setQ] = useState('');
  useEffect(() => {
    if (open) setQ('');
  }, [open]);

  const text = fold(q.trim());
  const featured = SHEET_TOOLS.filter((t) => t.to && t.featured);
  const found = useMemo(() => (text ? SHEET_TOOLS.filter((t) => fold(`${t.label} ${t.short ?? ''} ${t.description}`).includes(text)) : []), [text]);
  const count = SHEET_TOOLS.filter((t) => t.to).length;

  // Any link inside closes the sheet, also one to the page already open.
  const onPick = (e: MouseEvent) => {
    if ((e.target as Element).closest('a[href]')) onClose();
  };

  const staff = Boolean(user && STAFF_ROLES.includes(user.role));
  const adminRow = staff && (!text || fold('Trang quản trị admin').includes(text)) && (
    <Link to="/admin" className="ts-all ts-admin">
      <ShieldCheck className="ic ic-sm" aria-hidden />
      <span>Trang quản trị</span>
      <ArrowRight className="ic ic-sm" aria-hidden />
    </Link>
  );

  let n = 0;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Công cụ"
      className="ts"
      head={(id) => (
        <div className="bsheet-head ts-head">
          <div className="ts-title">
            <h2 id={id}>Công cụ</h2>
            <p>{count} công cụ cho việc học của bạn</p>
          </div>
          <button type="button" className="bsheet-x" onClick={onClose} aria-label="Đóng">
            <X className="ic" />
          </button>
          <label className="ts-search">
            <Search className="ic ic-sm" aria-hidden />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && q.trim() && !found.length) onSearch(q.trim());
              }}
              placeholder="Tìm công cụ"
              aria-label="Tìm công cụ"
              enterKeyHint="search"
              autoComplete="off"
            />
            {q && (
              <button type="button" className="ts-clear" onClick={() => setQ('')} aria-label="Xoá">
                <X className="ic ic-xs" />
              </button>
            )}
          </label>
        </div>
      )}
    >
      <div className="ts-body" onClick={onPick}>
        {adminRow}
        {text ? (
          <section className="ts-group" aria-label="Kết quả">
            {found.length ? (
              <div className="ts-grid">
                {found.map((t) => (
                  <AppTile key={t.label} tool={t} i={n++} current={isHere(t, pathname)} />
                ))}
              </div>
            ) : adminRow ? null : (
              <p className="ts-empty">Không có công cụ nào khớp “{q.trim()}”.</p>
            )}
            <button type="button" className="ts-all" onClick={() => onSearch(q.trim())}>
              <Search className="ic ic-sm" aria-hidden />
              <span>
                Tìm “<b>{q.trim()}</b>” trong tài liệu, môn học, giảng viên
              </span>
              <ArrowRight className="ic ic-sm" aria-hidden />
            </button>
          </section>
        ) : (
          <>
            {featured.length > 0 && (
              <section className="ts-feat" aria-label="Nổi bật">
                {featured.map((f, k) => (
                  <Link key={f.label} to={f.to!} className={cn('ts-feat-card', `ts-tone-${f.tone}`, isHere(f, pathname) && 'is-current')} style={{ '--i': k } as CSSProperties}>
                    <span className="ts-feat-art" aria-hidden>
                      <ToolArt name={f.art} className="tool-thumb" />
                    </span>
                    <span className="ts-feat-text">
                      <b>{f.label}</b>
                      <small>{f.description}</small>
                    </span>
                    {f.tag && <i className={cn('ts-feat-tag', `is-${f.tag.tone}`)}>{f.tag.text}</i>}
                  </Link>
                ))}
              </section>
            )}
            {TOOL_GROUPS.map((g) => {
              const list = SHEET_TOOLS.filter((t) => t.group === g.id && !featured.includes(t));
              return list.length ? (
                <section key={g.id} className="ts-group" aria-labelledby={`ts-g-${g.id}`}>
                  <h3 className="ts-label" id={`ts-g-${g.id}`}>
                    {g.label}
                  </h3>
                  <div className="ts-grid">
                    {list.map((t) => (
                      <AppTile key={t.label} tool={t} i={n++} current={isHere(t, pathname)} />
                    ))}
                  </div>
                </section>
              ) : null;
            })}
            <button type="button" className="ts-all" onClick={() => onSearch('')}>
              <Search className="ic ic-sm" aria-hidden />
              <span>Tìm tài liệu, môn học, giảng viên…</span>
              <ArrowRight className="ic ic-sm" aria-hidden />
            </button>
          </>
        )}
      </div>
    </Sheet>
  );
}
