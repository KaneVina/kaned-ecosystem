import { useLayoutEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { X } from 'lucide-react';
import { http } from '@/lib/api';
import { useMobileShell } from '@/lib/mobileShell';
import { QUOTES, nextQuote } from './quotes';

const KEY = 'kaned.announcement.closed';
const QUOTES_KEY = 'kaned.quotes.closed';
/** Pixels per second: slow enough to read a long quote comfortably. */
const SPEED = 55;

const readClosed = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
const readQuotesClosed = () => {
  try {
    return sessionStorage.getItem(QUOTES_KEY) === '1';
  } catch {
    return false;
  }
};

/** Immersive pages that show no bar: the shrine fills the whole screen. */
const BARE = ['/mieu'];

/**
 * A line scrolling right to left across the top of every page (but the immersive ones). Each pass shows a
 * random quote about learning; when the API has an announcement, it takes every
 * other pass. Closing hides the announcement for good and the quotes for this visit.
 * Where the header is the pill it says the quotes itself, so only announcements come here.
 */
export function AnnouncementBar() {
  const { pathname } = useLocation();
  const [closed, setClosed] = useState(readClosed);
  const [quotesClosed, setQuotesClosed] = useState(readQuotesClosed);
  const [quote, setQuote] = useState(() => nextQuote(null));
  const [pass, setPass] = useState(0);
  const textRef = useRef<HTMLSpanElement>(null);
  const { data } = useQuery({
    queryKey: ['announcement'],
    queryFn: async () => (await http.get<{ id: string; text: string } | null>('/announcement')).data,
    refetchInterval: 20_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    staleTime: 0,
    retry: false,
  });

  const notice = data?.text && closed !== data.id ? data : null;
  const mobile = useMobileShell();
  const pill = pathname === '/' || (pathname.startsWith('/app') && !mobile);
  const noQuotes = quotesClosed || pill;
  const showNotice = Boolean(notice) && (noQuotes || pass % 2 === 0);
  const visible = showNotice || !noQuotes;
  const [text, author] = QUOTES[quote]!;

  // A constant speed, whatever the length of the line.
  useLayoutEffect(() => {
    const el = textRef.current;
    if (el) el.style.animationDuration = `${Math.max(12, el.offsetWidth / SPEED)}s`;
  });

  if (!visible || BARE.includes(pathname)) return null;

  const advance = () => {
    if (!showNotice) setQuote((q) => nextQuote(q));
    setPass((p) => p + 1);
  };
  const close = () => {
    try {
      if (showNotice && notice) localStorage.setItem(KEY, notice.id);
      else sessionStorage.setItem(QUOTES_KEY, '1');
    } catch {
      /* private mode: closes for this visit only */
    }
    if (showNotice && notice) setClosed(notice.id);
    else setQuotesClosed(true);
  };
  const line = showNotice ? notice!.text : `“${text}” — ${author}`;

  return (
    <div className={showNotice ? 'announce' : 'announce is-quote'} role="status">
      <div className="announce-track" aria-hidden>
        <span ref={textRef} className="announce-text" key={`${pass}`} onAnimationEnd={advance}>
          {showNotice ? (
            line
          ) : (
            <>
              <q>{text}</q>
              <cite>{author}</cite>
            </>
          )}
        </span>
      </div>
      <span className="sr-only">{line}</span>
      <button type="button" className="announce-x" aria-label={showNotice ? 'Tắt thông báo' : 'Ẩn câu trích dẫn'} onClick={close}>
        <X className="ic ic-sm" />
      </button>
    </div>
  );
}
