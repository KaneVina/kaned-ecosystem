import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { PageHead } from '@/components/ui/Panel';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/Feedback';
import { toApiError } from '@/lib/api';
import { useTranscript } from './api';
import { Result } from './Result';
import { useRemove } from './useRemove';
import '@/features/tools/tools.css';
import './transcript.css';

const CONVERT = '/app/tools/convert';

/** One saved transcript (?id=), opened from "Đổi định dạng tệp": play it, correct it line by line, translate it. */
export function TranscriptPage() {
  const navigate = useNavigate();
  const id = useSearchParams()[0].get('id');
  const saved = useTranscript(id);
  const back = () => navigate(CONVERT);
  const { ask, dialog } = useRemove(back);
  if (!id) return <Navigate to={CONVERT} replace />;
  return (
    <div className="container bt-page tr-page">
      <PageHead crumbs={[{ label: 'Công cụ' }, { label: 'Đổi định dạng tệp', to: CONVERT }, { label: 'Lời thoại' }]} title="Lời thoại" description="Nghe lại từng câu, sửa chỗ nghe nhầm, dịch, rồi tải về .md hoặc .txt." />
      {saved.isLoading ? (
        <Skeleton style={{ height: 320, borderRadius: 14 }} />
      ) : saved.data ? (
        <Result key={id} tr={saved.data} onBack={back} onDelete={() => ask(saved.data)} />
      ) : toApiError(saved.error).status === 404 ? (
        <EmptyState
          compact
          title="Bản lời thoại này không còn"
          description="Mỗi bản tự xoá hẳn sau 1 ngày, hoặc đã được bạn xoá."
          action={
            <button type="button" className="btn btn-primary" onClick={back}>
              Về Đổi định dạng tệp
            </button>
          }
        />
      ) : (
        <ErrorState description={toApiError(saved.error).message} onRetry={() => void saved.refetch()} />
      )}
      {dialog}
    </div>
  );
}

export default TranscriptPage;
