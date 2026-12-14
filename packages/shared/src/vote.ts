import { z } from 'zod';
import {
  cleanSlots,
  meetDaySchema,
  meetSlotsSchema,
  slotSet,
  suggestTimes,
  type MeetDay,
  type MeetSlots,
  type MeetSuggestion,
} from './meet.js';

/**
 * Biểu quyết cộng đồng: a poll or a small form with several questions, shared by link.
 * Anyone with the link answers (no account needed); the creator follows who answered,
 * closes it, and for a "Chọn thời gian họp" question confirms the meeting time.
 * The old "Hẹn họp nhóm" meetings live on as votes with a single meeting-time question.
 */

export const VOTE_TITLE_MAX = 200;
export const VOTE_DESC_MAX = 2000;
export const VOTE_MAX_QUESTIONS = 30;
export const VOTE_MAX_CHOICES = 30;
export const VOTE_TEXT_SHORT_MAX = 200;
export const VOTE_TEXT_LONG_MAX = 4000;
export const VOTE_MAX_VOTERS = 500;
/** Wrong PINs on one name before it is locked for VOTE_PIN_LOCK_MIN minutes. */
export const VOTE_PIN_TRIES = 5;
export const VOTE_PIN_LOCK_MIN = 15;
/** "Sắp hết hạn": less than this left before the deadline. */
export const VOTE_SOON_MS = 24 * 3600_000;

export const VOTE_STATUSES = ['draft', 'open', 'closed'] as const;
export type VoteStatus = (typeof VOTE_STATUSES)[number];
export const VOTE_STATUS_LABELS: Record<VoteStatus, string> = { draft: 'Bản nháp', open: 'Đang mở', closed: 'Đã đóng' };

export const VOTE_QUESTION_TYPES = ['single', 'multiple', 'dropdown', 'short', 'long', 'rating', 'meet', 'who'] as const;
export type VoteQuestionType = (typeof VOTE_QUESTION_TYPES)[number];
export const VOTE_QUESTION_LABELS: Record<VoteQuestionType, string> = {
  single: 'Một lựa chọn',
  multiple: 'Nhiều lựa chọn',
  dropdown: 'Danh sách thả xuống',
  short: 'Trả lời ngắn',
  long: 'Đoạn văn',
  rating: 'Đánh giá 1–5',
  meet: 'Chọn thời gian họp',
  who: 'Bạn là ai',
};
export const isChoiceType = (t: VoteQuestionType) => t === 'single' || t === 'multiple' || t === 'dropdown';

/** Rảnh / Có thể / Bận for one meeting slot. */
export const MEET_ANSWER_LABELS = { free: 'Rảnh', maybe: 'Có thể', busy: 'Bận' } as const;

const idSchema = z.string().trim().min(1).max(24).regex(/^[A-Za-z0-9_-]+$/);
const choiceSchema = z.object({
  id: idSchema,
  label: z.string().trim().min(1, 'Phương án không được để trống.').max(200),
  /** Added by a voter (when the vote allows it), not by the creator. */
  byVoter: z.boolean().optional(),
});
export type VoteChoice = z.infer<typeof choiceSchema>;

export const voteMeetConfigSchema = z.object({
  mode: z.enum(['WEEKLY', 'DATES']),
  days: z.array(meetDaySchema).min(1, 'Chọn ít nhất một ngày.').max(14),
  slotMin: z.union([z.literal(15), z.literal(30), z.literal(60)]).default(30),
  durationMin: z.number().int().min(15).max(480).default(60),
  blocked: meetSlotsSchema,
  blockedLabel: z.string().trim().max(60).optional().default('Lịch học'),
  location: z.string().trim().max(200).optional().default(''),
});
export type VoteMeetConfig = z.output<typeof voteMeetConfigSchema>;

