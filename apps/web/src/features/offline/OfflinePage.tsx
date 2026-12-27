import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarDays, Download, ExternalLink, FileDown, HardDrive, Layers, LockKeyhole, MoreHorizontal, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import type { FileFormat } from '@kaned/shared';
import { PageHead, Panel, PanelHead } from '@/components/ui/Panel';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState, Progress, Skeleton } from '@/components/ui/Feedback';
import { Dropdown, MenuButton, MenuLink } from '@/components/ui/Dropdown';
import { FileIcon } from '@/components/ui/FileBadge';
import { Modal } from '@/components/ui/Modal';
import { fmtBytes, fmtRelative } from '@/lib/format';
import { useOnline } from '@/lib/online';
import { isInstalled, isIos, useInstall } from '@/lib/pwa';
import { useToast } from '@/providers/ToastProvider';
import { exportFile } from './exportFile';
import { offline, useOffline, type Job, type OfflineFile } from './offline';
import { PassModal, UnlockForm } from './Unlock';
import { problem } from './wording';
import './offline.css';

const JOB: Record<Job['kind'], string> = { save: 'Đang tải bản mới', open: 'Đang mở', verify: 'Đang kiểm tra', repair: 'Đang tải lại phần hỏng' };
const GROUPS: [OfflineFile['kind'], string][] = [
  ['timetable', 'Lịch'],
  ['deck', 'Bộ đề'],
  [undefined, 'Tài liệu'],
];
const iso = (t: number) => new Date(t).toISOString();

function Row({ file }: { file: OfflineFile }) {
  const { jobs, bad, remote } = useOffline();
  const online = useOnline();
  const toast = useToast();
  const job = jobs[file.id];
  const state = remote[file.id];
  const to = file.kind === 'deck' ? `/app/flashcards/${file.id.slice('deck:'.length)}` : file.kind === 'timetable' ? '/app/timetable' : `/app/offline/${file.id}`;
  const attempt = (title: string, work: Promise<unknown>, done?: string) => void work.then(() => done && toast.success(done, file.title), (e) => toast.error(title, problem(e)));

  return (
    <li className="ofl-row">
      {file.kind ? (
        <span className="ofl-kind" aria-hidden>
          {file.kind === 'deck' ? <Layers className="ic" /> : <CalendarDays className="ic" />}
        </span>
      ) : (
        <FileIcon format={file.format as FileFormat} size="sm" />
      )}
      <div className="ofl-main">
        <Link to={to} className="ofl-title clamp-2">
          {file.title}
        </Link>
        <p className="t-small">{[file.subject?.code, file.info, file.version && `bản ${file.version}`, !file.kind && fmtBytes(file.bytes), `lưu ${fmtRelative(iso(file.savedAt))}`].filter(Boolean).join(' · ')}</p>
        {job && (
          <div className="ofl-job">
            <Progress value={job.share * 100} />
            <span className="t-xs">{JOB[job.kind]}</span>
          </div>
        )}
      </div>
      <div className="ofl-state">
        {bad[file.id] ? (
          <Badge tone="red">Bị hỏng</Badge>
        ) : state === 'changed' ? (
          <Badge tone="amber">Có bản mới</Badge>
        ) : state === 'gone' ? (
          <Badge>{file.kind === 'deck' ? 'Đã ẩn hoặc xoá' : 'Đã gỡ khỏi thư viện'}</Badge>
        ) : (
          <span className="ofl-ok" title={`Kiểm tra lần cuối: ${fmtRelative(iso(file.verifiedAt))}`}>
            <ShieldCheck className="ic ic-sm" />
            Nguyên vẹn
          </span>
        )}
      </div>
      <div className="ofl-acts">
        {(bad[file.id] || state === 'changed') && (
          <Button variant="secondary" size="sm" disabled={!online || Boolean(job)} title={online ? undefined : 'Cần có mạng'} icon={<RefreshCw className="ic ic-sm" />} onClick={() => attempt('Chưa tải lại được', offline.update(file), 'Đã tải lại')}>
            {bad[file.id] ? 'Tải lại' : 'Cập nhật'}
          </Button>
        )}
        <Dropdown
          portal
          trigger={(p) => (
            <button type="button" className="icon-btn" aria-label={`Thao tác với ${file.title}`} {...p}>
              <MoreHorizontal className="ic" />
            </button>
          )}
        >
          {!file.kind && (
            <MenuButton icon={<FileDown className="ic ic-sm" />} onClick={() => attempt('Chưa xuất được tệp', offline.open(file.id).then(exportFile), 'Đã xuất tệp gốc')}>
              Xuất tệp gốc
            </MenuButton>
          )}
          {file.kind && (
            <MenuButton icon={<RefreshCw className="ic ic-sm" />} onClick={() => attempt('Chưa cập nhật được', offline.update(file), 'Đã cập nhật')}>
              Cập nhật ngay
            </MenuButton>
          )}
          {online && !file.kind && state !== 'gone' && (
            <MenuLink to={`/app/library/${file.id}`} icon={<ExternalLink className="ic ic-sm" />}>
              Trang tài liệu
            </MenuLink>
          )}
          <MenuButton icon={<Trash2 className="ic ic-sm" />} onClick={() => attempt('Chưa xoá được', offline.remove(file.id))}>
            Xoá khỏi máy
          </MenuButton>
        </Dropdown>
      </div>
    </li>
  );
}

