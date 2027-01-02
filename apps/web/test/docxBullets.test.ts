import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareDocx } from '../src/components/library/docxFields';

const prepared = (p: object) => (prepareDocx(p as never), p) as never;

test("bullets in Word's symbol fonts become signs every machine has", () => {
  const { numberingPart: n } = prepared({
    numberingPart: {
      domNumberings: [
        { levelText: '\uF0B7', rStyle: { 'font-family': 'Symbol', color: 'red' } },
        { levelText: '\u00B7', rStyle: { 'font-family': '"Symbol"' } },
        { levelText: '\uF0FC', rStyle: { 'font-family': 'Wingdings' } },
        { levelText: 'o', rStyle: { 'font-family': '"Courier New"' } },
        { levelText: '%1.', rStyle: { 'font-family': 'Symbol' } },
      ],
    },
  }) as { numberingPart: { domNumberings: { levelText: string; rStyle: object }[] } };
  assert.deepEqual(n.domNumberings, [
    { levelText: '•', rStyle: { color: 'red' } },
    { levelText: '•', rStyle: {} },
    { levelText: '✓', rStyle: {} },
    { levelText: 'o', rStyle: { 'font-family': '"Courier New"' } },
    { levelText: '%1.', rStyle: { 'font-family': 'Symbol' } },
  ]);
});

test('a sign put in the text too, also in a header; one without a counterpart is left alone', () => {
  const sym = (char: string, font = '"Wingdings"') => ({ type: 'symbol', char, font });
  const doc = prepared({ documentPart: { body: { children: [{ type: 'paragraph', children: [{ type: 'run', children: [sym('F0FC'), sym('F04A'), sym('F0FC', '"Arial"')] }] }] } }, parts: [{ rootElement: { type: 'header', children: [sym('F0E0')] } }] }) as {
    documentPart: { body: { children: { children: { children: object[] }[] }[] } };
    parts: { rootElement: { children: object[] } }[];
  };
  assert.deepEqual(doc.documentPart.body.children[0]!.children[0]!.children, [{ type: 'symbol', char: '2713', font: '' }, sym('F04A'), sym('F0FC', '"Arial"')]);
  assert.deepEqual(doc.parts[0]!.rootElement.children, [{ type: 'symbol', char: '2192', font: '' }]);
});
