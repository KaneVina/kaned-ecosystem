# Third-party notices

Kaned includes code adapted from the following projects.

## gitmanual

- Source: https://github.com/zainudinnoori/gitmanual
- Used in: `apps/api/src/modules/kagit/engine/` (KaGit setup guides) and `parseKagitUrl` in `packages/shared/src/kagit.ts`.
- Changes: Kaned reads public repositories only with the server's `GITHUB_TOKEN`; the database, view counting, search-engine notifications, AI summaries, flowcharts and private-repository access were removed; output is reshaped into KaGit's guide.

```text
MIT License

Copyright (c) 2026 gitmanual contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Browser tools (Đổi định dạng tệp, Công cụ PDF, Chuyển đổi ảnh, Trích dẫn, Bảng trắng)

These run entirely in the browser and are loaded only on their own pages. Full license texts ship inside each package in `node_modules`.

| Package | Used for | License |
| --- | --- | --- |
| pdf-lib (Andrew Dillon) | Building, merging and splitting PDFs | MIT |
| pdfjs-dist (Mozilla) | Page thumbnails, and reading PDFs saved for offline use | Apache-2.0 |
| tesseract.js, tesseract.js-core (Jerome Wu, Guillermo Webster, Kevin Kwok) | Text recognition, served from `/vendor/ocr` | Apache-2.0 |
| @tesseract.js-data/vie, @tesseract.js-data/eng (tessdata_best_int, Google / Tesseract OCR) | Vietnamese and English language data | MIT (package); tessdata models Apache-2.0 |
| @citation-js/core, plugin-doi, plugin-bibtex, plugin-csl (Lars Willighagen) | Reading DOI / BibTeX, formatting references (APA via citeproc-js, CPAL-1.0 / AGPL-3.0 dual-licensed, used under CPAL) | MIT |
| IEEE style, `apps/web/src/features/tools/ieee.csl` (Citation Style Language project, Michael Berkowitz and contributors) | IEEE reference format | CC BY-SA 3.0 (http://creativecommons.org/licenses/by-sa/3.0/) |
| @excalidraw/excalidraw (Excalidraw) | Whiteboard; fonts served from `/vendor/excalidraw` (each font under its own OFL / MIT license in the package) | MIT |
| PP-OCRv6 small (PaddlePaddle, ONNX files from RapidOCR) | Reading exam images in the Chrome/Edge extension `extension/`; the recognition model is cut down to Latin characters and has an added Vietnamese output trained for Kaned | Apache-2.0 |
| onnxruntime-web (Microsoft) | Running those models in the extension, and the speech models of Lời thoại (Đổi định dạng tệp) | MIT |
| viet-asr (Dang Van Sam and contributors; icefall / k2-fsa architecture) | Vietnamese speech recognition: int8 model fetched from huggingface.co/dangvansam/viet-asr; the feature extraction and beam search in `apps/web/src/features/transcript/engine/` follow its source | Apache-2.0 |
| Whisper base (OpenAI, ONNX export by onnx-community) | English speech recognition: int8 model fetched from huggingface.co/onnx-community/whisper-base | Apache-2.0 (export); MIT (original) |
| mediabunny (Vanilagy) | Reading, cutting and converting video and sound files | MPL-2.0 |
| @mediabunny/mp3-encoder (Vanilagy), with a WASM build of the LAME MP3 Encoder (https://lame.sourceforge.io/) | Writing MP3 | MPL-2.0 (package); LAME: LGPL |
| heic-to (Hopper Gee), with libheif | Opening HEIC photos; loaded as a file of its own | LGPL-3.0 |
| utif2 (Photopea) | Opening TIFF pictures | MIT |
| gifenc (Matt DesLauriers) | Writing GIF and small PNG | MIT |
| docx-preview (Volodymyr Baydalka) | Laying out Word files | Apache-2.0 |
| mammoth (Michael Williamson) | Reading the text of Word files | BSD-2-Clause |
| turndown (Dom Christie) | Writing Markdown | MIT |
| fflate (Arjun Barrett) | Reading and writing .zip, .docx, .xlsx, .pptx | MIT |
| @pdf-lib/fontkit (Devon Govett, Andrew Dillon) | Putting fonts into PDFs | MIT |
| Tinos, Arimo, Cousine, Carlito (their Project Authors; packages by Expo) | Fonts in the PDFs that are made | OFL-1.1 (fonts); MIT (packages) |
| Be Vietnam Pro (The Be Vietnam Pro Project Authors) | The extension's font | OFL-1.1 |
| hash-wasm (Dani Biró) | Argon2id for the passphrase of the offline vault | MIT |
| DOMPurify (Cure53) | Sanitizing HTML from GitHub and citation data | MPL-2.0 or Apache-2.0 |

## API

| Package | Used for | License |
| --- | --- | --- |
| web-push (Marco Castelluccio and contributors) | Encrypting and signing the daily schedule notifications | MPL-2.0 |
