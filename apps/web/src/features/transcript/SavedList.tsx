import { useState } from 'react';
import { Download, FileText, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { TRANSCRIPT_LANG_LABELS, clockOf } from '@kaned/shared';
import { useToast } from '@/providers/ToastProvider';
import { toApiError } from '@/lib/api';
import { getTranscript, useTranscripts } from './api';
import { settled } from './edits';
import { TimeLeft, download } from './Result';
import { readTimes } from './prefs';
import { useRemove } from './useRemove';
import './transcript.css';

/** The transcripts still kept on Kaned, each with its time left. Nothing at all when there are none, or no network. */
export function SavedList() {
  const navigate = useNavigate();
  const { ask, dialog } = useRemove();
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

  if (!items.length) return dialog;
  return (
    <section className="tr-saved" aria-labelledby="tr-saved-h">
      <h2 id="tr-saved-h" className="t-h4">
        Lời thoại đã lưu <span className="bt-count">{items.length}</span>
      </h2>
      <ul>
        {items.map((t) => (
          <li key={t.id} className="panel tr-item">
            <button type="button" className="tr-item-open" onClick={() => navigate(`/app/tools/convert/transcript?id=${t.id}`)}>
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
              <button type="button" className="icon-btn is-danger" onClick={() => ask(t)} aria-label={`Xoá “${t.title}”`} title="Xoá">
                <Trash2 className="ic ic-sm" />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {dialog}
    </section>
  );
}

export default SavedList;
