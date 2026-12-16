import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseStudentSheet, studentTemplateText, studentInputSchema } from '../src/students.js';

const schools = [
  { id: '11111111-1111-4111-8111-111111111111', code: 'FPTU', nameVi: 'Trường Đại học FPT' },
  { id: '22222222-2222-4222-8222-222222222222', code: 'HCMUT', nameVi: 'Trường Đại học Bách khoa' },
];

test('a Markdown table from an AI is read, with header, rule line and code fence', () => {
  const text = ['```', '| MSSV | Họ và tên | Email | Số điện thoại | Ngày sinh | Giới tính | Trường | Tình trạng | Kỳ | Thông tin thêm |', '|---|---|---|---|---|---|---|---|---|---|', '| ce 181515 | Nguyễn Văn An | annv@fpt.edu.vn | 0912345678 | 12/03/2004 | Nam | FPTU | Đang học | Kỳ 5 | Lớp SE1801 |', '```'].join('\n');
  const r = parseStudentSheet(text, schools);
  assert.equal(r.rows.length, 1);
  const s = r.rows[0]!.input;
  assert.equal(s.studentCode, 'CE181515');
  assert.equal(s.birthDate, '2004-03-12');
  assert.equal(s.gender, 'MALE');
  assert.equal(s.universityId, schools[0]!.id);
  assert.equal(s.studyStatus, 'STUDYING');
  assert.equal(s.term, 5);
  assert.equal(s.note, 'Lớp SE1801');
});

test('tab rows from Excel without a header use the template order; repeated codes are left out and reported', () => {
  const text = ['CE1\tA Một\ta@x.vn', 'CE2\tB Hai', 'ce1\tA Lặp lại', '\tKhông Mã'].join('\n');
  const r = parseStudentSheet(text, schools);
  assert.deepEqual(r.rows.map((x) => x.input.studentCode), ['CE1', 'CE2', null]);
  assert.equal(r.duplicates.length, 1);
  assert.equal(r.duplicates[0]!.studentCode, 'CE1');
  assert.equal(r.duplicates[0]!.firstLine, 1);
  assert.equal(r.duplicates[0]!.line, 3);
});

test('a bad optional field is left empty with a warning; a row without a name is an error', () => {
  const text = ['MSSV,Họ tên,Email,Ngày sinh,Giới tính,Trường', 'X1,Lê Minh,khong-phai-email,31/02/2004,Bê đê,ZZZ', 'X2,,x@y.vn,,,'].join('\n');
  const r = parseStudentSheet(text, schools);
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0]!.input.email, null);
  assert.equal(r.rows[0]!.input.universityId, null);
  assert.ok(r.rows[0]!.warnings.length >= 3);
  assert.equal(r.errors.length, 1);
});

test('the template given to the AI parses back into its two example students', () => {
  const t = studentTemplateText(schools);
  const table = t.split('\n').filter((l) => l.startsWith('|')).join('\n');
  const r = parseStudentSheet(table, schools);
  assert.equal(r.rows.length, 2);
  assert.ok(r.rows.every((x) => studentInputSchema.safeParse(x.input).success));
});
