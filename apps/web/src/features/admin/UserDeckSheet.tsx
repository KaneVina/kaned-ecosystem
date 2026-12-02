import { briefText } from '@/features/decks/model';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Check, ExternalLink, PenLine, Search, Star, X } from 'lucide-react';
import type { AdminDeckDto, AdminUserDeckDto } from '@kaned/shared';
import { cn } from '@/lib/cn';
import { fmtDateTime, fmtInt, fmtRelative } from '@/lib/format';
import { useUserDeck } from './api';
import { Sheet } from './ui';
import { DeckActivitySheet } from './DeckActivitySheet';

/*
 * One person's progress in one deck, for admins: totals, each chapter, the
 * mock exams they sat, and every question with how they did on it.
 */

type Q = AdminUserDeckDto['questions'][number];
type Filter = 'all' | 'wrong' | 'marked' | 'todo' | 'due' | 'never';
const FILTERS: Array<{ id: Filter; label: string; test: (q: Q, now: number) => boolean }> = [
  { id: 'all', label: 'Tất cả', test: () => true },
  { id: 'wrong', label: 'Từng sai', test: (q) => q.wrong > 0 },
  { id: 'todo', label: 'Lần cuối sai', test: (q) => q.last === false },
  { id: 'marked', label: 'Đánh dấu', test: (q) => q.marked },
  { id: 'due', label: 'Đến hạn ôn', test: (q, now) => q.due !== null && new Date(q.due).getTime() <= now },
  { id: 'never', label: 'Chưa làm', test: (q) => q.last === null },
];
const GRADE = ['', 'Quên', 'Khó', 'Nhớ', 'Dễ'];
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').toLowerCase();
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const clock = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s >= 3600 ? `${Math.floor(s / 3600)} giờ ${Math.floor((s % 3600) / 60)} phút` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function UserDeckSheet({ userId, deckId, onClose }: { userId: string; deckId: string | null; onClose: () => void }) {
  const { data, isLoading, isError } = useUserDeck(userId, deckId);
  const [activity, setActivity] = useState(false);
  return (
    <>
    <Sheet
      open={Boolean(deckId)}
      onClose={onClose}
      size="lg"
      title={data?.title ?? 'Tiến độ bộ thẻ'}
      description={data ? `${data.subjectCode ? `${data.subjectCode} · ` : ''}bắt đầu ${fmtDateTime(data.startedAt)} · ôn gần nhất ${fmtRelative(data.updatedAt)}` : undefined}
      footer={
        deckId && (
          <>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setActivity(true)}>
              <Activity className="ic" />
              Nhật ký hoạt động
            </button>
            <Link to={`/app/flashcards/${deckId}`} className="btn btn-outline btn-sm" target="_blank">
              <ExternalLink className="ic" />
              Mở bộ thẻ
            </Link>
          </>
        )
      }
    >
      {isError ? (
        <p className="lib-dim">Không tải được tiến độ của bộ thẻ này.</p>
      ) : isLoading || !data ? (
        <div className="skel" style={{ height: 320, borderRadius: 10 }} />
      ) : (
        <DeckBody d={data} />
      )}
    </Sheet>
    <DeckActivitySheet
      deck={activity && deckId ? ({ id: deckId, subject: { code: data?.subjectCode ?? '' } } as unknown as AdminDeckDto) : null}
      user={{ id: userId, name: 'người này' }}
      onClose={() => setActivity(false)}
    />
    </>
  );
}

