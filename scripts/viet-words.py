#!/usr/bin/env python3
"""Write extension models/viet.txt: Vietnamese syllables built from spelling rules, and word pairs from Kaned's own texts and viet-phrases.txt.

Usage: python3 scripts/viet-words.py <output file>. viet.js in the extension uses it to check unsure letters.
"""
import collections, pathlib, re, subprocess, sys, unicodedata

ROOT = pathlib.Path(__file__).resolve().parent.parent
ONSETS = 'b c ch d đ g gh gi h k kh l m n ng ngh nh p ph q r s t th tr v x'.split() + ['']
OPEN = ('a ai ao au ay ây âu e eo ê êu i ia iu iêu o oi oa oai oao oay oe oeo oi ô ôi ơ ơi u ua ui uê uy uya uây uôi uơ ư ưa ưi ưu ươi ươu y yêu '
        'am an ang anh ăm ăn ăng âm ân âng em en eng êm ên ênh im in inh iêm iên iêng om on ong oan oang oanh oăn oăng oen ôm ôn ông ơm ơn '
        'um un ung uân uâng uôm uôn uông uyn uynh uyên ưng ưn ươm ươn ương yêm yên yêng oong oam').split()
STOP = ('ac at ap ach ăc ăt ăp âc ât âp ec et ep êt êp êch ich it ip iêc iêt iêp oc ot op oat oac oach oăt oăc oet ôc ôt ôp ơt ơp uc ut up '
        'uôc uôt uât uyt uyêt uych ưc ưt ươc ươt ươp yêt yêp').split()
TONES = {'': '', '\u0300': 'f', '\u0301': 's', '\u0309': 'r', '\u0303': 'x', '\u0323': 'j'}


def mark(rime: str, tone: str, onset: str) -> set[str]:
    """Put the tone on the right vowel. Both "hoà" and "hòa" are in use, so both are listed."""
    if not tone:
        return {rime}
    vowels = [i for i, c in enumerate(rime) if c in 'aăâeêioôơuưy']
    marked = [i for i in vowels if rime[i] in 'ăâêôơư']
    closed = vowels[-1] < len(rime) - 1
    if marked:
        spots = {marked[-1]}
    elif closed or len(vowels) == 3:
        spots = {vowels[-1] if closed else vowels[1]}
    elif len(vowels) == 1:
        spots = {vowels[0]}
    elif rime in ('oa', 'oe', 'uy'):
        spots = set(vowels) if onset != 'q' else {vowels[1]}
    else:
        spots = {vowels[0]}
    return {unicodedata.normalize('NFC', rime[: i + 1] + tone + rime[i + 1 :]) for i in spots}


def syllables() -> set[str]:
    out = set()
    for o in ONSETS:
        for rimes, tones in ((OPEN, TONES), (STOP, ['\u0301', '\u0323'])):
            for r in rimes:
                front = r[0] in 'eêiy'
                if o in ('k', 'gh', 'ngh') and not front or o in ('c', 'g', 'ng') and front:
                    continue
                if o == 'q':
                    if r[0] not in 'uo' or len(r) < 2 or r in ('ua', 'uôi', 'ui', 'ung', 'uôn', 'uông', 'um', 'un', 'uôm', 'ong', 'om', 'on', 'oi', 'uc', 'ut', 'up', 'oc', 'ot', 'op') and r not in ('uôi', 'uôc'):
                        if r not in ('uôc',):
                            continue
                for t in tones:
                    out |= {o + m for m in mark(r, t, o)}
    for r in ('a ai ao au ay an ang anh am ăn ăng ăm ân âng ên y e eo en ê it ăt ăc at ac ach ât êt ich ơ ơn yên').split():  # quá, quyền, quên…
        for t in (TONES if r[-1] not in 'tch' or r.endswith('nh') else ['\u0301', '\u0323']):
            out |= {'qu' + m for m in mark(r, t, 'qu')}
    for t in TONES:
        out |= {'g' + m for m in mark('i', t, 'g')} | {'g' + m for m in mark('in', t, 'g')}
    return out


syl = syllables()
pairs = collections.defaultdict(set)
files = subprocess.run(['git', 'ls-files', '*.md', '*.ts', '*.tsx'], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split('\n')
for f in filter(None, files):
    text = unicodedata.normalize('NFC', (ROOT / f).read_text('utf-8', 'ignore')).lower()
    for part in re.split(r'[^\w ]|\d', text):
        words = part.split()
        viet = sum(1 for w in words if re.search('[ăâđêôơưàáảãạèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ\u1ea0-\u1ef9]', w))
        if viet * 3 < len(words):
            continue
        for a, b in zip(words, words[1:]):
            if a in syl and b in syl:
                pairs[a].add(b)
for phrase in re.split(r'[,\n]', unicodedata.normalize('NFC', (ROOT / 'scripts/viet-phrases.txt').read_text('utf-8')).lower()):
    words = phrase.split()
    for a, b in zip(words, words[1:]):
        if a in syl and b in syl:
            pairs[a].add(b)
out = ' '.join(sorted(syl)) + '\n' + '\n'.join(' '.join([a, *sorted(b)]) for a, b in sorted(pairs.items())) + '\n'
pathlib.Path(sys.argv[1]).write_text(out, 'utf-8')
print(f'{len(syl)} syllables, {sum(map(len, pairs.values()))} pairs, {len(out.encode()) / 1000:.0f} KB')
