import { ErrorState } from '@/components/ui/Feedback';
import type { NormalisedApiError as ApiError } from '@/lib/api';

const time = (iso: string) => new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });

/** Why a guide could not be made: not found, GitHub's rate limit (with the time to try again), GitHub down. */
export function KagitError({ error, onRetry }: { error: ApiError; onRetry?: () => void }) {
  const retryAt = error.fields?.retryAt;
  if (error.code === 'KAGIT_REPO_NOT_FOUND' || error.code === 'KAGIT_BRANCH_NOT_FOUND')
    return <ErrorState title="Không tìm thấy kho mã" description={error.message} />;
  if (error.code === 'KAGIT_RATE_LIMITED' || error.code === 'RATE_LIMITED')
    return (
      <ErrorState
        title="Tạm thời hết lượt đọc GitHub"
        description={retryAt ? `${error.message} Bạn có thể thử lại sau ${time(retryAt)}.` : error.message}
        onRetry={onRetry}
      />
    );
  return <ErrorState title="Chưa soạn được hướng dẫn" description={error.message} onRetry={onRetry} />;
}
