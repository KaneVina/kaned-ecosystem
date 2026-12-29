import { SubjectEditor } from './SubjectEditor';
import { useOnChange, usePageParams } from '@/lib/usePageParams';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { BookOpen, BookPlus, FolderOpen, Pencil, SearchX, Trash2 } from 'lucide-react';
import { SEMESTERS, SEMESTER_LABELS, STUDY_YEARS, subjectInputSchema, type AdminSubjectDto } from '@kaned/shared';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Field } from '@/components/ui/Field';
import { useToast } from '@/providers/ToastProvider';
import { toApiError } from '@/lib/api';
import { fmtInt } from '@/lib/format';
import { cn } from '@/lib/cn';
import { useDeleteSubject, useFacultiesAdmin, useSaveSubject, useSubjectsAdmin, useUniversitiesAdmin } from './api';
import { ActionMenu, AdminHead, ConfirmDialog, EmptyBlock, EmptyRow, FilterBar, Pager, SearchBox, Sheet, Swatch, TableSkeleton, useDebounced, type ConfirmState } from './ui';
import { applyServerErrors, schemaResolver } from './forms';
import { useAdminCrumbs } from './AdminShell';
import { Picker } from '@/components/ui/Picker';

type In = z.input<typeof subjectInputSchema>;
type Out = z.output<typeof subjectInputSchema>;

const toLines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean);

/** Create or edit a subject: the one editor with every field (see SubjectEditor). */
export function SubjectForm({ open, onClose, subject, universityId }: { open: boolean; onClose: () => void; subject?: AdminSubjectDto | null; universityId?: string }) {
  return <SubjectEditor open={open} onClose={onClose} subjectId={subject?.id} universityId={universityId} />;
}

const PAGE_SIZE = 30;
const SIZES = [30, 60, 100] as const;

