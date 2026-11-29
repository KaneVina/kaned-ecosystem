/**
 * IPA for short English phrases, offline from the CMU dictionary (US English),
 * with the Free Dictionary API as a backup for words CMU does not know.
 */
const IPA: Record<string, string> = {
  AA: 'ɑ', AE: 'æ', AH: 'ʌ', AO: 'ɔ', AW: 'aʊ', AY: 'aɪ', B: 'b', CH: 'tʃ', D: 'd', DH: 'ð', EH: 'ɛ', ER: 'ɝ', EY: 'eɪ',
  F: 'f', G: 'ɡ', HH: 'h', IH: 'ɪ', IY: 'i', JH: 'dʒ', K: 'k', L: 'l', M: 'm', N: 'n', NG: 'ŋ', OW: 'oʊ', OY: 'ɔɪ',
  P: 'p', R: 'ɹ', S: 's', SH: 'ʃ', T: 't', TH: 'θ', UH: 'ʊ', UW: 'u', V: 'v', W: 'w', Y: 'j', Z: 'z', ZH: 'ʒ',
};
const VOWEL = /^(AA|AE|AH|AO|AW|AY|EH|ER|EY|IH|IY|OW|OY|UH|UW)/;

let dict: Record<string, string> | null = null;
async function load() {
  dict ??= (await import('cmu-pronouncing-dictionary')).dictionary;
  return dict;
}

/** ARPAbet ("IH0 G Z AE1 M P AH0 L") to IPA ("ɪɡˈzæmpəl"), stress mark before the syllable's onset. */
export function arpabetToIpa(arpa: string) {
  const ph = arpa.trim().split(/\s+/);
  const out: string[] = [];
  let onset = 0; // where the current syllable's consonants start
  for (const p of ph) {
    const m = /^([A-Z]+)([012])?$/.exec(p);
    if (!m) continue;
    const [, base, stress] = m;
    if (VOWEL.test(base)) {
      let sym = IPA[base] ?? '';
      if (base === 'AH' && stress === '0') sym = 'ə';
      if (base === 'ER' && stress === '0') sym = 'ɚ';
      // Give the vowel one consonant of onset (two for common clusters like "pr", "st").
      let start = out.length;
      if (start > onset) start--;
      if (start > onset && /^(s|p|t|k|b|d|ɡ|f|θ)$/.test(out[start - 1]) && /^(ɹ|l|w|j|t|p|k)$/.test(out[start])) start--;
      if (stress === '1' || stress === '2') out.splice(start, 0, stress === '1' ? 'ˈ' : 'ˌ');
      out.push(sym);
      onset = out.length;
    } else out.push(IPA[base] ?? '');
  }
  return out.join('');
}

const cache = new Map<string, string | null>();

async function fromWeb(word: string): Promise<string | null> {
  try {
    const r = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`, { signal: AbortSignal.timeout(3500) });
    if (!r.ok) return null;
    const data = (await r.json()) as Array<{ phonetic?: string; phonetics?: Array<{ text?: string }> }>;
    const t = data[0]?.phonetic ?? data[0]?.phonetics?.find((p) => p.text)?.text;
    return t ? t.replace(/^\/|\/$/g, '') : null;
  } catch {
    return null;
  }
}

async function wordIpa(word: string) {
  const w = word.toLowerCase();
  if (cache.has(w)) return cache.get(w)!;
  const d = await load();
  const arpa = d[w];
  const ipa = arpa ? arpabetToIpa(arpa) : await fromWeb(w);
  if (cache.size > 5000) cache.clear();
  cache.set(w, ipa);
  return ipa;
}

/** IPA for each word; null when any word is unknown. */
export async function phonetic(text: string) {
  const words = text.trim().split(/\s+/);
  const parts = await Promise.all(words.map(wordIpa));
  if (parts.some((p) => !p)) return { text, ipa: null as string | null };
  return { text, ipa: `/${parts.join(' ')}/` };
}
