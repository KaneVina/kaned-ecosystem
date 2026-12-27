import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, BellRing, BookOpen, Check, ChevronLeft, ChevronRight, Copy, CopyPlus, Download, EllipsisVertical, Ellipsis, Info, MonitorSmartphone, Search, Share, SquarePlus, Star, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Wordmark } from '@/components/ui/Wordmark';
import { cn } from '@/lib/cn';
import { inAppBrowser, iosVersion, isAndroid, isInstalled, isIos, useInstall } from '@/lib/pwa';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import './install.css';

const HOST = window.location.host;
const REMINDERS = '/app/timetable?remind=1';

/* ─────────────────────────── what the phone shows ───────────────────────────
 * Small sketches of the screen at each step; the ring marks what to tap. They repeat the text beside them.
 */

function Shot({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('ins-shot', className)} aria-hidden>
      {children}
    </div>
  );
}
const Tap = ({ children, className }: { children: ReactNode; className?: string }) => <span className={cn('ins-tap', className)}>{children}</span>;
const Address = () => <span className="ins-address">{HOST}</span>;

const OpenShot = () => (
  <Shot className="is-top">
    <div className="ins-bar">
      <Tap className="is-wide">
        <Address />
      </Tap>
    </div>
    <div className="ins-page">
      <i />
      <i />
      <i />
    </div>
  </Shot>
);
const Safari26Shot = () => (
  <Shot className="is-bottom">
    <div className="ins-page">
      <i />
      <i />
    </div>
    <div className="ins-pills">
      <span className="ins-round">
        <ChevronLeft />
      </span>
      <Address />
      <Tap>
        <span className="ins-round">
          <Ellipsis />
        </span>
      </Tap>
    </div>
  </Shot>
);
const Safari16Shot = () => (
  <Shot className="is-bottom">
    <div className="ins-page">
      <i />
      <i />
    </div>
    <div className="ins-tools">
      <ChevronLeft />
      <ChevronRight />
      <Tap>
        <Share />
      </Tap>
      <BookOpen />
      <CopyPlus />
    </div>
  </Shot>
);
const SheetShot = () => (
  <Shot className="is-list">
    <p>
      Thêm dấu trang <Star />
    </p>
    <Tap>
      <p>
        Thêm vào MH chính <SquarePlus />
      </p>
    </Tap>
    <p>
      Tìm trên trang <Search />
    </p>
  </Shot>
);
const AddShot = ({ webApp }: { webApp?: boolean }) => (
  <Shot className="is-add">
    <div className="ins-add-head">
      <span>Hủy</span>
      <b>Thêm vào MH chính</b>
      <Tap>
        <span className="ins-blue">Thêm</span>
      </Tap>
    </div>
    <div className="ins-add-app">
      <img src="/icons/apple-touch-icon.png" alt="" width={34} height={34} />
      <span>
        Kaned
        <small>{HOST}</small>
      </span>
    </div>
    {webApp && (
      <div className="ins-add-row">
        Mở dưới dạng ứng dụng web <span className="ins-switch" />
      </div>
    )}
  </Shot>
);
const HomeShot = () => (
  <Shot className="is-home">
    <span />
    <span />
    <Tap>
      <img src="/icons/apple-touch-icon.png" alt="" width={46} height={46} />
      <small>Kaned</small>
    </Tap>
    <span />
  </Shot>
);
const ChromeShot = () => (
  <Shot className="is-chrome">
    <div className="ins-bar">
      <Address />
      <Tap>
        <EllipsisVertical />
      </Tap>
    </div>
    <div className="ins-menu">
      <p>Thẻ mới</p>
      <Tap className="is-wide">
        <p>Cài đặt và tạo lối tắt</p>
      </Tap>
    </div>
  </Shot>
);
const ConfirmShot = () => (
  <Shot className="is-confirm">
    <div>
      <b>Cài đặt ứng dụng</b>
      <span className="ins-add-app">
        <img src="/icons/icon-192.png" alt="" width={34} height={34} />
        <span>
          Kaned
          <small>{HOST}</small>
        </span>
      </span>
      <Tap>
        <span className="ins-blue">Cài đặt</span>
      </Tap>
    </div>
  </Shot>
);

