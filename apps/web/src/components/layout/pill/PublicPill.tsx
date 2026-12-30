import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Wordmark } from '@/components/ui/Wordmark';
import { useBarTheme } from './barTheme';
import { useFolded } from './useFolded';
import './pill.css';

const item = (wait: number, out: number, from: number) => ({ '--in': `${wait}s`, '--out': `${out}s`, '--d': `${from}px` }) as CSSProperties;

/** The same pill for visitors: the logo, two links and the way in; folded, only the way in is left. */
export function PublicPill({ signedIn }: { signedIn: boolean }) {
  const [theme] = useBarTheme();
  const folded = useFolded();
  return (
    <header className={cn('pz is-public', signedIn && 'is-in', folded && 'is-down')}>
      <div className="pz-isl" data-theme={theme} data-mode={folded ? 'live' : 'wide'}>
        <div className="pz-bar">
          <Link className="pz-m pz-logo" to="/" aria-label="Kaned — trang chủ" style={item(0.22, 0.07, 12)}>
            <Wordmark />
          </Link>
          <nav className="pz-links" aria-label="Chính">
            <a className="pz-m pz-lk" href="#modules" style={item(0.14, 0.08, 12)}>
              Hệ sinh thái
            </a>
            <a className="pz-m pz-lk" href="#subjects-tool" style={item(0.08, 0.08, 12)}>
              Môn học & điều kiện
            </a>
          </nav>
          {!signedIn && (
            <Link className="pz-m pz-lk pz-login" to="/login" style={item(0.1, 0.08, -8)}>
              Đăng nhập
            </Link>
          )}
        </div>
        <span className="pz-kic" aria-hidden>
          <img src="/icons/icon-192.png" alt="" width={48} height={48} />
        </span>
        <Link className="pz-up pz-cta" to={signedIn ? '/app' : '/register'}>
          {signedIn ? (
            <>
              Vào học
              <ArrowRight className="ic ic-sm" aria-hidden />
            </>
          ) : (
            <>
              <span className="pz-long">Tạo tài khoản</span>
              <span className="pz-short">Đăng ký</span>
            </>
          )}
        </Link>
      </div>
    </header>
  );
}
