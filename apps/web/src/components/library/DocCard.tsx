import { Link } from 'react-router-dom';
import { MoreSubjects, useCardSubjects } from './cardSubjects';
import { ArrowRight, Bookmark, BookmarkCheck, Building2, CalendarDays, Download, Eye, FileText, GitBranch, HardDrive, Languages, Share2, Star } from 'lucide-react';
import { copyText } from '@/lib/share';
import { useToast } from '@/providers/ToastProvider';
import { DOCUMENT_TYPE_LABELS, detectLinkProvider, formatLanguages, linkProviderLabel, type DocumentSummaryDto } from '@kaned/shared';
import { KMark } from '@/components/ui/KMark';
import { Avatar } from '@/components/ui/Avatar';
import { FileBadge } from '@/components/ui/FileBadge';
import { InternalBadge } from './InternalBadge';
import { RatingInline } from '@/components/ui/Stars';
import { DocThumb } from '@/components/paper/Paper';
import { subjectTone } from '@/components/paper/profiles';
import { fmtBytes, fmtCompact, fmtInt, semesterVi, shortName, timeAgo } from '@/lib/format';
import { cn } from '@/lib/cn';

interface CardProps {
  doc: DocumentSummaryDto;
  onToggleBookmark?: (id: string) => void;
  onPreview?: (doc: DocumentSummaryDto) => void;
  onDownload?: (doc: DocumentSummaryDto) => void;
  /** A short "why you're seeing this" line, e.g. on the dashboard. */
  reason?: string;
}

function BookmarkButton({ doc, onToggle }: { doc: DocumentSummaryDto; onToggle: (id: string) => void }) {
  const on = Boolean(doc.isBookmarked);
  return (
    <button
      type="button"
      className={cn('icon-btn bm-btn', on && 'is-on')}
      aria-pressed={on}
      aria-label={on ? 'Bỏ lưu tài liệu' : 'Lưu tài liệu'}
      data-tip={on ? 'Đã lưu' : 'Lưu'}
      onClick={() => onToggle(doc.id)}
    >
      {on ? <BookmarkCheck className="ic" /> : <Bookmark className="ic" />}
    </button>
  );
}

/** Copies the page link, or opens the share sheet where the device has one. */
function useShareDoc() {
  const toast = useToast();
  return async (doc: DocumentSummaryDto) => {
    const url = `${window.location.origin}/app/library/${doc.id}`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: doc.title, url });
        return;
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return;
      }
    }
    if (await copyText(url)) toast.success('Đã sao chép liên kết');
    else toast.error('Không thể sao chép liên kết');
  };
}

/**
 * The coloured spine down the left of a document card, in the subject's colour: the Kaned mark
 * and name at the top, then Lưu, Xem trước and Chia sẻ stacked below it.
 */
function DocRail({ doc, onToggleBookmark, onPreview }: CardProps) {
  const share = useShareDoc();
  const on = Boolean(doc.isBookmarked);
  return (
    <aside className="doc-rail" aria-label={`Thao tác với ${doc.title}`}>
      <div className="doc-rail-top">
        <span className="doc-rail-logo" aria-hidden>
          <KMark size={22} />
        </span>
        <span className="doc-rail-brand">Kaned</span>
      </div>
      <svg className="doc-rail-curve" viewBox="0 0 12 26" preserveAspectRatio="none" aria-hidden>
        <path d="M0 0H12C12 13 0 13 0 26Z" />
      </svg>
      <div className="doc-rail-acts">
        <button
          type="button"
          className={cn('doc-rail-btn', on && 'is-on')}
          aria-pressed={on}
          aria-label={on ? 'Bỏ lưu tài liệu' : 'Lưu tài liệu'}
          title={on ? 'Đã lưu' : 'Lưu'}
          disabled={!onToggleBookmark}
          onClick={() => onToggleBookmark?.(doc.id)}
        >
          {on ? <BookmarkCheck className="ic" /> : <Bookmark className="ic" />}
        </button>
        {onPreview ? (
          <button type="button" className="doc-rail-btn" aria-label="Xem trước tài liệu" title="Xem trước" onClick={() => onPreview(doc)}>
            <Eye className="ic" />
          </button>
        ) : (
          <Link className="doc-rail-btn" to={`/app/library/${doc.id}`} aria-label="Xem trước tài liệu" title="Xem trước">
            <Eye className="ic" />
          </Link>
        )}
        <button type="button" className="doc-rail-btn" aria-label="Chia sẻ tài liệu" title="Chia sẻ" onClick={() => void share(doc)}>
          <Share2 className="ic" />
        </button>
      </div>
    </aside>
  );
}

/**
 * On hover the right of the card turns over to the file's details. It is only a picture:
 * the whole card stays one link, so a click anywhere opens the document.
 */
