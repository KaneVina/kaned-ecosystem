import { env } from '../env.js';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/* Kaned's colours: navy ink, the brand blue, warm paper. Inline styles only, tables for layout: email clients need both. */
const NAVY = '#13213F';
const BLUE = '#2448D8';
const INK2 = '#45506A';
const INK3 = '#6B7489';
const LINE = '#E4E8F1';
const BG = '#F4F6FB';
const FONT = "'Be Vietnam Pro','Segoe UI',Roboto,Helvetica,Arial,sans-serif";

/** The wordmark as text, so it shows even when the client blocks images. */
function logo(size = 22) {
  return `<div style="font-family:${FONT};font-weight:800;font-size:${size}px;letter-spacing:2px;color:${NAVY};line-height:1">KANED</div>
<div style="font-family:${FONT};font-weight:600;font-size:${Math.round(size * 0.36)}px;letter-spacing:${Math.round(size * 0.22)}px;color:${INK3};margin-top:4px;line-height:1">ECOSYSTEM</div>`;
}

/** Logo | name, title, website. */
function signature(site: string) {
  const host = site.replace(/^https?:\/\//, '');
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse">
<tr>
<td style="padding:0 16px 0 0;vertical-align:middle">${logo(18)}</td>
<td style="width:1px;background:${LINE};padding:0" width="1">&nbsp;</td>
<td style="padding:0 0 0 16px;vertical-align:middle;font-family:${FONT}">
<div style="font-size:14px;font-weight:700;color:${NAVY}">${esc(env.EMAIL_SIGNER_NAME)}</div>
<div style="font-size:12.5px;color:${INK3};margin-top:2px">${esc(env.EMAIL_SIGNER_TITLE)}</div>
<div style="font-size:12.5px;margin-top:4px"><a href="${esc(site)}" style="color:${BLUE};text-decoration:none;font-weight:600">${esc(host)}</a></div>
</td>
</tr>
</table>`;
}

export function otpEmail({ code, name, minutes, purpose }: { code: string; name?: string | null; minutes: number; purpose: 'signup' | 'verify' }) {
  const site = env.webUrl;
  const hello = name ? `Chào ${esc(name.trim().split(/\s+/).slice(-1)[0])},` : 'Chào bạn,';
  const why = purpose === 'signup' ? 'để hoàn tất đăng ký tài khoản Kaned' : 'để xác minh email cho tài khoản Kaned';
  const digits = code
    .split('')
    .map((d) => `<td style="width:44px;height:56px;border:1px solid ${LINE};border-radius:10px;background:#FFFFFF;text-align:center;font-family:${FONT};font-size:28px;font-weight:800;color:${NAVY};letter-spacing:0">${d}</td><td style="width:8px"></td>`)
    .join('');
  const subject = `${code} là mã xác minh Kaned của bạn`;
  const html = `<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${BG}">
<div style="display:none;max-height:0;overflow:hidden">Mã xác minh của bạn: ${code}. Mã hết hạn sau ${minutes} phút.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${BG};padding:32px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#FFFFFF;border:1px solid ${LINE};border-radius:18px;overflow:hidden">
<tr><td style="height:6px;background:${BLUE};background-image:linear-gradient(90deg,${BLUE},#5B7BFF)"></td></tr>
<tr><td style="padding:28px 32px 8px">${logo()}</td></tr>
<tr><td style="padding:16px 32px 0;font-family:${FONT};color:${NAVY}">
<h1 style="margin:0 0 10px;font-size:22px;line-height:1.3;font-weight:800">Mã xác minh email</h1>
<p style="margin:0 0 6px;font-size:15px;line-height:1.6;color:${INK2}">${hello}</p>
<p style="margin:0;font-size:15px;line-height:1.6;color:${INK2}">Nhập mã dưới đây ${why}. Mã có hiệu lực trong <b style="color:${NAVY}">${minutes} phút</b>.</p>
</td></tr>
<tr><td align="center" style="padding:24px 32px 8px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${digits}</tr></table>
</td></tr>
<tr><td align="center" style="padding:0 32px 4px;font-family:${FONT};font-size:12.5px;color:${INK3}">Không chia sẻ mã này với bất kỳ ai, kể cả người tự xưng là Kaned.</td></tr>
<tr><td style="padding:20px 32px 0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#FFF8EA;border:1px solid #F1D49E;border-radius:12px">
<tr><td style="padding:12px 14px;font-family:${FONT};font-size:13.5px;line-height:1.55;color:#8A5300">
<b>Không thấy email?</b> Hãy kiểm tra thư mục <b>Spam</b> hoặc <b>Junk</b> (Thư rác), rồi đánh dấu “Không phải thư rác” để lần sau email đến thẳng hộp thư.
</td></tr></table>
</td></tr>
<tr><td align="center" style="padding:24px 32px 8px">
<a href="${esc(site)}" style="display:inline-block;background:${BLUE};color:#FFFFFF;font-family:${FONT};font-size:15px;font-weight:700;text-decoration:none;padding:13px 28px;border-radius:12px">Mở Kaned</a>
</td></tr>
<tr><td style="padding:12px 32px 0;font-family:${FONT};font-size:13px;line-height:1.6;color:${INK3}">Nếu bạn không yêu cầu mã này, cứ bỏ qua email; tài khoản sẽ không được tạo.</td></tr>
<tr><td style="padding:24px 32px 28px"><div style="border-top:1px solid ${LINE};padding-top:20px">${signature(site)}</div></td></tr>
</table>
<div style="font-family:${FONT};font-size:11.5px;color:${INK3};padding:16px 8px">© Kaned Ecosystem · Email tự động, vui lòng không trả lời.</div>
</td></tr></table>
</body></html>`;
  const text = `${hello}\n\nMã xác minh Kaned của bạn: ${code}\nMã có hiệu lực trong ${minutes} phút.\n\nKhông thấy email? Hãy kiểm tra thư mục Spam/Junk.\n\nMở Kaned: ${site}\n\n—\n${env.EMAIL_SIGNER_NAME}\n${env.EMAIL_SIGNER_TITLE}\n${site}`;
  return { subject, html, text };
}
