import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CalendarCheck, Clock3, Lock, Vote } from 'lucide-react';
import type { UserNotificationDto } from '@kaned/shared';
import { Dropdown } from '@/components/ui/Dropdown';
import { fmtRelative } from '@/lib/format';
import { cn } from '@/lib/cn';
import { notificationsApi } from '@/features/votes/api';

const ICON: Record<string, typeof Bell> = { vote_closed: Lock, vote_24h: Clock3, vote_time: CalendarCheck, vote_new: Vote, vote_new_vote: Vote, vote_remind: Bell };

/** In-app notifications (votes for now): a bell in the header with the unread count. */
export function NotificationBell() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['notifications'], queryFn: notificationsApi.list, refetchInterval: 60_000, refetchOnWindowFocus: true, staleTime: 30_000 });
  const list = q.data ?? [];
  const unread = list.filter((n) => !n.readAt).length;
  const read = async (ids: string[] | 'all') => {
    qc.setQueryData<UserNotificationDto[]>(['notifications'], (old) => old?.map((n) => (ids === 'all' || ids.includes(n.id) ? { ...n, readAt: n.readAt ?? new Date().toISOString() } : n)));
    try {
      await notificationsApi.read(ids);
    } catch {
      void q.refetch();
    }
  };
  return (
    <Dropdown
      className="menu-notif"
      portal
      trigger={(props) => (
        <button type="button" className="icon-btn nav-bell" aria-label={unread ? `Thông báo, ${unread} chưa đọc` : 'Thông báo'} {...props}>
          <Bell className="ic ic-sm" />
          {unread > 0 && <span className="nav-bell-n">{unread > 9 ? '9+' : unread}</span>}
        </button>
      )}
    >
      <div className="menu-head">
        <b>Thông báo</b>
        {unread > 0 && (
          <button type="button" className="vt-linkbtn" onClick={() => void read('all')}>
            Đánh dấu đã đọc
          </button>
        )}
      </div>
      <div className="notif-list">
        {q.isError ? (
          <p className="notif-empty">Không tải được thông báo.</p>
        ) : q.isLoading ? (
          <p className="notif-empty">Đang tải…</p>
        ) : !list.length ? (
          <p className="notif-empty">Chưa có thông báo nào.</p>
        ) : (
          list.map((n) => {
            const Icon = ICON[n.kind] ?? Bell;
            const body = (
              <>
                <span className="notif-ic">
                  <Icon className="ic ic-sm" />
                </span>
                <p>
                  <b>{n.title}</b>
                  <span>
                    {n.body ? `${n.body} · ` : ''}
                    {fmtRelative(n.createdAt)}
                  </span>
                </p>
              </>
            );
            return n.link ? (
              <Link key={n.id} role="menuitem" to={n.link} className={cn('notif', !n.readAt && 'unread')} onClick={() => !n.readAt && void read([n.id])}>
                {body}
              </Link>
            ) : (
              <div key={n.id} className={cn('notif', !n.readAt && 'unread')}>
                {body}
              </div>
            );
          })
        )}
      </div>
    </Dropdown>
  );
}