export const voteQuestionSchema = z
  .object({
    id: idSchema,
    type: z.enum(VOTE_QUESTION_TYPES),
    title: z.string().trim().min(1, 'Nhập câu hỏi.').max(300),
    description: z.string().trim().max(1000).optional().default(''),
    required: z.boolean().default(false),
    choices: z.array(choiceSchema).max(VOTE_MAX_CHOICES).optional(),
    /** Adds a free-text "Khác" option to a choice question. */
    allowOther: z.boolean().optional().default(false),
    /** Most options one voter may pick (multiple choice); 0 = no limit. */
    maxPick: z.number().int().min(0).max(VOTE_MAX_CHOICES).optional().default(0),
    meet: voteMeetConfigSchema.optional(),
    /** "Bạn là ai": the names the creator entered; each can be claimed by one voter. */
    names: z.array(choiceSchema).max(VOTE_MAX_VOTERS).optional(),
    /** Offer "Tên của tôi không có trong danh sách". */
    allowNotListed: z.boolean().optional().default(false),
  })
  .superRefine((q, ctx) => {
    if (isChoiceType(q.type)) {
      const n = q.choices?.length ?? 0;
      if (n < 2) ctx.addIssue({ code: 'custom', message: 'Cần ít nhất 2 phương án.', path: ['choices'] });
      const ids = (q.choices ?? []).map((c) => c.id);
      if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', message: 'Phương án bị trùng.', path: ['choices'] });
    }
    if (q.type === 'meet' && !q.meet) ctx.addIssue({ code: 'custom', message: 'Chọn ngày và khung giờ họp.', path: ['meet'] });
    if (q.type === 'meet' && q.meet) {
      const m = q.meet;
      const keys = m.days.map((d) => d.key);
      if (new Set(keys).size !== keys.length) ctx.addIssue({ code: 'custom', message: 'Một ngày được chọn hai lần.', path: ['meet', 'days'] });
      if (m.durationMin % m.slotMin) ctx.addIssue({ code: 'custom', message: 'Thời lượng họp phải chia hết cho độ dài ô.', path: ['meet', 'durationMin'] });
      for (const d of m.days) if (d.start % m.slotMin || d.end % m.slotMin) ctx.addIssue({ code: 'custom', message: 'Giờ phải khớp với độ dài ô.', path: ['meet', 'days'] });
      const weekly = keys.every((k) => /^[a-z]{3}$/.test(k));
      const dated = keys.every((k) => /^\d{4}/.test(k));
      if ((m.mode === 'WEEKLY' && !weekly) || (m.mode === 'DATES' && !dated)) ctx.addIssue({ code: 'custom', message: 'Ngày không khớp kiểu lịch.', path: ['meet', 'days'] });
    }
    if (q.type === 'who') {
      if (!(q.names?.length ?? 0)) ctx.addIssue({ code: 'custom', message: 'Nhập danh sách tên.', path: ['names'] });
      const keys = (q.names ?? []).map((n) => voteNameKey(n.label));
      if (new Set(keys).size !== keys.length) ctx.addIssue({ code: 'custom', message: 'Danh sách có tên bị trùng.', path: ['names'] });
    }
    if (q.type === 'multiple' && q.maxPick && q.choices && q.maxPick > q.choices.length + (q.allowOther ? 1 : 0)) {
      ctx.addIssue({ code: 'custom', message: 'Giới hạn chọn lớn hơn số phương án.', path: ['maxPick'] });
    }
  });
export type VoteQuestion = z.output<typeof voteQuestionSchema>;
export type VoteQuestionInput = z.input<typeof voteQuestionSchema>;

export const voteSettingsSchema = z.object({
  /** Shown first in the community feed and the lists. */
  pinned: z.boolean().default(false),
  /** Voters may add options to choice questions. */
  votersAddOptions: z.boolean().default(false),
  /** Results stay hidden until you have voted. */
  hideResultsUntilVoted: z.boolean().default(false),
  /** Nobody, the creator included, can link a name to an answer. */
  anonymous: z.boolean().default(false),
  /** Voters may change their answers until the vote closes. */
  allowChange: z.boolean().default(true),
  /** Members (not only the creator) see the aggregate results. */
  showResults: z.boolean().default(true),
});
export type VoteSettings = z.output<typeof voteSettingsSchema>;
export const DEFAULT_VOTE_SETTINGS: VoteSettings = voteSettingsSchema.parse({});

