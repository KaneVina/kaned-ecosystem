import { MyCertificates } from '@/features/certificates/MyCertificates';
import { useMyCertificates } from '@/features/certificates/api';
import { AccountSettings } from '@/features/settings/SettingsPage';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Award, Bookmark, CloudUpload, Compass, FileText, Plus, Settings, User, X } from 'lucide-react';
import { StudentIdHint } from '@/components/profile/StudentId';
import { InviteCard } from './InviteCard';
import { ProfileHead } from './ProfileHead';
import { Journey } from './Journey';
import { ActivityList, StudyResult } from './ProfileStudy';
import './profile.css';
import { ageFrom, STUDY_YEARS, updateProfileSchema, type DocumentSummaryDto, type UpdateProfileInput } from '@kaned/shared';
import { Modal } from '@/components/ui/Modal';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { EmptyState } from '@/components/ui/Feedback';
import { DocCard, DocCardSkeleton } from '@/components/library/DocCard';
import { QuickPreview } from '@/components/library/QuickPreview';
import { useDocuments, useDownload, useSavedDocuments, useToggleBookmark } from '@/features/library/queries';
import { useMajors, useUniversities } from '@/features/catalog/queries';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { toApiError } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { cn } from '@/lib/cn';

type Tab = 'info' | 'saved' | 'uploads' | 'certs' | 'settings';
const TAB_IDS: Tab[] = ['info', 'saved', 'uploads', 'certs', 'settings'];

/** Empty selects and inputs mean “not set”, which the API spells null. */
const emptyToNull = (v: unknown) => (v === '' ? null : v);
const profileFormSchema = updateProfileSchema.extend({
  bio: z.preprocess(emptyToNull, updateProfileSchema.shape.bio),
  avatarUrl: z.preprocess(emptyToNull, updateProfileSchema.shape.avatarUrl),
  universityId: z.preprocess(emptyToNull, updateProfileSchema.shape.universityId),
  majorId: z.preprocess(emptyToNull, updateProfileSchema.shape.majorId),
  year: z.preprocess(emptyToNull, updateProfileSchema.shape.year),
});

