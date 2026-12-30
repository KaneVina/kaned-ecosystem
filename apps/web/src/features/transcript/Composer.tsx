import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, AudioLines, FileVideo, HardDriveDownload, ShieldCheck, X } from 'lucide-react';
import { TRANSCRIPT_LANGS, TRANSCRIPT_LANG_LABELS, TRANSCRIPT_LIMITS, type TranscriptLang } from '@kaned/shared';
import { DropZone } from '@/features/tools/DropZone';
import { useSentFiles } from '@/features/tools/handoff';
import { fmtBytes } from '@/lib/format';
import { modelMB, modelReady } from './engine/models';
import { startJob, targetLabel } from './job';

const EXTENSIONS = ['.mp4', '.m4v', '.mov', '.webm', '.mkv', '.mp3', '.m4a', '.wav', '.aac', '.ogg', '.opus', '.flac', '.ts'];
const known = (f: File) => /^(video|audio)\//.test(f.type) || EXTENSIONS.some((x) => f.name.toLowerCase().endsWith(x));
export const isSoundOnly = (f: File) => f.type.startsWith('audio/') || /\.(mp3|m4a|wav|aac|ogg|opus|flac)$/i.test(f.name);

/** Pick a file, say what language it is in, start. */
export function Composer({ initial }: { initial?: { file: File; lang: TranscriptLang; translate: boolean } | null }) {
  const [file, setFile] = useState<File | null>(initial?.file ?? null);
  const [lang, setLang] = useState<TranscriptLang>(initial?.lang ?? 'vi');
  const [translate, setTranslate] = useState(initial?.translate ?? false);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState<boolean | null>(null);

  useEffect(() => {
    let on = true;
    void modelReady(lang).then((r) => on && setReady(r));
    return () => void (on = false);
  }, [lang]);

  const pick = useCallback((files: File[]) => {
    const f = files[0]!;
    if (!known(f)) return setError(`“${f.name}” không phải video hay tệp tiếng. Chọn tệp .mp4, .mov, .webm, .mkv, .mp3, .m4a hoặc .wav.`);
    if (f.size > TRANSCRIPT_LIMITS.fileBytes) return setError(`“${f.name}” lớn hơn 4 GB. Cắt nhỏ hoặc xuất riêng phần tiếng rồi chọn lại.`);
    if (!f.size) return setError(`“${f.name}” là tệp rỗng.`);
    setError(files.length > 1 ? 'Mỗi lần chuyển một tệp, nên chỉ lấy tệp đầu tiên.' : null);
    setFile(f);
  }, []);
  useSentFiles('/app/tools/transcript', pick);

  const Icon = file && isSoundOnly(file) ? AudioLines : FileVideo;
  return (
    <section className="tr-compose" aria-label="Chọn tệp">
      {!file ? (
        <DropZone accept={`video/*,audio/*,${EXTENSIONS.join(',')}`} multiple={false} onFiles={pick} title="Kéo thả hoặc chọn video, tệp tiếng" hint={`Video .mp4, .mov, .webm, .mkv hoặc tệp tiếng .mp3, .m4a, .wav. Dài tối đa ${TRANSCRIPT_LIMITS.seconds / 3600} giờ.`} />
      ) : (
        <div className="panel tr-card">
          <div className="tr-file">
            <span className="tr-file-ic tone-violet" aria-hidden>
              <Icon className="ic" />
            </span>
            <div className="tr-file-text">
              <b title={file.name}>{file.name}</b>
              <small>{fmtBytes(file.size)}</small>
            </div>
            <button type="button" className="icon-btn" aria-label="Bỏ tệp này" onClick={() => setFile(null)}>
              <X className="ic ic-sm" />
            </button>
          </div>
          <div className="tr-options">
            <div className="tr-option">
              <span id="tr-lang">
                <b>Tiếng nói trong tệp</b>
                <small>Chọn đúng thì lời thoại mới chính xác</small>
              </span>
              <div className="seg" role="group" aria-labelledby="tr-lang">
                {TRANSCRIPT_LANGS.map((l) => (
                  <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)}>
                    {TRANSCRIPT_LANG_LABELS[l]}
                  </button>
                ))}
              </div>
            </div>
            <label className="tr-option">
              <span>
                <b>Kèm bản dịch {targetLabel(lang)}</b>
                <small>Xem song song với bản gốc. Riêng phần chữ được gửi tới Google Dịch.</small>
              </span>
              <input type="checkbox" className="switch" checked={translate} onChange={(e) => setTranslate(e.target.checked)} />
            </label>
          </div>
          <div className="tr-go">
            <p className="tr-note">
              {ready === false && (
                <>
                  <HardDriveDownload className="ic ic-sm" aria-hidden /> Lần đầu cần tải bộ nhận dạng {lang === 'vi' ? 'tiếng Việt' : 'tiếng Anh'} ({modelMB(lang)} MB), những lần sau dùng ngay.
                </>
              )}
            </p>
            <button type="button" className="btn btn-primary" onClick={() => void startJob(file, { lang, translate })}>
              Chuyển thành lời thoại <ArrowRight className="ic ic-sm" />
            </button>
          </div>
        </div>
      )}
      {error && (
        <div className="bt-errors" role="alert">
          <p>{error}</p>
        </div>
      )}
      <p className="tr-private">
        <ShieldCheck className="ic ic-sm" aria-hidden /> Tệp được nhận dạng ngay trên máy bạn, không tải lên đâu cả. Kaned chỉ giữ phần chữ trong 1 ngày rồi xoá hẳn.
      </p>
    </section>
  );
}
