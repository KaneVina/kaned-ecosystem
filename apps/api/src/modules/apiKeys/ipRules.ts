import { isIP } from 'node:net';

/** Whether an address matches one of a key's rules: an exact IP, or a CIDR range (IPv4 or IPv6). */
export function ipAllowed(ip: string | null, rules: string[]): boolean {
  if (!rules.length) return true;
  if (!ip) return false;
  const addr = ip.replace(/^::ffff:/, '');
  return rules.some((rule) => matches(addr, rule));
}

function matches(ip: string, rule: string) {
  const [base, bits] = rule.split('/');
  if (!base) return false;
  const kind = isIP(ip);
  if (kind !== isIP(base)) return false;
  if (bits === undefined) return toBig(ip, kind) === toBig(base, kind);
  const width = kind === 4 ? 32 : 128;
  const n = Number(bits);
  if (!Number.isInteger(n) || n < 0 || n > width) return false;
  const shift = BigInt(width - n);
  return toBig(ip, kind) >> shift === toBig(base, kind) >> shift;
}

function toBig(ip: string, kind: number): bigint {
  if (kind === 4) return ip.split('.').reduce((acc, part) => (acc << 8n) + BigInt(Number(part)), 0n);
  // IPv6: expand "::" into the missing groups.
  const [head, tail] = ip.toLowerCase().split('::');
  const a = head ? head.split(':') : [];
  const b = tail !== undefined && tail !== '' ? tail.split(':') : [];
  const groups = tail === undefined ? a : [...a, ...Array(8 - a.length - b.length).fill('0'), ...b];
  return groups.reduce((acc, g) => (acc << 16n) + BigInt(parseInt(g || '0', 16)), 0n);
}
