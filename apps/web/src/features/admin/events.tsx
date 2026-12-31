import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  BadgeCheck,
  Bookmark,
  Bot,
  Download,
  GraduationCap,
  KeyRound,
  Link2,
  LogIn,
  LogOut,
  PenLine,
  Search,
  ShieldCheck,
  ShieldOff,
  ShieldX,
  Star,
  Trash2,
  Upload,
  UserPlus,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import {
  OAUTH_PROVIDER_LABELS,
  TOOL_LABELS,
  TRACKED_TOOLS,
  USER_EVENT_LABELS,
  USER_EVENT_TYPES,
  type OAuthProviderId,
  type TrackedTool,
  clockOf,
  type UserEventDto,
  type UserEventType,
} from '@kaned/shared';
import { FilterBar, TableCheck } from './ui';
import { Picker } from '@/components/ui/Picker';
import { cn } from '@/lib/cn';
import { fmtDateTime, fmtInt, fmtRelative } from '@/lib/format';
import { methodLabel } from './presence';

/* What people did, as the admin reads it: one line per event, the same on a user's page and in the log of everyone. */

export const EVENT_ICON: Record<UserEventType, LucideIcon> = {
  sign_up: UserPlus,
  consent_accepted: ShieldCheck,
  consent_declined: ShieldX,
  sign_in: LogIn,
  sign_out: LogOut,
  password_change: KeyRound,
  provider_link: Link2,
  provider_unlink: Link2,
  search: Search,
  download: Download,
  upload: Upload,
  bookmark: Bookmark,
  review: Star,
  signed_out_by_admin: ShieldOff,
  tool: Wrench,
  kai: Bot,
  grades_save: GraduationCap,
  profile_update: PenLine,
  verify: BadgeCheck,
};

const TOOL_ACTIONS: Record<string, string> = {
  // PDF: the label of the run, already Vietnamese ("ghép PDF", "tách trang").
  read: 'đọc chữ từ ảnh',
  add: 'thêm tài liệu tham khảo',
  copy: 'chép danh mục',
  export_word: 'xuất Word',
  export_bibtex: 'xuất BibTeX',
  new: 'tạo bảng',
  delete: 'xoá',
  export_png: 'xuất PNG',
  export_svg: 'xuất SVG',
  export_file: 'xuất tệp .excalidraw',
  guide: 'tra cứu hướng dẫn cài',
  create: 'tạo',
  edit: 'sửa',
  answer: 'bình chọn',
  withdraw: 'rút bình chọn',
  join: 'vào',
  add_option: 'thêm lựa chọn',
  claim: 'nhận tên',
  duplicate: 'nhân bản',
  close: 'đóng',
  reopen: 'mở lại',
  confirm_time: 'chốt giờ họp',
  remind: 'nhắc mọi người',
  transcribe: 'chuyển thành lời thoại',
  export_md: 'tải .md',
  export_txt: 'tải .txt',
};
const VERIFY_STEPS: Record<string, string> = {
  student: 'nhập mã số sinh viên',
  claim: 'chuyển mã số sinh viên từ tài khoản cũ',
  code: 'nhập mã Kaned',
  invite_code: 'tạo mã giới thiệu',
};
const ERRORS: Record<string, string> = {
  STUDENT_NOT_FOUND: 'không có trong danh sách',
  STUDENT_TAKEN: 'đã thuộc tài khoản khác',
  STUDENT_BLOCKED: 'hồ sơ bị khoá',
  CODE_INVALID: 'mã sai hoặc hết hạn',
  CODE_OWN: 'mã của chính mình',
  TOO_MANY_TRIES: 'thử quá nhiều lần',
  STUDENT_FIRST: 'chưa qua bước 1',
};

const str = (v: unknown) => (v == null ? '' : String(v));
const Meta = ({ children }: { children: ReactNode }) => <span className="ev-meta"> - {children}</span>;
const kb = (n: unknown) => (typeof n === 'number' && n > 0 ? `${fmtInt(Math.round(n / 1024))} KB` : '');

