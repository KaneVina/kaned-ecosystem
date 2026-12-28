import { HomeSchedule } from '@/features/timetable/HomeSchedule';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookMarked, Building2, GraduationCap, Layers, ChevronRight, Library, Lock, PenLine, Sparkles } from 'lucide-react';
import type { DocumentSummaryDto } from '@kaned/shared';
import { DocCard, DocCardSkeleton } from '@/components/library/DocCard';
import { QuickPreview } from '@/components/library/QuickPreview';
import { SectionHead } from '@/components/ui/Panel';
import { Typewriter } from '@/components/ui/Typewriter';
import { FileIcon } from '@/components/ui/FileBadge';
import { TOOLS } from '@/components/layout/tools';
import { subjectTone } from '@/components/paper/profiles';
import { useDocuments, useDownload, useSavedDocuments, useToggleBookmark } from '@/features/library/queries';
import { usePlanner } from '@/features/grades/queries';
import { useAuth } from '@/providers/AuthProvider';
import { useTerms } from '@/features/catalog/queries';
import { timeAgo } from '@/lib/format';
import { cn } from '@/lib/cn';
import { ToolArt } from '@/components/illustrations/ToolArt';
import { ProfileQuest } from '@/components/profile/ProfileQuest';
import { NoticeBoard } from '@/features/notices/NoticeBoard';
import { StudyBoard } from './StudyBoard';
import { DateClock, SkyScene } from './Sky';
import { useHeadingFx } from './useHeadingFx';

const GREETINGS = ['hôm nay học gì?', 'ôn môn nào trước?', 'tìm đề thi cũ nhé?', 'GPA kỳ này lên nào!'];