export function SubjectsPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { data: universities = [] } = useUniversitiesAdmin();
  const universityId = params.get('universityId') ?? '';
  const [q, setQ] = useState('');
  const query = useDebounced(q);
  const { page, size, setPage, setSize } = usePageParams('admin-subjects', SIZES, PAGE_SIZE);
  const [editing, setEditing] = useState<AdminSubjectDto | null>(null);
  const [creating, setCreating] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const remove = useDeleteSubject();
  const { data, isLoading } = useSubjectsAdmin({ q: query || undefined, universityId: universityId || undefined, page, pageSize: size });
  useAdminCrumbs([{ label: 'Môn học' }]);

  useOnChange(() => setPage(1), [query, universityId]);
  useEffect(() => {
    if (params.get('new') === '1') {
      setCreating(true);
      const p = new URLSearchParams(params);
      p.delete('new');
      setParams(p, { replace: true });
    }
  }, [params, setParams]);

  const items = data?.items ?? [];
  const uniById = new Map(universities.map((u) => [u.id, u]));

  return (
    <>
      <AdminHead
        title="Môn học"
        count={data?.total}
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            <BookPlus className="ic" />
            Thêm môn
          </button>
        }
      />
      <section className="adm-panel">
        <FilterBar active={universityId ? 1 : 0} search={<SearchBox value={q} onChange={setQ} placeholder="Tìm mã hoặc tên môn…" />}>
          <Picker
            className={cn('select', universityId && 'is-on')}
            value={universityId}
            onChange={(e) => {
              const p = new URLSearchParams(params);
              if (e.target.value) p.set('universityId', e.target.value);
              else p.delete('universityId');
              setParams(p, { replace: true });
            }}
            aria-label="Trường"
          >
            <option value="">Mọi trường</option>
            {universities.map((u) => (
              <option key={u.id} value={u.id}>
                {u.code} — {u.nameVi}
              </option>
            ))}
          </Picker>
        </FilterBar>
        <div className="adm-table-wrap">
          <table className="adm-table is-clickable">
            <thead>
              <tr>
                <th>Môn học</th>
                <th>Trường · khoa</th>
                <th className="num">Tín chỉ</th>
                <th>Chương trình</th>
                <th className="num">Tài liệu</th>
                <th className="w-menu" aria-label="Thao tác" />
              </tr>
            </thead>
            {isLoading ? (
              <TableSkeleton cols={6} />
            ) : !items.length ? (
              <EmptyRow cols={6}>
                {query ? (
                  <EmptyBlock icon={SearchX} title="Không có môn khớp" text={`Không tìm thấy “${query}”.`} />
                ) : (
                  <EmptyBlock
                    icon={BookOpen}
                    title="Chưa có môn học"
                    text="Thêm môn đầu tiên cho trường này."
                    action={
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreating(true)}>
                        <BookPlus className="ic" />
                        Thêm môn
                      </button>
                    }
                  />
                )}
              </EmptyRow>
            ) : (
              <tbody>
                {items.map((s) => {
                  const u = uniById.get(s.universityId);
                  return (
                    <tr key={s.id} onClick={() => navigate(`/admin/subjects/${s.id}`)}>
                      <td style={{ maxWidth: 0, width: '40%' }}>
                        <span className="cell-title">
                          <span className="cell-code">{s.code}</span> · {s.nameVi}
                        </span>
                        <span className="cell-sub">{s.name}</span>
                      </td>
                      <td>
                        <span className="cell-dot">
                          {u && <Swatch color={u.color} />}
                          {u?.code ?? '—'}
                          {s.faculty ? <span className="muted">· {s.faculty.code}</span> : null}
                        </span>
                      </td>
                      <td className="num">{s.credits}</td>
                      <td style={{ fontSize: 13 }}>
                        {s.programmes.length ? (
                          s.programmes.map((p) => (
                            <Link key={p.majorId} to={`/admin/curriculum/${p.majorId}`} className="chip-x" style={{ marginRight: 4 }} onClick={(ev) => ev.stopPropagation()}>
                              {p.majorCode}
                              {p.termNo ? ` · kỳ ${p.termNo}` : ''}
                            </Link>
                          ))
                        ) : (
                          <span className="muted">Chưa xếp</span>
                        )}
                      </td>
                      <td className="num">{fmtInt(s.documentCount)}</td>
                      <td className="w-menu" onClick={(ev) => ev.stopPropagation()}>
                        <ActionMenu
                          label={`Thao tác cho ${s.code}`}
                          items={[
                            { label: 'Tài liệu và thư mục', icon: FolderOpen, onSelect: () => navigate(`/admin/subjects/${s.id}`) },
                            { label: 'Sửa môn', icon: Pencil, onSelect: () => setEditing(s) },
                            'separator',
                            {
                              label: 'Xoá môn',
                              icon: Trash2,
                              danger: true,
                              onSelect: () =>
                                setConfirm({
                                  title: `Xoá ${s.code}?`,
                                  body: s.documentCount ? (
                                    <>
                                      Môn còn <b>{s.documentCount} tài liệu</b>. Chuyển tài liệu sang môn khác trước khi xoá.
                                    </>
                                  ) : (
                                    <>
                                      <b>{s.nameVi}</b> sẽ bị xoá khỏi danh mục{s.programmes.length ? ` và ${s.programmes.length} chương trình` : ''}, cùng điểm sinh viên đã nhập cho môn.
                                    </>
                                  ),
                                  confirmLabel: 'Xoá môn',
                                  typeToConfirm: s.programmes.length ? s.code : undefined,
                                  run: () =>
                                    remove.mutateAsync(s.id).then(
                                      () => toast.success('Đã xoá môn', s.code),
                                      (err) => {
                                        toast.error('Không xoá được', toApiError(err).message);
                                        throw err;
                                      },
                                    ),
                                }),
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            )}
          </table>
        </div>
        {data && data.total > 0 && <Pager page={page} total={data.total} size={size} sizes={SIZES} unit="môn" onPage={setPage} onSize={setSize} />}
      </section>
      <SubjectForm open={creating || Boolean(editing)} subject={editing} universityId={universityId || undefined} onClose={() => (setCreating(false), setEditing(null))} />
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
