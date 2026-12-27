import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/Feedback';
import { Panel } from '@/components/ui/Panel';
import { useOnline } from '@/lib/online';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { deckRecord, syncDecks } from './decks';
import { offline, useOffline } from './offline';
import { TIMETABLE, syncTimetable } from './timetable';
import { UnlockForm } from './Unlock';
import './offline.css';

/** Pages that need nothing from the server. */
const WORKS_OFFLINE = /^\/app\/(offline(\/|$)|tools\/(pdf|ocr|whiteboard)\/?$)/;
/** Pages that work with what is kept on this device. */
const DECKS = /^\/app\/flashcards(?:\/([^/]+))?/;
const CALENDAR = /^\/app\/timetable\/?$/;

/** Moving inside one deck or the subjects workspace is not leaving the page. */
const pageOf = (path: string) => (DECKS.exec(path)?.[1] ? DECKS.exec(path)![0] : path.startsWith('/app/subjects') ? '/app/subjects' : path);

/** No server to talk to: no network, or the app was opened from what is kept here. */
export const useAway = () => {
  const online = useOnline();
  const { offlineSession } = useAuth();
  return offlineSession || !online;
};

function NeedsNetwork({ title = 'Trang này cần mạng' }: { title?: string }) {
  return (
    <div className="container nf">
      <EmptyState
        title={title}
        description="Tài liệu, bộ đề và thời khoá biểu đã lưu ngoại tuyến vẫn mở được. Công cụ PDF, Chuyển đổi ảnh và Bảng trắng cũng chạy nếu bạn từng mở chúng trên máy này."
        action={
          <>
            <Link className="btn btn-primary" to="/app/offline">
              Học ngoại tuyến
            </Link>
            <Button variant="secondary" onClick={() => location.reload()}>
              Thử lại
            </Button>
          </>
        }
      />
    </div>
  );
}

/** A page whose code was never downloaded cannot open without a network: say so instead of going blank. */
class CodeMissing extends Component<{ away: boolean; path: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    if (!this.props.away) throw error;
  }
  componentDidUpdate(before: { path: string }) {
    if (this.state.failed && before.path !== this.props.path) this.setState({ failed: false });
  }
  render() {
    return this.state.failed ? <NeedsNetwork /> : this.props.children;
  }
}

/** Around the pages of the app: without a server, a page that needs it says so. The one already open stays. */
export function OfflineGate({ children }: { children: ReactNode }) {
  const away = useAway();
  const { pathname } = useLocation();
  const { files, phase } = useOffline();
  const lastOnline = useRef<string | null>(null);
  if (!away) lastOnline.current = pageOf(pathname);

  if (away && pageOf(pathname) !== lastOnline.current && !WORKS_OFFLINE.test(pathname)) {
    const has = (id: string) => files.some((f) => f.id === id);
    const doc = /^\/app\/library\/([^/]+)\/?$/.exec(pathname)?.[1];
    const deck = DECKS.exec(pathname);
    if (/^\/app\/?$/.test(pathname)) return <Navigate to="/app/offline" replace />;
    if (phase === 'locked' && (doc || deck || CALENDAR.test(pathname)))
      return (
        <div className="container ofl-page">
          <Panel className="panel-pad ofl-locked">
            <UnlockForm onOpen={offline.unlock} />
          </Panel>
        </div>
      );
    if (doc && has(doc)) return <Navigate to={`/app/offline/${doc}`} replace />;
    if (deck) {
      const kept = deck[1] ? has(deckRecord(deck[1])) : files.some((f) => f.kind === 'deck');
      if (!kept) return <NeedsNetwork title={deck[1] ? 'Bộ đề này chưa được lưu ngoại tuyến' : 'Chưa có bộ đề nào được lưu ngoại tuyến'} />;
    } else if (CALENDAR.test(pathname)) {
      if (!has(TIMETABLE)) return <NeedsNetwork title="Thời khoá biểu chưa được lưu ngoại tuyến" />;
    } else return <NeedsNetwork title={doc ? 'Tài liệu này chưa được lưu ngoại tuyến' : undefined} />;
  }
  return (
    <CodeMissing path={pathname} away={away}>
      {children}
    </CodeMissing>
  );
}

/** The strip under the header while there is no server; when there is one, brings what is kept here up to date. */
export function OfflineBar() {
  const away = useAway();
  const online = useOnline();
  const { pathname } = useLocation();
  const { phase } = useOffline();
  const toast = useToast();

  useEffect(() => {
    if (away || phase !== 'open') return;
    let dead = false;
    void (async () => {
      const docs = await offline.sync().catch(() => [] as string[]);
      const decks = await syncDecks().catch(() => ({ sent: 0, revoked: [] as string[] }));
      await syncTimetable().catch(() => undefined);
      if (dead) return;
      const lost = [...docs, ...decks.revoked];
      if (lost.length) toast.info(`Đã gỡ ${lost.length} mục ngoại tuyến`, `Bạn không còn quyền giữ: ${lost.join(', ')}`);
      if (decks.sent) toast.success('Đã đồng bộ tiến độ luyện đề', `${decks.sent} bộ đề bạn học khi ngoại tuyến.`);
    })();
    return () => {
      dead = true;
    };
  }, [away, phase, toast]);

  if (!away) return null;
  return (
    <div className="ofl-bar" role="status">
      <WifiOff className="ic ic-sm" />
      <span>{online ? 'Chưa kết nối được máy chủ. Kaned đang thử lại.' : 'Bạn đang ngoại tuyến.'}</span>
      {!pathname.startsWith('/app/offline') && <Link to="/app/offline">Xem những gì đã lưu</Link>}
    </div>
  );
}

/** On the start screen: opens what is saved here when the server cannot be reached. */
export function OfflineEntry({ slow }: { slow: boolean }) {
  const online = useOnline();
  const navigate = useNavigate();
  const { openOffline } = useAuth();
  const [saved, setSaved] = useState<boolean | null>(null);
  const [state, setState] = useState<string | null>(null);

  useEffect(() => {
    void offline.resumable().then(setSaved);
  }, []);
  useEffect(() => {
    if (!online) void openOffline().then(setState, () => setState('damaged'));
  }, [online, openOffline]);

  if (state === 'locked') return <UnlockForm onOpen={openOffline} note="Chưa kết nối được máy chủ. Nhập mật khẩu kho để mở những gì đã lưu." />;
  if (state === 'expired') return <p>Đã quá 30 ngày chưa kết nối. Hãy vào mạng một lần để mở lại kho ngoại tuyến.</p>;
  if (state === 'damaged') return <p>Kho ngoại tuyến trên máy này bị hỏng. Hãy vào mạng để tạo lại.</p>;
  if (!online) return state === 'none' ? <p>Bạn đang ngoại tuyến và máy này chưa lưu gì. Kaned sẽ tự mở khi có mạng.</p> : null;
  if (!slow || !saved) return null;
  return (
    <Button
      variant="secondary"
      size="sm"
      className="ofl-entry"
      onClick={() =>
        void openOffline().then(
          (s) => {
            setState(s);
            if (s === 'open') navigate('/app/offline', { replace: true });
          },
          () => setState('damaged'),
        )
      }
    >
      Vào học ngoại tuyến
    </Button>
  );
}
