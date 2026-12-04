import { certStars, type CertificateDto } from '@kaned/shared';
import { cn } from '@/lib/cn';
import { LEAVES, STEM } from './laurel';
import './certificates.css';

/*
 * The two certificates a learner earns by finishing a study deck, drawn at
 * A4 landscape size (1123 × 794 px) so they export cleanly to PNG and PDF.
 * Wrap them in <CertificateFrame> to show them scaled to any width.
 */

export const CERT_W = 1123;
export const CERT_H = 794;

const vnDate = (iso: string) => {
  const d = new Date(iso);
  return `Ngày ${String(d.getDate()).padStart(2, '0')} tháng ${String(d.getMonth() + 1).padStart(2, '0')} năm ${d.getFullYear()}`;
};

export function Certificate({ c, id }: { c: CertificateDto; id?: string }) {
  return c.kind === 'expert' ? <ExpertCert c={c} id={id} /> : <CompletionCert c={c} id={id} />;
}

/** A certificate scaled to the width of its box. */
export function CertificateFrame({ c, width, className }: { c: CertificateDto; width: number; className?: string }) {
  const k = width / CERT_W;
  return (
    <div className={cn('cert-frame', className)} style={{ width, height: CERT_H * k }}>
      <div style={{ transform: `scale(${k})`, transformOrigin: '0 0', width: CERT_W, height: CERT_H }}>
        <Certificate c={c} />
      </div>
    </div>
  );
}

function Wordmark({ light }: { light?: boolean }) {
  return (
    <div className={cn('cert-brand', light && 'is-light')}>
      <b>KANED</b>
      <span>
        {'ECOSYSTEM'.split('').map((ch, i) => (
          <i key={i}>{ch}</i>
        ))}
      </span>
    </div>
  );
}

/** Gold scroll in one corner; the others are mirrored copies. */
function Corner({ className }: { className: string }) {
  return (
    <svg className={cn('cert-corner', className)} viewBox="0 0 120 120" aria-hidden>
      <path d="M6 114V40C6 20 20 6 40 6h74" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <path d="M16 114V46c0-17 13-30 30-30h68" fill="none" stroke="currentColor" strokeWidth="1" opacity=".7" />
      <path d="M26 60c0-20 14-34 34-34" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M40 26c-8 6-10 16-6 24 6-6 8-14 6-24zM26 40c6 8 16 10 24 6-6-6-14-8-24-6z" fill="currentColor" opacity=".85" />
      <circle cx="40" cy="40" r="3.4" fill="currentColor" />
      <circle cx="60" cy="18" r="1.8" fill="currentColor" />
      <circle cx="18" cy="60" r="1.8" fill="currentColor" />
    </svg>
  );
}

/** Two laurel branches meeting under a point. */
function Laurel({ size = 180, color = '#C9A227' }: { size?: number; color?: string }) {
  const side = (flip: boolean) => (
    <g transform={flip ? 'translate(220 0) scale(-1 1)' : undefined}>
      <path d={STEM} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" />
      {LEAVES.map((l, i) => (
        <ellipse key={i} cx={l.x} cy={l.y} rx="11" ry="4.6" transform={`rotate(${l.a} ${l.x} ${l.y})`} fill={color} />
      ))}
    </g>
  );
  return (
    <svg width={size} height={(size * 200) / 220} viewBox="0 0 220 200" aria-hidden>
      {side(false)}
      {side(true)}
    </svg>
  );
}

/** Round gold seal with a star and the Kaned name around the rim. */
function Seal({ label, size = 128 }: { label: string; size?: number }) {
  const teeth = 36;
  const pts = Array.from({ length: teeth * 2 }, (_, i) => {
    const r = i % 2 ? 58 : 64;
    const a = (Math.PI * i) / teeth;
    return `${64 + Math.cos(a) * r},${64 + Math.sin(a) * r}`;
  }).join(' ');
  return (
    <svg className="cert-seal" width={size} height={size} viewBox="0 0 128 128" aria-hidden>
      <defs>
        <radialGradient id="cert-gold" cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor="#FFF1B8" />
          <stop offset=".45" stopColor="#E3B53C" />
          <stop offset="1" stopColor="#A67412" />
        </radialGradient>
        <path id="cert-ring" d="M64 64m-40 0a40 40 0 1 1 80 0a40 40 0 1 1-80 0" />
      </defs>
      <polygon points={pts} fill="url(#cert-gold)" />
      <circle cx="64" cy="64" r="52" fill="none" stroke="#8A5E0C" strokeWidth="1.2" opacity=".6" />
      <circle cx="64" cy="64" r="30" fill="#FBE7A1" stroke="#8A5E0C" strokeWidth="1" opacity=".95" />
      <text fontSize="9" fontWeight="800" fill="#6B4708" style={{ fontFamily: 'Syne, sans-serif' }}>
        <textPath href="#cert-ring" startOffset="0" textLength="246" lengthAdjust="spacing">
          KANED ECOSYSTEM ★ {label} ★
        </textPath>
      </text>
      <path d="M64 44l6 12.3 13.5 2-9.8 9.5 2.3 13.4L64 74.9l-12 6.3 2.3-13.4-9.8-9.5 13.5-2z" fill="#A67412" />
    </svg>
  );
}

