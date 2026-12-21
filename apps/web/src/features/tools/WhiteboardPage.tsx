import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileJson, ImageDown, Pencil, Plus, Trash2 } from 'lucide-react';
import { Excalidraw, MainMenu, exportToBlob, exportToSvg, languages, serializeAsJSON } from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import '@excalidraw/excalidraw/index.css';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/providers/ToastProvider';
import { saveBlob } from './DropZone';
import './tools.css';
import { isExpired } from '@/lib/toolStore';
import { logTool } from '@/lib/track';
import { Picker } from '@/components/ui/Picker';

// Excalidraw lists only languages it counts as 85% translated; its Vietnamese is about half done, so it is added
// here: the translated half shows in Vietnamese, the rest falls back to English.
if (!languages.some((l) => l.code === 'vi-VN')) languages.push({ code: 'vi-VN', label: 'Tiếng Việt' });

// Excalidraw's fonts are served by Kaned, not a CDN (see vite.config.ts vendorAssets).
(window as unknown as { EXCALIDRAW_ASSET_PATH: string }).EXCALIDRAW_ASSET_PATH = '/vendor/excalidraw/';

interface Board {
  id: string;
  name: string;
  updatedAt: number;
}
const LIST = 'kaned.boards';
const sceneKey = (id: string) => `kaned.board.${id}`;

/** When a board was made: its id is `b` + the time in base 36. */
export const boardMadeAt = (b: Board) => {
  const t = parseInt(b.id.slice(1), 36);
  return Number.isFinite(t) && t > 1e12 ? t : b.updatedAt;
};

/** The boards in this browser; any older than 3 days is deleted for good on the way (lib/toolStore). */
function readList(): Board[] {
  try {
    const v = JSON.parse(localStorage.getItem(LIST) ?? '[]') as Board[];
    const all = Array.isArray(v) ? v : [];
    const keep = all.filter((b) => !isExpired(boardMadeAt(b)));
    if (keep.length !== all.length) {
      for (const b of all) if (!keep.includes(b)) localStorage.removeItem(sceneKey(b.id));
      localStorage.setItem(LIST, JSON.stringify(keep));
    }
    return keep;
  } catch {
    return [];
  }
}
function readScene(id: string) {
  try {
    return JSON.parse(localStorage.getItem(sceneKey(id)) ?? 'null') as { elements: unknown[]; appState?: Record<string, unknown>; files?: Record<string, unknown> } | null;
  } catch {
    return null;
  }
}
const newBoard = (n: number): Board => ({ id: `b${Date.now().toString(36)}`, name: `Bảng ${n}`, updatedAt: Date.now() });
const isDark = () => document.documentElement.classList.contains('amb-page') || document.documentElement.dataset.theme === 'dark';

/**
 * "Bảng trắng": Excalidraw for one person, in Vietnamese, autosaved in this browser. Several boards, export to PNG,
 * SVG or an .excalidraw file. No sharing or live collaboration.
 */
