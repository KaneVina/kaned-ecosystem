import { VersionHint } from '@/components/library/VersionHint';
import { useEntityTitle } from '@/lib/pageTitle';
import { VisibilityBadge } from '@/components/library/VisibilityBadge';
import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { RichText } from '@/components/ui/RichText';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  Check,
  Bookmark,
  BookmarkCheck,
  Building2,
  CalendarDays,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  Flag,
  GraduationCap,
  Hash,
  Link2,
  Star,
  ShieldCheck,
  PanelRightClose,
  PanelRightOpen,
  FileText,
} from 'lucide-react';
import { ROLE_LABELS, DOCUMENT_TYPE_LABELS, detectLinkProvider, formatLanguages, languageNames, type DocumentSummaryDto, type LinkProvider } from '@kaned/shared';
import { Avatar } from '@/components/ui/Avatar';
import { RibbonInline } from '@/features/certificates/Ribbons';
import { FileBadge, FileIcon } from '@/components/ui/FileBadge';
import { Stars } from '@/components/ui/Stars';
import { ErrorState, Skeleton } from '@/components/ui/Feedback';
import { SectionHead } from '@/components/ui/Panel';
import { Viewer } from '@/components/paper/Paper';
import { LinkViewer, youtubeVideoId } from '@/components/library/LinkViewer';
import { ProtectedViewer } from '@/components/library/ProtectedViewer';
import { VideoViewer } from '@/components/library/VideoViewer';
import { OfflineButton } from '@/features/offline/OfflineButton';
import { InternalBadge } from '@/components/library/InternalBadge';
import { LecturerDialog } from '@/features/lecturers/LecturerDialog';
import { SubjectDialog } from './SubjectDialog';
import { initials } from '@/features/lecturers/LecturerProfile';
import { GithubGetPanel, GithubViewer } from '@/components/library/GithubViewer';
import { useGithubDocument } from '@/components/library/useGithubDocument';
import { FileViewer, fileEmbedUrl } from '@/components/library/FileViewer';
import { profileFor, subjectTone } from '@/components/paper/profiles';
import { DocCard } from '@/components/library/DocCard';
import { QuickPreview } from '@/components/library/QuickPreview';
import { useCreateReview, useDocument, useDownload, useToggleBookmark } from './queries';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { fmtDate, fmtInt, semesterVi, timeAgo } from '@/lib/format';
import { toApiError } from '@/lib/api';

const DocKagit = lazy(() => import('@/features/kagit/DocKagit'));
import { cn } from '@/lib/cn';

/** A single, landscape YouTube video (not a playlist or a Short). */
const isWideVideo = (p: LinkProvider) => p.kind !== 'short' && Boolean(youtubeVideoId(p));

const STAR_LABELS = ['Chọn số sao', 'Không hữu ích', 'Tạm được', 'Ổn', 'Hữu ích', 'Rất hữu ích'];

/** Five rating buckets. Exact when every rating is a review; otherwise shaped from the average. */
function distribution(avg: number, count: number, scores: number[]): number[] {
  if (scores.length && scores.length >= count) return [5, 4, 3, 2, 1].map((n) => scores.filter((s) => s === n).length);
  const p5 = Math.max(0.05, Math.min(0.95, (avg - 3.9) * 0.95));
  const rest = 1 - p5;
  return [p5, rest * 0.68, rest * 0.2, rest * 0.08, rest * 0.04].map((x) => Math.round(x * count));
}

const VIS_TEXT: Record<string, string> = { public: 'Công khai', unlisted: 'Không công khai', private: 'Riêng tư' };

