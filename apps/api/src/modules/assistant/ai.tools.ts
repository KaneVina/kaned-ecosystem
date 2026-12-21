import {
  DOCUMENT_TYPES,
  DOCUMENT_TYPE_LABELS,
  type AssistantChatStep,
  type AssistantDeckHit,
  type AssistantDocHit,
  type AssistantSubjectHit,
} from '@kaned/shared';
import { getSubject } from '../catalog/catalog.service.js';
import { gradeSummary, listGrades } from '../grades/grades.service.js';
import type { ToolSpec } from './ai.client.js';
import { assistantSearch } from './assistant.service.js';

/** What the tools found, for the cards under the answer. */
export interface Found {
  docs: Map<string, AssistantDocHit>;
  decks: Map<string, AssistantDeckHit>;
  subjects: Map<string, AssistantSubjectHit>;
}
export const emptyFound = (): Found => ({ docs: new Map(), decks: new Map(), subjects: new Map() });

const CODE_RE = /^[A-Za-z]{2,5}\d{2,4}[A-Za-z]?$/;

export const TOOLS: ToolSpec[] = [
  {
    type: 'function',
    function: {
      name: 'get_subject',
      description:
        'Thông tin chính thức của một môn trong Kaned theo mã môn: tên, tín chỉ, độ khó (1-5), mô tả, chuẩn đầu ra, chủ đề, cơ cấu điểm, điều kiện qua môn, môn tiên quyết, môn mở khoá, kỳ học trong từng ngành, Coursera. Gọi khi người dùng hỏi về một môn cụ thể (nội dung, khó không, học gì, qua môn thế nào, cần học trước môn gì).',
      parameters: {
        type: 'object',
        properties: { code: { type: 'string', description: 'Mã môn, ví dụ PRM393, SWE201c' } },
        required: ['code'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'find_subjects',
      description: 'Tìm môn theo tên hoặc một phần mã khi người dùng không nói rõ mã môn (ví dụ "môn lập trình mobile", "môn triết").',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string', description: 'Tên hoặc từ khoá của môn' } },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_library',
      description:
        'Tìm tài liệu (đề thi, slide, bài tập, giáo trình…) và bộ luyện đề trong Thư viện Kaned. Chỉ gọi khi người dùng muốn tài liệu/đề để học, hoặc khi giới thiệu tài liệu thật sự giúp ích; không gọi cho câu hỏi kiến thức thuần.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Từ khoá (không lặp lại mã môn)' },
          subject_code: { type: 'string', description: 'Mã môn nếu có' },
          types: { type: 'array', items: { type: 'string', enum: [...DOCUMENT_TYPES] }, description: 'Loại tài liệu: EXAM đề thi, SLIDES, EXERCISES bài tập, REVIEW đề cương, TEXTBOOK giáo trình, NOTES ghi chép…' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'my_grades',
      description: 'Điểm đã nhập và GPA của chính người dùng (môn, điểm hệ 10, kỳ, đang học). Gọi khi họ hỏi về điểm, GPA, xếp loại, môn nợ, nên học môn gì tiếp, của chính họ.',
      parameters: { type: 'object', properties: {} },
    },
  },
];

const TYPE_VI = (t: string) => DOCUMENT_TYPE_LABELS[t as keyof typeof DOCUMENT_TYPE_LABELS]?.vi ?? t;

/** A short status for the chat while the tool runs. */
export function stepOf(name: string, args: Record<string, unknown>): AssistantChatStep {
  const code = typeof args.code === 'string' ? args.code.toUpperCase() : typeof args.subject_code === 'string' ? args.subject_code.toUpperCase() : '';
  switch (name) {
    case 'get_subject':
      return { tool: 'get_subject', label: `Đang xem thông tin môn ${code}` };
    case 'find_subjects':
      return { tool: 'find_subjects', label: `Đang tìm môn “${String(args.query ?? '').slice(0, 40)}”` };
    case 'my_grades':
      return { tool: 'my_grades', label: 'Đang xem điểm của bạn' };
    default:
      return { tool: 'search_library', label: `Đang tìm tài liệu${code ? ` môn ${code}` : ''}` };
  }
}

/** Runs one tool and returns what the model reads (compact JSON), adding hits to `found`. */
export async function runTool(name: string, args: Record<string, unknown>, userId: string, found: Found): Promise<string> {
  try {
    switch (name) {
      case 'get_subject': {
        const code = String(args.code ?? '').trim();
        if (!CODE_RE.test(code)) return JSON.stringify({ error: 'Mã môn không hợp lệ' });
        const s = await getSubject(code).catch(() => null);
        if (!s) return JSON.stringify({ error: `Kaned chưa có môn ${code.toUpperCase()}` });
        found.subjects.set(s.id, { id: s.id, code: s.code, name: s.name, nameVi: s.nameVi, credits: s.credits, docCount: s.documentCount, deckId: null });
        return JSON.stringify({
          code: s.code,
          name: s.name,
          nameVi: s.nameVi,
          school: s.university?.code,
          credits: s.credits,
          difficulty: s.difficulty ?? null,
          description: s.description,
          outcomes: s.outcomes,
          topics: s.topics,
          assessment: s.assessment,
          assessmentScheme: s.assessmentScheme,
          passCriteria: s.passCriteria,
          coursera: s.coursera ?? null,
          hardPass: s.hardPass ?? false,
          fewClassesInBlock3: s.block3Rare ?? false,
          prerequisites: s.prerequisites.map((p) => ({ code: p.subject.code, name: p.subject.nameVi || p.subject.name, type: p.type, minScore: p.minScore })),
          unlocks: s.unlocks.map((p) => p.subject.code),
          inMajors: s.majors.map((m) => ({ major: m.major.name, term: m.termNo, required: m.isRequired })),
          documents: s.documentCount,
          page: `/app/subjects/${s.code}`,
        });
      }
      case 'find_subjects': {
        const r = await assistantSearch({ q: String(args.query ?? '').slice(0, 120), kinds: ['subjects'], types: [], formats: [], limit: 6 } as never, userId);
        for (const h of r.subjects.slice(0, 4)) found.subjects.set(h.id, h);
        return JSON.stringify(r.subjects.map((h) => ({ code: h.code, name: h.nameVi || h.name, credits: h.credits, documents: h.docCount })));
      }
      case 'search_library': {
        const code = typeof args.subject_code === 'string' && CODE_RE.test(args.subject_code) ? args.subject_code.toUpperCase() : undefined;
        const types = Array.isArray(args.types) ? args.types.filter((t): t is string => (DOCUMENT_TYPES as readonly string[]).includes(String(t))) : [];
        const r = await assistantSearch(
          { q: typeof args.query === 'string' ? args.query.slice(0, 120) || undefined : undefined, subject: code, types, formats: [], kinds: ['docs', 'decks'], limit: 5 } as never,
          userId,
        );
        for (const d of r.docs.items.slice(0, 4)) found.docs.set(d.id, d);
        for (const d of r.decks.slice(0, 2)) found.decks.set(d.id, d);
        const sp = new URLSearchParams();
        if (r.subjectIds.length) sp.set('subjectId', r.subjectIds.join(','));
        if (types.length) sp.set('type', types.join(','));
        return JSON.stringify({
          total: r.docs.total,
          documents: r.docs.items.map((d) => ({ title: d.title, type: TYPE_VI(d.type), subject: d.subjectCode, year: d.year, downloads: d.downloads, link: `/app/library/${d.id}` })),
          practiceDecks: r.decks.map((d) => ({ title: d.title, subject: d.subjectCode, questions: d.questionCount, link: `/app/flashcards/${d.id}` })),
          libraryLink: `/app/library${sp.size ? `?${sp}` : ''}`,
          note: 'Các tài liệu sẽ hiện thành thẻ dưới câu trả lời, không cần liệt kê lại hết.',
        });
      }
      case 'my_grades': {
        const [rows, sum] = await Promise.all([listGrades(userId), gradeSummary(userId)]);
        return JSON.stringify({
          gpa10: sum.gpa10,
          gpa4: sum.gpa4,
          classification: sum.classification.vi,
          earnedCredits: sum.earnedCredits,
          failed: sum.failedCount,
          grades: rows.slice(0, 80).map((g) => ({ code: g.subject.code, name: g.subject.nameVi || g.subject.name, credits: g.subject.credits, score10: g.score10, term: g.termNo, inProgress: g.inProgress })),
          note: rows.length ? undefined : 'Người dùng chưa nhập điểm nào (nhập ở Môn học & điều kiện).',
        });
      }
      default:
        return JSON.stringify({ error: `Không có công cụ ${name}` });
    }
  } catch (e) {
    return JSON.stringify({ error: (e as Error).message || 'Lỗi khi tra cứu' });
  }
}