export const voteInputSchema = z
  .object({
    title: z.string().trim().min(3, 'Tiêu đề tối thiểu 3 ký tự.').max(VOTE_TITLE_MAX, `Tiêu đề tối đa ${VOTE_TITLE_MAX} ký tự.`),
    description: z.string().trim().max(VOTE_DESC_MAX).optional().default(''),
    questions: z.array(voteQuestionSchema).min(1, 'Thêm ít nhất một câu hỏi.').max(VOTE_MAX_QUESTIONS),
    settings: voteSettingsSchema.default({}),
    /** ISO time; the vote closes by itself then. */
    deadline: z.string().datetime({ offset: true }).nullable().optional().default(null),
    /** A Kaned group (task group) the vote belongs to: its members are the ones expected to answer. */
    communityId: z.string().max(64).nullable().optional().default(null),
    status: z.enum(['draft', 'open']).default('open'),
  })
  .superRefine((v, ctx) => {
    const ids = v.questions.map((q) => q.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', message: 'Câu hỏi bị trùng mã.', path: ['questions'] });
    if (v.questions.filter((q) => q.type === 'who').length > 1) ctx.addIssue({ code: 'custom', message: 'Chỉ có một câu "Bạn là ai".', path: ['questions'] });
  });
export type VoteInput = z.input<typeof voteInputSchema>;
export type VoteInputOut = z.output<typeof voteInputSchema>;

/* ───────────────────────────── answers ───────────────────────────── */

export type VoteAnswer =
  | { choice: string; other?: string }
  | { choices: string[]; other?: string }
  | { text: string }
  | { value: number }
  | { free: MeetSlots; maybe: MeetSlots; busy: MeetSlots; busyNote?: string }
  | { name: string };
export type VoteAnswers = Record<string, VoteAnswer>;

export const voteAnswersSchema = z.record(idSchema, z.unknown()).refine((r) => Object.keys(r).length <= VOTE_MAX_QUESTIONS);
export const voteResponseBodySchema = z.object({ answers: voteAnswersSchema });
export const voteJoinSchema = z.object({
  name: z.string().trim().min(1, 'Nhập tên của bạn.').max(40),
  pin: z.string().regex(/^\d{4}$/, 'Mã PIN gồm 4 số.').optional(),
});
export const voteClaimSchema = z.object({
  questionId: idSchema,
  entryId: idSchema,
  pin: z.string().regex(/^\d{4}$/, 'Mã PIN gồm 4 số.'),
});
export const voteAddOptionSchema = z.object({ questionId: idSchema, label: z.string().trim().min(1).max(200) });
export const voteFinalSchema = z.object({
  questionId: idSchema,
  day: z.string().regex(/^(mon|tue|wed|thu|fri|sat|sun|\d{4}-\d{2}-\d{2})$/),
  start: z.number().int().min(0).max(1440),
  end: z.number().int().min(0).max(1440),
  note: z.string().trim().max(300).optional().default(''),
});

/** Name key: no accents, lower case, single spaces; one claim per key. */
export const voteNameKey = (n: string) =>
  n
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);

export const NOT_LISTED = '__none';
export const OTHER = '__other';

/**
 * Checks one voter's answers against the questions; returns a message per question that is wrong.
 * The same check runs in the browser (inline errors) and on the server (the final word).
 * Unknown questions are dropped; the clean answers are returned.
 */
