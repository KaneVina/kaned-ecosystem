import { strToU8, zipSync, type Zippable } from 'fflate';
import { all, attr, one, Package, relId } from './ooxml';
import { ConvertError, inert } from './types';

/** The text, tables, pictures and notes of each slide, as headings and lists. */
export async function readSlides(file: File): Promise<HTMLElement> {
  const p = await Package.open(file, 'PowerPoint (.pptx)');
  const top = [...p.links('').values()].find((l) => l.type === 'officeDocument')?.to ?? 'ppt/presentation.xml';
  const deck = p.xml(top);
  if (!deck) throw new ConvertError('Tệp bị hỏng hoặc không phải PowerPoint (.pptx).');
  const links = p.links(top);
  const doc = inert();
  const root = doc.createElement('div');
  const say = (para: Element) => all(para, 't').map((t) => t.textContent ?? '').join('');
  let n = 0;
  for (const id of all(one(deck, 'sldIdLst'), 'sldId')) {
    const part = links.get(relId(id) ?? '')?.to;
    const slide = part ? p.xml(part) : null;
    if (!slide || !part || attr(slide.documentElement, 'show') === '0') continue;
    n++;
    const rels = p.links(part);
    const tree = one(slide, 'spTree');
    const shapes = all(tree, 'sp');
    const kind = (s: Element) => attr(one(s, 'ph'), 'type') ?? '';
    const title = shapes.find((s) => /^(title|ctrTitle)$/.test(kind(s)));
    root.appendChild(doc.createElement('h2')).textContent = `${n}. ${title ? all(title, 'p').map(say).join(' ').replace(/\s+/g, ' ').trim() || `Slide ${n}` : `Slide ${n}`}`;
    const walk = (box: Element) => {
      for (const el of box.children) {
        if (el.localName === 'grpSp') walk(el);
        else if (el.localName === 'sp') {
          if (el === title || /^(sldNum|dt|ftr)$/.test(kind(el))) continue;
          const paras = all(el, 'p').map((x) => ({ text: say(x).trim(), lvl: Number(attr(one(x, 'pPr'), 'lvl') ?? 0), bare: Boolean(one(one(x, 'pPr'), 'buNone')) })).filter((x) => x.text);
          const list = paras.length > 1 && !paras.every((x) => x.bare);
          if (!list) for (const x of paras) root.appendChild(doc.createElement('p')).textContent = x.text;
          else {
            const at: HTMLElement[] = [root.appendChild(doc.createElement('ul'))];
            for (const x of paras) {
              const depth = Math.min(x.lvl, at.length - 1 + (at[at.length - 1]!.lastElementChild ? 1 : 0));
              while (at.length - 1 > depth) at.pop();
              if (at.length - 1 < depth) at.push(at[at.length - 1]!.lastElementChild!.appendChild(doc.createElement('ul')));
              at[at.length - 1]!.appendChild(doc.createElement('li')).append(x.text);
            }
          }
        } else if (el.localName === 'graphicFrame' && one(el, 'tbl')) {
          const table = root.appendChild(doc.createElement('table'));
          all(el, 'tr').forEach((r, y) => {
            const tr = table.insertRow();
            for (const c of all(r, 'tc')) {
              if (/^(1|true)$/.test(attr(c, 'hMerge') ?? attr(c, 'vMerge') ?? '')) continue;
              const td = tr.appendChild(doc.createElement(y ? 'td' : 'th'));
              td.colSpan = Number(attr(c, 'gridSpan') ?? 1);
              td.rowSpan = Number(attr(c, 'rowSpan') ?? 1);
              td.textContent = all(c, 'p').map(say).join(' ').trim();
            }
          });
        } else if (el.localName === 'pic') {
          const embed = [...(one(el, 'blip')?.attributes ?? [])].find((a) => a.localName === 'embed')?.value;
          const path = embed ? rels.get(embed)?.to : undefined;
          const data = path ? p.files[path] : undefined;
          const type = /\.png$/i.test(path ?? '') ? 'png' : /\.jpe?g$/i.test(path ?? '') ? 'jpeg' : /\.gif$/i.test(path ?? '') ? 'gif' : '';
          if (!data || !type) continue;
          const img = root.appendChild(doc.createElement('p')).appendChild(doc.createElement('img'));
          img.setAttribute('src', dataUrl(data, `image/${type}`));
          const w = Number(attr(one(one(el, 'xfrm'), 'ext'), 'cx') ?? 0) / 9525;
          if (w) img.setAttribute('width', String(Math.round(Math.min(w, 560))));
        }
      }
    };
    if (tree) walk(tree);
    const notes = [...rels.values()].find((l) => l.type === 'notesSlide');
    const body = notes ? all(p.xml(notes.to), 'sp').find((s) => kind(s) === 'body') : undefined;
    const text = body ? all(body, 'p').map(say).filter((x) => x.trim()) : [];
    if (text.length) {
      const q = root.appendChild(doc.createElement('blockquote'));
      for (const x of text) q.appendChild(doc.createElement('p')).textContent = x;
    }
  }
  if (!n) throw new ConvertError('Tệp PowerPoint này không có slide nào.');
  return root;
}

