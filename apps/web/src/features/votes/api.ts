import type { UserNotificationDto, VoteAnswers, VoteDto, VoteInput, VoteStateDto, VoteSummaryDto } from '@kaned/shared';
import { http } from '@/lib/api';

/** The browser's secret for a vote; links copied from "Hẹn họp nhóm" kept theirs under meet:<slug>. */
const KEY = (slug: string) => `vote:${slug}`;
const OLD_KEY = (slug: string) => `meet:${slug}`;
export const voteToken = {
  get: (slug: string) => {
    try {
      return localStorage.getItem(KEY(slug)) ?? localStorage.getItem(OLD_KEY(slug)) ?? undefined;
    } catch {
      return undefined;
    }
  },
  set: (slug: string, t: string) => {
    try {
      localStorage.setItem(KEY(slug), t);
    } catch {
      /* private mode: works until the tab closes */
    }
  },
};
const tok = (slug: string) => {
  const t = voteToken.get(slug);
  return t ? { 'X-Vote-Token': t } : {};
};

export const votesApi = {
  list: async () => (await http.get<{ mine: VoteSummaryDto[]; joined: VoteSummaryDto[]; community: VoteSummaryDto[] }>('/votes')).data,
  create: async (body: VoteInput) => (await http.post<VoteDto>('/votes', body)).data,
  get: async (id: string) => (await http.get<{ vote: VoteDto; locked: boolean }>(`/votes/${id}`)).data,
  update: async (id: string, body: VoteInput) => (await http.put<VoteDto>(`/votes/${id}`, body)).data,
  remove: async (id: string) => (await http.delete(`/votes/${id}`)).data,
  duplicate: async (id: string) => (await http.post<VoteDto>(`/votes/${id}/duplicate`)).data,
  close: async (id: string) => (await http.post(`/votes/${id}/close`)).data,
  reopen: async (id: string, deadline?: string | null) => (await http.post(`/votes/${id}/reopen`, { deadline: deadline ?? null })).data,
  confirm: async (id: string, body: { questionId: string; day: string; start: number; end: number; note?: string }) => (await http.post(`/votes/${id}/final`, body)).data,
  unconfirm: async (id: string, qid: string) => (await http.delete(`/votes/${id}/final/${qid}`)).data,
  remind: async (id: string) => (await http.post<{ sent: number }>(`/votes/${id}/remind`)).data,
  release: async (id: string, qid: string, entry: string) => (await http.delete(`/votes/${id}/claims/${qid}/${entry}`)).data,
  removeVoter: async (id: string, vid: string) => (await http.delete(`/votes/${id}/voters/${vid}`)).data,
  exportCsv: async (id: string) => (await http.get<Blob>(`/votes/${id}/export.csv`, { responseType: 'blob' })).data,

  state: async (slug: string) => (await http.get<VoteStateDto>(`/votes/s/${slug}`, { headers: tok(slug) })).data,
  poll: async (slug: string, v: number) =>
    (await http.get<{ changed: false; v: number } | { changed: true; v: number; state: VoteStateDto }>(`/votes/s/${slug}/poll`, { params: { v }, headers: tok(slug) })).data,
  join: async (slug: string, name: string, pin?: string) => {
    const r = (await http.post<{ token: string; state: VoteStateDto }>(`/votes/s/${slug}/join`, { name, ...(pin ? { pin } : {}) })).data;
    voteToken.set(slug, r.token);
    return r.state;
  },
  respond: async (slug: string, answers: VoteAnswers) => (await http.put<VoteStateDto>(`/votes/s/${slug}/response`, { answers }, { headers: tok(slug) })).data,
  withdraw: async (slug: string) => (await http.delete<VoteStateDto>(`/votes/s/${slug}/response`, { headers: tok(slug) })).data,
  addOption: async (slug: string, questionId: string, label: string) => (await http.post<VoteStateDto>(`/votes/s/${slug}/options`, { questionId, label }, { headers: tok(slug) })).data,
  claim: async (slug: string, questionId: string, entryId: string, pin: string) => (await http.post<VoteStateDto>(`/votes/s/${slug}/claim`, { questionId, entryId, pin }, { headers: tok(slug) })).data,
  setPin: async (slug: string, pin: string) => (await http.put(`/votes/s/${slug}/me/pin`, { pin }, { headers: tok(slug) })).data,
};

export const notificationsApi = {
  list: async () => (await http.get<UserNotificationDto[]>('/notifications')).data,
  read: async (ids: string[] | 'all') => (await http.post('/notifications/read', { ids })).data,
};

export const voteLink = (slug: string) => `${location.origin}/m/${slug}`;
