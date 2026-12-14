import { Wrench } from 'lucide-react';
import { Skeleton } from '@/components/ui/Feedback';
import { toApiError } from '@/lib/api';
import { KagitGuide } from './KagitGuide';
import { KagitError } from './KagitError';
import { useKagitGuide } from './api';

/** "Hướng dẫn cài đặt" on a GitHub document's page: the guide for the repository (or folder) it links to. */
export function DocKagit({ url }: { url: string }) {
  const q = useKagitGuide(url);
  return (
    <section className="panel panel-pad kg-docsec" aria-labelledby="kg-doc-h">
      <h2 id="kg-doc-h" className="t-h3">
        <Wrench className="ic ic-sm" /> Hướng dẫn cài đặt
      </h2>
      {q.isLoading ? (
        <div aria-busy="true">
          <Skeleton style={{ height: 40, marginBottom: 10 }} />
          <Skeleton style={{ height: 140 }} />
        </div>
      ) : q.isError ? (
        <KagitError error={toApiError(q.error)} onRetry={() => void q.refetch()} />
      ) : q.data ? (
        <KagitGuide guide={q.data} compact />
      ) : null}
    </section>
  );
}

export default DocKagit;