export function checkAnswers(questions: VoteQuestion[], raw: Record<string, unknown>): { answers: VoteAnswers; errors: Record<string, string> } {
  const answers: VoteAnswers = {};
  const errors: Record<string, string> = {};
  const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
  for (const q of questions) {
    const a = obj(raw[q.id]);
    const choiceIds = new Set((q.choices ?? []).map((c) => c.id));
    const empty = () => {
      if (q.required) errors[q.id] = 'Câu này bắt buộc.';
    };
    if (!a) {
      empty();
      continue;
    }
    switch (q.type) {
      case 'single':
      case 'dropdown': {
        const c = typeof a.choice === 'string' ? a.choice : '';
        if (!c) {
          empty();
          break;
        }
        if (c === OTHER) {
          const other = typeof a.other === 'string' ? a.other.trim().slice(0, 200) : '';
          if (!q.allowOther) errors[q.id] = 'Câu này không có lựa chọn Khác.';
          else if (!other) errors[q.id] = 'Nhập nội dung cho lựa chọn Khác.';
          else answers[q.id] = { choice: OTHER, other };
        } else if (!choiceIds.has(c)) errors[q.id] = 'Phương án không còn tồn tại.';
        else answers[q.id] = { choice: c };
        break;
      }
      case 'multiple': {
        const list = Array.isArray(a.choices) ? [...new Set(a.choices.filter((x): x is string => typeof x === 'string'))] : [];
        if (!list.length) {
          empty();
          break;
        }
        const other = typeof a.other === 'string' ? a.other.trim().slice(0, 200) : '';
        if (list.some((c) => c !== OTHER && !choiceIds.has(c))) errors[q.id] = 'Phương án không còn tồn tại.';
        else if (list.includes(OTHER) && !q.allowOther) errors[q.id] = 'Câu này không có lựa chọn Khác.';
        else if (list.includes(OTHER) && !other) errors[q.id] = 'Nhập nội dung cho lựa chọn Khác.';
        else if (q.maxPick && list.length > q.maxPick) errors[q.id] = `Chọn tối đa ${q.maxPick} phương án.`;
        else answers[q.id] = list.includes(OTHER) ? { choices: list, other } : { choices: list };
        break;
      }
      case 'short':
      case 'long': {
        const max = q.type === 'short' ? VOTE_TEXT_SHORT_MAX : VOTE_TEXT_LONG_MAX;
        const t = typeof a.text === 'string' ? a.text.trim() : '';
        if (!t) empty();
        else if (t.length > max) errors[q.id] = `Tối đa ${max} ký tự.`;
        else answers[q.id] = { text: t };
        break;
      }
      case 'rating': {
        const v = Number(a.value);
        if (!a.value && a.value !== 0) empty();
        else if (!Number.isInteger(v) || v < 1 || v > 5) errors[q.id] = 'Chọn từ 1 đến 5 sao.';
        else answers[q.id] = { value: v };
        break;
      }
      case 'meet': {
        const m = q.meet!;
        const pick = (k: string) => (obj(a[k]) ? cleanSlots(a[k] as MeetSlots, m.days, m.slotMin, m.blocked) : {});
        const free = pick('free');
        const maybe = pick('maybe');
        const busy = pick('busy');
        // A slot holds one answer: busy beats maybe beats free.
        for (const [d, list] of Object.entries(busy)) {
          const b = new Set(list);
          for (const s of [free, maybe]) if (s[d]) s[d] = s[d]!.filter((x) => !b.has(x));
        }
        for (const [d, list] of Object.entries(maybe)) {
          const b = new Set(list);
          if (free[d]) free[d] = free[d]!.filter((x) => !b.has(x));
        }
        for (const s of [free, maybe, busy]) for (const d of Object.keys(s)) if (!s[d]!.length) delete s[d];
        const n = [free, maybe, busy].reduce((k, s) => k + Object.values(s).reduce((x, l) => x + l.length, 0), 0);
        if (!n) empty();
        else answers[q.id] = { free, maybe, busy, busyNote: typeof a.busyNote === 'string' ? a.busyNote.trim().slice(0, 80) : '' };
        break;
      }
      case 'who': {
        const name = typeof a.name === 'string' ? a.name : '';
        if (!name) empty();
        else if (name === NOT_LISTED) {
          if (!q.allowNotListed) errors[q.id] = 'Chọn tên của bạn trong danh sách.';
          else answers[q.id] = { name };
        } else if (!(q.names ?? []).some((n) => n.id === name)) errors[q.id] = 'Tên này không có trong danh sách.';
        else answers[q.id] = { name };
        break;
      }
    }
  }
  return { answers, errors };
}