function EditProfile({ open, onClose, quest = false, focus }: { open: boolean; onClose: () => void; quest?: boolean; /** Field to start in, when opened from a gap on the page. */ focus?: string | null }) {
  const { user, updateProfile } = useAuth();
  const toast = useToast();
  const form = useForm<UpdateProfileInput>({ resolver: zodResolver(profileFormSchema) as never });
  const universityId = form.watch('universityId');
  const { data: universities = [] } = useUniversities();
  const { data: majors = [] } = useMajors(universityId ?? undefined);
  const uniCode = universities.find((u) => u.id === universityId)?.code;
  const studentCode = form.watch('studentCode');
  // The picker shows its `value`; without it the saved choice would read “Chưa chọn”.
  const [majorId, year, gender] = form.watch(['majorId', 'year', 'gender']);
  // Opened from a gap: start in that field. From the "Hoàn thiện hồ sơ" quest: point at the first missing one.
  useEffect(() => {
    if (!open || (!quest && !focus)) return;
    const t = window.setTimeout(() => {
      const target = focus ?? (!user?.university ? 'pf-uni' : !user?.major ? 'pf-major' : 'pf-sid');
      const el = document.getElementById(target);
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      (el as HTMLElement | null)?.focus();
      if (quest && !focus) el?.closest('.field')?.classList.add('quest-focus');
    }, 350);
    return () => window.clearTimeout(t);
  }, [open, quest, focus, user?.university, user?.major]);

  useEffect(() => {
    if (open && user) {
      form.reset({
        name: user.name,
        bio: user.bio ?? '',
        avatarUrl: user.avatarUrl ?? '',
        universityId: user.universityId,
        majorId: user.majorId,
        year: user.year,
        studentCode: user.studentCode ?? '',
        secondaryEmail: user.secondaryEmail ?? '',
        birthDate: user.birthDate ?? '',
        gender: user.gender ?? '',
        phone: user.phone ?? '',
      });
    }
  }, [open, user, form]);

  // Majors load after the university is known; put the saved major back once they arrive.
  useEffect(() => {
    if (open && majors.length) form.setValue('majorId', form.getValues('majorId'));
  }, [open, majors.length, form]);

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await updateProfile(values);
      toast.success('Đã lưu hồ sơ');
      onClose();
    } catch (e) {
      const err = toApiError(e);
      if (err.fields) for (const [f, m] of Object.entries(err.fields)) form.setError(f as keyof UpdateProfileInput, { message: m });
      toast.error('Không lưu được hồ sơ', err.message);
    }
  });

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Sửa hồ sơ"
      description="Trường và ngành dùng để gợi ý môn học cho bạn."
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Huỷ
          </button>
          <button type="submit" form="edit-profile" className={cn('btn btn-primary', form.formState.isSubmitting && 'is-loading')}>
            Lưu thay đổi
          </button>
        </>
      }
    >
      <form id="edit-profile" onSubmit={onSubmit} className="pf-form" noValidate>
        <fieldset className="stack-form">
          <legend>Giới thiệu</legend>
          <Field label="Họ và tên" required htmlFor="pf-name" error={form.formState.errors.name?.message}>
            <Input id="pf-name" {...form.register('name')} />
          </Field>
          <Field label="Giới thiệu" htmlFor="pf-bio" optional hint="Vài dòng giới thiệu ngắn về bạn.">
            <Textarea id="pf-bio" rows={3} maxLength={280} {...form.register('bio')} />
          </Field>
          <Field label="Ảnh đại diện" htmlFor="pf-av" optional error={form.formState.errors.avatarUrl?.message} hint="Dán liên kết ảnh, hoặc để trống để dùng chữ cái đầu.">
            <Input id="pf-av" placeholder="https://…" {...form.register('avatarUrl')} />
          </Field>
        </fieldset>
        <fieldset className="stack-form">
          <legend>Học tập</legend>
          <Field label="Trường" htmlFor="pf-uni">
            <Select id="pf-uni" value={universityId ?? ''} {...form.register('universityId', { onChange: () => form.setValue('majorId', null) })}>
              <option value="">Chưa chọn</option>
              {universities.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          </Field>
          <div className="form-grid">
            <Field label="Ngành" htmlFor="pf-major">
              <Select id="pf-major" value={majorId ?? ''} disabled={!universityId} {...form.register('majorId')}>
                <option value="">Chưa chọn</option>
                {majors.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nameVi}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Năm học" htmlFor="pf-year">
              <Select id="pf-year" value={year ?? ''} {...form.register('year')}>
                <option value="">Chưa chọn</option>
                {STUDY_YEARS.map((y) => (
                  <option key={y} value={y}>
                    Năm {y}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Mã số sinh viên" htmlFor="pf-sid" error={form.formState.errors.studentCode?.message}>
            <Input id="pf-sid" autoComplete="off" placeholder="CE181515" {...form.register('studentCode', { setValueAs: (v: string) => (v ?? '').replace(/\s+/g, '').toUpperCase() })} />
            <StudentIdHint code={studentCode} universityCode={uniCode} />
          </Field>
        </fieldset>
        <fieldset className="stack-form">
          <legend>Liên hệ và cá nhân</legend>
          <div className="form-grid">
            <Field label="Email phụ" htmlFor="pf-mail2" optional error={form.formState.errors.secondaryEmail?.message}>
              <Input id="pf-mail2" type="email" {...form.register('secondaryEmail')} />
            </Field>
            <Field label="Số điện thoại" htmlFor="pf-phone" optional error={form.formState.errors.phone?.message}>
              <Input id="pf-phone" type="tel" {...form.register('phone')} />
            </Field>
            <Field label="Ngày sinh" htmlFor="pf-birth" optional error={form.formState.errors.birthDate?.message}>
              <Input id="pf-birth" type="date" max={new Date().toISOString().slice(0, 10)} {...form.register('birthDate')} />
            </Field>
            <Field label="Giới tính" htmlFor="pf-gender" optional>
              <Select id="pf-gender" value={gender ?? ''} {...form.register('gender')}>
                <option value="">Không nói</option>
                <option value="MALE">Nam</option>
                <option value="FEMALE">Nữ</option>
                <option value="OTHER">Khác</option>
              </Select>
            </Field>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}

const GENDER: Record<string, string> = { MALE: 'Nam', FEMALE: 'Nữ', OTHER: 'Khác' };

/** Contact details: each one filled, or a gap with the way to fill it. */
function PersonalInfo({ onEdit }: { onEdit: (field?: string) => void }) {
  const { user } = useAuth();
  if (!user) return null;
  const age = ageFrom(user.birthDate);
  const rows: Array<{ label: string; value: string | null; field: string }> = [
    { label: 'Email phụ', value: user.secondaryEmail, field: 'pf-mail2' },
    { label: 'Số điện thoại', value: user.phone, field: 'pf-phone' },
    { label: 'Ngày sinh', value: user.birthDate ? `${user.birthDate.split('-').reverse().join('/')}${age != null ? ` (${age} tuổi)` : ''}` : null, field: 'pf-birth' },
    { label: 'Giới tính', value: user.gender ? (GENDER[user.gender] ?? null) : null, field: 'pf-gender' },
  ];
  const done = rows.filter((r) => r.value).length;
  return (
    <section className="panel pfi-panel" aria-labelledby="pfi-h">
      <header>
        <h2 id="pfi-h">Thông tin cá nhân</h2>
        {done < rows.length && <p>Còn {rows.length - done} mục chưa điền</p>}
      </header>
      <dl className="pf-rows">
        {rows.map((r) => (
          <div key={r.label}>
            <dt>{r.label}</dt>
            <dd className={cn(!r.value && 'is-empty')}>{r.value || 'Chưa có'}</dd>
            {!r.value && (
              <button type="button" className="link" onClick={() => onEdit(r.field)} aria-label={`Thêm ${r.label.toLowerCase()}`}>
                <Plus className="ic ic-xs" aria-hidden />
                Thêm
              </button>
            )}
          </div>
        ))}
        <div>
          <dt>Tham gia Kaned</dt>
          <dd>{fmtDate(user.createdAt)}</dd>
        </div>
      </dl>
    </section>
  );
}

export function ProfilePage({ defaultTab = 'info' }: { defaultTab?: Tab }) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab: Tab = TAB_IDS.includes(params.get('tab') as Tab) ? (params.get('tab') as Tab) : defaultTab;
  const quest = params.get('quest') === 'profile';
  const [editing, setEditing] = useState(quest);
  const [focus, setFocus] = useState<string | null>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<DocumentSummaryDto | null>(null);
  const toggleBookmark = useToggleBookmark();
  const download = useDownload();

  const { data: saved, isLoading: loadingSaved } = useSavedDocuments();
  const { data: uploads, isLoading: loadingUploads } = useDocuments({ uploaderId: user?.id, sort: 'recent', pageSize: 48 }, { enabled: Boolean(user) });

  const { data: certs } = useMyCertificates(Boolean(user));

  // Phones scroll the tab row sideways: keep the open tab in view.
  useEffect(() => {
    const row = tabsRef.current;
    const on = row?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (row && on) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
  }, [tab]);
  if (!user) return null;
  const list = tab === 'saved' ? (saved ?? []) : (uploads?.items ?? []);
  const loading = tab === 'saved' ? loadingSaved : loadingUploads;
  const avgRating = uploads?.items.length ? uploads.items.reduce((n, d) => n + d.ratingAvg, 0) / uploads.items.length : 0;

  const edit = (field?: string) => {
    setFocus(field ?? null);
    setEditing(true);
  };

  const tabs: Array<{ id: Tab; label: string; icon: ReactNode; count?: number }> = [
    { id: 'info', label: 'Thông tin', icon: <User className="ic ic-sm" /> },
    { id: 'saved', label: 'Đã lưu', icon: <Bookmark className="ic ic-sm" />, count: saved?.length ?? 0 },
    { id: 'uploads', label: 'Đã đăng', icon: <FileText className="ic ic-sm" />, count: uploads?.total ?? 0 },
    { id: 'certs', label: 'Chứng nhận', icon: <Award className="ic ic-sm" />, count: certs?.length ?? 0 },
    { id: 'settings', label: 'Cài đặt tài khoản', icon: <Settings className="ic ic-sm" /> },
  ];
  const onTabKey = (e: KeyboardEvent) => {
    const i = TAB_IDS.indexOf(tab);
    const to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? TAB_IDS.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    const next = TAB_IDS[(to + TAB_IDS.length) % TAB_IDS.length]!;
    setParams({ tab: next });
    document.getElementById(`pf-tab-${next}`)?.focus();
  };

  return (
    <>
      <ProfileHead
        user={user}
        onEdit={edit}
        onTab={(t) => setParams({ tab: t })}
        counts={{ uploads: uploads ? uploads.total : null, rating: uploads ? avgRating : null, certs: certs ? certs.length : null }}
        tabs={
          <div className="tabs pf-tabs" role="tablist" aria-label="Các mục trong hồ sơ" ref={tabsRef} onKeyDown={onTabKey}>
            {tabs.map((t) => (
              <button key={t.id} id={`pf-tab-${t.id}`} type="button" role="tab" aria-selected={tab === t.id} aria-controls="pf-panel" tabIndex={tab === t.id ? 0 : -1} onClick={() => setParams({ tab: t.id })}>
                {t.icon}
                {t.label}
                {t.count !== undefined && <span className="count">{t.count}</span>}
              </button>
            ))}
          </div>
        }
      />

      <div className="container">
        <div className="profile-body" role="tabpanel" id="pf-panel" aria-labelledby={`pf-tab-${tab}`}>
          {tab === 'uploads' && Boolean(uploads?.items.length) && (
            <div className="pf-bar">
              <p className="t-small">Tài liệu bạn đã chia sẻ với mọi người.</p>
              <Link className="btn btn-secondary btn-sm" to="/app/upload">
                <CloudUpload className="ic ic-sm" />
                Tải tài liệu lên
              </Link>
            </div>
          )}
          {tab === 'info' ? (
            <div className="pf-info">
              <Journey user={user} onEdit={edit} />
              <div className="pf-cols">
              <div>
                <StudyResult user={user} onEdit={edit} />
                <PersonalInfo onEdit={edit} />
              </div>
              <div>
                <ActivityList user={user} />
                <InviteCard />
              </div>
              </div>
            </div>
          ) : tab === 'settings' ? (
            <AccountSettings />
          ) : tab === 'certs' ? (
            <MyCertificates />
          ) : loading ? (
            <div className="grid-docs grid-4">
              {Array.from({ length: 4 }, (_, i) => (
                <DocCardSkeleton key={i} />
              ))}
            </div>
          ) : !list.length ? (
            tab === 'saved' ? (
              <EmptyState
                title="Chưa lưu tài liệu nào"
                description="Bấm biểu tượng đánh dấu trên tài liệu để lưu vào đây."
                action={
                  <Link className="btn btn-primary" to="/app/library">
                    <Compass className="ic ic-sm" />
                    Mở thư viện
                  </Link>
                }
              />
            ) : (
              <EmptyState
                title="Bạn chưa đăng tài liệu nào"
                description="Chia sẻ ghi chép hoặc đề thi của môn bạn đã học."
                action={
                  <Link className="btn btn-primary" to="/app/upload">
                    <CloudUpload className="ic ic-sm" />
                    Chia sẻ tài liệu
                  </Link>
                }
              />
            )
          ) : (
            <div className="grid-docs grid-4">
              {list.map((d) =>
                tab === 'saved' ? (
                  <div key={d.id} className="saved-item">
                    <DocCard doc={d} onToggleBookmark={(id) => toggleBookmark.mutate(id)} onPreview={setPreview} />
                    <button type="button" className="saved-remove" onClick={() => toggleBookmark.mutate(d.id)}>
                      <X className="ic ic-xs" />
                      Bỏ khỏi đã lưu
                    </button>
                  </div>
                ) : (
                  <DocCard key={d.id} doc={d} onToggleBookmark={(id) => toggleBookmark.mutate(id)} onPreview={setPreview} />
                ),
              )}
            </div>
          )}
        </div>
      </div>

      <EditProfile
        open={editing}
        quest={quest}
        focus={focus}
        onClose={() => {
          setEditing(false);
          if (quest) setParams({}, { replace: true });
        }}
      />
      <QuickPreview
        doc={preview ? (list.find((d) => d.id === preview.id) ?? preview) : null}
        onClose={() => setPreview(null)}
        onToggleBookmark={(id) => toggleBookmark.mutate(id)}
        onDownload={(d) => download.mutate(d.id, { onSuccess: ({ fileUrl }) => window.open(fileUrl, '_blank', 'noopener') })}
        downloading={download.isPending}
      />
    </>
  );
}