function DocHover({ doc }: { doc: DocumentSummaryDto }) {
  const hoverCode = useCardSubjects(doc).main.code;
  return (
    <div className="doc-hover" aria-hidden>
      <span className="doc-hover-code">{hoverCode}</span>
      <p className="doc-hover-title clamp-2">{doc.title}</p>
      <dl className="doc-hover-facts">
        <div>
          <dt>
            <FileText className="ic" />
            Định dạng
          </dt>
          <dd>{doc.format === 'LINK' ? (doc.linkUrl ? detectLinkProvider(doc.linkUrl).label : doc.linkProvider ? linkProviderLabel(doc.linkProvider) : 'Liên kết') : doc.format === 'GITHUB' ? 'GitHub' : doc.format}</dd>
        </div>
        {doc.fileBytes > 0 && (
          <div>
            <dt>
              <HardDrive className="ic" />
              Dung lượng
            </dt>
            <dd>{fmtBytes(doc.fileBytes)}</dd>
          </div>
        )}
        <div>
          <dt>
            <Languages className="ic" />
            Ngôn ngữ
          </dt>
          <dd>{formatLanguages(doc.languages)}</dd>
        </div>
        <div>
          <dt>
            <GitBranch className="ic" />
            Phiên bản
          </dt>
          <dd>{doc.version ? `v${doc.version.replace(/^v/i, '')}` : 'Bản đầu'}</dd>
        </div>
        <div>
          <dt>
            <CalendarDays className="ic" />
            Ngày đăng
          </dt>
          <dd>{new Date(doc.createdAt).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })}</dd>
        </div>
      </dl>
      <span className="doc-hover-go">
        Xem ngay
        <ArrowRight className="ic" />
      </span>
    </div>
  );
}

export function DocCard({ doc, onToggleBookmark, onPreview, reason }: CardProps) {
  const { main, ordered, tone } = useCardSubjects(doc);
  return (
    <article className={cn('doc-card has-rail', doc.isBookmarked && 'is-saved')} data-pfx="card" style={{ ['--rc' as string]: tone.c }}>
      <DocRail doc={doc} onToggleBookmark={onToggleBookmark} onPreview={onPreview} />
      <div className="doc-main">
        <div className="doc-media">
          <DocThumb doc={doc} />
        </div>
        <DocHover doc={doc} />
        <div className="doc-body">
          {reason && <span className="doc-reason">{reason}</span>}
          <div className="doc-kicker">
            {ordered.slice(0, 3).map((x) => (
              <span key={x.id} className="kdot" style={{ ['--tc' as string]: subjectTone(x.code).c }} />
            ))}
            <span className="clamp-1">{main.nameVi}</span>
            <MoreSubjects subjects={ordered.slice(1)} />
          </div>
          <h3 className="doc-title clamp-2">
            <Link to={`/app/library/${doc.id}`} state={{ fromSubject: main.id }} className="stretched">
              {doc.title}
            </Link>
          </h3>
          <p className="doc-meta">
            <span className="clamp-1">
              {doc.university.code} <i>/</i> {DOCUMENT_TYPE_LABELS[doc.type].vi}
            </span>
          </p>
          <ul className="doc-stats">
            <li title={`${fmtInt(doc.downloads)} lượt tải`}>
              <Download className="ic" aria-hidden />
              <b>{fmtCompact(doc.downloads)}</b>
            </li>
            <li title={`${fmtInt(doc.views)} lượt xem`}>
              <Eye className="ic" aria-hidden />
              <b>{fmtCompact(doc.views)}</b>
            </li>
            <li className="is-rate" title={doc.ratingCount ? `${doc.ratingAvg.toFixed(1)} trên 5 sao, ${fmtInt(doc.ratingCount)} đánh giá` : 'Chưa có đánh giá'}>
              <Star className="ic" aria-hidden />
              <b>{doc.ratingCount ? doc.ratingAvg.toFixed(1) : '—'}</b>
              {doc.ratingCount > 0 && <span className="doc-stat-n">({fmtInt(doc.ratingCount)})</span>}
            </li>
          </ul>
          <div className="doc-foot">
            <Avatar name={doc.uploader.name} src={doc.uploader.avatarUrl} size="xs" />
            <span className="doc-up clamp-1">{shortName(doc.uploader.name)}</span>
            <span className="spacer" />
            <span className="doc-date">{timeAgo(doc.createdAt)}</span>
          </div>
        </div>
      </div>
    </article>
  );
}

