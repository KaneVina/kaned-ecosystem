import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowRight, Check, Copy, Download, Link2, Monitor, Puzzle } from 'lucide-react';
import { examLink } from '@kaned/shared';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { logTool } from '@/lib/track';
import { fmtMB } from './DropZone';
import ext from './deckExtension.json';

const KEY = 'kaned.deck-extension';
const readInstalled = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

const FACTS = [
  'Đúng mẫu bộ đề Kaned: đáp án, mã kỳ thi, câu dễ nhầm, mẹo.',
  'File được soát bằng chính bộ đọc của Kaned trước khi tải.',
  'Đề không có đáp án: nạp file .md cũ của môn để lấy đáp án, hoặc tự chọn.',
];

/** A browser address the web page is not allowed to open itself, so it can only be copied. */
function CopyAddress({ value }: { value: string }) {
  const toast = useToast();
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="xd-addr"
      aria-label={`Sao chép ${value}`}
      onClick={() =>
        navigator.clipboard
          .writeText(value)
          .then(() => {
            setDone(true);
            window.setTimeout(() => setDone(false), 1600);
          })
          .catch(() => toast.error('Trình duyệt chặn sao chép', `Bạn gõ ${value} vào thanh địa chỉ.`))
      }
    >
      <code>{value}</code>
      {done ? <Check className="ic ic-xs" aria-hidden /> : <Copy className="ic ic-xs" aria-hidden />}
    </button>
  );
}

/**
 * "Ảnh đề thành bộ đề" tab. A web page may not read another site's images, so the work is done by the Kaned extension
 * (source in /extension). This page hands out the extension and passes it a FuExam link: the "#kaned-md" at the end
 * is what the extension looks for.
 */