function CompletionCert({ c, id }: { c: CertificateDto; id?: string }) {
  return (
    <div className="cert cert-c" id={id}>
      <div className="cert-c-band" />
      <div className="cert-c-paper">
        <div className="cert-c-rule" />
        <Corner className="is-tl" />
        <Corner className="is-tr" />
        <Corner className="is-bl" />
        <Corner className="is-br" />
        <Wordmark />
        <h1 className="cert-c-title">Giấy chứng nhận</h1>
        <p className="cert-c-sub">Hoàn thành khoá học luyện đề</p>
        <p className="cert-c-pre">Trân trọng chứng nhận</p>
        <p className="cert-c-name">{c.holderName}</p>
        <div className="cert-c-flourish" aria-hidden>
          <i />
          <b>◆</b>
          <i />
        </div>
        <p className="cert-c-body">đã hoàn thành xuất sắc khoá học luyện đề môn</p>
        <p className="cert-c-subject">
          <b>{c.subjectCode}</b> · {c.subjectName}
        </p>
        <p className="cert-c-stats">
          {c.questionCount} câu hỏi trong {c.chapterCount} chương, trả lời đúng 100%
        </p>
        <div className="cert-c-foot">
          <div className="cert-sign">
            <span className="cert-sign-v">{vnDate(c.issuedAt)}</span>
            <span className="cert-sign-l">Ngày cấp</span>
          </div>
          <Seal label="HOÀN THÀNH" />
          <div className="cert-sign">
            <span className="cert-sign-v is-script">Kaned Ecosystem</span>
            <span className="cert-sign-l">Ban điều hành Kaned</span>
          </div>
        </div>
        <p className="cert-code">
          Mã chứng nhận <b>{c.code}</b>
        </p>
      </div>
    </div>
  );
}

/**
 * The subject code on the medal, drawn as SVG and fitted to one fixed width (textLength),
 * so any code (PRM393, PMG201c, longer ones) sits exactly centred inside the medal whatever
 * font actually renders it, on screen and in the PNG/PDF.
 */
function MedalCode({ code }: { code: string }) {
  const len = [...code].length;
  const fs = len <= 4 ? 22 : len <= 6 ? 18 : len <= 8 ? 15 : 12.5;
  const width = Math.min(70, len * fs * 0.72);
  return (
    <svg className="cert-e-code" viewBox="0 0 92 92" aria-label={code} role="img">
      <text x="46" y="46" textAnchor="middle" dominantBaseline="central" fontSize={fs} fontFamily="Syne, 'Be Vietnam Pro', sans-serif" fontWeight={800} fill="#3B2604" textLength={width} lengthAdjust="spacingAndGlyphs">
        {code}
      </text>
    </svg>
  );
}

function ExpertCert({ c, id }: { c: CertificateDto; id?: string }) {
  return (
    <div className="cert cert-e" id={id}>
      <div className="cert-e-glow" />
      <div className="cert-e-frame">
        <Corner className="is-tl" />
        <Corner className="is-tr" />
        <Corner className="is-bl" />
        <Corner className="is-br" />
        <Wordmark light />
        <div className="cert-e-emblem">
          <Laurel size={164} color="#D9B44A" />
          <div className="cert-e-medal">
            <MedalCode code={c.subjectCode} />
          </div>
        </div>
        <h1 className="cert-e-title">Chứng chỉ chuyên gia</h1>
        <Stars n={certStars(c.score10)} score={c.score10} />
        <p className="cert-e-sub">Môn {c.subjectCode} · {c.subjectName}</p>
        <p className="cert-e-pre">Được cấp cho</p>
        <p className="cert-e-name">{c.holderName}</p>
        <p className="cert-e-body">
          vì đã hoàn thành 100% khoá luyện đề {c.subjectCode} ({c.questionCount} câu hỏi, {c.chapterCount} chương) và qua môn {c.subjectName}, được công nhận đạt trình độ chuyên gia môn học này trên Kaned.
        </p>
        <div className="cert-e-foot">
          <div className="cert-sign is-light">
            <span className="cert-sign-v">{vnDate(c.issuedAt)}</span>
            <span className="cert-sign-l">Ngày cấp</span>
          </div>
          <Seal label="CHUYÊN GIA" size={118} />
          <div className="cert-sign is-light">
            <span className="cert-sign-v is-script">Kaned Ecosystem</span>
            <span className="cert-sign-l">Ban điều hành Kaned</span>
          </div>
        </div>
        <p className="cert-code is-light">
          Mã chứng chỉ <b>{c.code}</b>
        </p>
      </div>
    </div>
  );
}

/** Five gold stars, the earned ones filled, with the subject total under them. */
function Stars({ n, score }: { n: number; score: number | null }) {
  if (!n) return null;
  const star = 'M12 1.8l3.1 6.4 7 1-5.1 4.9 1.2 7L12 17.8l-6.2 3.3 1.2-7L1.9 9.2l7-1z';
  return (
    <div className="cert-stars" aria-label={`${n} trên 5 sao`}>
      <div className="cert-stars-row">
        {Array.from({ length: 5 }, (_, i) => (
          <svg key={i} viewBox="0 0 24 24" className={i < n ? 'is-on' : 'is-off'} aria-hidden>
            <defs>
              <linearGradient id={`cs-g${i}`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#FFF4C2" />
                <stop offset=".5" stopColor="#F2C64D" />
                <stop offset="1" stopColor="#B07A12" />
              </linearGradient>
            </defs>
            <path d={star} fill={i < n ? `url(#cs-g${i})` : 'none'} stroke={i < n ? '#8A5E0C' : 'rgba(217,180,74,.55)'} strokeWidth="1" strokeLinejoin="round" />
            {i < n && <path d="M12 4.6l1.9 3.9" stroke="#FFFBE6" strokeWidth="1.1" strokeLinecap="round" opacity=".8" />}
          </svg>
        ))}
      </div>
      <span className="cert-stars-l">
        Hạng {n} sao{score != null ? ` · Điểm tổng kết ${score.toFixed(1).replace('.', ',')}` : ''}
      </span>
    </div>
  );
}