/* ─────────────────────────────── the guide ─────────────────────────────── */

function Step({ title, children, shot }: { title: string; children?: ReactNode; shot: ReactNode }) {
  return (
    <li>
      <div>
        <h3>{title}</h3>
        {children}
      </div>
      {shot}
    </li>
  );
}

/** `here`: reminders can be turned on from this very page, so it offers the way there. */
const LastStep = ({ children, here }: { children?: ReactNode; here: boolean }) => (
  <Step title="Mở Kaned từ biểu tượng mới, rồi bật nhắc lịch" shot={<HomeShot />}>
    {children}
    <p>
      Vào <b>Thời khoá biểu</b>, bấm <b>Nhắc lịch</b> và gạt công tắc. Khi máy hỏi, chọn <b>Cho phép</b>.
    </p>
    {here && (
      <Link className="btn btn-secondary btn-sm" to={REMINDERS}>
        <BellRing className="ic ic-sm" />
        Mở phần Nhắc lịch
      </Link>
    )}
  </Step>
);

function CopyAddress() {
  const toast = useToast();
  return (
    <Button
      variant="secondary"
      size="sm"
      icon={<Copy className="ic ic-sm" />}
      onClick={() => void navigator.clipboard.writeText(`${window.location.origin}/install`).then(() => toast.success('Đã sao chép địa chỉ'), () => toast.error('Chưa sao chép được', `Gõ ${HOST} vào trình duyệt nhé.`))}
    >
      Sao chép địa chỉ
    </Button>
  );
}

function IosGuide() {
  const here = iosVersion();
  const [since26, setSince26] = useState(!here || Number.parseInt(here.text, 10) >= 26);
  return (
    <>
      <section className={cn('ins-need', here && !here.push && 'is-short')} aria-labelledby="ins-need">
        <h2 id="ins-need">
          Cần <b>iOS 16.4</b> trở lên
        </h2>
        <div className="ins-need-text">
          {here && (
            <p className="ins-here">
              {here.push ? <Check className="ic ic-sm" aria-hidden /> : <TriangleAlert className="ic ic-sm" aria-hidden />}
              {here.push ? `Máy này đang chạy bản ${here.text}, dùng được.` : `Máy này đang chạy bản ${here.text}, cần cập nhật trước.`}
            </p>
          )}
          <p>Từ bản 16.4, iPhone và iPad mới cho ứng dụng web như Kaned gửi thông báo. Bản thấp hơn vẫn xem được Kaned trong Safari nhưng không có nhắc lịch.</p>
          <dl>
            <div>
              <dt>Xem phiên bản</dt>
              <dd>Cài đặt → Cài đặt chung → Giới thiệu</dd>
            </div>
            <div>
              <dt>Cập nhật</dt>
              <dd>Cài đặt → Cài đặt chung → Cập nhật phần mềm</dd>
            </div>
          </dl>
          <p className="t-small">iPhone 8 trở lên cập nhật được. iPhone 7 trở về trước dừng ở iOS 15 nên không dùng được nhắc lịch.</p>
        </div>
      </section>

      <div className="ins-steps-head">
        <h2>Các bước cài</h2>
        <div className="seg" role="group" aria-label="Phiên bản iOS">
          <button type="button" aria-pressed={since26} onClick={() => setSince26(true)}>
            iOS 26 trở lên
          </button>
          <button type="button" aria-pressed={!since26} onClick={() => setSince26(false)}>
            iOS 16.4 đến 18
          </button>
        </div>
      </div>
      <ol className="ins-steps">
        <Step title="Mở Kaned bằng Safari" shot={<OpenShot />}>
          <p>
            Vào <b>{HOST}</b>. Đang ở trong Zalo, Messenger hay Facebook thì sao chép địa chỉ rồi dán vào Safari.
          </p>
          <CopyAddress />
        </Step>
        {since26 ? (
          <Step title="Bấm nút ⋯ rồi chọn Chia sẻ" shot={<Safari26Shot />}>
            <p>Nút nằm ở góc dưới bên phải. Nếu máy bạn hiện sẵn nút Chia sẻ (ô vuông có mũi tên lên) thì bấm thẳng nút đó.</p>
          </Step>
        ) : (
          <Step title="Bấm nút Chia sẻ" shot={<Safari16Shot />}>
            <p>Hình ô vuông có mũi tên lên, ở giữa thanh dưới cùng. Trên iPad, nút nằm ở góc trên bên phải.</p>
          </Step>
        )}
        <Step title="Chọn Thêm vào MH chính" shot={<SheetShot />}>
          <p>
            Kéo danh sách lên để tìm; có máy ghi là “Thêm vào Màn hình chính”, máy tiếng Anh là “Add to Home Screen”.
            {since26 ? ' Chưa thấy thì bấm nút ⋯ ở cuối hàng biểu tượng.' : ' Không thấy thì xuống cuối danh sách, chọn Sửa tác vụ rồi thêm vào.'}
          </p>
        </Step>
        <Step title={since26 ? 'Để bật “Mở dưới dạng ứng dụng web”, bấm Thêm' : 'Bấm Thêm'} shot={<AddShot webApp={since26} />}>
          {since26 && <p>Tắt mục này thì Kaned chỉ là một dấu trang và sẽ không gửi được thông báo.</p>}
        </Step>
        <LastStep here={isInstalled()}>
          <p>Đăng nhập lại một lần, vì ứng dụng trên Màn hình chính không dùng chung đăng nhập với Safari.</p>
        </LastStep>
      </ol>

      <section className="ins-help">
        <h2>Không thấy thông báo?</h2>
        <ul>
          <li>Vào Cài đặt → Thông báo → Kaned, bật Cho phép thông báo.</li>
          <li>Không làm phiền hoặc chế độ Tập trung đang bật thì thông báo vẫn đến nhưng không hiện ra và không kêu.</li>
          <li>Xoá biểu tượng Kaned khỏi Màn hình chính là thông báo ngừng theo. Cài lại rồi bật Nhắc lịch lần nữa.</li>
        </ul>
      </section>
    </>
  );
}

