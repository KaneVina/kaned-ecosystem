import { useEffect, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, CircleHelp, Copy, Download, ExternalLink, FileText, KeyRound, Layers, Star, XCircle } from 'lucide-react';
import { KAGIT_OS, KAGIT_OS_LABEL, type KagitGuideDto, type KagitOs, type KagitTone } from '@kaned/shared';
import { fmtDate, fmtInt } from '@/lib/format';
import { cn } from '@/lib/cn';
import { DIFFICULTY_VI, viHeadline, viTitle } from './vi';
import './kagit.css';

/** The visitor's own system, to open its tab first. */
function guessOs(): KagitOs {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  if (/Windows/i.test(ua)) return 'windows';
  if (/Mac OS X|Macintosh/i.test(ua) && !/iPhone|iPad/i.test(ua)) return 'mac';
  return /Linux|X11|CrOS/i.test(ua) && !/Android/i.test(ua) ? 'linux' : 'windows';
}

const TONE_ICON: Record<KagitTone, typeof CheckCircle2> = { yes: CheckCircle2, maybe: CircleHelp, no: XCircle };

function CopyCode({ code }: { code: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="kg-code">
      <pre>
        <code>{code}</code>
      </pre>
      <button
        type="button"
        className="kg-copy"
        aria-label="Sao chép lệnh"
        title="Sao chép lệnh"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code);
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          } catch {
            /* clipboard blocked: the code stays selectable */
          }
        }}
      >
        {done ? <Check className="ic ic-sm" /> : <Copy className="ic ic-sm" />}
      </button>
    </div>
  );
}

function SetupDoc({ doc }: { doc: NonNullable<KagitGuideDto['setupDoc']> }) {
  const [html, setHtml] = useState('');
  useEffect(() => {
    let alive = true;
    // Sanitized like every other Markdown from GitHub; loaded only when shown.
    void import('@/lib/sanitize').then((m) => alive && setHtml(m.markdownToSafeHtml(doc.markdown)));
    return () => {
      alive = false;
    };
  }, [doc.markdown]);
  return (
    <details className="kg-doc">
      <summary>
        <FileText className="ic ic-sm" />
        Hướng dẫn của tác giả: {doc.path}
      </summary>
      <div className="kg-md md-body" dangerouslySetInnerHTML={{ __html: html }} />
      <a href={doc.url} target="_blank" rel="noopener noreferrer" className="kg-link">
        Xem trên GitHub <ExternalLink className="ic ic-xs" />
      </a>
    </details>
  );
}

/**
 * A setup guide built by rules from the repository's own files: per system, will it work, downloads, install
 * commands and the steps from source. Nothing is invented: when the files say nothing clear, it says so and points
 * to the README.
 */
