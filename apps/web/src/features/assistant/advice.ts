import {
  PREREQ_TYPE_LABELS,
  assessmentGroups,
  describeCompletion,
  describeCriterion,
  foldText,
  isAssessmentPart,
  type AssistantSubjectHit,
  type SubjectDetailDto,
} from '@kaned/shared';

/*
 * Advice about one subject, written only from what Kaned stores about it:
 * credits, difficulty, prerequisites, how it is graded, what it takes to
 * pass, Coursera, block 3 classes and what it unlocks. Anything missing is
 * said to be missing, never guessed.
 */

const DIFF = ['', 'Dễ', 'Vừa', 'Khá khó', 'Khó', 'Rất khó'];
const fmt = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

/** Words that ask for advice rather than name the subject. */
const ASK = /\b(tu van|cho minh hoi|hoi ve|gioi thieu|thong tin|co kho khong|kho khong|kho ko|co de khong|de khong|nen hoc|co nen|hoc the nao|hoc sao|review|danh gia|the nao|ra sao|la gi|mon hoc|mon|hoc phan|ve)\b/g;

/** The words left once the advice words are taken out ("tư vấn mma" → "mma"). */
export const adviceSubjectWords = (q: string) => foldText(q).replace(ASK, ' ').replace(/\s+/g, ' ').trim();

export const wantsAdvice = (fold: string) => /\b(tu van|co kho|kho khong|kho ko|co de|de khong|nen hoc|co nen|hoc the nao|hoc sao|review|danh gia|qua mon|dieu kien|tinh diem|cach tinh|the nao|ra sao|thong tin|gioi thieu)\b/.test(fold);

/** The subject the words name, when one hit matches the name closely enough. */
export function subjectByName(q: string | undefined, hits: AssistantSubjectHit[]): AssistantSubjectHit | undefined {
  if (!q) return undefined;
  const words = foldText(q).replace(ASK, ' ').split(/[^a-z0-9]+/).filter((w) => w.length > 1);
  if (!words.length) return undefined;
  const phrase = words.join(' ');
  let best: { h: AssistantSubjectHit; score: number } | undefined;
  for (const h of hits) {
    for (const n of [h.nameVi, h.name]) {
      if (!n) continue;
      const name = foldText(n).split(/[^a-z0-9]+/).filter(Boolean);
      const nameStr = name.join(' ');
      const covered = words.filter((w) => name.includes(w)).length / words.length;
      const ofName = words.filter((w) => name.includes(w)).length / name.length;
      const score = nameStr === phrase ? 3 : nameStr.includes(phrase) || phrase.includes(nameStr) ? 2 + ofName : covered === 1 ? 1 + ofName : 0;
      if (score >= 1.5 && (!best || score > best.score)) best = { h, score };
    }
  }
  return best?.h;
}

