import { useEffect, useState } from 'react';
import { InviteCodeButton } from './AdminVerify';
import { useOnChange, usePageParams } from '@/lib/usePageParams';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ACTIVITY_FILTERS, ACTIVITY_FILTER_LABELS, OAUTH_PROVIDER_LABELS, ROLES, ROLE_LABELS, type ActivityFilter, type AdminUserDto, type Role } from '@kaned/shared';
import { Avatar } from '@/components/ui/Avatar';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { toApiError } from '@/lib/api';
import { fmtDate, fmtInt } from '@/lib/format';
import { cn } from '@/lib/cn';
import { useOnlineUsers, useSetRole, useUniversitiesAdmin, useUsersAdmin } from './api';
import { Presence } from './presence';
import { AdminHead, ConfirmDialog, EmptyBlock, EmptyRow, FilterBar, Pager, RoleBadge, SearchBox, Swatch, TableSkeleton, useDebounced, type ConfirmState } from './ui';
import { SearchX } from 'lucide-react';
import { useAdminCrumbs } from './AdminShell';
import { Picker } from '@/components/ui/Picker';

const SIZES = [25, 50, 100] as const;

export function UsersPage() {
  const { user: me } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState('');
  const query = useDebounced(q);
  const [role, setRole] = useState<Role | ''>('');
  const [universityId, setUniversityId] = useState('');
  const { page, size, setPage, setSize } = usePageParams('admin-users', SIZES, 25);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const activity = (ACTIVITY_FILTERS as readonly string[]).includes(params.get('activity') ?? '') ? (params.get('activity') as ActivityFilter) : undefined;
  const setActivity = (a?: ActivityFilter) => setParams(a ? { activity: a } : {}, { replace: true });
  const { data, isLoading } = useUsersAdmin({
    q: query || undefined,
    role: role || undefined,
    universityId: universityId || undefined,
    activity,
    page,
    pageSize: size,
  });
  const { data: online } = useOnlineUsers();
  const { data: universities = [] } = useUniversitiesAdmin();
  const setUserRole = useSetRole();
  useAdminCrumbs([{ label: 'Người dùng' }]);
  useOnChange(() => setPage(1), [query, role, universityId, activity]);

  const change = (u: AdminUserDto, next: Role) => {
    if (next === u.role) return;
    const run = () =>
      setUserRole.mutateAsync({ id: u.id, role: next }).then(
        () => toast.success('Đã đổi quyền', `${u.name}: ${ROLE_LABELS[next].vi}`),
        (e) => {
          toast.error('Không đổi được quyền', toApiError(e).message);
          throw e;
        },
      );
    if (next === 'ADMIN' || u.role === 'ADMIN') {
      setConfirm({
        title: next === 'ADMIN' ? `Cấp quyền quản trị cho ${u.name}?` : `Thu hồi quyền quản trị của ${u.name}?`,
        body:
          next === 'ADMIN'
            ? 'Quản trị viên sửa được mọi trường, môn, chương trình, tài liệu và quyền của người khác.'
            : `${u.name} sẽ trở thành ${ROLE_LABELS[next].vi.toLowerCase()} và không vào được phần quản trị học vụ nữa.`,
        confirmLabel: next === 'ADMIN' ? 'Cấp quyền' : 'Thu hồi',
        run,
      });
    } else void run().catch(() => undefined);
  };

  const items = data?.items ?? [];

  return (
    <>
      <AdminHead title="Người dùng" count={data?.total} description="Quản trị viên sửa được mọi thứ; kiểm duyệt viên chỉ duyệt, sửa và gỡ tài liệu." actions={me?.role === 'ADMIN' ? <InviteCodeButton /> : undefined} />
      <section className="adm-panel">
        <div className="adm-tabs" role="tablist" aria-label="Hoạt động">
          {([undefined, ...ACTIVITY_FILTERS] as const).map((a) => (
            <button key={a ?? 'all'} type="button" role="tab" className="adm-tab" aria-selected={activity === a} onClick={() => setActivity(a)}>
              {a === 'online' && <span className="pres-dot" aria-hidden />}
              {a ? ACTIVITY_FILTER_LABELS[a] : 'Tất cả'}
              {a === 'online' && <span className="n">{online?.length ?? '–'}</span>}
            </button>
          ))}
        </div>
        <FilterBar active={[role, universityId].filter(Boolean).length} search={<SearchBox value={q} onChange={setQ} placeholder="Tìm theo tên hoặc email…" />}>
          <Picker className="select" value={role} onChange={(e) => setRole(e.target.value as Role | '')} aria-label="Quyền">
            <option value="">Mọi quyền</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r].vi}
              </option>
            ))}
          </Picker>
          <Picker className="select" value={universityId} onChange={(e) => setUniversityId(e.target.value)} aria-label="Trường">
            <option value="">Mọi trường</option>
            {universities.map((u) => (
              <option key={u.id} value={u.id}>
                {u.code}
              </option>
            ))}
          </Picker>
        </FilterBar>
        <div className="adm-table-wrap">
          <table className="adm-table is-clickable">
            <thead>
              <tr>
                <th>Người dùng</th>
                <th>Hoạt động</th>
                <th>Trường · ngành</th>
                <th className="num">Đã đăng</th>
                <th className="num">Đã lưu</th>
                <th>Tham gia</th>
                <th>Quyền</th>
              </tr>
            </thead>
            {isLoading ? (
              <TableSkeleton cols={7} />
            ) : !items.length ? (
              <EmptyRow cols={7}>
                <EmptyBlock icon={SearchX} title="Không có người dùng khớp" text="Thử bỏ bộ lọc hoặc tìm bằng từ khác." />
              </EmptyRow>
            ) : (
              <tbody>
                {items.map((u) => (
                  <tr key={u.id} onClick={() => navigate(`/admin/users/${u.id}`)}>
                    <td>
                      <div className="cell">
                        <Avatar name={u.name} src={u.avatarUrl} size="sm" />
                        <div>
                          <span className="cell-title">
                            {u.name} {u.id === me?.id && <span className="chip-x" style={{ marginLeft: 6 }}>Bạn</span>}
                            {u.bannedAt && <span className="adm-banned">Đã khoá</span>}
                          </span>
                          <span className="cell-sub u-mail">
                            {u.email}
                            {u.signInMethods.length > 0 && (
                              <span className="sign-in-methods" title="Cách đăng nhập">
                                {' · '}
                                {u.signInMethods.map((m) => (m === 'password' ? 'Mật khẩu' : OAUTH_PROVIDER_LABELS[m])).join(', ')}
                              </span>
                            )}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <Presence online={u.online} lastSeenAt={u.lastSeenAt} compact />
                    </td>
                    <td className="u-school">
                      {u.university ? (
                        <>
                          <span className="cell-dot">
                            <Swatch color={u.university.color} />
                            {u.university.code}
                            {u.year ? <span className="muted">· năm {u.year}</span> : null}
                          </span>
                          {u.major ? <small className="muted" title={u.major.name}>{u.major.name}</small> : null}
                        </>
                      ) : (
                        <span className="muted">Chưa chọn trường</span>
                      )}
                    </td>
                    <td className="num">{fmtInt(u.uploadCount)}</td>
                    <td className="num">{u.savedCount ? <Link to={`/admin/users/${u.id}?tab=library`} className="lib-count" onClick={(e) => e.stopPropagation()}>{fmtInt(u.savedCount)}</Link> : '0'}</td>
                    <td className="w-date">{fmtDate(u.createdAt)}</td>
                    <td onClick={(e) => e.stopPropagation()}>
                      {u.id === me?.id ? (
                        <RoleBadge role={u.role} />
                      ) : (
                        <Picker
                          className="select role-select"
                          value={u.role}
                          disabled={setUserRole.isPending}
                          onChange={(e) => change(u, e.target.value as Role)}
                          aria-label={`Quyền của ${u.name}`}
                        >
                          {ROLES.map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r].vi}
                            </option>
                          ))}
                        </Picker>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            )}
          </table>
        </div>
        {data && data.total > 0 && <Pager page={page} total={data.total} size={size} sizes={SIZES} unit="người dùng" onPage={setPage} onSize={setSize} />}
      </section>
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
