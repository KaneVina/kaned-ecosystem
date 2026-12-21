import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { BookOpenCheck, CalendarDays, GraduationCap, Layers } from 'lucide-react';
import { Wordmark } from '@/components/ui/Wordmark';

/*
 * The right side of the sign-in and sign-up screens: a quiet preview of Kaned (this term's subjects, programme
 * progress, practice, today's classes). Three named cursors draw it in piece by piece, as collaborators would in a
 * design tool, then keep working: now and then one glides to a card and clicks it. All of it is decoration
 * (aria-hidden); with reduced motion the preview is simply there.
 */

const PEOPLE = [
  { name: 'Minh Anh', color: '#7DD3FC' },
  { name: 'Gia Huy', color: '#C4B5FD' },
  { name: 'Thảo Vy', color: '#FCD34D' },
] as const;

const MOVE = 420;
const DWELL = 140;

/** Where an element sits inside `host`, by layout. */
function offsetIn(el: HTMLElement, host: HTMLElement) {
  let x = 0;
  let y = 0;
  let n: HTMLElement | null = el;
  while (n && n !== host) {
    x += n.offsetLeft;
    y += n.offsetTop;
    n = n.offsetParent as HTMLElement | null;
  }
  return { x, y };
}

function useDrawing(stage: React.RefObject<HTMLDivElement>) {
  const [calm] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useLayoutEffect(() => {
    const host = stage.current;
    if (!host || calm) return;
    const parts = [...host.querySelectorAll<HTMLElement>('[data-draw]')];
    const cursors = [...host.querySelectorAll<HTMLElement>('.ac-cursor')];
    if (!parts.length || !cursors.length || !host.offsetWidth) return;
    host.classList.add('is-drawing');
    const timers: number[] = [];
    const anims: Animation[] = [];
    const at = cursors.map((_, k) => [k === 0 ? -40 : host.offsetWidth + 20, host.offsetHeight * (0.2 + k * 0.3)] as [number, number]);
    const glide = (k: number, el: HTMLElement, delay: number) => {
      const o = offsetIn(el, host);
      const tx = o.x + Math.min(48, el.offsetWidth * 0.3);
      const ty = o.y + Math.min(22, el.offsetHeight * 0.4);
      const [x, y] = at[k]!;
      anims.push(cursors[k]!.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: `translate(${tx}px, ${ty}px)` }], { duration: MOVE, delay, easing: 'cubic-bezier(.65, 0, .35, 1)', fill: 'forwards' }));
      at[k] = [tx, ty];
    };
    const click = (k: number, el: HTMLElement) => {
      el.style.setProperty('--ac', PEOPLE[k]!.color);
      cursors[k]!.classList.add('is-click');
      timers.push(window.setTimeout(() => cursors[k]!.classList.remove('is-click'), 220));
    };

    // Drawing: each cursor takes every third part, in order.
    let left = parts.length;
    parts.forEach((el, i) => {
      const k = i % cursors.length;
      const when = 250 + Math.floor(i / cursors.length) * (MOVE + DWELL) + k * 120;
      glide(k, el, when);
      timers.push(
        window.setTimeout(() => {
          click(k, el);
          el.classList.add('is-drawn');
          left -= 1;
          if (left === 0) timers.push(window.setTimeout(idle, 900));
        }, when + MOVE),
      );
    });

    // Then the cursors keep working, one move every couple of seconds, only while the tab is visible.
    let tick = 0;
    const resting: number[] = cursors.map(() => -1);
    function idle() {
      host!.classList.remove('is-drawing');
      for (const p of parts) p.classList.remove('is-drawn');
      const step = () => {
        if (document.visibilityState === 'visible') {
          const k = tick % cursors.length;
          // Never onto a card another cursor is sitting on, so two name tags don't pile up.
          const free = parts.filter((p, i) => !resting.some((r, j) => j !== k && r === i));
          const el = free[Math.floor(Math.random() * free.length)] ?? parts[0]!;
          resting[k] = parts.indexOf(el);
          glide(k, el, 0);
          timers.push(
            window.setTimeout(() => {
              click(k, el);
              el.classList.add('is-poked');
              timers.push(window.setTimeout(() => el.classList.remove('is-poked'), 700));
            }, MOVE),
          );
          tick += 1;
        }
        timers.push(window.setTimeout(step, 1800 + Math.random() * 1400));
      };
      step();
    }

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      anims.forEach((a) => a.cancel());
      host.classList.remove('is-drawing');
      for (const p of parts) p.classList.remove('is-drawn', 'is-poked');
    };
  }, [stage, calm]);
  return calm;
}