export function eventText(e: UserEventDto): ReactNode {
  const d = e.data;
  const doc = (verb: string) =>
    d.documentId ? (
      <>
        {verb}{' '}
        <Link to={`/admin/documents?open=${str(d.documentId)}`} className="ev-link">
          {d.title ? `“${str(d.title)}”` : 'một tài liệu'}
        </Link>
      </>
    ) : (
      verb
    );
  switch (e.type) {
    case 'sign_in':
      return `Đăng nhập bằng ${methodLabel(d.method)}`;
    case 'sign_up':
      return `Tạo tài khoản bằng ${methodLabel(d.method)}`;
    case 'sign_out':
      return 'Đăng xuất';
    case 'password_change':
      return d.first ? 'Đặt mật khẩu lần đầu' : 'Đổi mật khẩu';
    case 'provider_link':
      return `Liên kết ${OAUTH_PROVIDER_LABELS[d.provider as OAuthProviderId] ?? 'tài khoản'}`;
    case 'provider_unlink':
      return `Bỏ liên kết ${OAUTH_PROVIDER_LABELS[d.provider as OAuthProviderId] ?? 'tài khoản'}`;
    case 'search':
      return (
        <>
          Tìm <b>“{str(d.q)}”</b>
          {d.box ? <Meta>ô “{str(d.box)}”</Meta> : d.via === 'kai' ? <Meta>qua Kai</Meta> : null}
          {d.where ? <Meta>{str(d.where)}</Meta> : null}
          {typeof d.results === 'number' && <Meta>{fmtInt(d.results)} kết quả</Meta>}
        </>
      );
    case 'download':
      return doc('Tải');
    case 'upload':
      return doc('Đăng');
    case 'bookmark':
      return doc(d.saved ? 'Lưu' : 'Bỏ lưu');
    case 'review':
      return doc(`Đánh giá ${str(d.score)} sao cho`);
    case 'signed_out_by_admin':
      return `Bị quản trị viên đăng xuất khỏi ${str(d.sessions || 0)} phiên`;
    case 'consent_accepted':
      return 'Đồng ý lưu ý khi tạo tài khoản';
    case 'consent_declined':
      return 'Không đồng ý lưu ý khi tạo tài khoản';
    case 'kai':
      return (
        <>
          Hỏi Kai <b>“{str(d.q)}”</b>
          {Array.isArray(d.steps) && d.steps.length > 0 && <Meta>{(d.steps as string[]).join('; ')}</Meta>}
          {d.outcome && d.outcome !== 'answered' ? <Meta>{d.outcome === 'stopped' ? 'đã dừng' : `lỗi ${str(d.outcome)}`}</Meta> : null}
        </>
      );
    case 'grades_save':
      return (
        <>
          Lưu bảng điểm{typeof d.rows === 'number' && <Meta>{d.rows} môn</Meta>}
        </>
      );
    case 'profile_update':
      return (
        <>
          Sửa hồ sơ{Array.isArray(d.fields) && <Meta>{(d.fields as string[]).join(', ')}</Meta>}
        </>
      );
    case 'verify':
      return (
        <>
          Xác thực: {VERIFY_STEPS[str(d.step)] ?? str(d.step)}
          {d.studentCode ? <Meta>MSSV {str(d.studentCode)}</Meta> : null}
          {d.code ? <Meta>mã {str(d.code)}</Meta> : null}
          <Meta>{d.ok ? 'thành công' : `không được (${ERRORS[str(d.error)] ?? str(d.error)})`}</Meta>
        </>
      );
    case 'tool': {
      const tool = TOOL_LABELS[d.tool as TrackedTool] ?? str(d.tool);
      const files = Array.isArray(d.files) ? (d.files as string[]) : [];
      return (
        <>
          <b>{tool}</b>: {TOOL_ACTIONS[str(d.action)] ?? str(d.action)}
          {d.title ? <Meta>“{str(d.title)}”</Meta> : null}
          {d.board ? <Meta>bảng “{str(d.board)}”</Meta> : null}
          {d.url ? <Meta>{str(d.url)}</Meta> : null}
          {d.input ? <Meta>“{str(d.input)}”</Meta> : null}
          {files.length > 0 && <Meta>{files.length} tệp: {files.join(', ')}</Meta>}
          {kb(d.bytes) && <Meta>{kb(d.bytes)}</Meta>}
          {typeof d.pages === 'number' && <Meta>{d.pages} trang</Meta>}
          {typeof d.items === 'number' && <Meta>{d.items} mục</Meta>}
          {typeof d.shapes === 'number' && <Meta>{d.shapes} hình</Meta>}
          {typeof d.seconds === 'number' && <Meta>dài {clockOf(d.seconds)}</Meta>}
          {d.lang ? <Meta>ngôn ngữ {str(d.lang)}</Meta> : null}
          {typeof d.answers === 'number' && d.answers > 0 && <Meta>{d.answers} câu trả lời</Meta>}
          {d.slug ? <Meta>/v/{str(d.slug)}</Meta> : null}
        </>
      );
    }
  }
}

