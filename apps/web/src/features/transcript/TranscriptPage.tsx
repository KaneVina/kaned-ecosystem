import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import type { TranscriptSummaryDto } from '@kaned/shared';
import { PageHead } from '@/components/ui/Panel';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/providers/ToastProvider';
import { toApiError } from '@/lib/api';
import { useDeleteTranscript, useRefreshTranscripts, useTranscript } from './api';
import { Composer } from './Composer';
import { JobPanel } from './JobPanel';
import { Result } from './Result';
import { SavedList } from './SavedList';
import { forgetFile, isBusy, resetJob, useJob } from './job';
import '@/features/tools/tools.css';
import './transcript.css';

/** "Video thành lời thoại": a video or sound file → what is said in it, as .md or .txt (?id= opens a saved one). */
export function TranscriptPage() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const id = params.get('id');
  const job = useJob();
  const saved = useTranscript(id);
  const remove = useDeleteTranscript();
  const refresh = useRefreshTranscripts();
  const [target, setTarget] = useState<Pick<TranscriptSummaryDto, 'id' | 'title'> | null>(null);
  const [asking, setAsking] = useState(false);
  const [again, setAgain] = useState<{ file: File; lang: typeof job.lang; translate: boolean } | null>(null);

  // Finished: open the saved copy and let the job go.
  useEffect(() => {
    if (job.phase !== 'done' || !job.id) return;
    refresh();
    if (job.error) toast.error('Đã có lời thoại, nhưng chưa dịch xong', job.error);
    else toast.success(job.stopped ? 'Đã dừng, phần đã nghe được giữ lại' : 'Đã chuyển xong', 'Bản này tự xoá sau 1 ngày.');
    setAgain(null);
    setParams({ id: job.id });
    resetJob();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.phase, job.id]);

  const ask = (t: Pick<TranscriptSummaryDto, 'id' | 'title'>) => {
    setTarget(t);
    setAsking(true);
  };
  const confirm = () => {
    if (!target) return;
    remove.mutate(target.id, {
      onSuccess: () => {
        forgetFile(target.id);
        setAsking(false);
        if (id === target.id) setParams({}, { replace: true });
        toast.success('Đã xoá hẳn bản lời thoại');
      },
      onError: (e) => toast.error('Chưa xoá được', toApiError(e).message),
    });
  };

  return (
    <div className="container bt-page tr-page">
      <PageHead
        crumbs={[{ label: 'Công cụ' }, { label: 'Video thành lời thoại' }]}
        title="Video thành lời thoại"
        description="Gửi một video hoặc tệp tiếng, nhận lại toàn bộ lời nói dạng .md hoặc .txt, có mốc thời gian. Nghe được tiếng Việt và tiếng Anh."
      />
      {id ? (
        saved.isLoading ? (
          <Skeleton style={{ height: 320, borderRadius: 14 }} />
        ) : saved.data ? (
          <Result key={id} tr={saved.data} onBack={() => setParams({})} onDelete={() => ask(saved.data)} />
        ) : toApiError(saved.error).status === 404 ? (
          <EmptyState
            compact
            title="Bản lời thoại này không còn"
            description="Mỗi bản tự xoá hẳn sau 1 ngày, hoặc đã được bạn xoá."
            action={
              <button type="button" className="btn btn-primary" onClick={() => setParams({}, { replace: true })}>
                Chuyển tệp mới
              </button>
            }
          />
        ) : (
          <ErrorState description={toApiError(saved.error).message} onRetry={() => void saved.refetch()} />
        )
      ) : (
        <>
          {isBusy(job.phase) || job.phase === 'error' ? (
            <JobPanel
              job={job}
              onAgain={() => {
                setAgain({ file: job.file!, lang: job.lang, translate: job.translate });
                resetJob();
              }}
            />
          ) : (
            <Composer initial={again} />
          )}
          <SavedList onOpen={(x) => setParams({ id: x })} onDelete={ask} />
        </>
      )}
      <Modal
        open={asking}
        onClose={() => setAsking(false)}
        size="sm"
        title="Xoá bản lời thoại này?"
        description={target ? `“${target.title}” sẽ bị xoá hẳn khỏi Kaned và không lấy lại được. Tệp trên máy bạn không bị ảnh hưởng.` : undefined}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setAsking(false)}>
              Giữ lại
            </button>
            <button type="button" className="btn btn-danger" onClick={confirm} disabled={remove.isPending}>
              <Trash2 className="ic ic-sm" /> Xoá hẳn
            </button>
          </>
        }
      />
    </div>
  );
}

export default TranscriptPage;