function DeckBody({ d }: { d: AdminUserDeckDto }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [chapter, setChapter] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const now = Date.now();

  const done = d.questions.filter((x) => x.last !== null);
  const right = d.questions.reduce((s, x) => s + x.right, 0);
  const wrong = d.questions.reduce((s, x) => s + x.wrong, 0);
  const lastRight = done.filter((x) => x.last).length;
  const due = d.questions.filter((x) => x.due && new Date(x.due).getTime() <= now).length;
  const marked = d.questions.filter((x) => x.marked).length;
  const resumeQ = d.resume ? d.questions.find((x) => x.id === d.resume!.questionId) : null;

  const chapters = useMemo(() => {
    const names = new Map(d.chapters.map((c) => [c.n, c.pe ? `PE · ${c.name}` : `Chương ${c.n}${c.name ? ` · ${c.name}` : ''}`]));
    const by = new Map<number, Q[]>();
    for (const x of d.questions) by.set(x.chapter, [...(by.get(x.chapter) ?? []), x]);
    return [...by.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([n, qs]) => ({
        n,
        name: names.get(n) ?? (n ? `Chương ${n}` : 'Không chia chương'),
        total: qs.length,
        done: qs.filter((x) => x.last !== null).length,
        ok: qs.filter((x) => x.last === true).length,
      }));
  }, [d]);

  const k = fold(q.trim());
  const f = FILTERS.find((x) => x.id === filter)!;
  const rows = d.questions
    .filter((x) => f.test(x, now) && (chapter === null || x.chapter === chapter) && (!k || fold(`${x.id} ${x.text}`).includes(k)))
    .sort((a, b) => (filter === 'wrong' ? b.wrong - a.wrong || b.wrong / (b.right + b.wrong) - a.wrong / (a.right + a.wrong) : 0));

  return (
    <div className="ud">
      <div className="ud-stats">
        <Stat label="Đã làm" value={`${fmtInt(done.length)}/${fmtInt(d.questions.length)}`} sub={`${pct(done.length, d.questions.length)}% bộ thẻ`} bar={pct(done.length, d.questions.length)} />
        <Stat label="Đang nhớ" value={`${pct(lastRight, done.length)}%`} sub={`${fmtInt(lastRight)} câu lần cuối làm đúng`} tone={pct(lastRight, done.length) >= 70 ? 'ok' : pct(lastRight, done.length) >= 40 ? 'warn' : 'bad'} />
        <Stat label="Lượt trả lời" value={fmtInt(d.answers || right + wrong)} sub={<><span className="lib-ok">{fmtInt(right)} đúng</span> · <span className="lib-bad">{fmtInt(wrong)} sai</span></>} />
        <Stat label="Buổi học" value={fmtInt(d.sessions)} sub={`Chuỗi đúng ${d.streak} · cao nhất ${d.best}`} />
        <Stat label="Đến hạn ôn" value={fmtInt(due)} sub={`${fmtInt(marked)} câu đánh dấu`} tone={due ? 'warn' : undefined} />
      </div>
      {resumeQ && (
        <p className="ud-resume">
          Đang dừng ở <b>câu {resumeQ.id}</b>
          {resumeQ.chapter ? `, chương ${resumeQ.chapter}` : ''}: {resumeQ.text}
        </p>
      )}

      {chapters.length > 1 && (
        <section className="ud-sec">
          <h4>Theo chương</h4>
          <div className="ud-chs">
            {chapters.map((c) => (
              <button key={c.n} type="button" className={cn('ud-ch', chapter === c.n && 'is-on')} onClick={() => setChapter(chapter === c.n ? null : c.n)} title="Lọc câu hỏi theo chương này">
                <span className="ud-ch-name">{c.name}</span>
                <span className="ud-ch-bar" aria-hidden>
                  <i className="ok" style={{ width: `${pct(c.ok, c.total)}%` }} />
                  <i className="bad" style={{ width: `${pct(c.done - c.ok, c.total)}%` }} />
                </span>
                <span className="ud-ch-n">
                  {c.done}/{c.total}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {d.exams.length > 0 && (
        <section className="ud-sec">
          <h4>Thi thử ({d.exams.length})</h4>
          <table className="adm-table ud-exams">
            <thead>
              <tr>
                <th>Lúc</th>
                <th>Phạm vi</th>
                <th className="num">Đúng</th>
                <th className="num">Điểm</th>
                <th className="num">Thời gian</th>
              </tr>
            </thead>
            <tbody>
              {[...d.exams].reverse().map((e, i) => (
                <tr key={i}>
                  <td title={fmtDateTime(e.at)}>{fmtRelative(e.at)}</td>
                  <td>{e.chapter ? `Chương ${e.chapter}` : 'Cả bộ'}</td>
                  <td className="num">
                    {e.right}/{e.total}
                  </td>
                  <td className="num">
                    <b className={e.score >= 5 ? 'lib-ok' : 'lib-bad'}>{(Math.round(e.score * 10) / 10).toString().replace('.', ',')}</b>
                  </td>
                  <td className="num">{clock(e.ms)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="ud-sec">
        <h4>Từng câu</h4>
        <div className="ud-tools">
          <div className="ud-filters" role="tablist" aria-label="Lọc câu hỏi">
            {FILTERS.map((x) => (
              <button key={x.id} type="button" role="tab" aria-selected={filter === x.id} className={cn(filter === x.id && 'is-on')} onClick={() => setFilter(x.id)}>
                {x.label}
                <span className="n">{d.questions.filter((y) => x.test(y, now) && (chapter === null || y.chapter === chapter)).length}</span>
              </button>
            ))}
          </div>
          <label className="lib-search">
            <Search className="ic" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm số câu, nội dung…" aria-label="Tìm câu hỏi" />
          </label>
        </div>
        {chapter !== null && (
          <button type="button" className="ud-clear" onClick={() => setChapter(null)}>
            Đang lọc: {chapters.find((c) => c.n === chapter)?.name} <X className="ic ic-xs" />
          </button>
        )}
        <table className="adm-table ud-qs">
          <thead>
            <tr>
              <th style={{ width: 56 }}>Câu</th>
              <th>Nội dung</th>
              <th className="num">Đúng / sai</th>
              <th>Lần cuối</th>
              <th>Ôn lại</th>
            </tr>
          </thead>
          <tbody>
            {!rows.length ? (
              <tr>
                <td colSpan={5} className="lib-dim" style={{ textAlign: 'center', padding: 20 }}>
                  Không có câu nào.
                </td>
              </tr>
            ) : (
              rows.map((x) => (
                <tr key={x.id} className={cn(x.last === false && 'is-bad')}>
                  <td>
                    <b className="ud-id">{x.id}</b>
                    {x.marked && <Star className="ic ic-xs ud-star" aria-label="Đánh dấu" />}
                  </td>
                  <td>
                    <span className="ud-text">
                      {x.written && (
                        <span className="ud-tag" title="Câu tự luận (PE)">
                          <PenLine className="ic ic-xs" />
                          Tự luận
                        </span>
                      )}
                      {briefText(x.text)}
                    </span>
                  </td>
                  <td className="num">
                    {x.last === null ? (
                      <span className="lib-dim">—</span>
                    ) : (
                      <>
                        <span className="lib-ok">{x.right}</span> / <span className="lib-bad">{x.wrong}</span>
                      </>
                    )}
                  </td>
                  <td>
                    {x.last === null ? (
                      <span className="lib-dim">Chưa làm</span>
                    ) : (
                      <span className={cn('ud-last', x.last ? 'ok' : 'bad')} title={x.lastAt ? fmtDateTime(x.lastAt) : undefined}>
                        {x.last ? <Check className="ic ic-xs" /> : <X className="ic ic-xs" />}
                        {x.lastAt ? fmtRelative(x.lastAt) : x.last ? 'Đúng' : 'Sai'}
                        {x.grade ? <em>· {GRADE[x.grade]}</em> : null}
                      </span>
                    )}
                  </td>
                  <td>{x.due ? <span className={cn(new Date(x.due).getTime() <= now && 'ud-due')} title={fmtDateTime(x.due)}>{new Date(x.due).getTime() <= now ? 'Đến hạn' : fmtRelative(x.due)}</span> : <span className="lib-dim">—</span>}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Stat({ label, value, sub, bar, tone }: { label: string; value: string; sub?: React.ReactNode; bar?: number; tone?: 'ok' | 'warn' | 'bad' }) {
  return (
    <div className={cn('ud-stat', tone && `is-${tone}`)}>
      <span className="ud-stat-l">{label}</span>
      <b className="ud-stat-v">{value}</b>
      {bar !== undefined && (
        <span className="ud-stat-bar" aria-hidden>
          <i style={{ width: `${bar}%` }} />
        </span>
      )}
      {sub && <span className="ud-stat-s">{sub}</span>}
    </div>
  );
}
