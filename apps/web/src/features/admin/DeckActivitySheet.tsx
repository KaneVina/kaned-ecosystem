import { useState } from 'react';
import { CircleCheck, CircleX, Clock, Filter, Layers, RotateCcw, Settings2, Timer, Users } from 'lucide-react';
import type { AdminDeckDto, DeckEventDto } from '@kaned/shared';
import { cn } from '@/lib/cn';
import { fmtDateTime, fmtInt, fmtRelative } from '@/lib/format';
import { useDeckEvents, useDeckInsights } from './api';
import { Sheet } from './ui';

/* What learners do in a deck: totals, settings they choose, hard questions, and the raw feed. */

const SETTING_LABEL: Record<string, string> = {
  look: 'Kiểu màn luyện tập',
  focus: 'Chế độ tập trung',
  retry: 'Cho thử lại câu sai',
  holdNav: 'Giữ để chuyển câu',
  defaults: 'Đặt lại cài đặt mặc định',
  srs: 'Ôn lặp ngắt quãng',
  tips: 'Hiện mẹo nhớ',
  sim: 'Hiện câu dễ nhầm',
  sound: 'Âm thanh',
  shuf: 'Xáo đáp án',
  auto: 'Tự chuyển khi đúng',
  autoDelay: 'Chờ khi đúng',
  autoBad: 'Tự chuyển khi sai',
  autoBadDelay: 'Chờ khi sai',
  autoFlip: 'Tự lật thẻ',
  autoFlipDelay: 'Chờ lật thẻ',
  eos: 'Chế độ EOS',
  tipLearned: 'Đánh dấu mẹo đã học',
};
const MODE_LABEL: Record<string, string> = { overview: 'Tổng quan', practice: 'Luyện tập', flip: 'Lật thẻ', exam: 'Thi thử', tips: 'Mẹo nhớ', browse: 'Tra cứu' };
const SCOPE_LABEL: Record<string, string> = { all: 'Tất cả', new: 'Chưa làm', bad: 'Cần ôn', mk: 'Đánh dấu' };
const ORDER_LABEL: Record<string, string> = { seq: 'theo thứ tự', rand: 'xáo câu', freq: 'hay ra trước' };
const CONF = ['', 'Đoán', 'Phân vân', 'Chắc'];

const value = (key: string, v: unknown) => {
  if (v == null) return '—';
  if (key === 'look') return v === 'minimal' ? 'Tối giản' : 'Nguyên bản';
  if (key.endsWith('Delay')) return `${String(v).replace('.', ',')} giây`;
  if (v === true || v === 'true') return 'Bật';
  if (v === false || v === 'false') return 'Tắt';
  return String(v);
};

function describe(e: DeckEventDto) {
  const d = e.detail;
  switch (e.kind) {
    case 'answer':
      return `${d.ok ? 'Trả lời đúng' : 'Trả lời sai'} câu ${d.q}${d.mode === 'flip' ? ' (lật thẻ)' : d.mode === 'exam' ? ' (thi thử)' : ''}${d.pe ? ', tự chấm' : ''}${typeof d.ms === 'number' ? ` · ${String(Math.round(d.ms / 100) / 10).replace('.', ',')}s` : ''}`;
    case 'confidence':
      return `Chọn “${CONF[Number(d.g)] ?? d.g}” cho câu ${d.q}`;
    case 'setting':
      return `Đổi ${SETTING_LABEL[String(d.key)] ?? d.key ?? 'cài đặt'} → ${value(String(d.key ?? ''), d.value)}`;
    case 'mode':
      return `Mở ${MODE_LABEL[String(d.to)] ?? d.to}`;
    case 'filter':
      return `Lọc ${d.ch ? `chương ${d.ch}` : 'mọi chương'}, ${SCOPE_LABEL[String(d.scope)] ?? d.scope}, ${ORDER_LABEL[String(d.order)] ?? d.order}${d.term ? `, kỳ ${String(d.term).replace(/^\w+:/, '')}` : ''}${d.min ? `, ra ≥ ${d.min} lần` : ''}${d.kw ? `, từ khoá “${d.kw}”` : ''}${d.tf ? `, câu Đúng/Sai${d.tf === 'T' ? ' đáp án True' : d.tf === 'F' ? ' đáp án False' : ''}` : ''}${d.custom ? `, danh sách ${d.custom} câu` : ''} · ${fmtInt(Number(d.pool) || 0)} câu`;
    case 'auto':
      return `Bấm “Ở lại câu này” ở câu ${d.q}`;
    case 'exam':
      return `Nộp bài thi thử: ${d.ok}/${d.n} đúng, ${d.score} điểm, ${Math.round(Number(d.sec) / 60)} phút${d.blank ? `, bỏ trống ${d.blank}` : ''}`;
    case 'reset':
      return 'Xoá tiến độ bộ đề';
    case 'reset_undo':
      return 'Hoàn tác việc xoá tiến độ (đã khôi phục)';
    default:
      return e.kind;
  }
}
const ICON: Record<string, typeof Layers> = { answer: CircleCheck, confidence: CircleCheck, setting: Settings2, mode: Layers, filter: Filter, auto: Clock, exam: Timer, reset: RotateCcw, reset_undo: RotateCcw };