function AndroidGuide() {
  const install = useInstall();
  return (
    <>
      <section className="ins-need is-plain" aria-labelledby="ins-need">
        <h2 id="ins-need">
          Cần <b>Chrome</b> bản mới
        </h2>
        <div className="ins-need-text">
          <p>Máy Android nào cập nhật được Chrome trong CH Play đều cài được Kaned và nhận được nhắc lịch.</p>
          {install && isAndroid() && (
            <Button icon={<Download className="ic ic-sm" />} onClick={() => void install()}>
              Cài Kaned ngay
            </Button>
          )}
        </div>
      </section>

      <div className="ins-steps-head">
        <h2>Các bước cài</h2>
      </div>
      <ol className="ins-steps">
        <Step title="Mở Kaned bằng Chrome" shot={<OpenShot />}>
          <p>
            Vào <b>{HOST}</b>. Đang ở trong Zalo, Messenger hay Facebook thì sao chép địa chỉ rồi dán vào Chrome.
          </p>
          <CopyAddress />
        </Step>
        <Step title="Bấm nút ⋮, chọn Cài đặt và tạo lối tắt" shot={<ChromeShot />}>
          <p>Nút ở góc trên bên phải. Chrome cũ ghi là “Thêm vào Màn hình chính” hoặc “Cài đặt ứng dụng”.</p>
        </Step>
        <Step title="Bấm Cài đặt" shot={<ConfirmShot />}>
          <p>Vài giây sau, biểu tượng Kaned hiện trên Màn hình chính và trong danh sách ứng dụng.</p>
        </Step>
        <LastStep here={isAndroid()} />
      </ol>

      <section className="ins-help">
        <h2>Không thấy thông báo, hoặc đến trễ?</h2>
        <ul>
          <li>Vào Cài đặt → Ứng dụng → Kaned → Thông báo, bật lên. Nếu không có Kaned trong danh sách thì tìm Chrome.</li>
          <li>Xiaomi, Oppo, Vivo, Realme hay tắt ứng dụng để tiết kiệm pin. Vào Cài đặt → Ứng dụng → Chrome → Pin, chọn Không hạn chế, rồi làm tương tự với Kaned.</li>
          <li>Đang bật Không làm phiền thì thông báo đến mà không kêu.</li>
        </ul>
      </section>
    </>
  );
}