export function DocRow({ doc, onToggleBookmark, onPreview, onDownload }: CardProps) {
  const { main, ordered, tone } = useCardSubjects(doc);
  return (
    <article className={cn('doc-row', doc.isBookmarked && 'is-saved')} style={{ ['--rc' as string]: tone.c }}>
      <div className="row-thumb">
        <DocThumb doc={doc} />
      </div>
      <div className="row-main">
        <div className="doc-kicker">
          <span className="kdot" style={{ ['--tc' as string]: tone.c }} />
          <span className="clamp-1">{main.nameVi}</span>
          {ordered.length > 1 && (
            <span className="row-codes">
              {ordered.slice(0, 3).map((x) => (
                <span key={x.id} className="row-code" style={{ ['--tc' as string]: subjectTone(x.code).c }}>
                  {x.code}
                </span>
              ))}
              <MoreSubjects subjects={ordered.slice(3)} />
            </span>
          )}
          <span className="row-sep" />
          <span className="row-type">{DOCUMENT_TYPE_LABELS[doc.type].vi}</span>
        </div>
        <h3 className="row-title clamp-2">
          <Link to={`/app/library/${doc.id}`} state={{ fromSubject: main.id }} className="stretched">
            {doc.title}
          </Link>
        </h3>
        <div className="row-meta">
          <span className="row-chip">
            <Building2 className="ic ic-xs" />
            {doc.university.name}
          </span>
          <span className="row-chip">
            <CalendarDays className="ic ic-xs" />
            Năm {doc.year}, {semesterVi(doc.semester)}
          </span>
          <span className="row-chip row-chip-file">
            <FileBadge format={doc.format} bytes={doc.fileBytes} linkUrl={doc.linkUrl} provider={doc.linkProvider} />
            {doc.internal && <InternalBadge />}
          </span>
        </div>
        <p className="row-by">
          <Avatar name={doc.uploader.name} src={doc.uploader.avatarUrl} size="xs" />
          <span className="clamp-1">{doc.uploader.name}</span>
          <i>{timeAgo(doc.createdAt)}</i>
        </p>
      </div>
      <div className="row-side">
        <div className="row-stats">
          {!doc.ratingCount && <RatingInline value={doc.ratingAvg} count={doc.ratingCount} />}
          <span className="rs rs-rate" title={doc.ratingCount ? `${doc.ratingAvg.toFixed(1)} trên 5 sao, ${fmtInt(doc.ratingCount)} đánh giá` : 'Chưa có đánh giá'}>
            {doc.ratingCount > 0 ? <RatingInline value={doc.ratingAvg} count={doc.ratingCount} neutral /> : <span>{fmtInt(doc.ratingCount)} đánh giá</span>}
          </span>
          <span className="rs" title={`${fmtInt(doc.downloads)} lượt tải`}>
            <Download className="ic" />
            {fmtCompact(doc.downloads)}
          </span>
          <span className="rs rs-views" title={`${fmtInt(doc.views)} lượt xem`}>
            <Eye className="ic" />
            {fmtCompact(doc.views)}
          </span>
        </div>
        <div className="row-actions">
          {onPreview && (
            <button type="button" className="icon-btn row-pv" aria-label="Xem nhanh" data-tip="Xem nhanh" onClick={() => onPreview(doc)}>
              <Eye className="ic" />
            </button>
          )}
          {onToggleBookmark && <BookmarkButton doc={doc} onToggle={onToggleBookmark} />}
          {onDownload && doc.allowDownload !== false && (
            <button type="button" className="icon-btn" aria-label="Tải về" data-tip="Tải về" onClick={() => onDownload(doc)}>
              <Download className="ic" />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export function DocCardSkeleton() {
  return (
    <div className="doc-card is-skel" aria-hidden>
      <div className="skel skel-thumb" />
      <div className="doc-body">
        <div className="skel" style={{ height: 11, width: '55%' }} />
        <div className="skel" style={{ height: 15, width: '92%', marginTop: 12 }} />
        <div className="skel" style={{ height: 15, width: '70%', marginTop: 6 }} />
        <div className="skel" style={{ height: 11, width: '45%', marginTop: 14 }} />
        <div className="skel" style={{ height: 22, width: '100%', marginTop: 18 }} />
      </div>
    </div>
  );
}

export function DocRowSkeleton() {
  return (
    <div className="doc-row is-skel" aria-hidden>
      <div className="row-thumb skel" />
      <div className="row-main">
        <div className="skel" style={{ height: 12, width: '30%' }} />
        <div className="skel" style={{ height: 16, width: '80%', marginTop: 10 }} />
        <div className="skel" style={{ height: 24, width: '60%', marginTop: 12 }} />
      </div>
      <div className="row-side">
        <div className="skel" style={{ height: 14, width: 150 }} />
        <div className="skel" style={{ height: 32, width: 104, borderRadius: 10 }} />
      </div>
    </div>
  );
}