/* ───────────────────────────── editing rules ───────────────────────────── */

/**
 * Once anyone has voted, an edit may only fix text and add options: every question stays, with its type,
 * every option stays, the meeting grid stays, and an anonymous vote stays anonymous.
 * Returns the first rule broken, or null.
 */
export function lockedEditProblem(before: { questions: VoteQuestion[]; settings: VoteSettings }, after: { questions: VoteQuestion[]; settings: VoteSettings }): string | null {
  const next = new Map(after.questions.map((q) => [q.id, q]));
  if (after.questions.length !== before.questions.length) return 'Đã có người bình chọn: không thể thêm hoặc xoá câu hỏi.';
  for (const q of before.questions) {
    const n = next.get(q.id);
    if (!n) return `Đã có người bình chọn: không thể xoá câu "${q.title}".`;
    if (n.type !== q.type) return `Đã có người bình chọn: không thể đổi loại câu "${q.title}".`;
    const ids = new Set((n.choices ?? []).map((c) => c.id));
    if ((q.choices ?? []).some((c) => !ids.has(c.id))) return `Đã có người bình chọn: không thể xoá phương án của câu "${q.title}".`;
    const names = new Set((n.names ?? []).map((c) => c.id));
    if ((q.names ?? []).some((c) => !names.has(c.id))) return `Đã có người bình chọn: không thể xoá tên trong danh sách của câu "${q.title}".`;
    if (q.allowOther && !n.allowOther) return `Đã có người bình chọn: không thể bỏ lựa chọn Khác của câu "${q.title}".`;
    if (q.type === 'meet' && JSON.stringify({ ...q.meet, location: '', blockedLabel: '' }) !== JSON.stringify({ ...n.meet, location: '', blockedLabel: '' }))
      return 'Đã có người bình chọn: không thể đổi ngày, giờ hoặc độ dài ô của lịch họp.';
    if (q.type === 'multiple' && (n.maxPick || 0) !== (q.maxPick || 0) && n.maxPick && (!q.maxPick || n.maxPick < q.maxPick)) return `Đã có người bình chọn: không thể giảm giới hạn chọn của câu "${q.title}".`;
  }
  if (before.settings.anonymous && !after.settings.anonymous) return 'Biểu quyết ẩn danh không thể chuyển thành công khai.';
  return null;
}

/* ───────────────────────────── results ───────────────────────────── */

export interface VoteResponseRow {
  voterId: string;
  name: string;
  answers: VoteAnswers;
  at: number;
}

export interface ChoiceResult {
  id: string;
  label: string;
  count: number;
  /** Share of voters who answered this question, 0–1. */
  share: number;
  /** Who picked it; only for the creator of a vote that is not anonymous. */
  voters?: string[];
}
export interface MeetRanked extends MeetSuggestion {
  /** Free (not just "Có thể") for the whole meeting. */
  sure: number;
  /** Ids who said "Có thể" for part of it. */
  maybeIds: string[];
}
export interface QuestionResult {
  id: string;
  type: VoteQuestionType;
  answered: number;
  choices?: ChoiceResult[];
  others?: string[];
  texts?: Array<{ text: string; name?: string }>;
  rating?: { avg: number; counts: number[] };
  meet?: { heat: Record<string, { free: number; maybe: number; busy: number }>; ranked: MeetRanked[]; people: number };
  /** "Bạn là ai": names taken; names only for the creator of a vote that is not anonymous. */
  who?: { claimed: number; notListed: number; total: number };
}

/**
 * Meeting windows best first: the same exact scoring as "Hẹn họp nhóm" (suggestTimes), counting "Có thể" as
 * able to come, then more people surely free ("Rảnh", not "Có thể") breaks ties.
 */