export function AuthCanvas() {
  const stage = useRef<HTMLDivElement>(null);
  const calm = useDrawing(stage);
  return (
    <aside className="auth-canvas" aria-hidden>
      <div className="ac-top">
        <Wordmark />
        <span className="ac-chip">Dành cho sinh viên</span>
      </div>
      <div className="ac-copy">
        <h2>Một tài khoản cho cả quá trình học.</h2>
        <p>Môn học, điểm, tài liệu và lịch học của bạn ở cùng một nơi, theo đúng chương trình của trường.</p>
      </div>

      <div className="ac-stage" ref={stage}>
        <div className="ac-window">
          <div className="ac-bar">
            <i />
            <i />
            <i />
            <span>kaned.vercel.app/app</span>
          </div>
          <div className="ac-grid">
            <section className="ac-card ac-term" data-draw>
              <header>
                <GraduationCap className="ic ic-xs" />
                <b>Kỳ này</b>
                <em>Fall 2026</em>
              </header>
              <ul>
                <li>
                  <code>SWR302</code>
                  <span>Yêu cầu phần mềm</span>
                  <mark className="is-on">Đang học</mark>
                </li>
                <li>
                  <code>PRN212</code>
                  <span>Lập trình .NET</span>
                  <mark className="is-on">Đang học</mark>
                </li>
                <li>
                  <code>MLN122</code>
                  <span>Kinh tế chính trị</span>
                  <mark>Học được</mark>
                </li>
              </ul>
            </section>
            <section className="ac-card ac-prog" data-draw>
              <header>
                <BookOpenCheck className="ic ic-xs" />
                <b>Tiến độ chương trình</b>
              </header>
              <p>
                <strong>62%</strong>
                <span>84/136 tín chỉ</span>
              </p>
              <span className="ac-bar-fill">
                <i style={{ width: '62%' } as CSSProperties} />
              </span>
            </section>
            <section className="ac-card ac-deck" data-draw>
              <header>
                <Layers className="ic ic-xs" />
                <b>Luyện đề SWR302</b>
              </header>
              <p>
                <strong>120</strong>
                <span>câu · đã thuộc 68%</span>
              </p>
            </section>
            <section className="ac-card ac-day" data-draw>
              <header>
                <CalendarDays className="ic ic-xs" />
                <b>Hôm nay</b>
              </header>
              <ol>
                <li>
                  <time>07:30</time>
                  <span>SWR302 · BE-208</span>
                </li>
                <li>
                  <time>12:50</time>
                  <span>PRN212 · AL-R105</span>
                </li>
              </ol>
            </section>
          </div>
        </div>
        {!calm &&
          PEOPLE.map((p) => (
            <div key={p.name} className="ac-cursor" style={{ ['--c' as string]: p.color } as CSSProperties}>
              <svg viewBox="0 0 16 16" width="16" height="16">
                <path d="M2 1.5 L13.5 8 L8.3 9.2 L5.9 14.5 Z" fill="var(--c)" stroke="#0B1220" strokeWidth="1.2" strokeLinejoin="round" />
              </svg>
              <span>{p.name}</span>
            </div>
          ))}
      </div>

      <p className="ac-foot">Tài khoản được xác thực bằng mã số sinh viên của trường.</p>
    </aside>
  );
}
