import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CalendarCheck, Clock3, Lock, Vote } from 'lucide-react';
import type { UserNotificationDto } from '@kaned/shared';
import { Dropdown } from '@/components/ui/Dropdown';
import { fmtRelative } from '@/lib/format';
import { cn } from '@/lib/cn';
import { notificationsApi } from '@/features/votes/api';

const ICON: Record<string, typeof Bell> = { vote_closed: Lock, vote_24h: Clock3, vote_time: CalendarCheck, vote_new: Vote, vote_new_vote: Vote, vote_remind: Bell };

/** The signed-in person's notifications, the unread count and a way to mark them read. Shared by every view of them. */
export function useNotifications() {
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
  return { list, unread, read, isError: q.isError, isLoading: q.isLoading };
}

/** The rows of the notification list: the bell's menu and the phone account sheet both show it. */
export function NotificationList({ n, limit, role }: { n: ReturnType<typeof useNotifications>; limit?: number; role?: 'menuitem' }) {
  if (n.isError) return <p className="notif-empty">Không tải được thông báo.</p>;
  if (n.isLoading) return <p className="notif-empty">Đang tải…</p>;
  if (!n.list.length) return <p className="notif-empty">Chưa có thông báo nào.</p>;
  return (
    <>
      {n.list.slice(0, limit ?? n.list.length).map((item) => {
        const Icon = ICON[item.kind] ?? Bell;
        const body = (
          <>
            <span className="notif-ic">
              <Icon className="ic ic-sm" />
            </span>
            <p>
              <b>{item.title}</b>
              <span>
                {item.body ? `${item.body} · ` : ''}
                {fmtRelative(item.createdAt)}
              </span>
            </p>
          </>
        );
        return item.link ? (
          <Link key={item.id} role={role} to={item.link} className={cn('notif', !item.readAt && 'unread')} onClick={() => !item.readAt && void n.read([item.id])}>
            {body}
          </Link>
        ) : (
          <div key={item.id} className={cn('notif', !item.readAt && 'unread')}>
            {body}
          </div>
        );
      })}
    </>
  );
}

/** In-app notifications (votes for now): a bell in the header with the unread count. */
export function NotificationBell() {
  const n = useNotifications();
  return (
    <Dropdown
      className="menu-notif"
      portal
      trigger={(props) => (
        <button type="button" className="icon-btn nav-bell" aria-label={n.unread ? `Thông báo, ${n.unread} chưa đọc` : 'Thông báo'} {...props}>
          <Bell className="ic ic-sm" />
          {n.unread > 0 && <span className="nav-bell-n">{n.unread > 9 ? '9+' : n.unread}</span>}
        </button>
      )}
    >
      <div className="menu-head">
        <b>Thông báo</b>
        {n.unread > 0 && (
          <button type="button" className="vt-linkbtn" onClick={() => void n.read('all')}>
            Đánh dấu đã đọc
          </button>
        )}
      </div>
      <div className="notif-list">
        <NotificationList n={n} role="menuitem" />
      </div>
    </Dropdown>
  );
}
