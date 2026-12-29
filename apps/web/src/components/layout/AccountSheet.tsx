import { useState, type MouseEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Calculator, ChevronRight, CloudUpload, HardDriveDownload, LogOut, Settings, ShieldCheck, Smartphone, X } from 'lucide-react';
import { ROLE_LABELS, STAFF_ROLES, maskEmail } from '@kaned/shared';
import { useAuth } from '@/providers/AuthProvider';
import { useSavedDocuments } from '@/features/library/queries';
import { useOffline } from '@/features/offline/offline';
import { Avatar } from '@/components/ui/Avatar';
import { cn } from '@/lib/cn';
import { isInstalled } from '@/lib/pwa';
import { Sheet } from './Sheet';
import { NotificationList, useNotifications } from './NotificationBell';

const SHOWN = 4;

function Quick({ to, icon, label, count }: { to: string; icon: ReactNode; label: string; count?: number }) {
  return (
    <Link to={to} className="as-quick-item">
      <span className="as-quick-ic">
        {icon}
        {count ? <em>{count > 99 ? '99+' : count}</em> : null}
      </span>
      <span>{label}</span>
    </Link>
  );
}

/**
 * The phone account sheet, which stands in for the desktop header's bell and avatar menu: who you are,
 * shortcuts, your notifications, settings and signing out. Opened from the profile page or by holding the
 * Tài khoản tab.
 */
export function AccountSheet({ open, onClose, onSignOut }: { open: boolean; onClose: () => void; onSignOut: () => void }) {
  const { user } = useAuth();
  const n = useNotifications();
  const { data: saved } = useSavedDocuments();
  const kept = useOffline();
  const [all, setAll] = useState(false);
  if (!user) return null;

  const onPick = (e: MouseEvent) => {
    if ((e.target as Element).closest('a[href]')) onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Tài khoản"
      className="as"
      head={(id) => (
        <div className="bsheet-head as-head">
          <h2 id={id}>Tài khoản</h2>
          <button type="button" className="bsheet-x" onClick={onClose} aria-label="Đóng">
            <X className="ic" />
          </button>
        </div>
      )}
    >
      <div className="as-body" onClick={onPick}>
        <Link to="/app/profile" className="as-me">
          <Avatar name={user.name} src={user.avatarUrl} size="lg" />
          <span className="as-me-text">
            <span className="as-me-name">
              <b>{user.name}</b>
              <span className={cn('role-pill', `role-${user.role.toLowerCase()}`)} title={ROLE_LABELS[user.role].vi}>
                {ROLE_LABELS[user.role].short}
              </span>
            </span>
            <span className="as-me-sub">{maskEmail(user.email)}</span>
            <span className="as-me-sub">{user.university?.name ?? 'Chưa chọn trường'}</span>
          </span>
          <ChevronRight className="ic ic-sm" aria-hidden />
        </Link>

        <nav className="as-quick" aria-label="Lối tắt">
          <Quick to="/app/saved" icon={<Bookmark className="ic" />} label="Đã lưu" count={saved?.length} />
          <Quick to="/app/offline" icon={<HardDriveDownload className="ic" />} label="Ngoại tuyến" count={kept.files.length} />
          <Quick to="/app/upload" icon={<CloudUpload className="ic" />} label="Tải lên" />
          <Quick to="/app/tools/gpa" icon={<Calculator className="ic" />} label="Bảng điểm" />
        </nav>

        <section className="as-sec" aria-labelledby="as-notif">
          <div className="as-sec-head">
            <h3 id="as-notif">
              Thông báo
              {n.unread > 0 && <span className="as-count">{n.unread > 9 ? '9+' : n.unread} mới</span>}
            </h3>
            {n.unread > 0 && (
              <button type="button" className="vt-linkbtn" onClick={() => void n.read('all')}>
                Đánh dấu đã đọc
              </button>
            )}
          </div>
          <div className="as-card as-notifs">
            <NotificationList n={n} limit={all ? undefined : SHOWN} />
            {n.list.length > SHOWN && (
              <button type="button" className="as-more" onClick={() => setAll((v) => !v)} aria-expanded={all}>
                {all ? 'Thu gọn' : `Xem tất cả ${n.list.length} thông báo`}
              </button>
            )}
          </div>
        </section>

        <div className="as-card as-list">
          {STAFF_ROLES.includes(user.role) && (
            <Link to="/admin" className="as-row">
              <ShieldCheck className="ic" aria-hidden />
              <span>Trang quản trị</span>
              <ChevronRight className="ic ic-sm" aria-hidden />
            </Link>
          )}
          {!isInstalled() && (
            <Link to="/install" className="as-row">
              <Smartphone className="ic" aria-hidden />
              <span>Cài Kaned lên điện thoại</span>
              <ChevronRight className="ic ic-sm" aria-hidden />
            </Link>
          )}
          <Link to="/app/profile?tab=settings" className="as-row">
            <Settings className="ic" aria-hidden />
            <span>Cài đặt tài khoản</span>
            <ChevronRight className="ic ic-sm" aria-hidden />
          </Link>
          <button
            type="button"
            className="as-row is-danger"
            onClick={() => {
              onClose();
              onSignOut();
            }}
          >
            <LogOut className="ic" aria-hidden />
            <span>Đăng xuất</span>
          </button>
        </div>
      </div>
    </Sheet>
  );
}
