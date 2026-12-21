#!/usr/bin/env python3
"""Pack extension/ into the zip the "Chuyển đổi ảnh" page offers, and write its version and size for that page.

The OCR models and the WebAssembly runtime are not in extension/: they are carried over from the previous zip.
A first pack takes them from a folder: python3 scripts/pack-extension.py --assets <folder with models/ and ort/>
"""
import json, pathlib, subprocess, sys, tempfile, zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'extension'
OUT = ROOT / 'apps/web/public/downloads'
INFO = ROOT / 'apps/web/src/features/tools/deckExtension.json'
# Files sit at the top of the zip: "Extract all" then makes one folder, and that folder is the one Chrome asks for.
# The name has no version, so a newer zip unpacks over the same folder.
NAME = 'kaned-anh-de.zip'
HEAVY = ('models/', 'ort/')
STAMP = (2026, 1, 1, 0, 0, 0)  # fixed, so packing twice gives the same file

version = json.loads((SRC / 'manifest.json').read_text('utf-8'))['version']
OUT.mkdir(parents=True, exist_ok=True)
previous = sorted(OUT.glob('kaned-anh-de*.zip'))

files: dict[str, bytes] = {}
if '--assets' in sys.argv:
    base = pathlib.Path(sys.argv[sys.argv.index('--assets') + 1])
    for f in sorted(base.rglob('*')):
        name = f.relative_to(base).as_posix()
        if f.is_file() and name.startswith(HEAVY):
            files[name] = f.read_bytes()
elif previous:
    with zipfile.ZipFile(previous[-1]) as z:
        for n in z.namelist():
            name = n
            if name.startswith(HEAVY) and not n.endswith('/'):
                files[name] = z.read(n)
if not any(n.startswith('models/') for n in files) or not any(n.startswith('ort/') for n in files):
    sys.exit('No previous zip to take the OCR models from. Run again with --assets <folder>.')

for f in sorted(SRC.rglob('*')):
    if f.is_file() and f.name != 'README.md':
        files[f.relative_to(SRC).as_posix()] = f.read_bytes()

# Kaned's own deck parser, so the extension checks a file exactly as the import does.
with tempfile.TemporaryDirectory() as tmp:
    out = pathlib.Path(tmp) / 'kaned-check.js'
    entry = "export { parseDeck } from './packages/shared/src/deck.ts';"
    subprocess.run(
        ['npx', 'esbuild', '--bundle', '--format=esm', '--minify', '--target=chrome116', '--log-level=warning', f'--outfile={out}'],
        input=entry.encode(), cwd=ROOT, check=True, shell=sys.platform == 'win32',
    )
    files['kaned-check.js'] = out.read_bytes()

target = OUT / NAME
for old in previous:
    old.unlink()
with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for name in sorted(files):
        info = zipfile.ZipInfo(name, STAMP)
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = 0o644 << 16
        z.writestr(info, files[name], compresslevel=9)

INFO.write_text(json.dumps({'version': version, 'file': f'/downloads/{target.name}?v={version}', 'size': target.stat().st_size}, indent=2) + '\n', 'utf-8')
print(f'{target.relative_to(ROOT)}: {target.stat().st_size / 1e6:.1f} MB, {len(files)} files')