/** /app/offline: the documents kept on this device, and the vault that holds them. */
export default function OfflinePage() {
  const { supported, phase, mode, files, broken, jobs } = useOffline();
  const toast = useToast();
  const navigate = useNavigate();
  const online = useOnline();
  const install = useInstall();
  const [passOpen, setPassOpen] = useState(false);
  const [wipeOpen, setWipeOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const total = files.reduce((n, f) => n + f.bytes, 0);

  const check = async () => {
    setChecking(true);
    try {
      const r = await offline.verifyAll();
      if (r.damaged) toast.error(`${r.damaged} mục bị hỏng`, navigator.onLine ? 'Bấm Tải lại ở từng mục.' : 'Kết nối mạng rồi bấm Tải lại.');
      else if (r.repaired) toast.success(`Đã vá ${r.repaired} mục`, 'Phần hỏng được tải lại từ máy chủ.');
      else toast.success('Mọi thứ đều nguyên vẹn');
    } catch (e) {
      toast.error('Chưa kiểm tra xong', problem(e));
    } finally {
      setChecking(false);
    }
  };
  const wipe = async () => {
    setWipeOpen(false);
    await offline.wipe().then(() => toast.info('Đã xoá kho ngoại tuyến'), (e) => toast.error('Chưa xoá được', problem(e)));
  };

  let body;
  if (!supported) body = <EmptyState title="Trình duyệt này chưa lưu ngoại tuyến được" description="Hãy dùng Chrome, Edge, Firefox hoặc Safari bản mới, không ở chế độ ẩn danh." />;
  else if (phase === 'loading') body = <Skeleton style={{ height: 220, borderRadius: 14 }} />;
  else if (phase === 'damaged')
    body = (
      <Panel>
        <ErrorState title="Khoá của kho bị hỏng" description="Các tệp đã lưu không mở được nữa. Xoá kho rồi lưu lại từ đầu." />
        <div className="ofl-center">
          <Button variant="danger" onClick={() => setWipeOpen(true)}>
            Xoá kho
          </Button>
        </div>
      </Panel>
    );
  else if (phase === 'locked')
    body = (
      <Panel className="panel-pad ofl-locked">
        <UnlockForm onOpen={offline.unlock} />
        <button type="button" className="link-inline" onClick={() => setWipeOpen(true)}>
          Quên mật khẩu? Xoá kho và lưu lại
        </button>
      </Panel>
    );
  else if (!files.length && !broken)
    body = (
      <EmptyState
        title="Máy này chưa lưu gì"
        description="Mở một tài liệu, một bộ đề hoặc thời khoá biểu rồi bấm “Lưu ngoại tuyến”."
        action={
          <Button onClick={() => navigate('/app/library')} disabled={!online}>
            Mở Thư viện
          </Button>
        }
      />
    );
  else
    body = (
      <div className="ofl-grid">
        <Panel>
          {GROUPS.map(([kind, title]) => {
            const rows = files.filter((f) => f.kind === kind);
            if (!rows.length) return null;
            return (
              <section key={title} className="ofl-group">
                <h2>{title}</h2>
                <ul>
                  {rows.map((f) => (
                    <Row key={f.id} file={f} />
                  ))}
                </ul>
              </section>
            );
          })}
          {broken > 0 && (
            <div className="ofl-broken" role="alert">
              <p>{broken} mục có phần mô tả bị hỏng nên không biết là mục nào. Xoá đi rồi lưu lại.</p>
              <Button variant="secondary" size="sm" onClick={() => void offline.removeBroken()}>
                Xoá mục hỏng
              </Button>
            </div>
          )}
        </Panel>
        <Panel className="ofl-vault">
          <PanelHead icon={<HardDrive className="ic" />} title="Kho trên máy này" />
          <dl>
            <div>
              <dt>Đã lưu</dt>
              <dd>{files.length} mục</dd>
            </div>
            <div>
              <dt>Dung lượng</dt>
              <dd>{fmtBytes(total)}</dd>
            </div>
            <div>
              <dt>Khoá bằng</dt>
              <dd>{mode === 'pass' ? 'Mật khẩu kho' : 'Trình duyệt này'}</dd>
            </div>
          </dl>
          <div className="ofl-tools">
            <Button variant="secondary" block loading={checking} disabled={Object.keys(jobs).length > 0} icon={<ShieldCheck className="ic ic-sm" />} onClick={() => void check()}>
              Kiểm tra tất cả
            </Button>
            <Button variant="secondary" block icon={<LockKeyhole className="ic ic-sm" />} onClick={() => setPassOpen(true)}>
              {mode === 'pass' ? 'Đổi mật khẩu kho' : 'Đặt mật khẩu kho'}
            </Button>
            {mode === 'pass' && (
              <Button variant="secondary" block onClick={offline.lock}>
                Khoá ngay
              </Button>
            )}
            <Button variant="ghost" block icon={<Trash2 className="ic ic-sm" />} onClick={() => setWipeOpen(true)}>
              Xoá tất cả
            </Button>
          </div>
          {mode === 'device' && <p className="t-small ofl-note">Ai dùng trình duyệt này khi bạn còn đăng nhập đều mở được tệp. Dùng chung máy thì nên đặt mật khẩu kho.</p>}
        </Panel>
      </div>
    );

  return (
    <>
      <PageHead
        crumbs={[{ label: 'Tổng quan', to: '/app' }, { label: 'Học ngoại tuyến' }]}
        title="Học ngoại tuyến"
        description="Tài liệu, bộ đề và thời khoá biểu dùng được khi không có mạng. Dữ liệu được mã hoá trên máy này và được kiểm tra mỗi lần mở."
        actions={
          install ? (
            <Button variant="secondary" icon={<Download className="ic ic-sm" />} onClick={() => void install()}>
              Cài ứng dụng
            </Button>
          ) : (
            !isInstalled() && (
              <Link className="btn btn-secondary" to="/install">
                <Download className="ic ic-sm" />
                Cài lên điện thoại
              </Link>
            )
          )
        }
      />
      <div className="container ofl-page">
        {body}
        {isIos() && !isInstalled() && <p className="t-small ofl-ios">Trên iPhone, iPad: Safari có thể tự xoá tệp nếu lâu không mở trang; Kaned đã cài lên Màn hình chính thì không.</p>}
      </div>
      <PassModal open={passOpen} onClose={() => setPassOpen(false)} />
      <Modal
        open={wipeOpen}
        onClose={() => setWipeOpen(false)}
        size="sm"
        title="Xoá kho ngoại tuyến?"
        description="Mọi thứ đã lưu trên máy này sẽ bị xoá, kể cả câu trả lời luyện đề chưa kịp đồng bộ. Dữ liệu trên máy chủ không bị ảnh hưởng."
        footer={
          <>
            <Button variant="ghost" onClick={() => setWipeOpen(false)}>
              Huỷ
            </Button>
            <Button variant="danger" onClick={() => void wipe()}>
              Xoá kho
            </Button>
          </>
        }
      />
    </>
  );
}
