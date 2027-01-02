import { useMemo } from 'react';
import type React from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, GraduationCap, History, Layers, Settings, CircleHelp } from 'lucide-react';
import { OOS_HELP } from './oosHelp';
import { OOS_COLUMNS, oosCellCode, oosQuestionsOf, outOfSourceByExam, type DeckDetailDto, type OosColumn, type OutOfSourceBoard } from '@kaned/shared';
import { fmtInt, timeAgo } from '@/lib/format';
import { cn } from '@/lib/cn';

/** One line under the deck title: subject code, question count, the newest exam term and the last update. */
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

const COL_LABEL: Record<OosColumn, string> = { STD: 'Thường', RE: 'Thi lại', B5: 'Block 5', B5_RE: 'B5 thi lại' };
const COL_LONG: Record<OosColumn, string> = { STD: 'đề thường', RE: 'đề thi lại', B5: 'đề block 5', B5_RE: 'đề block 5 thi lại' };

/**
 * "Câu ngoài luồng" (FE only): the mean in a ring on the left, then a small table, one row per term (the three
 * newest, oldest first) and one column per sitting (standard, retake, block 5, block 5 retake). Each cell is a chip
 * filled to its rate; the oldest term of the deck, which the others are compared with, is pale and not in the mean. The card stretches to the height of the title block beside it.
 */
export function OutOfSourceDonuts({ deck }: { deck: DeckDetailDto }) {
  const board = useMemo(() => outOfSourceByExam(oosQuestionsOf(deck.content), 'FE'), [deck.content]);
  return <OutOfSourcePanel board={board} />;
}

/** The out-of-source panel from a computed board (the subject panel gets it from the server). */
export function OutOfSourcePanel({ board }: { board: OutOfSourceBoard }) {
  const meanText = board.mean == null ? '—' : pct(board.mean);
  const noMean = board.rows.length ? 'Mới có một kỳ thi nên chưa so được' : 'Chưa có đề FE nào được gắn nhãn';
  return (
    <section className="dk-oos" aria-labelledby="dk-oos-h">
      <header className="dk-oos-head">
        <h2 id="dk-oos-h" className="dk-oos-title">
          Câu trắc nghiệm ngoài luồng
        </h2>
        <span className="dk-oos-help" tabIndex={0} role="note" aria-label={OOS_HELP} data-tip={OOS_HELP} data-tip-pos="below">
          <CircleHelp className="ic ic-xs" aria-hidden />
        </span>
        <span className="dk-oos-kind">FE</span>
      </header>
      <div className="dk-oos-body">
        <figure className="dk-donut is-fe dk-oos-mean" role="img" title={board.mean == null ? noMean : undefined} aria-label={board.mean == null ? noMean : `Trung bình ${meanText} câu ngoài luồng`}>
          <Ring value={board.mean}>
            <b>{meanText}</b>
            <small>{board.mean == null && board.rows.length ? 'chưa đủ kỳ' : 'trung bình'}</small>
          </Ring>
        </figure>
        {board.rows.length ? (
          <table className="dk-oos-table">
            <thead>
              <tr>
                <td />
                {OOS_COLUMNS.map((c) => (
                  <th key={c} scope="col" title={COL_LONG[c]}>
                    {COL_LABEL[c]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {board.rows.map((row) => (
                <tr key={row.term} className={row.base ? 'is-base' : undefined}>
                  <th scope="row">{row.term}</th>
                  {row.cells.map((c, i) => {
                    const col = OOS_COLUMNS[i];
                    // The very first exam of the deck: nothing to compare it with.
                    if (c && row.base && !row.cells.slice(0, i).some(Boolean)) {
                      const tip = `${c.code}: ${c.total} câu, đề cũ nhất trong bộ nên dùng làm mốc để so`;
                      return (
                        <td key={col} title={tip}>
                          <span className="dk-oos-chip is-mark" aria-label={tip}>
                            mốc
                          </span>
                        </td>
                      );
                    }
                    if (!c) {
                      return (
                        <td key={col} className="is-empty" title={`${oosCellCode(row.term, col)}: không có ${COL_LONG[col]}`}>
                          <span className="dk-oos-chip" aria-label="không có đề">
                            –
                          </span>
                        </td>
                      );
                    }
                    const tip = `${c.code}: ${c.out}/${c.total} câu mới (${pct(c.rate)})${row.base ? ', kỳ mốc nên không tính vào trung bình' : ''}`;
                    return (
                      <td key={col} title={tip}>
                        <span className="dk-oos-chip" style={{ ['--v' as string]: `${Math.round(c.rate * 100)}%` }} aria-label={tip}>
                          {pct(c.rate)}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="dk-oos-none">Chưa có đề FE được gắn nhãn kỳ thi.</p>
        )}
      </div>
    </section>
  );
}