export function WhiteboardPage() {
  const toast = useToast();
  const [boards, setBoards] = useState<Board[]>(() => {
    const l = readList();
    return l.length ? l : [newBoard(1)];
  });
  const [current, setCurrent] = useState(() => boards.sort((a, b) => b.updatedAt - a.updatedAt)[0]!.id);
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const timer = useRef<number>();
  const pageRef = useRef<HTMLDivElement>(null);
  // Fill the screen below the header (and the announcement bar, when shown).
  useEffect(() => {
    const fit = () => pageRef.current?.style.setProperty('--wb-top', `${Math.max(0, pageRef.current.getBoundingClientRect().top + window.scrollY)}px`);
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  const initial = useMemo(() => {
    const s = readScene(current);
    return s ? { elements: s.elements, appState: { ...(s.appState ?? {}), collaborators: new Map() }, files: s.files } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  useEffect(() => {
    try {
      localStorage.setItem(LIST, JSON.stringify(boards));
    } catch {
      /* handled with the scene save below */
    }
  }, [boards]);

  const save = useCallback(
    (elements: readonly unknown[], appState: Record<string, unknown>, files: Record<string, unknown>) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        try {
          const { viewBackgroundColor, gridSize, zoom, scrollX, scrollY } = appState as Record<string, unknown>;
          localStorage.setItem(sceneKey(current), JSON.stringify({ elements, appState: { viewBackgroundColor, gridSize, zoom, scrollX, scrollY }, files }));
          setBoards((bs) => bs.map((b) => (b.id === current ? { ...b, updatedAt: Date.now() } : b)));
          setSaveError(false);
        } catch {
          setSaveError(true);
        }
      }, 800);
    },
    [current],
  );
  useEffect(() => () => window.clearTimeout(timer.current), [current]);

  const exportPng = async () => {
    if (!api) return;
    const blob = await exportToBlob({ elements: api.getSceneElements(), appState: { ...api.getAppState(), exportBackground: true }, files: api.getFiles(), mimeType: 'image/png' });
    saveBlob(blob, `${boards.find((b) => b.id === current)?.name ?? 'bang'}.png`);
    logTool('whiteboard', 'export_png', { board: boards.find((b) => b.id === current)?.name ?? null, shapes: api.getSceneElements().length });
  };
  const exportSvg = async () => {
    if (!api) return;
    const svg = await exportToSvg({ elements: api.getSceneElements(), appState: { ...api.getAppState(), exportBackground: true }, files: api.getFiles() });
    saveBlob(new Blob([svg.outerHTML], { type: 'image/svg+xml' }), `${boards.find((b) => b.id === current)?.name ?? 'bang'}.svg`);
    logTool('whiteboard', 'export_svg', { board: boards.find((b) => b.id === current)?.name ?? null, shapes: api.getSceneElements().length });
  };
  const exportFile = () => {
    if (!api) return;
    const json = serializeAsJSON(api.getSceneElements(), api.getAppState(), api.getFiles(), 'local');
    saveBlob(new Blob([json], { type: 'application/json' }), `${boards.find((b) => b.id === current)?.name ?? 'bang'}.excalidraw`);
    logTool('whiteboard', 'export_file', { board: boards.find((b) => b.id === current)?.name ?? null, shapes: api.getSceneElements().length });
  };
  const rename = () => {
    const b = boards.find((x) => x.id === current);
    const name = window.prompt('Tên bảng', b?.name)?.trim();
    if (name) setBoards((bs) => bs.map((x) => (x.id === current ? { ...x, name: name.slice(0, 60) } : x)));
  };
  const remove = () => {
    try {
      localStorage.removeItem(sceneKey(current));
    } catch {
      /* nothing saved */
    }
    const rest = boards.filter((b) => b.id !== current);
    const next = rest.length ? rest : [newBoard(1)];
    setBoards(next);
    setCurrent(next[0]!.id);
    setConfirmDelete(false);
    toast.info('Đã xoá bảng');
    logTool('whiteboard', 'delete', { board: boards.find((b) => b.id === current)?.name ?? null });
  };

  return (
    <div className="wb-page" ref={pageRef}>
      <div className="wb-bar container">
        <h1 className="wb-title">Bảng trắng</h1>
        <label className="sr-only" htmlFor="wb-pick">
          Chọn bảng
        </label>
        <Picker id="wb-pick" className="select" value={current} onChange={(e) => setCurrent(e.target.value)}>
          {boards.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Picker>
        <button type="button" className="icon-btn" aria-label="Đổi tên bảng" title="Đổi tên" onClick={rename}>
          <Pencil className="ic ic-sm" />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Bảng mới"
          title="Bảng mới"
          onClick={() => {
            const b = newBoard(boards.length + 1);
            logTool('whiteboard', 'new', { board: b.name });
            setBoards((bs) => [b, ...bs]);
            setCurrent(b.id);
          }}
        >
          <Plus className="ic ic-sm" />
        </button>
        <button type="button" className="icon-btn" aria-label="Xoá bảng" title="Xoá bảng" onClick={() => setConfirmDelete(true)}>
          <Trash2 className="ic ic-sm" />
        </button>
        <span className="spacer" />
        {saveError ? (
          <span className="wb-save is-err" role="alert">
            Bộ nhớ trình duyệt đầy, chưa lưu được. Hãy tải tệp về.
          </span>
        ) : (
          <span className="wb-save">Tự lưu trên trình duyệt này, xóa sau 3 ngày</span>
        )}
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void exportPng()} disabled={!api}>
          <ImageDown className="ic ic-sm" /> PNG
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void exportSvg()} disabled={!api}>
          <Download className="ic ic-sm" /> SVG
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={exportFile} disabled={!api}>
          <FileJson className="ic ic-sm" /> Tệp
        </button>
      </div>
      <div className="wb-canvas">
        <Excalidraw
          key={current}
          excalidrawAPI={setApi}
          initialData={initial as never}
          langCode="vi-VN"
          theme={isDark() ? 'dark' : 'light'}
          onChange={(els, st, files) => save(els, st as unknown as Record<string, unknown>, files as unknown as Record<string, unknown>)}
          UIOptions={{ canvasActions: { loadScene: true, saveToActiveFile: false, export: { saveFileToDisk: true } } }}
        >
          <BoardMenu />
        </Excalidraw>
      </div>
      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        size="sm"
        title="Xoá bảng này?"
        description={`“${boards.find((b) => b.id === current)?.name}” sẽ bị xoá khỏi trình duyệt và không khôi phục được.`}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setConfirmDelete(false)}>
              Giữ lại
            </button>
            <button type="button" className="btn btn-danger" onClick={remove}>
              Xoá bảng
            </button>
          </>
        }
      />
    </div>
  );
}

export default WhiteboardPage;

/**
 * Excalidraw 0.18.1's default menu (DefaultMainMenu in the package), item for item and in the same order, without
 * the "Excalidraw links" group (GitHub, Follow us, Discord) and the separator before it. SaveToActiveFile still hides
 * itself because UIOptions turns it off; Export and SaveAsImage are on, as in the default for these UIOptions.
 */
function BoardMenu() {
  return (
    <MainMenu>
      <MainMenu.DefaultItems.LoadScene />
      <MainMenu.DefaultItems.SaveToActiveFile />
      <MainMenu.DefaultItems.Export />
      <MainMenu.DefaultItems.SaveAsImage />
      <MainMenu.DefaultItems.SearchMenu />
      <MainMenu.DefaultItems.Help />
      <MainMenu.DefaultItems.ClearCanvas />
      <MainMenu.Separator />
      <MainMenu.DefaultItems.ToggleTheme />
      <MainMenu.DefaultItems.ChangeCanvasBackground />
    </MainMenu>
  );
}
