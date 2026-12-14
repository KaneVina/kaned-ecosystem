import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, GraduationCap, Layers, Lightbulb, ListTree } from 'lucide-react';
import { oosQuestionsOf, outOfSource, type DeckDetailDto, type ExamType, type OutOfSource } from '@kaned/shared';
import { fmtInt } from '@/lib/format';
import { cn } from '@/lib/cn';

/** One line under the deck title: subject code, question, chapter and tip counts, then the newest exam term. */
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
    </span>
  );
}

const pct = (r: number) => `${Math.round(r * 100)}%`;

function Donut({ value, size, label, sub, big, type }: { value: number | null; size: number; label: string; sub?: string; big?: boolean; type: ExamType }) {
  const v = value == null ? 0 : Math.max(0, Math.min(100, value * 100));
  const text = value == null ? '—' : pct(value);
  return (
    <span className={cn('dk-donut', big && 'is-big', `is-${type.toLowerCase()}`)} style={{ width: size }}>
      <span className="dk-donut-ring" style={{ width: size, height: size }}>
        <svg viewBox="0 0 40 40" aria-hidden>
          <circle className="dk-donut-track" cx="20" cy="20" r="16" />
          {value != null && v > 0.5 && <circle className="dk-donut-fill" cx="20" cy="20" r="16" pathLength={100} style={{ ['--v' as string]: v }} />}
        </svg>
        <span className="dk-donut-in">
          {big && <i>{label}</i>}
          <b>{text}</b>
        </span>
      </span>
      {!big && (
        <span className="dk-donut-cap" title={sub ? `${label}: ${sub}` : label}>
          {label}
        </span>
      )}
    </span>
  );
}

function DonutGroup({ type, data }: { type: ExamType; data: OutOfSource }) {
  const desc =
    data.mean == null
      ? `${type}: chưa có kỳ thi nào được gắn nhãn`
      : `${type}: trung bình ${pct(data.mean)} câu ngoài nguồn trong ${data.terms.length} kỳ gần nhất (${data.terms.map((t) => `${t.term} ${pct(t.rate)}, ${t.out}/${t.total} câu mới`).join('; ')})`;
  return (
    <figure className="dk-oos-group" role="img" aria-label={desc} title={desc}>
      <Donut value={data.mean} size={74} label={type} big type={type} />
      <span className="dk-oos-small">
        {data.terms.length ? (
          data.terms.map((t) => <Donut key={t.term} value={t.rate} size={34} label={t.term} sub={`${t.out}/${t.total} câu mới`} type={type} />)
        ) : (
          <span className="dk-oos-none">Chưa có kỳ</span>
        )}
      </span>
    </figure>
  );
}

/**
 * Out-of-source rate ("câu ngoài nguồn") for FE and PE: the big donut is the mean of the three small ones,
 * which are the three newest terms having that exam type.
 */
export function OutOfSourceDonuts({ deck }: { deck: DeckDetailDto }) {
  const data = useMemo(() => {
    const qs = oosQuestionsOf(deck.content);
    return { FE: outOfSource(qs, 'FE'), PE: outOfSource(qs, 'PE') };
  }, [deck.content]);
  return (
    <section className="dk-oos" aria-label="Tỉ lệ câu ngoài nguồn">
      <p className="dk-oos-title" title="Phần trăm câu của mỗi kỳ chưa từng xuất hiện trong đề các kỳ trước (cùng loại FE hoặc PE).">
        Tỉ lệ câu ngoài nguồn
      </p>
      <div className="dk-oos-row">
        <DonutGroup type="FE" data={data.FE} />
        <DonutGroup type="PE" data={data.PE} />
      </div>
    </section>
  );
}
