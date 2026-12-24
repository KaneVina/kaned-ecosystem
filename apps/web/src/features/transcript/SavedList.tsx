import { useState } from 'react';
import { Download, FileText, Trash2 } from 'lucide-react';
import { TRANSCRIPT_LANG_LABELS, clockOf, type TranscriptSummaryDto } from '@kaned/shared';
import { ErrorState, Skeleton } from '@/components/ui/Feedback';
import { useToast } from '@/providers/ToastProvider';
import { toApiError } from '@/lib/api';
import { getTranscript, useTranscripts } from './api';
import { settled } from './edits';
import { TimeLeft, download } from './Result';
import { readTimes } from './prefs';

/** The transcripts still here, each with its time left. */
export function SavedList({ onOpen, onDelete }: { onOpen: (id: string) => void; onDelete: (t: TranscriptSummaryDto) => void }) {
  const q = useTranscripts();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const items = q.data?.filter((t) => new Date(t.expiresAt).getTime() > Date.now()) ?? [];

  const save = async (id: string, format: 'md' | 'txt') => {
    setBusy(id);
    try {
      await settled(id); // corrections still on their way
      const tr = await getTranscript(id);
      download(tr, format, readTimes(), tr.lines.some((l) => l.v) ? 'both' : 'source');
    } catch (e) {
      toast.error('Chưa tải được', toApiError(e).message);
      void q.refetch();
    } finally {
      setBusy(null);
    }
  };

  if (q.isLoading) return <Skeleton style={{ height: 76, borderRadius: 14 }} />;
  if (q.isError) return <ErrorState description={toApiError(q.error).message} onRetry={() => void q.refetch()} />;
  if (!items.length) return null;
  return (
    <section className="tr-saved" aria-labelledby="tr-saved-h">
      <h2 id="tr-saved-h" className="t-h4">
        Bản đã chuyển <span className="bt-count">{items.length}</span>
      </h2>
      <ul>
        {items.map((t) => (
          <li key={t.id} className="panel tr-item">
            <button type="button" className="tr-item-open" onClick={() => onOpen(t.id)}>
              <span className="tr-file-ic tone-violet" aria-hidden>
                <FileText className="ic" />
              </span>
              <span className="tr-item-text">
                <b>{t.title}</b>
                <small>{t.preview}</small>
              </span>
            </button>
            <p className="tr-item-meta">
              <span className="badge badge-gray num">
                {clockOf(t.seconds)} · {TRANSCRIPT_LANG_LABELS[t.lang]}
              </span>
              <TimeLeft at={t.expiresAt} />
            </p>
            <div className="tr-item-acts">
              <button type="button" className="btn btn-secondary btn-sm" disabled={busy === t.id} onClick={() => void save(t.id, 'md')} aria-label={`Tải “${t.title}” dạng .md`}>
                <Download className="ic ic-sm" /> .md
              </button>
              <button type="button" className="btn btn-secondary btn-sm" disabled={busy === t.id} onClick={() => void save(t.id, 'txt')} aria-label={`Tải “${t.title}” dạng .txt`}>
                <Download className="ic ic-sm" /> .txt
              </button>
              <button type="button" className="icon-btn is-danger" onClick={() => onDelete(t)} aria-label={`Xoá “${t.title}”`} title="Xoá">
                <Trash2 className="ic ic-sm" />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
