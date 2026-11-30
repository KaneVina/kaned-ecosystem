import { env } from '../env.js';

export interface Mail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/** Sends through Resend's HTTP API. Without a key (development) the mail is printed instead. */
export async function sendMail(mail: Mail) {
  if (!env.RESEND_API_KEY) {
    console.info(`[mail] to ${mail.to}: ${mail.subject}\n${mail.text}`);
    return { id: 'dev' };
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!res.ok) throw new Error(`Resend ${res.status}: ${body.message ?? 'send failed'}`);
  return { id: body.id ?? '' };
}
