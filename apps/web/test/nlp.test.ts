import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/features/assistant/nlp.ts';

test('Mẫu biểu: template words, never "mẫu" alone, and before the report rule', () => {
  for (const q of ['mẫu biểu PRN212', 'biểu mẫu đăng ký', 'mẫu báo cáo đồ án', 'mẫu đơn xin', 'template SWP391', 'form đăng ký môn']) {
    assert.ok(parse(q).types.includes('TEMPLATE'), q);
  }
  assert.ok(!parse('mẫu báo cáo').types.includes('REPORT'));
  assert.ok(parse('báo cáo đồ án').types.includes('REPORT'));
  assert.ok(!parse('màu slide').types.includes('TEMPLATE'));
  assert.ok(!parse('mẫu').types.includes('TEMPLATE'));
});
