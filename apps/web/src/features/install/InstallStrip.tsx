import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useInstall } from '@/lib/pwa';
import { InstallPhone } from './InstallPhone';
import { InstallQr } from './InstallQr';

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
      { threshold: 0.1 },
    );
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, []);

  return (
    <section className="sf-app" ref={ref} aria-labelledby="sf-app-title">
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

      <InstallPhone />

      <div className="sf-app-code">
        <InstallQr ready={seen} />
        <p>Quét bằng máy ảnh để cài lên điện thoại</p>
      </div>
    </section>
  );
}
