import { cn } from '@/lib/cn';

/** "Bộ đề mới nhất: FA26": the newest exam term tagged in a deck, worked out by the server. Nothing when untagged. */
export function LatestTerm({ term, className }: { term: string | null | undefined; className?: string }) {
  if (!term) return null;
  return <span className={cn('dk-latest', className)}>Bộ đề mới nhất: {term}</span>;
}
