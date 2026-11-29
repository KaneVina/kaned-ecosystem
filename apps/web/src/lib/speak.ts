/** Reading text aloud with the browser's own voices: free, no key, quality depends on the device. */

const synth = () => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null);

let voices: SpeechSynthesisVoice[] = [];
let ready: Promise<SpeechSynthesisVoice[]> | null = null;

/** The first getVoices() call is often empty; wait for voiceschanged (at most ~1.5s). */
export function loadVoices() {
  const s = synth();
  if (!s) return Promise.resolve([]);
  voices = s.getVoices();
  if (voices.length) return Promise.resolve(voices);
  ready ??= new Promise((done) => {
    const finish = () => {
      voices = s.getVoices();
      s.removeEventListener('voiceschanged', finish);
      done(voices);
    };
    s.addEventListener('voiceschanged', finish);
    window.setTimeout(finish, 1500);
  });
  return ready;
}

export const LANG_TAG: Record<string, string> = { en: 'en-US', vi: 'vi-VN' };

export function voiceFor(lang: string) {
  const tag = (LANG_TAG[lang] ?? lang).toLowerCase();
  const base = tag.split('-')[0];
  const of = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().replace('_', '-');
  return voices.find((v) => of(v) === tag) ?? voices.find((v) => of(v).startsWith(base)) ?? null;
}

export const canSpeak = (lang: string) => Boolean(synth()) && Boolean(voiceFor(lang));

export function stopSpeaking() {
  synth()?.cancel();
}

/** Speaks text sentence by sentence (long utterances get cut off in Chrome). Resolves when done or stopped. */
export async function speak(text: string, lang: string, onEnd?: () => void) {
  const s = synth();
  if (!s) return false;
  await loadVoices();
  const voice = voiceFor(lang);
  if (!voice) return false;
  s.cancel();
  const parts = text.match(/[^.!?。…\n]+[.!?。…]*|\n+/g)?.map((p) => p.trim()).filter(Boolean) ?? [text];
  parts.forEach((p, i) => {
    const u = new SpeechSynthesisUtterance(p);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = 0.95;
    if (i === parts.length - 1) {
      u.onend = () => onEnd?.();
      u.onerror = () => onEnd?.();
    }
    s.speak(u);
  });
  return true;
}