export function dataUrl(data: Uint8Array, type: string): string {
  let s = '';
  for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(s)}`;
}

/** A PowerPoint file with one full-slide picture to a slide. */
export function writeSlides(pages: { jpg: Uint8Array; text: string }[], w: number, h: number, title: string): Uint8Array {
  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const T = 'application/vnd.openxmlformats-officedocument.presentationml';
  const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const rels = (list: [string, string, string][]) => strToU8(`${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([id, type, to]) => `<Relationship Id="${id}" Type="${R}/${type}" Target="${to}"/>`).join('')}</Relationships>`);
  // The slide is 13.33 inches on its long side, whatever the page was.
  const k = 12192000 / Math.max(w, h);
  const cx = Math.round(w * k);
  const cy = Math.round(h * k);
  const tree = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
  const map = '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';
  const color = (n: string, v: string) => `<a:${n}><a:srgbClr val="${v}"/></a:${n}>`;
  const theme = `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Kaned"><a:themeElements><a:clrScheme name="Kaned">${color('dk1', '000000')}${color('lt1', 'FFFFFF')}${color('dk2', '1B2340')}${color('lt2', 'EAF0FF')}${color('accent1', '2448D8')}${color('accent2', 'EE6A3A')}${color('accent3', '1F8A5B')}${color('accent4', 'F2B13B')}${color('accent5', '9DB6FF')}${color('accent6', '162F96')}${color('hlink', '0563C1')}${color('folHlink', '954F72')}</a:clrScheme><a:fontScheme name="Kaned"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Kaned"><a:fillStyleLst>${'<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${'<a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>'.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${'<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
  const files: Zippable = {
    '[Content_Types].xml': strToU8(
      `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/ppt/presentation.xml" ContentType="${T}.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="${T}.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="${T}.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${pages.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="${T}.slide+xml"/>`).join('')}</Types>`,
    ),
    '_rels/.rels': rels([['rId1', 'officeDocument', 'ppt/presentation.xml']]),
    'ppt/presentation.xml': strToU8(`${XML}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdM"/></p:sldMasterIdLst><p:sldIdLst>${pages.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${cx}" cy="${cy}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`),
    'ppt/_rels/presentation.xml.rels': rels([['rIdM', 'slideMaster', 'slideMasters/slideMaster1.xml'], ['rIdT', 'theme', 'theme/theme1.xml'], ...pages.map((_, i) => [`rId${i + 1}`, 'slide', `slides/slide${i + 1}.xml`] as [string, string, string])]),
    'ppt/theme/theme1.xml': strToU8(theme),
    'ppt/slideMasters/slideMaster1.xml': strToU8(`${XML}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>${tree}</p:spTree></p:cSld>${map}<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`),
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'theme', '../theme/theme1.xml']]),
    'ppt/slideLayouts/slideLayout1.xml': strToU8(`${XML}<p:sldLayout ${NS} type="blank"><p:cSld name="Trống"><p:spTree>${tree}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`),
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels': rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]),
  };
  pages.forEach((pg, i) => {
    files[`ppt/media/image${i + 1}.jpeg`] = [pg.jpg, { level: 0 }];
    // The words are kept as the picture's description, so the slides can still be searched and read out.
    files[`ppt/slides/slide${i + 1}.xml`] = strToU8(
      `${XML}<p:sld ${NS}><p:cSld><p:spTree>${tree}<p:pic><p:nvPicPr><p:cNvPr id="2" name="${esc(title)} ${i + 1}" descr="${esc(pg.text.slice(0, 4000))}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`,
    );
    files[`ppt/slides/_rels/slide${i + 1}.xml.rels`] = rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'image', `../media/image${i + 1}.jpeg`]]);
  });
  return zipSync(files);
}
