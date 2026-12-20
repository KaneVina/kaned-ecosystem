/*
 * "Tệp Word (.doc)": the already sanitized bibliography HTML in the markup Word
 * opens as a document (HTML with the Office namespaces, UTF-8). APA gets a
 * hanging indent; IEEE puts the [n] label and the reference side by side in a
 * borderless table, which Word keeps aligned where floats and flexbox are lost.
 * The entries themselves are not changed, only placed.
 */

const STYLES = `
@page { size: 21cm 29.7cm; margin: 2.5cm 2cm 2.5cm 3cm; }
body { font-family: "Times New Roman", serif; font-size: 13pt; line-height: 1.5; }
h1 { font-size: 14pt; font-weight: bold; text-align: center; text-transform: uppercase; margin: 0 0 12pt; }
p.apa { margin: 0 0 6pt 0.5in; text-indent: -0.5in; }
table.ieee { border-collapse: collapse; width: 100%; }
table.ieee td { vertical-align: top; padding: 0 0 6pt 0; border: none; }
table.ieee td.n { width: 0.45in; white-space: nowrap; }
`;

/** The inner HTML of every .csl-entry in one sanitized bibliography string (the string itself when it has none). */
function entries(html: string, doc: Document): Element[] {
  const box = doc.createElement('div');
  box.innerHTML = html;
  const found = [...box.querySelectorAll('.csl-entry')];
  return found.length ? found : [box];
}

export function wordDocument(items: string[], style: 'apa' | 'ieee'): string {
  const doc = document.implementation.createHTMLDocument('');
  let body = '';
  if (style === 'ieee') {
    let n = 0;
    const rows = items.flatMap((html) =>
      entries(html, doc).map((e) => {
        n += 1;
        const label = e.querySelector('.csl-left-margin')?.innerHTML.trim() || `[${n}]`;
        const text = e.querySelector('.csl-right-inline')?.innerHTML ?? e.innerHTML;
        return `<tr><td class="n">${label}</td><td>${text}</td></tr>`;
      }),
    );
    body = `<table class="ieee">${rows.join('')}</table>`;
  } else {
    body = items.flatMap((html) => entries(html, doc).map((e) => `<p class="apa">${e.innerHTML}</p>`)).join('');
  }
  return [
    '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">',
    '<head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"><meta charset="utf-8"><title>Tài liệu tham khảo</title>',
    '<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->',
    `<style>${STYLES}</style></head>`,
    `<body><h1>Tài liệu tham khảo</h1>${body}</body></html>`,
  ].join('\n');
}