export function rankMeetSlots(meet: VoteMeetConfig, people: Array<{ id: string; free: MeetSlots; maybe: MeetSlots; busy: MeetSlots }>, limit = 3): MeetRanked[] {
  const merged = people.map((p) => {
    const free: MeetSlots = {};
    for (const s of [p.free, p.maybe]) for (const [d, l] of Object.entries(s ?? {})) free[d] = [...new Set([...(free[d] ?? []), ...l])];
    return { id: p.id, free, busy: p.busy ?? {} };
  });
  const sugg = suggestTimes(meet, merged, { limit: Math.max(limit * 3, 6) });
  const byId = new Map(people.map((p) => [p.id, p]));
  const ranked = sugg.map((s) => {
    let sure = 0;
    const maybeIds: string[] = [];
    for (const id of s.free) {
      const p = byId.get(id)!;
      const f = slotSet(p.free, s.day);
      const mb = slotSet(p.maybe, s.day);
      let all = true;
      let any = false;
      for (let t = s.start; t < s.end; t += meet.slotMin) {
        if (!f.has(t)) all = false;
        if (mb.has(t)) any = true;
      }
      if (all) sure++;
      if (any) maybeIds.push(id);
    }
    return { ...s, sure, maybeIds };
  });
  ranked.sort((a, b) => b.free.length - a.free.length || a.busy.length - b.busy.length || b.sure - a.sure || b.warmth - a.warmth);
  return ranked.slice(0, limit);
}

/** Aggregates every question. `withNames` adds who picked what (creator of a non-anonymous vote only). */
export function aggregateVote(questions: VoteQuestion[], rows: VoteResponseRow[], opts: { withNames: boolean }): QuestionResult[] {
  return questions.map((q) => {
    const got = rows.filter((r) => r.answers[q.id]);
    const res: QuestionResult = { id: q.id, type: q.type, answered: got.length };
    if (isChoiceType(q.type)) {
      const counts = new Map<string, string[]>();
      const others: string[] = [];
      for (const r of got) {
        const a = r.answers[q.id] as { choice?: string; choices?: string[]; other?: string };
        const picks = a.choices ?? (a.choice ? [a.choice] : []);
        for (const c of picks) counts.set(c, [...(counts.get(c) ?? []), r.name]);
        if (a.other) others.push(a.other);
      }
      const list = [...(q.choices ?? []).map((c) => ({ id: c.id, label: c.label })), ...(q.allowOther ? [{ id: OTHER, label: 'Khác' }] : [])];
      res.choices = list.map((c) => {
        const who = counts.get(c.id) ?? [];
        return { id: c.id, label: c.label, count: who.length, share: got.length ? who.length / got.length : 0, ...(opts.withNames ? { voters: who } : {}) };
      });
      if (q.allowOther) res.others = opts.withNames ? others : others.slice().sort();
    } else if (q.type === 'short' || q.type === 'long') {
      const texts = got.map((r) => ({ text: (r.answers[q.id] as { text: string }).text, ...(opts.withNames ? { name: r.name } : {}) }));
      res.texts = opts.withNames ? texts : texts.sort((a, b) => a.text.localeCompare(b.text));
    } else if (q.type === 'rating') {
      const counts = [0, 0, 0, 0, 0];
      let sum = 0;
      for (const r of got) {
        const v = (r.answers[q.id] as { value: number }).value;
        counts[v - 1]!++;
        sum += v;
      }
      res.rating = { avg: got.length ? sum / got.length : 0, counts };
    } else if (q.type === 'meet' && q.meet) {
      const heat: Record<string, { free: number; maybe: number; busy: number }> = {};
      const people = got.map((r) => {
        const a = r.answers[q.id] as { free: MeetSlots; maybe: MeetSlots; busy: MeetSlots };
        const add = (s: MeetSlots, k: 'free' | 'maybe' | 'busy') => {
          for (const [d, l] of Object.entries(s ?? {})) for (const t of l) (heat[`${d}|${t}`] ??= { free: 0, maybe: 0, busy: 0 })[k]++;
        };
        add(a.free, 'free');
        add(a.maybe, 'maybe');
        add(a.busy, 'busy');
        return { id: r.voterId, free: a.free ?? {}, maybe: a.maybe ?? {}, busy: a.busy ?? {} };
      });
      res.meet = { heat, ranked: rankMeetSlots(q.meet, people), people: people.length };
    } else if (q.type === 'who') {
      let notListed = 0;
      for (const r of got) if ((r.answers[q.id] as { name: string }).name === NOT_LISTED) notListed++;
      res.who = { claimed: got.length - notListed, notListed, total: q.names?.length ?? 0 };
    }
    return res;
  });
}

