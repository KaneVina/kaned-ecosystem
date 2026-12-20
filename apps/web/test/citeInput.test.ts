import test from 'node:test';
import assert from 'node:assert/strict';
import { enterAction, inputKindLabel, shortcutHint } from '../src/features/tools/citeInput.ts';

const enter = (mods: Partial<{ shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; isComposing: boolean; keyCode: number }> = {}) => ({ key: 'Enter', ...mods });

test('one line: Enter adds, Shift+Enter breaks the line, Ctrl/⌘+Enter adds', () => {
  assert.equal(enterAction(enter(), '10.1000/xyz'), 'submit');
  assert.equal(enterAction(enter({ shiftKey: true }), '10.1000/xyz'), 'default');
  assert.equal(enterAction(enter({ ctrlKey: true }), '10.1000/xyz'), 'submit');
  assert.equal(enterAction(enter({ metaKey: true }), '10.1000/xyz'), 'submit');
});

test('several lines: Enter breaks the line, Ctrl/⌘+Enter adds', () => {
  const bib = '@article{a,\n  title={T}';
  assert.equal(enterAction(enter(), bib), 'default');
  assert.equal(enterAction(enter({ shiftKey: true }), bib), 'default');
  assert.equal(enterAction(enter({ ctrlKey: true }), bib), 'submit');
  assert.equal(enterAction(enter({ metaKey: true }), bib), 'submit');
});

test('never while an IME is composing (Telex), by flag or keyCode 229', () => {
  assert.equal(enterAction(enter({ isComposing: true }), 'tieu de'), 'default');
  assert.equal(enterAction(enter({ keyCode: 229 }), 'tieu de'), 'default');
  assert.equal(enterAction(enter({ isComposing: true, ctrlKey: true }), 'a\nb'), 'default');
});

test('other keys are left alone', () => {
  assert.equal(enterAction({ key: 'a' }, 'x'), 'default');
  assert.equal(enterAction({ key: 'Tab', ctrlKey: true }, 'x'), 'default');
});

test('shortcut hint follows the line count', () => {
  assert.equal(shortcutHint('10.1/x'), 'Enter để thêm · Shift+Enter xuống dòng');
  assert.equal(shortcutHint('a\nb'), 'Ctrl/⌘+Enter để thêm');
});

test('chip text: DOI, BibTeX, URL, plain text; nothing while empty', () => {
  assert.equal(inputKindLabel(''), null);
  assert.equal(inputKindLabel('   '), null);
  assert.equal(inputKindLabel('10.1038/nphys1170'), 'DOI');
  assert.equal(inputKindLabel('https://doi.org/10.1038/nphys1170'), 'DOI');
  assert.equal(inputKindLabel('@article{key, title={X}}'), 'BibTeX');
  assert.equal(inputKindLabel('https://example.com/bai-viet'), 'Đường dẫn trang web');
  assert.equal(inputKindLabel('Giáo trình Kinh tế chính trị'), 'Văn bản: sẽ dùng làm tiêu đề');
});
