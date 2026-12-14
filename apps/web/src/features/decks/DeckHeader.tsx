import { useMemo } from 'react';
import type React from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, GraduationCap, History, Layers, Lightbulb, ListTree, Settings } from 'lucide-react';
import { OOS_COLUMNS, oosCellCode, oosQuestionsOf, outOfSourceByExam, type DeckDetailDto, type OosColumn } from '@kaned/shared';
import { fmtInt, timeAgo } from '@/lib/format';
import { cn } from '@/lib/cn';

/** One line under the deck title: subject code, question, chapter and tip counts, the newest exam term and the last update. */
export function DeckMetaRow({ deck, tint }: { deck: DeckDetailDto; tint?: string }) {
  const code = deck.subject.code;
  return (
    <span className="dk-meta" aria-label="Thông tin bộ đề">
      <Link className="dk-meta-i dk-meta-subj" to={`/app/subjects/${encodeURIComponent(code)}`} title={deck.subject.nameVi}>
        <GraduationCap className="ic ic-sm" style={{ color: tint }} aria-hidden />
        <b>{code}</b>
      </Link>
      <span className="dk-meta-i" title={`${fmtInt(deck.questionCount)} câu hỏi`}>
        <Layers className="ic ic-sm" aria-hidden />
        <b>{fmtInt(deck.questionCount)}</b> câu
      </span>
      {deck.chapterCount > 0 && (
        <span className="dk-meta-i" title={`${fmtInt(deck.chapterCount)} chương`}>
          <ListTree className="ic ic-sm" aria-hidden />
          <b>{fmtInt(deck.chapterCount)}</b> chương
        </span>
      )}
      {deck.tipCount > 0 && (
        <span className="dk-meta-i" title={`${fmtInt(deck.tipCount)} mẹo nhớ`}>
          <Lightbulb className="ic ic-sm" aria-hidden />
          <b>{fmtInt(deck.tipCount)}</b> mẹo
        </span>
      )}
      {deck.latestTerm && (
        <span className="dk-meta-i">
          <CalendarClock className="ic ic-sm" aria-hidden />
          Bộ đề mới nhất: <b>{deck.latestTerm}</b>
        </span>
      )}
      {deck.updatedAt && (
        <span className="dk-meta-i" title={`Cập nhật ${fullTimeVn(deck.updatedAt)}`}>
          <History className="ic ic-sm" aria-hidden />
          Cập nhật <b>{timeAgo(deck.updatedAt)}</b>
        </span>
      )}
    </span>
  );
}

/**
 * The deck title; for staff an icon-only gear follows the last word on the same line (glued to it, so the icon
 * never wraps alone) and opens the deck in the admin editor.
 */
export function DeckTitle({ title, editTo }: { title: string; editTo: string | null }) {
  if (!editTo) return <>{title}</>;
  const cut = title.trimEnd().lastIndexOf(' ');
  const head = cut > 0 ? title.slice(0, cut + 1) : '';
  const last = cut > 0 ? title.slice(cut + 1).trimEnd() : title.trimEnd();
  return (
    <>
      {head}
      <span className="dk-title-tail">
        {last}
        <Link className="dk-title-edit" to={editTo} aria-label="Sửa bộ đề" title="Sửa bộ đề">
          <Settings className="ic ic-sm" aria-hidden />
        </Link>
      </span>
    </>
  );
}

const pct = (r: number) => `${Math.round(r * 100)}%`;

/** Full time in Vietnam, for the "Cập nhật" tooltip. */
const fullTimeVn = (iso: string) =>
  new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'full', timeStyle: 'short' }).format(new Date(iso));

/** One ring: the shared .dk-donut style. */
function Ring({ value, children }: { value: number | null; children?: React.ReactNode }) {
  const v = value == null ? 0 : Math.max(0, Math.min(100, value * 100));
  return (
    <span className="dk-donut-ring">
      <svg viewBox="0 0 40 40" aria-hidden>
        <circle className="dk-donut-track" cx="20" cy="20" r="16" />
        {value != null && v > 0.5 && <circle className="dk-donut-fill" cx="20" cy="20" r="16" pathLength={100} style={{ ['--v' as string]: v }} />}
      </svg>
      <span className="dk-donut-in">{children}</span>
    </span>
  );
}

const COL_LABEL: Record<OosColumn, string> = { STD: 'đề thường', RE: 'thi lại', B5: 'block 5', B5_RE: 'block 5 thi lại' };

/**
 * "Tỉ lệ câu trắc nghiệm ngoài luồng" (FE only): a big ring with the mean, then one small ring per exam sitting
 * of the three newest terms (rows, oldest first) in four fixed columns: standard, retake, block 5, block 5 retake.
 */
export function OutOfSourceDonuts({ deck }: { deck: DeckDetailDto }) {
  const board = useMemo(() => outOfSourceByExam(oosQuestionsOf(deck.content), 'FE'), [deck.content]);
  const meanText = board.mean == null ? '—' : pct(board.mean);
  return (
    <section className="dk-oos" aria-label="Tỉ lệ câu trắc nghiệm ngoài luồng">
      <p className="dk-oos-title" title="Phần trăm câu của mỗi đề chưa từng xuất hiện trong đề FE các kỳ trước.">
        Tỉ lệ câu trắc nghiệm ngoài luồng
      </p>
      <div className="dk-oos-board">
        <figure
          className="dk-donut is-big is-fe dk-oos-mean"
          role="img"
          aria-label={board.mean == null ? 'FE: chưa có đề nào được gắn nhãn' : `FE: trung bình ${meanText} câu ngoài luồng`}
          title={board.mean == null ? 'Chưa có đề FE nào được gắn nhãn' : `Trung bình ${meanText} câu ngoài luồng của các đề bên phải`}
        >
          <Ring value={board.mean}>
            <i>FE</i>
            <b>{meanText}</b>
            <small>ngoài luồng</small>
          </Ring>
          <figcaption className="dk-oos-cap">
            <span aria-hidden>↑</span> Phần trăm trung bình
          </figcaption>
        </figure>
        {board.rows.length ? (
          <div className="dk-oos-grid" role="list" aria-label="Tỉ lệ theo từng đề">
            {board.rows.flatMap((row) =>
              row.cells.map((c, i) => {
                const col = OOS_COLUMNS[i];
                if (!c) {
                  const code = oosCellCode(row.term, col);
                  return (
                    <span key={code} role="listitem" className="dk-oos-cell is-empty" aria-label={`${code}: không có đề`} title={`${code}: không có đề ${COL_LABEL[col]}`}>
                      <span className="dk-oos-dash" aria-hidden />
                    </span>
                  );
                }
                const tip = `${c.code}: ${c.out}/${c.total} câu mới (${pct(c.rate)})`;
                return (
                  <span key={c.code} role="listitem" tabIndex={0} className="dk-donut is-fe dk-oos-cell" aria-label={tip} title={tip}>
                    <Ring value={c.rate}>
                      <b className={cn(c.code.length > 5 && 'is-long', c.code.length > 7 && 'is-xlong')}>{c.code}</b>
                      <small>{pct(c.rate)}</small>
                    </Ring>
                  </span>
                );
              }),
            )}
          </div>
        ) : (
          <span className="dk-oos-none">Chưa có đề FE được gắn nhãn</span>
        )}
      </div>
    </section>
  );
}