/* ───────────────────────────── what each person sees ───────────────────────────── */

export type VoteRole = 'leader' | 'member';

/**
 * Results a viewer may see. The creator (or an admin) always sees them; a member only when results are shown
 * to members and, with "hide until voted", once they have voted. Names next to answers only for the creator of a
 * vote that is not anonymous: in an anonymous vote nobody, the creator included, can link a name to an answer.
 */
export function resultsFor(role: VoteRole, settings: VoteSettings, hasVoted: boolean): { results: boolean; names: boolean; texts: boolean } {
  const leader = role === 'leader';
  const results = leader || (settings.showResults && (!settings.hideResultsUntilVoted || hasVoted));
  return { results, names: leader && !settings.anonymous, texts: leader };
}

/** Removes everything a member must not see from aggregated results: names, and other people's written answers. */
export function redactResults(results: QuestionResult[], role: VoteRole, settings: VoteSettings): QuestionResult[] {
  const see = resultsFor(role, settings, true);
  return results.map((r) => {
    const out: QuestionResult = { ...r };
    if (out.choices) out.choices = out.choices.map(({ voters, ...c }) => (see.names && voters ? { ...c, voters } : c));
    if (!see.texts) {
      delete out.texts;
      delete out.others;
    } else if (!see.names) {
      if (out.texts) out.texts = out.texts.map(({ text }) => ({ text })).sort((a, b) => a.text.localeCompare(b.text));
      if (out.others) out.others = [...out.others].sort();
    }
    return out;
  });
}

/* ───────────────────────────── CSV ───────────────────────────── */