export function ExamToDeck() {
  const { user } = useAuth();
  const [installed, setInstalled] = useState(readInstalled);
  const [showSteps, setShowSteps] = useState(false);
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const outdated = Boolean(installed) && installed !== ext.version;
  const open = !installed || outdated || showSteps;

  const markInstalled = () => {
    try {
      localStorage.setItem(KEY, ext.version);
    } catch {
      /* Private mode: the steps just stay open next time. */
    }
    setInstalled(ext.version);
    setShowSteps(false);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const link = examLink(url);
    if (!link) {
      setError('Dán link một đề (…/threads/…) hoặc một môn (…/forums/…) trên fuexam.me.');
      document.getElementById('xd-url')?.focus();
      return;
    }
    setError(null);
    logTool('ocr', 'exam_to_deck', { link });
    window.open(`${link}#kaned-md`, '_blank', 'noopener');
  };

  const download = (
    <a className={`btn ${installed && !outdated ? 'btn-secondary' : 'btn-primary'}`} href={ext.file} download="kaned-anh-de.zip" onClick={() => logTool('ocr', 'extension_download', { version: ext.version })}>
      <Download className="ic ic-sm" /> Tải tiện ích
    </a>
  );

  const install = (
    <section className="panel xd-install" aria-labelledby="xd-h-install">
      <div className="xd-file">
        <span className="xd-file-ic tone-violet" aria-hidden>
          <Puzzle className="ic" />
        </span>
        <div className="xd-file-text">
          <h2 id="xd-h-install" className="t-h4">
            Tiện ích Kaned: Ảnh đề
            {outdated && <span className="badge badge-amber">Có bản mới</span>}
            {installed && !outdated && <span className="badge badge-green">Đã cài</span>}
          </h2>
          <p>
            Phiên bản {ext.version} · {fmtMB(ext.size)} · Chrome hoặc Edge trên máy tính
          </p>
        </div>
        <div className="xd-file-acts">
          {installed && !outdated && (
            <button type="button" className="btn btn-ghost" aria-expanded={showSteps} aria-controls="xd-steps" onClick={() => setShowSteps((v) => !v)}>
              {showSteps ? 'Ẩn cách cài' : 'Xem cách cài'}
            </button>
          )}
          {download}
        </div>
      </div>
      {open && (
        <div id="xd-steps">
          <ol className="xd-steps">
            <li>
              <b>Giải nén file vừa tải</b>
              <span>
                Bấm chuột phải, chọn “Giải nén tất cả” (Extract All). Để thư mục <code>kaned-anh-de</code> ở chỗ cố định, xoá thư mục thì tiện ích cũng mất.
              </span>
            </li>
            <li>
              <b>Mở trang tiện ích</b>
              <span>
                Dán <CopyAddress value="chrome://extensions" /> vào thanh địa chỉ. Edge dùng <CopyAddress value="edge://extensions" />.
              </span>
            </li>
            <li>
              <b>Bật “Chế độ dành cho nhà phát triển”</b>
              <span>Công tắc ở góc trên bên phải (Edge: cột bên trái).</span>
            </li>
            <li>
              <b>{outdated ? 'Thay bản cũ' : 'Tải tiện ích đã giải nén'}</b>
              <span>
                {outdated ? (
                  <>
                    Chép đè lên thư mục cũ rồi bấm nút tải lại <span aria-hidden>↻</span> trên thẻ tiện ích.
                  </>
                ) : (
                  <>
                    Bấm nút cùng tên rồi chọn thư mục <code>kaned-anh-de</code>. Chrome báo thiếu tệp kê khai thì mở thư mục đó và chọn thư mục con chứa <code>manifest.json</code>.
                  </>
                )}
              </span>
            </li>
          </ol>
          {(!installed || outdated) && (
            <div className="xd-done">
              <button type="button" className="btn btn-secondary" onClick={markInstalled}>
                <Check className="ic ic-sm" /> {outdated ? 'Đã cập nhật' : 'Tôi đã cài xong'}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );

  const convert = (
    <section className="panel panel-pad xd-convert" aria-labelledby="xd-h-link">
      <h2 id="xd-h-link" className="t-h4">
        Chuyển link đề thành file .md
      </h2>
      <form onSubmit={submit} noValidate>
        <label htmlFor="xd-url" className="sr-only">
          Link đề hoặc link môn trên FuExam
        </label>
        <div className="input-group">
          <Link2 className="ic ic-sm" aria-hidden />
          <input
            id="xd-url"
            className={error ? 'input is-invalid' : 'input'}
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="https://fuexam.me/threads/…"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setError(null);
            }}
            aria-invalid={Boolean(error)}
            aria-describedby="xd-help"
          />
        </div>
        <button type="submit" className="btn btn-primary">
          Chuyển thành .md <ArrowRight className="ic ic-sm" />
        </button>
      </form>
      <p id="xd-help" className={error ? 'xd-help is-err' : 'xd-help'} role={error ? 'alert' : undefined}>
        {error ? (
          <>
            <AlertCircle className="ic ic-xs" aria-hidden /> {error}
          </>
        ) : (
          'Dán link một đề, hoặc link cả môn để chọn nhiều đề và gộp câu trùng. Tiện ích mở ở tab mới; bạn cần đăng nhập FuExam trước.'
        )}
      </p>
      <ul className="xd-facts">
        {FACTS.map((t) => (
          <li key={t}>
            <Check className="ic ic-sm" aria-hidden /> {t}
          </li>
        ))}
      </ul>
      {user?.role === 'ADMIN' && (
        <p className="bt-note">
          Có file rồi thì nhập ở{' '}
          <Link className="link-inline" to="/admin/decks">
            Quản trị → Bộ đề ôn tập
          </Link>
          .
        </p>
      )}
    </section>
  );

  return (
    <>
      <p className="xd-phone">
        <Monitor className="ic ic-sm" aria-hidden /> Tiện ích chỉ cài được trên máy tính. Mở trang này trên máy tính để dùng.
      </p>
      {installed && !outdated ? (
        <>
          {convert}
          {install}
        </>
      ) : (
        <>
          {install}
          {convert}
        </>
      )}
    </>
  );
}