/** On a computer: the way onto the phone. */
function PhoneCode() {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    let live = true;
    void import('qrcode').then((q) => q.toString(`${window.location.origin}/install`, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#121826', light: '#FFFFFF' } }).then((s) => live && setSvg(s)));
    return () => {
      live = false;
    };
  }, []);
  return (
    <aside className="ins-code">
      <div role="img" aria-label="Mã QR mở trang này trên điện thoại" dangerouslySetInnerHTML={{ __html: svg }} />
      <p>
        <b>Mở trên điện thoại</b>
        Quét mã bằng máy ảnh để mở trang này ngay trên máy cần cài.
      </p>
    </aside>
  );
}

/** /install: how to put Kaned on a phone. Open to everyone, so the address can be sent to a friend. */
export default function InstallPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const asked = params.get('may');
  const android = asked ? asked === 'android' : isAndroid();
  const phone = isIos() || isAndroid();
  const inside = inAppBrowser();
  const pick = (may: 'ios' | 'android') => setParams({ may }, { replace: true });

  return (
    <div className="ins">
      <header className="ins-top">
        <Link to={user ? '/app' : '/'} aria-label="Kaned">
          <Wordmark />
        </Link>
        <Link to={user ? '/app' : '/login'} className="btn btn-secondary btn-sm">
          {user ? (
            <>
              <ArrowLeft className="ic ic-sm" />
              Về Kaned
            </>
          ) : (
            'Đăng nhập'
          )}
        </Link>
      </header>
      <main className={cn('container ins-main', !phone && 'has-code')}>
        <div className="ins-intro">
          <h1 className="t-h1">Cài Kaned lên điện thoại</h1>
          <p>Mở từ Màn hình chính như một ứng dụng, học được khi mất mạng và nhận nhắc lịch mỗi ngày. Miễn phí, không cần App Store hay CH Play, có bản mới thì tự cập nhật.</p>
        </div>
        {!phone && <PhoneCode />}

        <div className="ins-body">
          {isInstalled() && (
            <p className="ins-flag is-ok" role="status">
              <Check className="ic" aria-hidden />
              <span>
                Kaned đã nằm trên máy này. Việc còn lại là{' '}
                <Link className="link-inline" to={REMINDERS}>
                  bật nhắc lịch
                </Link>
                .
              </span>
            </p>
          )}
          {inside && (
            <p className="ins-flag" role="status">
              <Info className="ic" aria-hidden />
              <span>
                Bạn đang mở Kaned bên trong {inside}, ở đây không cài được. Bấm nút ⋯ rồi chọn mở bằng trình duyệt, hoặc sao chép địa chỉ và dán vào {android ? 'Chrome' : 'Safari'}.
              </span>
            </p>
          )}

          <div className="ins-tabs" role="tablist" aria-label="Loại máy">
            <button type="button" role="tab" id="ins-tab-ios" aria-selected={!android} aria-controls="ins-panel" onClick={() => pick('ios')}>
              iPhone, iPad
            </button>
            <button type="button" role="tab" id="ins-tab-android" aria-selected={android} aria-controls="ins-panel" onClick={() => pick('android')}>
              Android
            </button>
          </div>
          <div role="tabpanel" id="ins-panel" aria-labelledby={android ? 'ins-tab-android' : 'ins-tab-ios'} className="ins-panel">
            {android ? <AndroidGuide /> : <IosGuide />}
          </div>

          <p className="ins-desk">
            <MonitorSmartphone className="ic ic-sm" aria-hidden />
            Trên máy tính, mở Kaned bằng Chrome hoặc Edge rồi bấm biểu tượng cài ở cuối thanh địa chỉ.
          </p>
        </div>
      </main>
    </div>
  );
}
