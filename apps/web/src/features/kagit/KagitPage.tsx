import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { GitBranch, Search } from 'lucide-react';
import { parseKagitUrl } from '@kaned/shared';
import { PageHead } from '@/components/ui/Panel';
import { EmptyState, Skeleton } from '@/components/ui/Feedback';
import { toApiError } from '@/lib/api';
import { KagitGuide } from './KagitGuide';
import { KagitError } from './KagitError';
import { useKagitGuide } from './api';

const EXAMPLES = ['github.com/sindresorhus/slugify', 'github.com/KaneVina/kaned-ecosystem'];

/** KaGit: paste a public GitHub repository, get its setup guide. The link (?repo=) can be shared. */
export function KagitPage() {
  const [params, setParams] = useSearchParams();
  const repo = params.get('repo');
  const [input, setInput] = useState(repo ?? '');
  const [invalid, setInvalid] = useState(false);
  useEffect(() => setInput(repo ?? ''), [repo]);
  const q = useKagitGuide(repo);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const ref = parseKagitUrl(input);
    setInvalid(!ref);
    if (!ref) return;
    const clean = `github.com/${ref.owner}/${ref.repo}${ref.ref ? `/tree/${ref.ref}${ref.path ? `/${ref.path}` : ''}` : ''}`;
    setParams({ repo: clean });
  };

  return (
    <div className="container kg-page">
      <PageHead
        crumbs={[{ label: 'Công cụ' }, { label: 'KaGit' }]}
        title="KaGit: cài đặt dự án GitHub"
        description="Dán đường dẫn một kho mã GitHub công khai, KaGit đọc các tệp của dự án và soạn hướng dẫn cài đặt cho Windows, macOS và Linux."
      />
      <form className="kg-form" onSubmit={submit} role="search">
        <label htmlFor="kg-url" className="sr-only">
          Đường dẫn kho mã GitHub
        </label>
        <div className="kg-input">
          <GitBranch className="ic ic-sm" aria-hidden />
          <input
            id="kg-url"
            className="input"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setInvalid(false);
            }}
            placeholder="https://github.com/owner/repo"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? 'kg-url-err' : undefined}
          />
        </div>
        <button type="submit" className="btn btn-primary" disabled={q.isFetching}>
          <Search className="ic ic-sm" />
          Soạn hướng dẫn
        </button>
        {invalid && (
          <p id="kg-url-err" className="kg-form-err" role="alert">
            Chưa đúng địa chỉ kho GitHub. Ví dụ: https://github.com/owner/repo
          </p>
        )}
      </form>

      {!repo ? (
        <EmptyState
          title="Dán một kho mã để bắt đầu"
          description="KaGit chỉ đọc tệp công khai (README, package.json, Dockerfile…) và không chạy mã nào của dự án."
          action={
            <div className="kg-examples">
              {EXAMPLES.map((x) => (
                <button key={x} type="button" className="btn btn-secondary btn-sm" onClick={() => setParams({ repo: x })}>
                  {x.replace('github.com/', '')}
                </button>
              ))}
            </div>
          }
        />
      ) : q.isLoading ? (
        <div className="kg-loading" aria-busy="true" aria-live="polite">
          <p>Đang đọc các tệp của kho mã…</p>
          <Skeleton style={{ height: 44 }} />
          <Skeleton style={{ height: 120 }} />
          <Skeleton style={{ height: 220 }} />
        </div>
      ) : q.isError ? (
        <KagitError error={toApiError(q.error)} onRetry={() => void q.refetch()} />
      ) : q.data ? (
        <KagitGuide guide={q.data} />
      ) : null}
    </div>
  );
}

export default KagitPage;
