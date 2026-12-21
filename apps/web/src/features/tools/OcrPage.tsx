import { useSearchParams } from 'react-router-dom';
import { FileQuestion, ScanText } from 'lucide-react';
import { PageHead } from '@/components/ui/Panel';
import { ImageToText } from './ImageToText';
import { ExamToDeck } from './ExamToDeck';
import './tools.css';

const MODES = [
  { id: 'chu', label: 'Ảnh thành chữ', icon: ScanText },
  { id: 'bo-de', label: 'Ảnh đề thành bộ đề', icon: FileQuestion },
] as const;
type Mode = (typeof MODES)[number]['id'];

/** "Chuyển đổi ảnh": plain OCR in the browser, or exam images to a deck file with the Kaned extension. */
export function OcrPage() {
  const [params, setParams] = useSearchParams();
  const mode: Mode = params.get('kieu') === 'bo-de' ? 'bo-de' : 'chu';
  const go = (m: Mode) => setParams(m === 'chu' ? {} : { kieu: m }, { replace: true });

  return (
    <div className="container bt-page">
      <PageHead
        crumbs={[{ label: 'Công cụ' }, { label: 'Chuyển đổi ảnh' }]}
        title="Chuyển đổi ảnh"
        description="Lấy chữ từ ảnh chụp, hoặc chuyển ảnh đề trên FuExam thành file bộ đề .md. Ảnh được đọc ngay trên máy của bạn."
      />
      <div className="tabs" role="tablist" aria-label="Kiểu chuyển đổi">
        {MODES.map((m, i) => (
          <button
            key={m.id}
            type="button"
            role="tab"
            id={`cv-tab-${m.id}`}
            aria-controls={`cv-panel-${m.id}`}
            aria-selected={mode === m.id}
            tabIndex={mode === m.id ? 0 : -1}
            onClick={() => go(m.id)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
              const next = MODES[(i + 1) % MODES.length]!;
              go(next.id);
              document.getElementById(`cv-tab-${next.id}`)?.focus();
            }}
          >
            <m.icon className="ic ic-sm" aria-hidden />
            {m.label}
          </button>
        ))}
      </div>
      {/* Both stay mounted, so switching tabs keeps the images and the text already read. */}
      <div id="cv-panel-chu" role="tabpanel" aria-labelledby="cv-tab-chu" className="cv-panel" hidden={mode !== 'chu'}>
        <ImageToText active={mode === 'chu'} />
      </div>
      <div id="cv-panel-bo-de" role="tabpanel" aria-labelledby="cv-tab-bo-de" className="cv-panel" hidden={mode !== 'bo-de'}>
        <ExamToDeck />
      </div>
    </div>
  );
}

export default OcrPage;