export interface EventFilterState {
  type: UserEventType | '';
  tool: TrackedTool | '';
  q: string;
}

/** Kind, tool and words; the words wait until typing stops. */
export function EventFilters({ value, onChange, on = 0, children }: { value: EventFilterState; onChange: (v: EventFilterState) => void; /** How many of `children` are filtering. */ on?: number; children?: ReactNode }) {
  const [q, setQ] = useState(value.q);
  useEffect(() => {
    if (q === value.q) return;
    const t = window.setTimeout(() => onChange({ ...value, q }), 350);
    return () => window.clearTimeout(t);
  }, [q, value, onChange]);
  return (
    <FilterBar className="ev-filters" active={(value.type ? 1 : 0) + on} search={<input className="input ev-q" type="search" placeholder="Từ khoá, tên tệp, câu hỏi, MSSV…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Lọc theo nội dung" />}>
      <Picker className={cn('select', value.type && 'is-on')} value={value.type} onChange={(e) => onChange({ ...value, type: e.target.value as UserEventType | '', tool: e.target.value === 'tool' ? value.tool : '' })} aria-label="Loại hoạt động">
        <option value="">Mọi hoạt động</option>
        {USER_EVENT_TYPES.map((t) => (
          <option key={t} value={t}>
            {USER_EVENT_LABELS[t]}
          </option>
        ))}
      </Picker>
      <Picker className={cn('select', value.tool && 'is-on')} value={value.tool} onChange={(e) => onChange({ ...value, tool: e.target.value as TrackedTool | '', type: e.target.value ? 'tool' : value.type })} aria-label="Công cụ">
        <option value="">Mọi công cụ</option>
        {TRACKED_TOOLS.map((t) => (
          <option key={t} value={t}>
            {TOOL_LABELS[t]}
          </option>
        ))}
      </Picker>
      {children}
    </FilterBar>
  );
}

/** Choosing rows, and deleting one. */
export interface EventPick {
  has: (id: string) => boolean;
  toggle: (id: string) => void;
  onDelete: (e: UserEventDto) => void;
}

export function EventList({ items, withUser = false, pick }: { items: UserEventDto[]; withUser?: boolean; pick?: EventPick }) {
  return (
    <ul className={cn('ev-list', withUser && 'has-user', pick && 'is-pick')}>
      {items.map((e) => {
        const Icon = EVENT_ICON[e.type] ?? Activity;
        const what = `${USER_EVENT_LABELS[e.type] ?? 'mục'}${e.user ? ` của ${e.user.name}` : ''} lúc ${fmtDateTime(e.createdAt)}`;
        return (
          <li key={e.id} className={pick?.has(e.id) ? 'is-selected' : undefined}>
            {pick && <TableCheck checked={pick.has(e.id)} label={`Chọn ${what}`} onChange={() => pick.toggle(e.id)} />}
            <span className={cn('ev-ic', `ev-${e.type}`)}>
              <Icon className="ic" />
            </span>
            <span className="ev-text">
              {withUser && e.user && (
                <Link to={`/admin/users/${e.user.id}?tab=events`} className="ev-who" title={e.user.email}>
                  {e.user.name}
                </Link>
              )}
              {eventText(e)}
            </span>
            {e.ip && <span className="ev-ip ip-text">{e.ip}</span>}
            <time title={fmtDateTime(e.createdAt)}>{withUser ? fmtDateTime(e.createdAt) : fmtRelative(e.createdAt)}</time>
            {pick && (
              <button type="button" className="icon-btn is-danger ev-del" onClick={() => pick.onDelete(e)} aria-label={`Xoá vĩnh viễn ${what}`} title="Xoá vĩnh viễn">
                <Trash2 className="ic ic-sm" />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
