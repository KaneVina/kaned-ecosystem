import type { AssistantChatEvent, AssistantConfigDto } from '@kaned/shared';
import { BASE_URL, getAccessToken, http } from '@/lib/api';

/** Kai AI on the server: whether it is set up, and one streamed answer. */

let config: Promise<AssistantConfigDto | null> | null = null;
export function kaiConfig() {
  config ??= http
    .get<AssistantConfigDto>('/assistant/config')
    .then((r) => r.data)
    .catch(() => {
      config = null; // ask again next time
      return null;
    });
  return config;
}

async function post(body: string, signal: AbortSignal) {
  const token = getAccessToken();
  return fetch(`${BASE_URL}/api/assistant/chat`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body,
    signal,
  });
}

/** Streams events (newline-delimited JSON) to onEvent until the answer is done. */
export async function cloudChat(
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
  path: string,
  onEvent: (e: AssistantChatEvent) => void,
  signal: AbortSignal,
) {
  const body = JSON.stringify({ messages: messages.filter((m) => m.content.trim()).map((m) => ({ ...m, content: m.content.slice(0, 4000) })), path });
  let res = await post(body, signal);
  if (res.status === 401) {
    // The access token expired: any call through `http` refreshes it, then try once more.
    await http.get('/auth/me').catch(() => null);
    res = await post(body, signal);
  }
  if (!res.ok || !res.body) {
    const err = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    onEvent({ t: 'error', code: err?.error?.code ?? `HTTP_${res.status}`, message: err?.error?.message ?? 'Kai AI không trả lời.' });
    return;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (line) onEvent(JSON.parse(line) as AssistantChatEvent);
    }
  }
  if (buf.trim()) onEvent(JSON.parse(buf) as AssistantChatEvent);
}
