import test from 'node:test';
import assert from 'node:assert/strict';
import { isFinalPart, parseAssessmentText, partMeaning } from '../src/features/subjects/assessmentText';

const read = (t: string) => parseAssessmentText(t)?.map((p) => `${p.name} ${p.weight}`) ?? null;

test('every way an admin writes the parts of a score is read', () => {
  assert.deepEqual(read('TE = 50% PE = 50%'), ['TE 50', 'PE 50']);
  assert.deepEqual(read('TE=50%, PE=50%'), ['TE 50', 'PE 50']);
  assert.deepEqual(read('TE 50% PE 50%'), ['TE 50', 'PE 50']);
  assert.deepEqual(read('50% TE + 50% PE'), ['TE 50', 'PE 50']);
  assert.deepEqual(read('Workshop 10% · Progress test 20% · Final exam 70%'), ['Workshop 10', 'Progress test 20', 'Final exam 70']);
  assert.deepEqual(read('Bài tập (Assignment): 20% Thi thực hành (Practical Exam): 80%'), ['Bài tập (Assignment) 20', 'Thi thực hành (Practical Exam) 80']);
  assert.deepEqual(read('Quiz: 12,5%\nFE: 87,5%'), ['Quiz 12.5', 'FE 87.5']);
});

test('prose is left as prose', () => {
  assert.equal(read('Đánh giá theo từng iteration và buổi bảo vệ cuối kỳ'), null);
  assert.equal(read('Vắng quá 20% thì trượt, cần đạt 50% số bài'), null);
});

test('abbreviations are explained', () => {
  assert.equal(partMeaning('TE'), 'Thi lý thuyết');
  assert.equal(partMeaning('Workshop'), null);
  assert.ok(isFinalPart('PE') && isFinalPart('Final exam') && !isFinalPart('Assignment'));
});