export function DocumentDetailPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const { data, isLoading, isError, error, refetch } = useDocument(id);
  const location = useLocation();

  useEntityTitle(data?.title);
  const toggleBookmark = useToggleBookmark();
  const download = useDownload();
  const createReview = useCreateReview(id);

  const [rating, setRating] = useState(0);
  const [lecturerOpen, setLecturerOpen] = useState<string | null>(null);
  const [subjectOpen, setSubjectOpen] = useState<string | null>(null);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  // Hide the side panel to give the viewer the full width; remembered on this device.
  const [wide, setWideState] = useState(() => {
    try {
      return localStorage.getItem('kaned:doc-wide') === '1';
    } catch {
      return false;
    }
  });
  const setWide = (v: boolean) => {
    setWideState(v);
    try {
      localStorage.setItem('kaned:doc-wide', v ? '1' : '0');
    } catch {
      /* not remembered */
    }
  };
  // The desktop action bar shows once the panel's (or the collapsed rail's) download button has scrolled away.
  const [barShown, setBarShown] = useState(false);
  useEffect(() => {
    if (!data) return;
    const targets = [...document.querySelectorAll<HTMLElement>('.dp-actions .dl-btn, .dp-actions .dp-locked, .dp-rail .is-primary')];
    if (!targets.length) return;
    const seen = new Map<Element, boolean>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) seen.set(e.target, e.isIntersecting && e.target.getClientRects().length > 0 ? true : e.boundingClientRect.top > window.innerHeight);
      // Shown only when every target is out of view above the screen (scrolled past), not before reaching it.
      setBarShown(targets.every((t) => seen.get(t) === false));
    });
    targets.forEach((t) => io.observe(t));
    return () => io.disconnect();
  }, [data, wide]);
  const [preview, setPreview] = useState<DocumentSummaryDto | null>(null);
  const [dlState, setDlState] = useState<'idle' | 'progress' | 'done'>('idle');
  // GitHub documents download straight from GitHub; Kaned only counts the download.
  const countMutate = download.mutate;
  const docId = data?.id;
  const countDownload = useCallback(() => {
    if (docId) countMutate(docId);
  }, [docId, countMutate]);
  const gh = useGithubDocument(data, countDownload);

  const dist = useMemo(
    () => (data ? distribution(data.ratingAvg, data.ratingCount, data.reviews.map((r) => r.score)) : []),
    [data],
  );

  if (isLoading) {
    return (
      <div className="container doc-page">
        <Skeleton style={{ height: 14, width: 320 }} />
        <div className="dp-head">
          <Skeleton style={{ width: 56, height: 66 }} />
          <div style={{ flex: 1 }}>
            <Skeleton style={{ height: 22, width: 260 }} />
            <Skeleton style={{ height: 34, width: '80%', marginTop: 14 }} />
            <Skeleton style={{ height: 16, width: '50%', marginTop: 14 }} />
          </div>
        </div>
        <div className="dp-layout">
          <Skeleton style={{ height: 620, borderRadius: 14 }} />
          <Skeleton style={{ height: 380, borderRadius: 14 }} />
        </div>
      </div>
    );
  }

  const status = isError ? (error as { status?: number } | null)?.status : undefined;
  if (status === 403 || status === 401) {
    return (
      <div className="container nf">
        <ErrorState
          title="Tài liệu riêng tư"
          description={user ? 'Chỉ tài khoản được cấp quyền mới xem được. Hãy liên hệ người chia sẻ để được thêm vào.' : 'Đăng nhập bằng tài khoản đã được chia sẻ để xem tài liệu này.'}
        />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div className="container nf">
        <ErrorState title="Không tìm thấy tài liệu" description="Tài liệu có thể đã bị gỡ hoặc đường dẫn không đúng." onRetry={() => refetch()} />
      </div>
    );
  }

  // Several subjects: the breadcrumb and colour follow the subject the reader came from, else the main one.
  const allSubjects = data.subjects?.length ? data.subjects : [{ ...data.subject, folder: data.folder ?? null }];
  const fromSubject = (location.state as { fromSubject?: string } | null)?.fromSubject;
  const crumbSubject = allSubjects.find((x) => x.id === fromSubject) ?? allSubjects[0]!;
  const lecturerList = data.lecturers?.length ? data.lecturers : data.lecturer ? [{ id: data.lecturerId ?? null, name: data.lecturer }] : [];
  const tone = subjectTone(crumbSubject.code);
  const profile = profileFor(data.subject.code);
  const maxDist = Math.max(1, ...dist);
  const myReview = data.reviews.find((r) => r.user.id === user?.id);
  const isMine = data.uploader.id === user?.id;
  const label = data.format === 'PPTX' ? 'Slide' : data.format === 'XLSX' ? 'Trang tính' : 'Số trang';
  const isGithub = Boolean(gh.target);
  const isLink = data.format === 'LINK' && !isGithub;
  // Lưu hành nội bộ may forbid downloading the file or opening the original link.
  const canDownload = data.access?.canDownload ?? true;
  // A video (uploaded, or a single YouTube video) gets the whole width: the side cards move under the player.
  const isVideoPage =
    data.format === 'VIDEO' ||
    (data.embed ? data.embed.provider === 'youtube' && !data.embed.tall : isLink && isWideVideo(detectLinkProvider(data.fileUrl)));

  const startDownload = () => {
    if (isGithub) return gh.primary?.run();
    setDlState('progress');
    download.mutate(data.id, {
      onSuccess: ({ fileUrl }) => {
        setDlState('done');
        window.open(fileUrl, '_blank', 'noopener');
        toast.success(isLink ? 'Đã mở liên kết' : 'Đang tải xuống', data.title);
        setTimeout(() => setDlState('idle'), 1800);
      },
      onError: (e) => {
        setDlState('idle');
        toast.error('Không tải được', toApiError(e).message);
      },
    });
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rating) return setReviewError('Chọn số sao trước đã.');
    if (comment.trim().length < 10) return setReviewError('Nhận xét cần ít nhất 10 ký tự.');
    setReviewError('');
    try {
      await createReview.mutateAsync({ score: rating, comment: comment.trim() });
      toast.success('Đã đăng đánh giá', 'Cảm ơn bạn đã đánh giá.');
      setRating(0);
      setComment('');
    } catch (error) {
      toast.error('Không đăng được đánh giá', toApiError(error).message);
    }
  };

  const BookmarkIcon = data.isBookmarked ? BookmarkCheck : Bookmark;
  const ghBusy = Boolean(gh.job && gh.target && gh.job.path === gh.target.path);

  return (
    <>
      <div className="container doc-page">
        <nav className="crumbs" aria-label="Breadcrumb">
          <Link to="/app/library">Thư viện</Link>
          <ChevronRight className="ic" />
          <Link to={`/app/library?universityId=${data.university.id}`}>{data.university.code}</Link>
          <ChevronRight className="ic" />
          <Link to={`/app/subjects/${crumbSubject.code}`}>{crumbSubject.nameVi}</Link>
          <ChevronRight className="ic" />
          {crumbSubject.folder && (
            <>
              <Link to={`/app/subjects/${crumbSubject.code}`}>{crumbSubject.folder.name}</Link>
              <ChevronRight className="ic" />
            </>
          )}
          <span aria-current="page">{data.title}</span>
        </nav>

        <header className="dp-head">
          <FileIcon format={data.format} size="lg" />
          <div className="dp-head-main">
            <div className="dp-tags">
              {allSubjects.map((x) => {
                const t = subjectTone(x.code);
                return (
                  <Link key={x.id} to={`/app/subjects/${x.code}`} className="subj-chip" title={x.nameVi} style={{ ['--tc' as string]: t.c, ['--tt' as string]: t.t }}>
                    {x.code}
                  </Link>
                );
              })}
              <Link className="badge badge-gray" to={`/app/library?type=${data.type}`}>
                {DOCUMENT_TYPE_LABELS[data.type].vi}
              </Link>
              <FileBadge format={data.format} bytes={data.fileBytes} linkUrl={data.linkUrl} provider={data.linkProvider} />
              {data.internal && <InternalBadge long />}
              <VisibilityBadge value={data.visibility} />
            </div>
            <h1 className="t-h1 dp-title">{data.title}</h1>
            <div className="dp-meta">
              <a href="#reviews" className="dp-rating">
                <Stars value={data.ratingAvg} />
                <b>{data.ratingAvg.toFixed(1)}</b>
                <span>{fmtInt(data.ratingCount)} đánh giá</span>
              </a>
              <span>
                <Download className="ic ic-sm" />
                <b>{fmtInt(data.downloads)}</b> lượt tải
              </span>
              <span>
                <Eye className="ic ic-sm" />
                <b>{fmtInt(data.views)}</b> lượt xem
              </span>
              <span>
                <CalendarDays className="ic ic-sm" />
                Đăng {fmtDate(data.createdAt)}
                {data.version ? ` (Ver ${data.version})` : ''}
              </span>
            </div>
          </div>
        </header>

        <div className={cn('dp-layout', wide && !isVideoPage && 'is-wide', isVideoPage && 'is-video')}>
          <div className="dp-main">
            {data.embed ? (
              <ProtectedViewer doc={data} embed={data.embed} />
            ) : isGithub ? (
              <>
                <GithubViewer gh={gh} />
                <GithubGetPanel doc={data} gh={gh} />
              </>
            ) : isLink ? (
              <LinkViewer doc={data} url={data.fileUrl} onOpen={startDownload} page />
            ) : data.format === 'VIDEO' ? (
              <VideoViewer doc={data} page onDownload={canDownload ? startDownload : undefined} />
            ) : fileEmbedUrl(data) ? (
              <FileViewer doc={data} embedUrl={fileEmbedUrl(data)!} />
            ) : (
              <Viewer doc={data} onExpand={() => setFullscreen(true)} onDownload={startDownload} downloading={dlState === 'progress'} />
            )}

            {gh.target && (gh.target.kind === 'repo' || gh.target.kind === 'folder') && (
              <Suspense fallback={null}>
                <DocKagit url={`https://github.com/${gh.target.owner}/${gh.target.repo}${gh.target.ref ? `/tree/${gh.target.ref}${gh.target.path ? `/${gh.target.path}` : ''}` : ''}`} />
              </Suspense>
            )}

            <section className="panel panel-pad dp-about">
              <h2 className="t-h3 dp-card-title">Về tài liệu này</h2>
              <dl className="dp-status">
                <div>
                  <dt>Trạng thái</dt>
                  <dd>
                    {/* Only approved documents are ever shown here. */}
                    <span className="dp-approved">
                      <Check className="ic ic-xs" />
                      Đã duyệt
                    </span>
                  </dd>
                </div>
              </dl>
              <RichText className="dp-desc" text={data.description} />
              {data.tags.length > 0 && (
                <>
                  <h3 className="t-h4" style={{ marginTop: 22 }}>
                    Thẻ
                  </h3>
                  <div className="row-wrap" style={{ marginTop: 10 }}>
                    {data.tags.map((t) => (
                      <Link key={t} className="tag" to={`/app/library?q=${encodeURIComponent(t)}`}>
                        <Hash className="ic ic-xs" />
                        {t}
                      </Link>
                    ))}
                  </div>
                </>
              )}
            </section>

            <section className="panel panel-pad">
              <h2 className="t-h3 dp-card-title">Thông tin môn học</h2>
              <dl className="facts facts-list">
                <div>
                  <dt>Trường</dt>
                  <dd>
                    <Link to={`/app/library?universityId=${data.university.id}`}>{data.university.name}</Link>
                    <span>{data.university.nameVi}</span>
                  </dd>
                </div>
                <div>
                  <dt>{allSubjects.length > 1 ? `Môn học (${allSubjects.length})` : 'Môn học'}</dt>
                  <dd className="dp-subjects">
                    {allSubjects.map((x, i) => (
                      <span key={x.id} className="dp-subject">
                        <button type="button" className="lec-name-btn subj-name-btn" onClick={() => setSubjectOpen(x.code)}>
                          <i className="dp-sdot" style={{ background: subjectTone(x.code).c }} aria-hidden />
                          {x.nameVi}
                          <ChevronRight className="ic ic-xs" />
                        </button>
                        <span>
                          {x.code}, {x.credits} tín chỉ{i === 0 && allSubjects.length > 1 ? ' · môn chính' : ''}
                        </span>
                      </span>
                    ))}
                  </dd>
                </div>
                <div>
                  <dt>Năm học</dt>
                  <dd>
                    <Link to={`/app/library?year=${data.year}`}>Năm {data.year}</Link>
                  </dd>
                </div>
                <div>
                  <dt>Học kỳ</dt>
                  <dd>
                    {data.term ? <span>{data.term.name}</span> : <Link to={`/app/library?semester=${data.semester}`}>{semesterVi(data.semester)}</Link>}
                    {data.period && <span>{data.period}</span>}
                  </dd>
                </div>
                {lecturerList.length > 0 && (
                  <div>
                    <dt>{lecturerList.length > 1 ? `Giảng viên (${lecturerList.length})` : 'Giảng viên'}</dt>
                    <dd className="dp-lecturers">
                      {lecturerList.map((l, i) =>
                        l.id ? (
                          <button key={`${l.id}-${i}`} type="button" className="lec-name-btn" onClick={() => setLecturerOpen(l.id!)}>
                            <span className="lec-mini" aria-hidden>
                              {initials(l.name)}
                            </span>
                            {l.name}
                            <ChevronRight className="ic ic-xs" />
                          </button>
                        ) : (
                          <Link key={`${l.name}-${i}`} className="lec-name-btn" to={`/app/school-info?tab=lecturers&q=${encodeURIComponent(l.name)}`} title="Tìm giảng viên này trong danh bạ">
                            <span className="lec-mini" aria-hidden>
                              {initials(l.name)}
                            </span>
                            {l.name}
                          </Link>
                        ),
                      )}
                    </dd>
                  </div>
                )}
              </dl>
            </section>

            <section className="panel" id="reviews">
              <div className="panel-head">
                <h2 className="t-h3 dp-card-title">Đánh giá</h2>
                <span className="t-small">{fmtInt(data.ratingCount)} lượt chấm</span>
              </div>
              <div className="rv-summary">
                <div className="rv-score">
                  <b>{data.ratingAvg.toFixed(1)}</b>
                  <Stars value={data.ratingAvg} />
                  <span>{fmtInt(data.ratingCount)} lượt chấm</span>
                </div>
                <div className="rv-bars">
                  {dist.map((n, i) => (
                    <div key={i} className="rv-bar">
                      <span>{5 - i}</span>
                      <Star className="ic ic-xs" />
                      <i>
                        <em style={{ width: `${Math.round((n / maxDist) * 100)}%` }} />
                      </i>
                      <span className="n">{n}</span>
                    </div>
                  ))}
                </div>
              </div>

              {!isMine && !myReview && user && (
                <form className={cn('rv-form', (rating > 0 || comment) && 'expanded')} onSubmit={submitReview} noValidate>
                  <div className="rv-form-top">
                    <Avatar name={user.name} src={user.avatarUrl} size="md" />
                    <div>
                      <b>Chấm điểm tài liệu này</b>
                      <div className="star-input" role="radiogroup" aria-label="Số sao" onMouseLeave={() => setHover(0)}>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <label key={n} className={(hover || rating) >= n ? 'on' : undefined} onMouseEnter={() => setHover(n)}>
                            <input type="radio" name="rv-r" value={n} checked={rating === n} onChange={() => setRating(n)} />
                            <span className="sr-only">{n} sao</span>
                            <svg viewBox="0 0 24 24" aria-hidden>
                              <path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z" />
                            </svg>
                          </label>
                        ))}
                        <span className="star-label">{STAR_LABELS[hover || rating]}</span>
                      </div>
                    </div>
                  </div>
                  <div className="rv-form-more">
                    <div className={cn('field', reviewError && 'invalid')}>
                      <label className="sr-only" htmlFor="rv-text">
                        Nhận xét
                      </label>
                      <textarea
                        className="textarea"
                        id="rv-text"
                        maxLength={600}
                        placeholder="Phần nào hữu ích nhất? Có chỗ nào thiếu hay chưa rõ?"
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                      />
                      <span className="hint">Ít nhất 10 ký tự. Đánh giá được hiển thị công khai kèm tên bạn.</span>
                      <span className="error-text">{reviewError}</span>
                    </div>
                    <div className="row" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          setRating(0);
                          setComment('');
                          setReviewError('');
                        }}
                      >
                        Huỷ
                      </button>
                      <button type="submit" className={cn('btn btn-primary btn-sm', createReview.isPending && 'is-loading')}>
                        Đăng đánh giá
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {data.reviews.length === 0 ? (
                <p className="t-small" style={{ padding: '18px 22px' }}>
                  Chưa có nhận xét nào. Bạn có thể là người đầu tiên.
                </p>
              ) : (
                <ul className="rv-list">
                  {data.reviews.map((rv) => (
                    <li key={rv.id} className="rv">
                      <Avatar name={rv.user.name} src={rv.user.avatarUrl} size="md" />
                      <div className="rv-main">
                        <div className="rv-top">
                          <b>{rv.user.name}</b>
                          <span className="t-xs">
                            {rv.user.university?.code}
                            {rv.user.year ? `, năm ${rv.user.year}` : ''}
                          </span>
                          <span className="spacer" />
                          <span className="t-xs">{timeAgo(rv.createdAt)}</span>
                        </div>
                        <Stars value={rv.score} small />
                        <RichText as="p" text={rv.comment} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <aside className="dp-side">
            {/* Collapsed: a slim rail keeps the main actions while the viewer takes the width. */}
            <nav className="dp-rail" aria-label="Thao tác nhanh">
              <button type="button" className="dp-rail-btn" onClick={() => setWide(false)} title="Hiện thông tin tài liệu" aria-label="Hiện thông tin tài liệu">
                <PanelRightOpen className="ic ic-sm" />
              </button>
              {canDownload && !isGithub && (
                <button type="button" className="dp-rail-btn is-primary" onClick={startDownload} title={isLink ? 'Mở liên kết' : `Tải ${data.format}`} aria-label={isLink ? 'Mở liên kết' : 'Tải về'}>
                  {isLink ? <ExternalLink className="ic ic-sm" /> : <Download className="ic ic-sm" />}
                </button>
              )}
              <button type="button" className={cn('dp-rail-btn', data.isBookmarked && 'is-on')} onClick={() => toggleBookmark.mutate(data.id)} title={data.isBookmarked ? 'Đã lưu' : 'Lưu'} aria-label="Lưu tài liệu">
                <BookmarkIcon className="ic ic-sm" />
              </button>
              {data.access.canShare && (
                <button
                  type="button"
                  className="dp-rail-btn"
                  title="Sao chép liên kết"
                  aria-label="Chia sẻ"
                  onClick={async () => {
                    await navigator.clipboard?.writeText(window.location.href);
                    toast.success('Đã sao chép liên kết', 'Dán vào nhóm lớp để chia sẻ.');
                  }}
                >
                  <Link2 className="ic ic-sm" />
                </button>
              )}
            </nav>
            <div className="panel panel-pad dp-actions">
              {isGithub && gh.primary ? (
                <button
                  type="button"
                  className={cn('btn btn-primary btn-lg btn-block dl-btn', ghBusy && 'is-progress')}
                  style={{ ['--p' as string]: ghBusy ? `${Math.round((gh.job?.share ?? 0) * 100)}%` : '0%' }}
                  onClick={gh.primary.run}
                  disabled={Boolean(gh.job)}
                >
                  <span className="dl-fill" />
                  <span className="dl-label">
                    <Download className="ic ic-sm" />
                    {ghBusy ? `Đang gom tệp… ${Math.round((gh.job?.share ?? 0) * 100)}%` : gh.primary.label}
                    {!ghBusy && gh.primary.sub && <small>{gh.primary.sub}</small>}
                  </span>
                </button>
              ) : !canDownload ? (
                <div className="dp-locked">
                  <ShieldCheck className="ic ic-sm" />
                  <div>
                    <b>Chỉ xem trong Kaned</b>
                    <span>{isLink ? 'Tài liệu lưu hành nội bộ, liên kết gốc được ẩn.' : 'Tài liệu lưu hành nội bộ, không cho phép tải về.'}</span>
                  </div>
                </div>
              ) : (
              <button
                type="button"
                className={cn('btn btn-primary btn-lg btn-block dl-btn', dlState === 'progress' && 'is-progress', dlState === 'done' && 'is-done')}
                
                onClick={startDownload}
                disabled={dlState === 'progress'}
              >
                <span className="dl-fill" />
                <span className="dl-label">
                  {dlState === 'done' ? (
                    <Check className="ic ic-sm dl-ok" />
                  ) : isLink ? (
                    <ExternalLink className="ic ic-sm" />
                  ) : (
                    <span className="dl-ic" aria-hidden>
                      <Download className="ic ic-sm" />
                    </span>
                  )}
                  {isLink
                    ? dlState === 'done' ? 'Đã mở' : dlState === 'progress' ? 'Đang mở…' : 'Mở liên kết'
                    : dlState === 'done' ? 'Đã tải xong' : dlState === 'progress' ? 'Đang chuẩn bị tệp…' : `Tải ${data.format}`}
                  {!isLink && dlState === 'idle' && <small>{(data.fileBytes / 1024 / 1024).toFixed(1)} MB</small>}
                </span>
              </button>
              )}
              <div className="dp-act-row">
                <button
                  type="button"
                  className={cn('btn btn-secondary', data.isBookmarked && 'is-on')}
                  aria-pressed={Boolean(data.isBookmarked)}
                  onClick={() => toggleBookmark.mutate(data.id)}
                >
                  <BookmarkIcon className="ic ic-sm" />
                  <span>{data.isBookmarked ? 'Đã lưu' : 'Lưu'}</span>
                </button>
                {data.access.canShare ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={async () => {
                      await navigator.clipboard?.writeText(window.location.href);
                      toast.success('Đã sao chép liên kết', data.internal ? 'Chỉ thành viên Kaned đăng nhập mới mở được.' : 'Dán vào nhóm lớp để chia sẻ.');
                    }}
                  >
                    <Link2 className="ic ic-sm" />
                    Chia sẻ
                  </button>
                ) : (
                  <button type="button" className="btn btn-secondary" disabled title="Tài liệu lưu hành nội bộ không được chia sẻ">
                    <Link2 className="ic ic-sm" />
                    Không chia sẻ
                  </button>
                )}
              </div>
              <OfflineButton doc={data} />
              <dl className="file-facts">
                <div>
                  <dt>Định dạng</dt>
                  <dd>
                    <FileBadge format={data.format} bytes={data.fileBytes} linkUrl={data.linkUrl} provider={data.linkProvider} />
                  </dd>
                </div>
                {isGithub && gh.target && (
                  <>
                    <div>
                      <dt>Repo</dt>
                      <dd>
                        <a className="link-inline" href={`https://github.com/${gh.target.owner}/${gh.target.repo}`} target="_blank" rel="noopener noreferrer">
                          {gh.target.owner}/{gh.target.repo}
                        </a>
                      </dd>
                    </div>
                    {gh.ref && gh.target.kind !== 'release' && (
                      <div>
                        <dt>Nhánh</dt>
                        <dd className="dd-mono">{gh.ref}</dd>
                      </div>
                    )}
                  </>
                )}
                {data.fileCount ? (
                  <div>
                    <dt>Số tệp</dt>
                    <dd>{data.fileCount}</dd>
                  </div>
                ) : !isLink && !isGithub && data.pages ? (
                  <div>
                    <dt>{label}</dt>
                    <dd>{data.pages}</dd>
                  </div>
                ) : null}
                {data.term && (
                  <div>
                    <dt>Kỳ học</dt>
                    <dd>{data.term.name}</dd>
                  </div>
                )}
                <div>
                  <dt>Ngôn ngữ</dt>
                  <dd>
                    <span className="dp-langs" title={languageNames(data.languages)}>
                      <span aria-hidden>{formatLanguages(data.languages)}</span>
                      <span className="sr-only">{languageNames(data.languages)}</span>
                    </span>
                  </dd>
                </div>
                {data.version && (
                  <div>
                    <dt>
                      Phiên bản
                      <VersionHint />
                    </dt>
                    <dd>{data.version}</dd>
                  </div>
                )}
                <div>
                  <dt>Chế độ hiển thị</dt>
                  <dd>
                    {VIS_TEXT[data.visibility ?? 'public']}
                    {data.internal ? ' · Nội bộ' : ''}
                  </dd>
                </div>
              </dl>
              <div className="dp-foot">
                <button type="button" className="dp-foot-btn dp-collapse" onClick={() => setWide(true)} title="Thu gọn để mở rộng vùng xem">
                  <PanelRightClose className="ic ic-sm" />
                  Thu gọn
                </button>
                <button type="button" className="dp-foot-btn dp-report" onClick={() => toast.info('Đã nhận báo cáo', 'Tài liệu sẽ được xem xét trong vòng 24 giờ.')}>
                  <Flag className="ic ic-sm" />
                  Báo cáo tài liệu
                </button>
              </div>
            </div>

            <div className="panel contributor ct2">
              <div className="ct2-cover" aria-hidden />
              <div className="ct2-head">
                <Avatar name={data.uploader.name} src={data.uploader.avatarUrl} size="lg" />
                <p className="ct2-label">Người chia sẻ</p>
                <span className="ct2-name-row">
                  <span className="ct2-name">{data.uploader.name}</span>
                  <RibbonInline user={data.uploader} />
                </span>
                <span className={`ct2-role is-${(data.uploader.role ?? 'STUDENT').toLowerCase()}`}>{ROLE_LABELS[data.uploader.role ?? 'STUDENT'].vi}</span>
              </div>
              {(data.uploader.university || data.uploader.major || data.uploader.year) && (
                <ul className="ct2-facts">
                  {data.uploader.university && (
                    <li>
                      <Building2 className="ic ic-sm" />
                      <span>{data.uploader.university.name}</span>
                    </li>
                  )}
                  {data.uploader.major && (
                    <li>
                      <GraduationCap className="ic ic-sm" />
                      <span>{data.uploader.major.name}</span>
                    </li>
                  )}
                  {data.uploader.year && (
                    <li>
                      <CalendarDays className="ic ic-sm" />
                      <span>Sinh viên năm {data.uploader.year}</span>
                    </li>
                  )}
                </ul>
              )}
              <dl className="ct2-stats">
                <div>
                  <dt>
                    <FileText className="ic ic-xs" />
                    Tài liệu
                  </dt>
                  <dd>{fmtInt(data.uploaderStats.documents)}</dd>
                </div>
                <div title="Tổng lượt xem của mọi tài liệu người này chia sẻ">
                  <dt>
                    <Eye className="ic ic-xs" />
                    Lượt xem
                  </dt>
                  <dd>{fmtInt(data.uploaderStats.views ?? 0)}</dd>
                </div>
                <div>
                  <dt>
                    <Download className="ic ic-xs" />
                    Lượt tải
                  </dt>
                  <dd>{fmtInt(data.uploaderStats.downloads)}</dd>
                </div>
                <div title={data.uploaderStats.ratingCount ? `${fmtInt(data.uploaderStats.ratingCount)} lượt đánh giá` : 'Chưa có đánh giá'}>
                  <dt>
                    <Star className="ic ic-xs" />
                    Điểm TB
                  </dt>
                  <dd className="ct2-score">
                    {data.uploaderStats.ratingAvg !== null && data.uploaderStats.ratingCount > 0 ? (
                      <>
                        {data.uploaderStats.ratingAvg.toFixed(1)}
                        <small>/5 ({fmtInt(data.uploaderStats.ratingCount)})</small>
                      </>
                    ) : (
                      '—'
                    )}
                  </dd>
                </div>
              </dl>
            </div>
          </aside>
        </div>

        {data.moreFromUploader.length > 0 && (
          <section className="dp-section">
            <SectionHead title={`Thêm từ ${data.uploader.name}`} description="Tài liệu khác của người chia sẻ này." />
            <div className="grid-docs grid-4">
              {data.moreFromUploader.slice(0, 4).map((d) => (
                <DocCard key={d.id} doc={d} onToggleBookmark={(x) => toggleBookmark.mutate(x)} onPreview={setPreview} />
              ))}
            </div>
          </section>
        )}

        {data.related.length > 0 && (
          <section className="dp-section">
            <SectionHead
              title="Tài liệu liên quan"
              description={`Tài liệu khác cho ${data.subject.nameVi} và các môn gần.`}
              link={
                <Link className="link" to={`/app/library?subjectId=${data.subject.id}`}>
                  Xem tất cả {data.subject.code}
                  <ChevronRight className="ic ic-sm" />
                </Link>
              }
            />
            <div className="grid-docs grid-4">
              {data.related.slice(0, 4).map((d) => (
                <DocCard key={d.id} doc={d} onToggleBookmark={(x) => toggleBookmark.mutate(x)} onPreview={setPreview} />
              ))}
            </div>
          </section>
        )}
      </div>

      {/* One action bar: always on phones; on wider screens it slides up once the side panel's (or rail's)
          download button has scrolled out of view. Same handlers as the panel, so nothing is triggered twice. */}
      <div className={cn('dp-mobilebar dp-actbar', barShown && !preview && !fullscreen && 'is-shown')} role="region" aria-label="Thao tác tài liệu">
        <div className="dp-actbar-in">
          <span className="dp-actbar-doc">
            <FileIcon format={data.format} size="sm" />
            <b className="dp-actbar-title" title={data.title}>
              {data.title}
            </b>
          </span>
          <span className="dp-actbar-space" />
          {canDownload || isGithub ? (
            <button type="button" className="btn btn-primary dl-btn dp-actbar-dl" onClick={isGithub && gh.primary ? gh.primary.run : startDownload} disabled={Boolean(gh.job) || dlState === 'progress'}>
              <span className="dl-fill" />
              <span className="dl-label">
                {isLink ? <ExternalLink className="ic ic-sm" /> : <Download className="ic ic-sm" />}
                {isGithub ? (ghBusy ? `Đang gom tệp… ${Math.round((gh.job?.share ?? 0) * 100)}%` : (gh.primary?.label ?? 'Tải xuống')) : isLink ? 'Mở liên kết' : dlState === 'progress' ? 'Đang chuẩn bị tệp…' : 'Tải xuống'}
              </span>
            </button>
          ) : (
            <span className="dp-locked is-bar">
              <ShieldCheck className="ic ic-sm" />
              Chỉ xem trong Kaned
            </span>
          )}
          <button
            type="button"
            className={cn('btn btn-secondary dp-actbar-save', data.isBookmarked && 'is-on')}
            aria-pressed={Boolean(data.isBookmarked)}
            aria-label="Lưu tài liệu"
            onClick={() => toggleBookmark.mutate(data.id)}
          >
            <BookmarkIcon className="ic ic-sm" />
            <span className="dp-actbar-label">{data.isBookmarked ? 'Đã lưu' : 'Lưu'}</span>
          </button>
          {data.access.canShare && (
            <button
              type="button"
              className="btn btn-secondary dp-actbar-share"
              onClick={async () => {
                await navigator.clipboard?.writeText(window.location.href);
                toast.success('Đã sao chép liên kết', data.internal ? 'Chỉ thành viên Kaned đăng nhập mới mở được.' : 'Dán vào nhóm lớp để chia sẻ.');
              }}
            >
              <Link2 className="ic ic-sm" />
              <span className="dp-actbar-label">Chia sẻ</span>
            </button>
          )}
        </div>
      </div>

      <QuickPreview
        doc={fullscreen ? data : preview}
        onClose={() => {
          setFullscreen(false);
          setPreview(null);
        }}
        onToggleBookmark={(x) => toggleBookmark.mutate(x)}
        onDownload={(d) => (d.id === data.id ? startDownload() : download.mutate(d.id, { onSuccess: ({ fileUrl }) => window.open(fileUrl, '_blank', 'noopener') }))}
        downloading={download.isPending}
      />
      <LecturerDialog id={lecturerOpen} onClose={() => setLecturerOpen(null)} />
      <SubjectDialog code={subjectOpen} onClose={() => setSubjectOpen(null)} />
    </>
  );
}
