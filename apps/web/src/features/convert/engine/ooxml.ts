import { strFromU8, unzipSync, type Unzipped } from 'fflate';
import { ConvertError } from './types';

/** The parts of an Office file, read by name. */
export class Package {
  private constructor(readonly files: Unzipped) {}
  static async open(file: File, what: string): Promise<Package> {
    const raw = new Uint8Array(await file.arrayBuffer());
    // An Office file with a password is stored in another container (D0CF11E0…), so it is not a zip.
    if (raw[0] === 0xd0 && raw[1] === 0xcf) throw new ConvertError('Tệp này có mật khẩu hoặc là bản Office đời cũ. Mở bằng Office, gỡ mật khẩu rồi lưu lại.');
    try {
      return new Package(unzipSync(raw));
    } catch {
      throw new ConvertError(`Tệp bị hỏng hoặc không phải ${what}.`);
    }
  }
  xml(name: string): Document | null {
    const f = this.files[name.replace(/^\//, '')];
    return f ? new DOMParser().parseFromString(strFromU8(f), 'application/xml') : null;
  }
  /** What a part points to: relationship id → path from the top of the package. */
  links(part: string): Map<string, { to: string; type: string; outside: boolean }> {
    const dir = part.slice(0, part.lastIndexOf('/') + 1);
    const rels = this.xml(`${dir}_rels/${part.slice(dir.length)}.rels`);
    const out = new Map<string, { to: string; type: string; outside: boolean }>();
    for (const r of rels?.getElementsByTagName('Relationship') ?? []) {
      const target = r.getAttribute('Target') ?? '';
      const outside = r.getAttribute('TargetMode') === 'External';
      out.set(r.getAttribute('Id') ?? '', { to: outside ? target : resolve(dir, target), type: (r.getAttribute('Type') ?? '').split('/').pop() ?? '', outside });
    }
    return out;
  }
}
function resolve(dir: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const at = dir.split('/').filter(Boolean);
  for (const p of target.split('/')) {
    if (p === '..') at.pop();
    else if (p !== '.') at.push(p);
  }
  return at.join('/');
}

/** Elements by local name, whatever prefix the file uses. */
export const all = (el: Document | Element | null | undefined, name: string) => (el ? [...el.getElementsByTagNameNS('*', name)] : []);
export const one = (el: Document | Element | null | undefined, name: string) => (el ? (el.getElementsByTagNameNS('*', name)[0] ?? null) : null);
/** An attribute with or without a prefix. */
export const attr = (el: Element | null | undefined, name: string) => {
  if (!el) return null;
  for (const a of el.attributes) if (a.localName === name) return a.value;
  return null;
};
/** The r:id of an element, never its plain id. */
export const relId = (el: Element | null | undefined) => {
  if (!el) return null;
  for (const a of el.attributes) if (a.localName === 'id' && a.prefix) return a.value;
  return null;
};