const csvCell = (v: string) => {
  // Formulas are neutralised so a spreadsheet does not run what a voter typed.
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** One answer as text, for the CSV and the leader's answer list. */
export function answerText(q: VoteQuestion, a: VoteAnswer | undefined): string {
  if (!a) return '';
  const label = (id: string) => (id === OTHER ? 'Khác' : (q.choices?.find((c) => c.id === id)?.label ?? id));
  if ('choice' in a) return a.choice === OTHER ? `Khác: ${a.other ?? ''}` : label(a.choice);
  if ('choices' in a) return a.choices.map((c) => (c === OTHER ? `Khác: ${a.other ?? ''}` : label(c))).join('; ');
  if ('text' in a) return a.text;
  if ('value' in a) return `${a.value}/5`;
  if ('name' in a) return a.name === NOT_LISTED ? 'Không có trong danh sách' : (q.names?.find((n) => n.id === a.name)?.label ?? '');
  if ('free' in a) {
    const n = (s: MeetSlots) => Object.values(s ?? {}).reduce((k, l) => k + l.length, 0);
    return `Rảnh ${n(a.free)} ô, Có thể ${n(a.maybe)} ô, Bận ${n(a.busy)} ô`;
  }
  return '';
}

/**
 * The answers as CSV (UTF-8 with BOM for Excel). Anonymous: no name or time column and the rows are sorted by
 * their content, so a row cannot be matched to a person by name or by when they voted.
 */
export function voteCsv(questions: VoteQuestion[], rows: VoteResponseRow[], anonymous: boolean): string {
  const head = [...(anonymous ? [] : ['Người bình chọn', 'Thời gian']), ...questions.map((q) => q.title)];
  const lines = rows.map((r) => [
    ...(anonymous ? [] : [r.name, new Date(r.at).toISOString()]),
    ...questions.map((q) => answerText(q, r.answers[q.id])),
  ]);
  if (anonymous) lines.sort((a, b) => a.join('\u0001').localeCompare(b.join('\u0001')));
  return '﻿' + [head, ...lines].map((l) => l.map(csvCell).join(',')).join('\r\n');
}

/* ───────────────────────────── DTOs ───────────────────────────── */

export interface VoteSummaryDto {
  id: string;
  slug: string;
  title: string;
  status: VoteStatus;
  deadline: string | null;
  pinned: boolean;
  anonymous: boolean;
  community: { id: string; name: string } | null;
  ownerName: string;
  isOwner: boolean;
  questions: number;
  hasMeet: boolean;
  voters: number;
  /** Members of the community, when there is one (participation = voters / expected). */
  expected: number | null;
  /** The viewer has answered. */
  voted: boolean;
  /** A meeting time has been confirmed. */
  confirmed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VoteFinal {
  day: string;
  start: number;
  end: number;
  note: string;
  at: number;
  by: string;
}

export interface VoteDto {
  id: string;
  slug: string;
  title: string;
  description: string;
  status: VoteStatus;
  deadline: string | null;
  closedAt: string | null;
  settings: VoteSettings;
  questions: VoteQuestion[];
  community: { id: string; name: string } | null;
  communityId: string | null;
  ownerName: string;
  final: Record<string, VoteFinal>;
  version: number;
  voters: number;
  createdAt: string;
  updatedAt: string;
}

export interface VoteManageDto {
  expected: number | null;
  /** Who has voted (names always; in an anonymous vote not linked to answers). */
  voted: Array<{ id: string; name: string; at: number | null; account: boolean }>;
  /** Expected people who have not voted yet: community members, or names of a "Bạn là ai" list. */
  notVoted: Array<{ id: string; name: string; account: boolean }>;
  /** Answers per identity; empty for an anonymous vote. */
  answers: Array<{ voterId: string; name: string; at: number; answers: VoteAnswers }>;
  claims: Array<{ questionId: string; entryId: string; voterName: string | null }>;
  timeline: Array<{ at: number; kind: string; text: string }>;
  lastRemindAt: number | null;
}

export interface VoteStateDto {
  vote: VoteDto;
  role: VoteRole;
  me: { id: string; name: string; hasPin: boolean; account: boolean } | null;
  myAnswers: VoteAnswers | null;
  myAt: number | null;
  /** Claims of "Bạn là ai" names: which are taken (never by whom, except your own). */
  taken: Record<string, string[]>;
  mine: Record<string, string>;
  results: QuestionResult[] | null;
  resultsHidden: 'not-voted' | 'creator-only' | null;
  manage: VoteManageDto | null;
}

export interface UserNotificationDto {
  id: string;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

/** Countdown text: "còn 2 ngày", "còn 5 giờ", "còn 12 phút", "đã hết hạn". */
export function timeLeft(deadline: string | number | null, now = Date.now()): string | null {
  if (!deadline) return null;
  const ms = new Date(deadline).getTime() - now;
  if (ms <= 0) return 'đã hết hạn';
  const min = Math.ceil(ms / 60_000);
  if (min < 60) return `còn ${min} phút`;
  const h = Math.floor(min / 60);
  if (h < 48) return `còn ${h} giờ`;
  return `còn ${Math.floor(h / 24)} ngày`;
}

/** Status chip of a vote: open, closing within a day, or closed. */
export function voteChip(v: { status: VoteStatus; deadline: string | null }, now = Date.now()): 'open' | 'soon' | 'closed' | 'draft' {
  if (v.status === 'draft') return 'draft';
  if (v.status === 'closed' || (v.deadline && new Date(v.deadline).getTime() <= now)) return 'closed';
  if (v.deadline && new Date(v.deadline).getTime() - now < VOTE_SOON_MS) return 'soon';
  return 'open';
}
export const VOTE_CHIP_LABELS = { open: 'Đang mở', soon: 'Sắp hết hạn', closed: 'Đã đóng', draft: 'Bản nháp' } as const;