/** Greeting by the time of day; between midnight and 5 am, night owls get their own. */
function dayGreeting(h = new Date().getHours()) {
  if (h < 5) return 'Chào cú đêm';
  if (h < 11) return 'Chào buổi sáng';
  if (h < 13) return 'Chào buổi trưa';
  if (h < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

export function DashboardPage() {
  const { user } = useAuth();
  const { data: terms } = useTerms(user?.university?.id);
  const cur = terms?.find((t) => t.current);
  const { data: plan } = usePlanner(user?.majorId ?? undefined);
  const { data: saved } = useSavedDocuments();
  const toggleBookmark = useToggleBookmark();
  const download = useDownload();
  const [preview, setPreview] = useState<DocumentSummaryDto | null>(null);

  const nextIds = useMemo(() => (plan?.suggestion ?? []).map((s) => s.subjectId), [plan]);
  const { data: forNext, isLoading: loadingNext } = useDocuments(
    { subjectId: nextIds, sort: 'downloads', pageSize: 8 },
    { enabled: nextIds.length > 0 },
  );
  const { data: trending, isLoading: loadingTrending } = useDocuments({ sort: 'downloads', pageSize: 8 });
  const docs = useMemo(() => {
    const forNextItems = nextIds.length ? (forNext?.items ?? []) : [];
    // Too few for the next subjects leaves a gap in the row; top up with what's popular.
    const seen = new Set(forNextItems.map((d) => d.id));
    const extra = (trending?.items ?? []).filter((d) => !seen.has(d.id));
    const want = forNextItems.length > 4 ? 8 : 4;
    return [...forNextItems, ...extra].slice(0, Math.max(want, forNextItems.length));
  }, [nextIds.length, forNext, trending]);
  const docsLoading = nextIds.length ? loadingNext : loadingTrending;
  // Phones show these as a swipe row; it must start at the first card (the browser's snapping can leave it
  // on a card in the middle while the cards appear).
  const docsRow = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = docsRow.current;
    if (!el) return;
    el.scrollLeft = 0;
    const r = requestAnimationFrame(() => (el.scrollLeft = 0));
    const t = window.setTimeout(() => el.scrollLeft < 4 || el.matches(':hover, :focus-within') || (el.scrollLeft = 0), 400);
    return () => {
      cancelAnimationFrame(r);
      window.clearTimeout(t);
    };
  }, [docsLoading, docs.length]);

  const firstName = user?.name.trim().split(/\s+/).slice(-1)[0] ?? 'bạn';
  const hello = useMemo(() => dayGreeting(), []);
  const hiRef = useRef<HTMLHeadingElement>(null);
  useHeadingFx(hiRef);
  const summary = plan?.summary;
  const blocked = summary?.blocked ?? [];

  return (
    <>
      <div className="page-head dash-head">
        <SkyScene />
        <div className="container">
          <DateClock />
          <h1 ref={hiRef} className="t-display dash-hi" aria-label={`${hello} ${firstName}, hôm nay học gì?`}>
                <span aria-hidden>
                  {hello} <span className="hi-name">{firstName}</span>,{' '}
                </span>
                <Typewriter phrases={GREETINGS} startDelayMs={350} />
              </h1>
          <div className="ph-row dash-row">
            <div>
              {user?.major ? (
                <div className="ph-meta">
                  <span className="ph-meta-i">
                    <GraduationCap className="ic ic-sm" />
                    {user.major.name}
                  </span>
                  {user.university && (
                    <span className="ph-meta-i">
                      <Building2 className="ic ic-sm" />
                      {user.university.name}
                    </span>
                  )}
                  {user.year ? (
                    <span className="ph-meta-i">
                      <Layers className="ic ic-sm" />
                      Năm {user.year}
                    </span>
                  ) : null}
                </div>
              ) : (
                <p className="ph-desc">Thêm trường và ngành vào hồ sơ để nhận gợi ý môn học.</p>
              )}
            </div>
            <div className="ph-actions">
              <Link to="/app/subjects" className="btn btn-secondary">
                Nhập điểm
              </Link>
              <Link to="/app/library" className="btn btn-primary">
                <Library className="ic ic-sm" />
                Mở thư viện
              </Link>
            </div>
          </div>

          <ProfileQuest />

        </div>
      </div>

      <div className="container">
        <NoticeBoard term={cur} terms={terms} />
        <HomeSchedule />
        <StudyBoard />

        {/* What to study next */}
        {plan && (
          <section className="section dash-next">
            <SectionHead
              title="Kỳ tới bạn học được"
              description="Theo điểm đã nhập và điều kiện tiên quyết. Môn học lại và môn mở khoá nhiều môn được xếp trước."
              link={
                <Link className="link" to="/app/subjects">
                  Xem cả lộ trình
                  <ChevronRight className="ic ic-sm" />
                </Link>
              }
            />
            <div className="dash-next-grid">
              <div className="dash-plan">
                {plan.suggestion.length ? (
                  <>
                    <ol>
                      {plan.suggestion.map((s, i) => {
                        const tone = subjectTone(s.code);
                        return (
                          <li key={s.subjectId}>
                            <Link to={`/app/subjects/${s.code}`} style={{ ['--tc' as string]: tone.c, ['--tt' as string]: tone.t }}>
                              <span className="dash-n">{i + 1}</span>
                              <span className="subj-chip">{s.code}</span>
                              <span className="dash-plan-name">{s.nameVi ?? s.name}</span>
                              {s.status === 'failed' && <span className="badge badge-red">Học lại</span>}
                              {s.unlocks.length > 0 && <span className="dash-unlocks">mở {s.unlocks.length} môn</span>}
                              <span className="dash-cr">{s.credits} TC</span>
                            </Link>
                          </li>
                        );
                      })}
                    </ol>
                    <p className="dash-plan-total">
                      <Sparkles className="ic ic-sm" />
                      Tổng {plan.suggestion.reduce((n, s) => n + s.credits, 0)} tín chỉ, trong giới hạn 18 tín chỉ một kỳ.
                    </p>
                  </>
                ) : (
                  <div className="dash-plan-empty">
                    <span className="dash-plan-empty-ic" aria-hidden>
                      <PenLine className="ic" />
                    </span>
                    <div className="dash-plan-empty-text">
                      <b>Chưa có môn nào mở cho kỳ tới</b>
                      <p>
                        Nhập điểm các môn bạn đã học để Kaned biết bạn đủ điều kiện môn nào.
                        {blocked.length > 0 && ` Hiện có ${blocked.length} môn đang chờ môn tiên quyết.`}
                      </p>
                    </div>
                    <Link className="btn btn-primary btn-sm" to="/app/subjects">
                      Nhập điểm
                      <ArrowRight className="ic ic-sm" />
                    </Link>
                  </div>
                )}
              </div>

              <div className="dash-blocked">
                <h3>
                  <Lock className="ic ic-sm" />
                  Đang bị chặn
                </h3>
                {blocked.length ? (
                  <ul>
                    {blocked.slice(0, 5).map((b) => {
                      const missing = b.checks.filter((c) => !c.ok);
                      return (
                        <li key={b.subjectId}>
                          <Link to={`/app/subjects/${b.code}`}>
                            <b>{b.code}</b>
                            <span>{missing[0]?.text}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="t-small">Bạn đủ điều kiện cho mọi môn.</p>
                )}
                {blocked.length > 5 && (
                  <Link to="/app/subjects" className="link">
                    Xem thêm {blocked.length - 5} môn
                  </Link>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Documents for those subjects */}
        <section className="section">
          <SectionHead
            title={nextIds.length && forNext?.items.length ? 'Tài liệu cho các môn kỳ tới' : 'Được tải nhiều tuần này'}
            description={
              nextIds.length && forNext?.items.length
                ? 'Đề thi, slide và ghi chép cho các môn bạn sắp học.'
                : 'Tài liệu được tải nhiều nhất gần đây.'
            }
            link={
              <Link className="link" to="/app/library">
                Mở thư viện
                <ChevronRight className="ic ic-sm" />
              </Link>
            }
          />
          <div ref={docsRow} className="grid-docs grid-4 dash-docs">
            {docsLoading
              ? Array.from({ length: 4 }, (_, i) => <DocCardSkeleton key={i} />)
              : docs.slice(0, 8).map((d) => (
                  <DocCard key={d.id} doc={d} onToggleBookmark={(id) => toggleBookmark.mutate(id)} onPreview={setPreview} />
                ))}
          </div>
        </section>

        {/* Ecosystem */}
        <section className="section dash-eco">
          <SectionHead
            title="Hệ sinh thái Kaned"
            description="Các công cụ dùng chung tài khoản và dữ liệu học tập của bạn."
          />
          <div className="dash-tools">
            <Link to="/app/library" className="dash-tool">
              <ToolArt name="library" className="dash-tool-art" />
              <b>Thư viện học liệu</b>
              <small>Đề thi, slide, ghi chép. Lọc theo trường, môn và học kỳ.</small>
              <ArrowRight className="ic ic-sm dash-tool-go" />
            </Link>
            {TOOLS.map((t) =>
              t.to ? (
                <Link key={t.label} to={t.to} className="dash-tool">
                  <ToolArt name={t.art} className="dash-tool-art" />
                  <b>{t.label}</b>
                  <small>{t.description}</small>
                  <ArrowRight className="ic ic-sm dash-tool-go" />
                </Link>
              ) : (
                <div key={t.label} className="dash-tool is-soon">
                  <ToolArt name={t.art} className="dash-tool-art" />
                  <b>
                    {t.label} <span className="badge badge-gray">Sắp có</span>
                  </b>
                  <small>{t.description}</small>
                </div>
              ),
            )}
          </div>
        </section>

        {/* Saved */}
        <section className="section dash-saved-sec">
          <div>
            <div className="panel">
              <div className="panel-head">
                <h2 className="t-h4">
                  <BookMarked className="ic ic-sm" style={{ display: 'inline', verticalAlign: '-3px', marginRight: 6, color: 'var(--brand)' }} />
                  Đã lưu gần đây
                </h2>
                <Link className="link" to="/app/saved">
                  Xem tất cả
                </Link>
              </div>
              {saved?.length ? (
                <ul className="dash-saved">
                  {saved.slice(0, 6).map((d) => (
                    <li key={d.id}>
                      <Link to={`/app/library/${d.id}`}>
                        <FileIcon format={d.format} size="sm" />
                        <span>
                          <b>{d.title}</b>
                          <small>
                            {d.subject.code} · {d.uploader.name} · {timeAgo(d.createdAt)}
                          </small>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="t-small" style={{ padding: '18px 22px' }}>
                  Bấm biểu tượng đánh dấu trên tài liệu để dành đọc lại ở đây.
                </p>
              )}
            </div>
          </div>
        </section>
      </div>

      <QuickPreview
        doc={preview ? (docs.find((d) => d.id === preview.id) ?? preview) : null}
        onClose={() => setPreview(null)}
        onToggleBookmark={(id) => toggleBookmark.mutate(id)}
        onDownload={(d) => download.mutate(d.id, { onSuccess: ({ fileUrl }) => window.open(fileUrl, '_blank', 'noopener') })}
        downloading={download.isPending}
      />
    </>
  );
}
