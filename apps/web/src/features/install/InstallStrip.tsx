import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { reminderText, type ReminderItem } from '@kaned/shared';
import { cn } from '@/lib/cn';
import { useInstall } from '@/lib/pwa';
import { InstallQr } from './InstallQr';

/* The day on the phone in the picture. It goes through the same wording as the real notification. */
const at = (h: number, m: number) => h * 60 + m;
const item = (kind: ReminderItem['kind'], start: number, name: string, place: string | null = null): ReminderItem => ({ kind, start, end: start, name, detail: null, place, placeLong: null, link: null });
const NOTE = reminderText([item('class', at(7, 0), 'PRN212', 'A506'), item('class', at(9, 30), 'SWP391', 'B203'), item('deadline', at(23, 59), 'nộp Lab 3')]);

/** The block that opens the footer: get Kaned as an app. The phone shows what it is for, the code brings it there. */
export function InstallStrip() {
  const ref = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(false);
  const install = useInstall();

  useEffect(() => {
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setSeen(true);
        io.disconnect();
      },
      { threshold: 0.45 },
    );
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, []);

  return (
    <section className={cn('sf-app', seen && 'is-seen')} ref={ref} aria-labelledby="sf-app-title">
      <div className="sf-app-copy">
        <h2 id="sf-app-title">Cài ứng dụng Kaned</h2>
        <p>Báo lịch mỗi ngày trước buổi đầu tiên 20 phút. Mất mạng vẫn mở được tài liệu, bộ đề và thời khoá biểu đã lưu.</p>
        <div className="sf-app-actions">
          {install && (
            <button type="button" className="btn btn-lg btn-primary" onClick={() => void install()}>
              <Download className="ic ic-sm" />
              Cài lên máy này
            </button>
          )}
          <Link to="/install" className={cn('btn btn-lg', install ? 'sf-btn-ghost' : 'btn-primary')}>
            Xem cách cài
          </Link>
        </div>
        <p className="sf-app-free">Miễn phí, không cần App Store hay CH Play.</p>
      </div>

      <div className="sf-app-phone" aria-hidden>
        <div className="sf-phone">
          <div className="sf-screen">
            <span className="sf-day">Thứ Hai</span>
            <span className="sf-clock">06:40</span>
            <div className="sf-note-in">
              <img src="/icons/icon-192.png" alt="" width={28} height={28} loading="lazy" />
              <div>
                <b>{NOTE.title}</b>
                <p>{NOTE.body}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="sf-app-code">
        <InstallQr ready={seen} />
        <p>Quét bằng máy ảnh để cài lên điện thoại</p>
      </div>
    </section>
  );
}
