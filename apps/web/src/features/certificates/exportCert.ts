import type { CertificateDto } from '@kaned/shared';
import { CERT_H, CERT_W } from './Certificate';

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();

export const certFileName = (c: CertificateDto) =>
  `kaned-${c.kind === 'expert' ? 'chung-chi-chuyen-gia' : 'giay-chung-nhan'}-${slug(c.subjectCode)}-${slug(c.holderName)}`;

/** PNG of a full-size certificate node, at twice the resolution for print. */
async function toPng(node: HTMLElement) {
  const { toPng: render } = await import('html-to-image');
  await document.fonts?.ready;
  const opts = { pixelRatio: 2, width: CERT_W, height: CERT_H, cacheBust: true, style: { transform: 'none', margin: '0' } };
  // The first pass loads fonts and images into the clone; the second is the clean one.
  await render(node, opts).catch(() => undefined);
  return render(node, opts);
}

function save(url: string, name: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function downloadPng(node: HTMLElement, c: CertificateDto) {
  save(await toPng(node), `${certFileName(c)}.png`);
}

export async function downloadPdf(node: HTMLElement, c: CertificateDto) {
  const [png, { jsPDF }] = await Promise.all([toPng(node), import('jspdf')]);
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  pdf.setProperties({ title: `${c.kind === 'expert' ? 'Chứng chỉ chuyên gia' : 'Giấy chứng nhận'} ${c.subjectCode} – ${c.holderName}`, creator: 'Kaned Ecosystem' });
  pdf.addImage(png, 'PNG', 0, 0, 297, 210);
  pdf.save(`${certFileName(c)}.pdf`);
}