export function KagitGuide({ guide, compact }: { guide: KagitGuideDto; compact?: boolean }) {
  const [os, setOs] = useState<KagitOs>(guessOs);
  const sys = guide.systems[os];
  const Tone = TONE_ICON[sys.verdict];
  const parts = [...guide.parts.runtimes, ...guide.parts.packageManagers, ...guide.parts.services, ...guide.parts.tools];
  const short = guide.commit ? guide.commit.slice(0, 7) : '';

  return (
    <div className={cn('kg', compact && 'kg-compact')}>
      {!compact && (
        <header className="kg-head">
          <div className="kg-title">
            <a href={guide.htmlUrl} target="_blank" rel="noopener noreferrer">
              {guide.repo}
              {guide.path && <span className="kg-path">/{guide.path}</span>}
            </a>
            {guide.description && <p>{guide.description}</p>}
          </div>
          <ul className="kg-facts">
            <li title="Số sao trên GitHub">
              <Star className="ic ic-xs" />
              {fmtInt(guide.stars)}
            </li>
            {guide.license && <li title="Giấy phép">{guide.license}</li>}
            <li title="Độ phức tạp khi cài đặt">
              <Layers className="ic ic-xs" />
              {DIFFICULTY_VI[guide.difficulty] ?? guide.difficulty}
            </li>
            {guide.archived && <li className="is-warn">Đã ngừng cập nhật</li>}
          </ul>
        </header>
      )}

      <div className="tabs kg-tabs" role="tablist" aria-label="Hệ điều hành">
        {KAGIT_OS.map((o) => (
          <button key={o} type="button" role="tab" id={`kg-tab-${o}`} aria-selected={o === os} aria-controls="kg-panel" onClick={() => setOs(o)}>
            {KAGIT_OS_LABEL[o]}
          </button>
        ))}
      </div>

      <div id="kg-panel" role="tabpanel" aria-labelledby={`kg-tab-${os}`} className="kg-panel">
        <div className={cn('kg-verdict', `is-${sys.verdict}`)}>
          <Tone className="ic" aria-hidden />
          <div>
            <b>{viHeadline(sys.headline)}</b>
            {sys.reasons.length > 0 && (
              <ul lang="en">
                {sys.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {parts.length > 0 && (
          <p className="kg-needs">
            <span>Cần có:</span>
            {parts.map((p) => (
              <span key={p} className="kg-chip">
                {p}
              </span>
            ))}
          </p>
        )}

        {(sys.downloads.length > 0 || sys.downloadPage) && (
          <section className="kg-sec">
            <h3>Tải bản cài sẵn</h3>
            <ul className="kg-downloads">
              {sys.downloads.slice(0, 6).map((d) => (
                <li key={d.url}>
                  <a href={d.url} target="_blank" rel="noopener noreferrer" className={cn('btn btn-sm', d.recommended ? 'btn-primary' : 'btn-secondary')}>
                    <Download className="ic ic-sm" />
                    <span className="kg-dl-name">{d.name}</span>
                  </a>
                  {d.arch && <small>{d.arch}</small>}
                </li>
              ))}
              {!sys.downloads.length && sys.downloadPage && (
                <li>
                  <a href={sys.downloadPage} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-secondary">
                    <ExternalLink className="ic ic-sm" />
                    Trang tải về
                  </a>
                </li>
              )}
            </ul>
          </section>
        )}

        {sys.installCommands.length > 0 && (
          <section className="kg-sec">
            <h3>Cài bằng lệnh</h3>
            {sys.installCommands.slice(0, 3).map((c) => (
              <div key={c.command} className="kg-install">
                <small>{c.method}</small>
                <CopyCode code={c.command} />
              </div>
            ))}
          </section>
        )}

        <section className="kg-sec">
          <h3>Các bước từ mã nguồn</h3>
          {sys.steps.length ? (
            <ol className="kg-steps">
              {sys.steps.map((s, i) => (
                <li key={i}>
                  <b>
                    {viTitle(s.title)}
                    {s.fromReadme && <span className="kg-chip">từ README</span>}
                  </b>
                  {s.note && (
                    <p className="kg-note" lang="en">
                      {s.note}
                    </p>
                  )}
                  {s.commands.length > 0 && <CopyCode code={s.commands.join('\n')} />}
                </li>
              ))}
            </ol>
          ) : (
            <p className="kg-empty">
              Tệp của kho mã chưa đủ rõ để soạn các bước cho {KAGIT_OS_LABEL[os]}.{' '}
              {guide.readmeUrl ? (
                <a href={guide.readmeUrl} target="_blank" rel="noopener noreferrer">
                  Xem README
                </a>
              ) : (
                'Kho mã này không có README.'
              )}
            </p>
          )}
          {sys.notes.map((n) => (
            <p key={n} className="kg-note" lang="en">
              {n}
            </p>
          ))}
        </section>
      </div>

      {guide.envVars.length > 0 && (
        <section className="kg-sec">
          <h3>
            <KeyRound className="ic ic-sm" /> Biến môi trường ({guide.envVars.length})
          </h3>
          <div className="kg-env-wrap">
            <table className="kg-env">
              <thead>
                <tr>
                  <th scope="col">Tên</th>
                  <th scope="col">Giá trị mẫu</th>
                  <th scope="col">Từ tệp</th>
                </tr>
              </thead>
              <tbody>
                {guide.envVars.slice(0, 40).map((e) => (
                  <tr key={`${e.source}:${e.name}`}>
                    <td>
                      <code>{e.name}</code>
                      {e.secret && <span className="kg-chip is-secret">bí mật</span>}
                      {e.optional && <span className="kg-chip">tùy chọn</span>}
                    </td>
                    <td>{e.secret ? <i>tự đặt giá trị riêng</i> : <code>{e.example || '—'}</code>}</td>
                    <td className="kg-src">{e.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {guide.beforeYouStart.length > 0 && (
        <section className="kg-sec">
          <h3>Trước khi bắt đầu</h3>
          <ul className="kg-before" lang="en">
            {guide.beforeYouStart.map((b) => {
              const I = TONE_ICON[b.tone];
              return (
                <li key={b.question} className={`is-${b.tone}`}>
                  <I className="ic ic-sm" aria-hidden />
                  <div>
                    <b>
                      {b.question} {b.answer}
                    </b>
                    <p>{b.detail}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {guide.setupDoc && <SetupDoc doc={guide.setupDoc} />}

      <footer className="kg-foot">
        <span>
          <AlertTriangle className="ic ic-xs" /> Hướng dẫn soạn tự động từ các tệp trong kho mã. Hãy đọc lệnh trước khi chạy.
        </span>
        <span>
          Nhánh {guide.branch}
          {short && ` · commit ${short}`} · cập nhật {fmtDate(guide.analyzedAt)}
          {guide.readmeUrl && (
            <>
              {' · '}
              <a href={guide.readmeUrl} target="_blank" rel="noopener noreferrer">
                README
              </a>
            </>
          )}
        </span>
      </footer>
    </div>
  );
}