export function adviceMarkdown(d: SubjectDetailDto, extra: { decks: number; majorId?: string | null }): { md: string; tips: string[] } {
  const lines: string[] = [];
  const title = `**${d.code} – ${d.nameVi || d.name}**${d.nameVi && d.name && d.nameVi !== d.name ? ` (${d.name})` : ''}`;
  const mine = d.majors.find((m) => m.major.id === extra.majorId) ?? (d.majors.length === 1 ? d.majors[0] : undefined);
  const facts = [`${d.credits} tín chỉ`, mine?.termNo ? `kỳ ${mine.termNo}${extra.majorId && mine.major.id === extra.majorId ? ' trong ngành của bạn' : ` (${mine.major.name})`}` : null, d.difficulty ? `độ khó **${DIFF[d.difficulty]}** (${d.difficulty}/5)` : null].filter(Boolean);
  lines.push(`${title}: ${facts.join(' · ')}.`);
  if (d.description) {
    const first = d.description.split(/(?<=[.!?])\s+/)[0]!;
    lines.push(`\n${first.length > 220 ? `${first.slice(0, 217)}…` : first}\n`);
  }

  // Before taking it
  const pre = d.prerequisites.map((p) => `${p.subject.code}${p.minScore != null ? ` ≥ ${fmt(p.minScore)}` : ''}${p.type !== 'PREREQUISITE' ? ` (${PREREQ_TYPE_LABELS[p.type].vi.toLowerCase()})` : ''}`);
  lines.push(`- **Điều kiện học:** ${pre.length ? pre.join(', ') : 'không có môn tiên quyết'}.`);

  // Grading
  const scheme = d.assessmentScheme ?? [];
  if (scheme.length) {
    const groups = assessmentGroups(scheme);
    const top = scheme.filter((i) => !isAssessmentPart(i, groups));
    const parts = top.map((i) => {
      const kids = groups.get(i.id);
      const rule = describeCompletion(i);
      const inner = kids ? ` = ${kids.map((k) => `${k.name}${k.weight ? ` ${fmt(k.weight)}%` : ''}${describeCompletion(k) ? ` ${describeCompletion(k)}` : ''}`).join(' + ')}` : '';
      return `${i.name} ${fmt(i.weight)}%${inner}${rule ? ` (${kids ? 'TB ' : ''}${rule})` : ''}`;
    });
    lines.push(`- **Cách tính điểm:** ${parts.join('; ')}.`);
    const retake = scheme.filter((i) => i.retake).map((i) => i.name);
    if (retake.length) lines.push(`- **Thi lại:** được thi lần 2 ở ${retake.join(', ')}.`);
    const extras = scheme.filter((i) => i.extras?.length).map((i) => `${i.name} kèm ${i.extras!.join(', ')}`);
    if (extras.length) lines.push(`- **Kèm bài thi:** ${extras.join('; ')}.`);
  } else if (d.assessment) {
    lines.push(`- **Cách đánh giá:** ${d.assessment.replace(/\s+/g, ' ').slice(0, 240)}`);
  } else {
    lines.push('- **Cách tính điểm:** Kaned chưa có cơ cấu điểm của môn này.');
  }

  // To pass
  if (d.passCriteria?.length) lines.push(`- **Điều kiện qua môn:** ${d.passCriteria.map(describeCriterion).join('; ')}.`);
  if (d.coursera === 'required') lines.push('- **Coursera:** bắt buộc có chứng chỉ mới được thi cuối kỳ.');
  else if (d.coursera === 'bonus') lines.push('- **Coursera:** bắt buộc có chứng chỉ để thi; hoàn thành đúng hạn ở lần học đầu được **+1 điểm**.');
  if (d.block3Rare) lines.push('- **Block 3:** ít hoặc không có lớp block 3.');
  if (d.unlocks.length) lines.push(`- **Mở khoá:** ${d.unlocks.length} môn sau (${d.unlocks.slice(0, 6).map((u) => u.subject.code).join(', ')}${d.unlocks.length > 6 ? '…' : ''}).`);
  lines.push(`- **Trên Kaned:** ${d.documentCount} tài liệu${extra.decks ? `, ${extra.decks} bộ thẻ ôn tập` : ', chưa có bộ thẻ ôn tập'}.`);

  // Advice that follows from the facts above.
  const tips: string[] = [];
  if ((d.difficulty ?? 0) >= 4 || d.hardPass) tips.push(`Môn ${d.hardPass ? 'được đánh dấu **khó qua**' : 'khó'}: đừng xếp chung kỳ với nhiều môn nặng khác, theo kịp từ đầu kỳ.`);
  const finals = scheme.filter((i) => i.type === 'final' && !isAssessmentPart(i, assessmentGroups(scheme)));
  const finalW = finals.reduce((a, i) => a + i.weight, 0);
  if (finalW >= 40) tips.push(`Thi cuối kỳ chiếm **${fmt(finalW)}%** điểm: dành phần lớn thời gian ôn cho bài thi này.`);
  const floors = scheme.filter((i) => i.completion === 'min' && i.min).map((i) => `${i.name} ≥ ${fmt(i.min!)}`);
  if (floors.length) tips.push(`Có điểm liệt (${floors.join(', ')}): điểm tổng đủ mà một cột dưới mức vẫn trượt.`);
  if (d.coursera) tips.push('Làm Coursera sớm, xong trước hạn để không mất quyền thi.');
  if (d.block3Rare) tips.push('Cố qua ngay lần đầu: trượt thì khó có lớp block 3 để học lại trong kỳ.');
  if (d.unlocks.length >= 3) tips.push(`Là môn tiên quyết của ${d.unlocks.length} môn: trượt sẽ chặn cả lộ trình phía sau.`);
  if (extra.decks) tips.push('Luyện bộ thẻ ôn tập của môn để quen dạng câu hỏi.');
  return { md: lines.join('\n'), tips };
}
