import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Modal } from '@/components/ui/Modal';
import { fmtSize, type TargetId } from './formats';
import { RingPanel } from './RingPanel';
import { useConvert } from './useConvert';
import '../tools/tools.css';
import './convert.css';

/** What the PDF tool already does by itself. */
const SKIP: TargetId[] = ['to-pdf-tool', 'join', 'cut', 'zip'];

/** From the PDF tool: the pages as they are arranged now, lighter or in another format. */
export default function PdfExport({ file, onClose }: { file: File; onClose: () => void }) {
  const c = useConvert('pdf', SKIP);
  const added = useRef(false);
  const { add } = c;
  useEffect(() => {
    if (added.current) return;
    added.current = true;
    add([file]);
  }, [add, file]);
  const item = c.items[0];
  const close = () => {
    c.stop();
    onClose();
  };
  return (
    <Modal open onClose={close} size="md" className="cvq" title="Nén hoặc đổi dạng" description={`${file.name}, ${fmtSize(file.size)}`}>
      {item?.error && (
        <div className="bt-errors" role="alert">
          <p>{item.error.text}</p>
        </div>
      )}
      <RingPanel c={c} onStart={(t) => c.family && void c.run(c.family, t, c.group, c.options)} />
      <p className="cvq-more">
        Cần đổi Word, ảnh hay video? <Link to="/app/tools/convert">Mở Đổi định dạng tệp</Link>
      </p>
    </Modal>
  );
}