const KINDS: Array<[string, string]> = [
  ['', 'Tất cả'],
  ['answer', 'Trả lời'],
  ['setting', 'Cài đặt'],
  ['mode', 'Chế độ'],
  ['filter', 'Bộ lọc'],
  ['exam', 'Thi thử'],
  ['auto', 'Tự chuyển'],
];

export function DeckActivitySheet({ deck, onClose, user }: { deck: AdminDeckDto | null; onClose: () => void; user?: { id: string; name: string } }) {
  const [days, setDays] = useState(30);
  const [kind, setKind] = useState('');
  const [page, setPage] = useState(1);
  const id = deck?.id ?? null;
  const ins = useDeckInsights(id, days, user?.id);
  const ev = useDeckEvents(id, { page, kind, user: user?.id });
  const s = ins.data;
  const settings = s ? groupSettings(s.settings) : [];
  const modeMax = Math.max(1, ...(s?.modes.map((m) => m.count) ?? [1]));

  return (
    <Sheet
      open={Boolean(deck)}
      onClose={onClose}
      size="lg"
      title={deck ? `Hoạt động · ${deck.subject.code}${user ? ` · ${user.name}` : ''}` : ''}
      description="Ghi lại từ khi bật tính năng: câu trả lời và thời gian làm, cài đặt học, chế độ và bộ lọc người học dùng."
    >
      <div className="dka">
        <div className="dka-range" role="radiogroup" aria-label="Khoảng thời gian">
          {[7, 30, 90].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={days === n} className={cn(days === n && 'is-on')} onClick={() => setDays(n)}>
              {n} ngày
            </button>
          ))}
        </div>

        <div className="dka-kpis">
          <div><Users className="ic ic-sm" /><b>{fmtInt(s?.learners ?? 0)}</b><small>người học</small></div>
          <div><CircleCheck className="ic ic-sm" /><b>{fmtInt(s?.answers ?? 0)}</b><small>lần trả lời</small></div>
          <div className={cn(s?.accuracy != null && (s.accuracy >= 70 ? 'is-good' : s.accuracy < 50 ? 'is-bad' : ''))}><CircleX className="ic ic-sm" /><b>{s?.accuracy != null ? `${String(s.accuracy).replace('.', ',')}%` : '—'}</b><small>tỉ lệ đúng</small></div>
          <div><Clock className="ic ic-sm" /><b>{s?.medianSec != null ? `${String(s.medianSec).replace('.', ',')}s` : '—'}</b><small>thời gian mỗi câu (trung vị)</small></div>
        </div>

        <div className="dka-grid">
          <section className="dka-card">
            <h4>Cài đặt người học chọn</h4>
            {!settings.length ? (
              <p className="dka-empty">Chưa có ai đổi cài đặt trong khoảng này. Chỉ lần đổi cài đặt mới được ghi, người học mở bộ đề mà không đổi gì sẽ không hiện ở đây.</p>
            ) : (
              <ul className="dka-sets">
                {settings.map((g) => (
                  <li key={g.key}>
                    <span>{SETTING_LABEL[g.key] ?? g.key}</span>
                    <span className="dka-vals">
                      {g.values.map((v) => (
                        <em key={v.value} title={`${v.users} người`}>
                          {value(g.key, v.value)} <b>{v.users}</b>
                        </em>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="dka-note">Tính theo lựa chọn gần nhất của mỗi người.</p>
          </section>
          <section className="dka-card">
            <h4>Chế độ được mở</h4>
            {!s?.modes.length ? (
              <p className="dka-empty">Chưa có dữ liệu.</p>
            ) : (
              <ul className="dka-bars">
                {s.modes.map((m) => (
                  <li key={m.mode}>
                    <span>{MODE_LABEL[m.mode] ?? m.mode}</span>
                    <i style={{ width: `${(m.count / modeMax) * 100}%` }} />
                    <b>{fmtInt(m.count)}</b>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="dka-grid">
          <section className="dka-card">
            <h4>Câu hay sai nhất</h4>
            {!s?.hardest.length ? (
              <p className="dka-empty">Cần ít nhất 3 lần trả lời mỗi câu.</p>
            ) : (
              <table className="dka-table">
                <thead>
                  <tr><th>Câu</th><th>Lượt</th><th>Sai</th><th>TB</th></tr>
                </thead>
                <tbody>
                  {s.hardest.map((h) => (
                    <tr key={h.q}>
                      <td>Câu {h.q}</td>
                      <td>{fmtInt(h.answers)}</td>
                      <td className="is-bad">{Math.round((h.wrong / h.answers) * 100)}%</td>
                      <td>{h.avgSec != null ? `${String(h.avgSec).replace('.', ',')}s` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          <section className="dka-card">
            <h4>Câu làm lâu nhất</h4>
            {!s?.slowest.length ? (
              <p className="dka-empty">Cần ít nhất 3 lần trả lời mỗi câu.</p>
            ) : (
              <table className="dka-table">
                <thead>
                  <tr><th>Câu</th><th>Lượt</th><th>TB</th></tr>
                </thead>
                <tbody>
                  {s.slowest.map((h) => (
                    <tr key={h.q}>
                      <td>Câu {h.q}</td>
                      <td>{fmtInt(h.answers)}</td>
                      <td>{String(h.avgSec).replace('.', ',')}s</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>

        <section className="dka-card">
          <div className="dka-feed-head">
            <h4>Nhật ký</h4>
            <div className="dka-kinds" role="tablist">
              {KINDS.map(([k, l]) => (
                <button
                  key={k || 'all'}
                  type="button"
                  role="tab"
                  aria-selected={kind === k}
                  className={cn(kind === k && 'is-on')}
                  onClick={() => {
                    setKind(k);
                    setPage(1);
                  }}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
          {!ev.data?.items.length ? (
            <p className="dka-empty">{ev.isLoading ? 'Đang tải…' : 'Chưa có hoạt động nào.'}</p>
          ) : (
            <ul className="dka-feed">
              {ev.data.items.map((e) => {
                const I = e.kind === 'answer' && e.detail.ok === false ? CircleX : (ICON[e.kind] ?? Layers);
                return (
                  <li key={e.id} className={cn('is-' + e.kind, e.kind === 'answer' && (e.detail.ok ? 'is-ok' : 'is-wrong'))}>
                    <span className="dka-ic"><I className="ic ic-xs" /></span>
                    <span className="dka-what">
                      {!user && <b>{e.user.name}</b>} {describe(e)}
                    </span>
                    <time dateTime={e.at} title={fmtDateTime(e.at)}>{fmtRelative(e.at)}</time>
                  </li>
                );
              })}
            </ul>
          )}
          {ev.data && ev.data.totalPages > 1 && (
            <div className="dka-pager">
              <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Trước</button>
              <span>Trang {page}/{ev.data.totalPages} · {fmtInt(ev.data.total)} mục</span>
              <button type="button" className="btn btn-ghost btn-sm" disabled={page >= ev.data.totalPages} onClick={() => setPage((p) => p + 1)}>Sau</button>
            </div>
          )}
        </section>
      </div>
    </Sheet>
  );
}

function groupSettings(rows: Array<{ key: string; value: string; users: number }>) {
  const order = Object.keys(SETTING_LABEL);
  const map = new Map<string, Array<{ value: string; users: number }>>();
  for (const r of rows) if (r.key) map.set(r.key, [...(map.get(r.key) ?? []), { value: r.value, users: r.users }]);
  return [...map.entries()].map(([key, values]) => ({ key, values })).sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
}
