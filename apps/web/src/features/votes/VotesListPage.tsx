import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, CalendarCheck, Clock3, Lock, Pin, Plus, Search, Users, Vote as VoteIcon } from 'lucide-react';
import { VOTE_CHIP_LABELS, foldVi, timeLeft, voteChip, type VoteSummaryDto } from '@kaned/shared';
import { PageHead } from '@/components/ui/Panel';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/Feedback';
import { Input } from '@/components/ui/Field';
import { cn } from '@/lib/cn';
import { fmtRelative } from '@/lib/format';
import { votesApi } from './api';
import './votes.css';

type TabKey = 'mine' | 'joined' | 'community';
type Filter = 'all' | 'open' | 'soon' | 'closed' | 'draft';
const TABS: Array<[TabKey, string]> = [
  ['mine', 'Tôi tạo'],
  ['joined', 'Tôi tham gia'],
  ['community', 'Nhóm của tôi'],
];
const FILTERS: Array<[Filter, string]> = [
  ['all', 'Tất cả'],
  ['open', 'Đang mở'],
  ['soon', 'Sắp hết hạn'],
  ['closed', 'Đã đóng'],
  ['draft', 'Bản nháp'],
];

/** Biểu quyết của tôi: what I created, what I answered and what my groups asked, with what needs doing. */
export default function VotesListPage() {
  const q = useQuery({ queryKey: ['votes', 'list'], queryFn: votesApi.list, refetchInterval: 60_000 });
  const [tab, setTab] = useState<TabKey>('mine');
  const [filter, setFilter] = useState<Filter>('all');
  const [text, setText] = useState('');
  const list = q.data?.[tab] ?? [];
  const shown = useMemo(() => {
    const t = foldVi(text.trim());
    return list.filter((v) => (filter === 'all' || voteChip(v) === filter) && (!t || foldVi(`${v.title} ${v.community?.name ?? ''} ${v.ownerName}`).includes(t)));
  }, [list, filter, text]);
  const badge = (k: TabKey) => (q.data?.[k] ?? []).filter((v) => needs(v)).length;

  return (
    <>
      <PageHead
        crumbs={[{ label: 'Công cụ' }, { label: 'Biểu quyết cộng đồng' }]}
        title="Biểu quyết cộng đồng"
        description="Bình chọn, khảo sát nhanh và chọn giờ họp. Gửi liên kết cho nhóm: ai cũng bình chọn được, không cần tài khoản. Mỗi biểu quyết tự xóa sau 7 ngày kể từ khi tạo."
        actions={
          <Link className="btn btn-primary" to="/app/tools/votes/new">
            <Plus className="ic ic-sm" />
            Tạo biểu quyết
          </Link>
        }
      >
        <div className="tabs vt-list-tabs" role="tablist" aria-label="Biểu quyết của tôi">
          {TABS.map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
              {l}
              {q.data && <span className="count">{q.data[k].length}</span>}
              {badge(k) > 0 && (
                <span className="vt-need" aria-label={`${badge(k)} việc cần làm`}>
                  {badge(k)}
                </span>
              )}
            </button>
          ))}
        </div>
      </PageHead>
      <div className="container vt-list-body">
        <div className="vt-list-tools">
          <Input icon={<Search className="ic" />} value={text} onChange={(e) => setText(e.target.value)} placeholder="Tìm biểu quyết" aria-label="Tìm biểu quyết" />
          <div className="seg vt-filter" role="group" aria-label="Lọc theo trạng thái">
            {FILTERS.filter(([f]) => f !== 'draft' || tab === 'mine').map(([f, l]) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {l}
              </button>
            ))}
          </div>
        </div>
        {q.isLoading ? (
          <div className="vt-cards" aria-busy="true">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} style={{ height: 148, borderRadius: 14 }} />
            ))}
          </div>
        ) : q.isError ? (
          <ErrorState description={(q.error as Error).message} onRetry={() => q.refetch()} />
        ) : !shown.length ? (
          <EmptyState
            title={list.length ? 'Không có biểu quyết nào khớp' : tab === 'mine' ? 'Bạn chưa tạo biểu quyết nào' : tab === 'joined' ? 'Bạn chưa tham gia biểu quyết nào' : 'Nhóm của bạn chưa có biểu quyết'}
            description={list.length ? 'Thử bỏ bộ lọc hoặc từ khoá.' : 'Tạo bình chọn, khảo sát hoặc chọn giờ họp rồi gửi liên kết cho nhóm.'}
            action={
              !list.length && tab === 'mine' ? (
                <Link className="btn btn-primary" to="/app/tools/votes/new">
                  <Plus className="ic ic-sm" />
                  Tạo biểu quyết
                </Link>
              ) : undefined
            }
          />
        ) : (
          <ul className="vt-cards">
            {shown.map((v) => (
              <VoteCard key={v.id} v={v} />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

/** What the viewer should do: vote, or (as creator) confirm a meeting time. */
function needs(v: VoteSummaryDto): string | null {
  const c = voteChip(v);
  if (c === 'closed' || c === 'draft') return v.isOwner && v.hasMeet && !v.confirmed && c === 'closed' ? 'Cần chốt giờ' : null;
  if (!v.isOwner && !v.voted) return 'Chưa bình chọn';
  if (v.isOwner && v.hasMeet && !v.confirmed && v.voters > 0) return 'Cần chốt giờ';
  return null;
}

function VoteCard({ v }: { v: VoteSummaryDto }) {
  const c = voteChip(v);
  const left = c === 'open' || c === 'soon' ? timeLeft(v.deadline) : null;
  const rate = v.expected ? Math.min(100, Math.round((v.voters / v.expected) * 100)) : null;
  const need = needs(v);
  return (
    <li className={cn('vt-card', `is-${c}`)}>
      <Link to={v.status === 'draft' ? `/app/tools/votes/${v.id}/edit` : `/m/${v.slug}`} className="vt-card-link">
        <div className="vt-card-top">
          <span className={cn('vt-chip', `is-${c}`)}>{VOTE_CHIP_LABELS[c]}</span>
          {v.pinned && (
            <span className="vt-tag" title="Đã ghim">
              <Pin className="ic ic-xs" />
              Ghim
            </span>
          )}
          {v.anonymous && (
            <span className="vt-tag">
              <Lock className="ic ic-xs" />
              Ẩn danh
            </span>
          )}
          {need && <span className="vt-action">{need}</span>}
        </div>
        <h3 className="vt-card-title" title={v.title}>
          {v.title}
        </h3>
        <p className="vt-card-meta">
          {v.hasMeet ? <CalendarCheck className="ic ic-xs" /> : <VoteIcon className="ic ic-xs" />}
          <span>
            {v.questions} câu hỏi · {v.isOwner ? 'Bạn tạo' : v.ownerName}
            {v.community ? ` · ${v.community.name}` : ''}
          </span>
        </p>
        <div className="vt-card-foot">
          <span className="vt-card-part">
            <Users className="ic ic-xs" />
            {v.voters}
            {v.expected ? `/${v.expected}` : ''} người
          </span>
          {rate != null && (
            <span className="vt-mini-bar" role="img" aria-label={`Tham gia ${rate}%`}>
              <i style={{ width: `${rate}%` }} />
            </span>
          )}
          {left ? (
            <span className={cn('vt-left', c === 'soon' && 'is-soon')}>
              <Clock3 className="ic ic-xs" />
              {left}
            </span>
          ) : (
            <span className="vt-left">
              <BarChart3 className="ic ic-xs" />
              {fmtRelative(v.updatedAt)}
            </span>
          )}
        </div>
      </Link>
    </li>
  );
}
