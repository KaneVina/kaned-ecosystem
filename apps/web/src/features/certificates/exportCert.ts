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

const asDataUrl = async (url: string) => {
  const blob = await (await fetch(url)).blob();
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
};

let fontCss: Promise<string> | null = null;
/**
 * The web fonts come from Google's stylesheet, which html-to-image cannot read across origins,
 * so the export fell back to system fonts (wider text, codes spilling out of the medal).
 * Fetch that stylesheet ourselves and inline the Latin and Vietnamese font files.
 */
function embeddedFonts() {
  fontCss ??= (async () => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="stylesheet"][href*="fonts.googleapis.com/css"]');
    if (!link) return '';
    const css = await (await fetch(link.href)).text();
    const blocks = css.split(/(?=\/\* [a-z-]+ \*\/)/).filter((b) => /^\/\* (vietnamese|latin|latin-ext) \*\//.test(b));
    const out = await Promise.all(
      blocks.map(async (b) => {
        const m = b.match(/url\((https:[^)]+)\)/);
        if (!m) return b;
        try {
          return b.replace(m[1], await asDataUrl(m[1]));
        } catch {
          return '';
        }
      }),
    );
    return out.join('\n');
  })().catch(() => '');
  return fontCss;
}

/** PNG of a full-size certificate node, at twice the resolution for print. */
async function toPng(node: HTMLElement) {
  const { toPng: render } = await import('html-to-image');
  await document.fonts?.ready;
  const fontEmbedCSS = await embeddedFonts();
  const opts = { pixelRatio: 2, width: CERT_W, height: CERT_H, cacheBust: true, style: { transform: 'none', margin: '0' }, ...(fontEmbedCSS ? { fontEmbedCSS } : {}) };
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
