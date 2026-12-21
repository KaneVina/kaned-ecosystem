import { MyCertificates } from '@/features/certificates/MyCertificates';
import { useMyCertificates } from '@/features/certificates/api';
import { AccountSettings } from '@/features/settings/SettingsPage';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Award, BadgeCheck, Bookmark, Building2, CloudUpload, Compass, FileText, IdCard, Pencil, Settings, X } from 'lucide-react';
import { StudentIdHint } from '@/components/profile/StudentId';
import { InviteCard } from './InviteCard';
import { ageFrom, parseStudentId, STUDY_YEARS, updateProfileSchema, type DocumentSummaryDto, type UpdateProfileInput } from '@kaned/shared';
import { Avatar } from '@/components/ui/Avatar';
import { RibbonPin } from '@/features/certificates/Ribbons';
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
import { fmtDuration, avatarColor, fmtDate, fmtInt } from '@/lib/format';
import { cn } from '@/lib/cn';

type Tab = 'saved' | 'uploads' | 'settings' | 'certs';

/** Empty selects and inputs mean “not set”, which the API spells null. */
const emptyToNull = (v: unknown) => (v === '' ? null : v);
const profileFormSchema = updateProfileSchema.extend({
  bio: z.preprocess(emptyToNull, updateProfileSchema.shape.bio),
  avatarUrl: z.preprocess(emptyToNull, updateProfileSchema.shape.avatarUrl),
  universityId: z.preprocess(emptyToNull, updateProfileSchema.shape.universityId),
  majorId: z.preprocess(emptyToNull, updateProfileSchema.shape.majorId),
  year: z.preprocess(emptyToNull, updateProfileSchema.shape.year),
});

function EditProfile({ open, onClose, quest = false }: { open: boolean; onClose: () => void; quest?: boolean }) {
  const { user, updateProfile } = useAuth();
  const toast = useToast();
  const form = useForm<UpdateProfileInput>({ resolver: zodResolver(profileFormSchema) as never });
  const universityId = form.watch('universityId');
  const { data: universities = [] } = useUniversities();
  const { data: majors = [] } = useMajors(universityId ?? undefined);
  const uniCode = universities.find((u) => u.id === universityId)?.code;
  const studentCode = form.watch('studentCode');
  // Arriving from the "Hoàn thiện hồ sơ" quest: point at the first missing field.
  useEffect(() => {
    if (!open || !quest) return;
    const t = window.setTimeout(() => {
      const target = !user?.university ? 'pf-uni' : !user?.major ? 'pf-major' : 'pf-sid';
      const el = document.getElementById(target);
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      (el as HTMLElement | null)?.focus();
      el?.closest('.field')?.classList.add('quest-focus');
    }, 350);
    return () => window.clearTimeout(t);
  }, [open, quest, user?.university, user?.major]);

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
      <form id="edit-profile" onSubmit={onSubmit} className="stack-form" noValidate>
        <Field label="Họ và tên" required htmlFor="pf-name" error={form.formState.errors.name?.message}>
          <Input id="pf-name" {...form.register('name')} />
        </Field>
        <Field label="Giới thiệu" htmlFor="pf-bio" optional hint="Vài dòng giới thiệu ngắn về bạn.">
          <Textarea id="pf-bio" rows={3} maxLength={280} {...form.register('bio')} />
        </Field>
        <Field label="Ảnh đại diện" htmlFor="pf-av" optional error={form.formState.errors.avatarUrl?.message} hint="Dán liên kết ảnh, hoặc để trống để dùng chữ cái đầu.">
          <Input id="pf-av" placeholder="https://…" {...form.register('avatarUrl')} />
        </Field>
        <Field label="Trường" htmlFor="pf-uni">
          <Select id="pf-uni" {...form.register('universityId', { onChange: () => form.setValue('majorId', null) })}>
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
            <Select id="pf-major" disabled={!universityId} {...form.register('majorId')}>
              <option value="">Chưa chọn</option>
              {majors.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nameVi}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Năm học" htmlFor="pf-year">
            <Select id="pf-year" {...form.register('year')}>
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
            <Select id="pf-gender" {...form.register('gender')}>
              <option value="">Không nói</option>
              <option value="MALE">Nam</option>
              <option value="FEMALE">Nữ</option>
              <option value="OTHER">Khác</option>
            </Select>
          </Field>
        </div>
      </form>
    </Modal>
  );
}

const GENDER: Record<string, string> = { MALE: 'Nam', FEMALE: 'Nữ', OTHER: 'Khác' };

/** The student card: school colour, student number, and what it tells (cohort, on-campus term). */
function StudentCard({ onEdit }: { onEdit: () => void }) {
  const { user } = useAuth();
  if (!user) return null;
  const info = parseStudentId(user.studentCode, user.university?.code);
  return (
    <div className="pf-card" aria-label="Thẻ sinh viên">
      <div className="pf-card-top">
        <span className="pf-card-uni">
          <Building2 className="ic ic-sm" />
          {user.university?.nameVi ?? user.university?.name ?? 'Chưa chọn trường'}
        </span>
        <span className="pf-card-kind">Thẻ sinh viên</span>
      </div>
      {user.studentCode ? (
        <div className="pf-card-id">
          <small>Mã số sinh viên</small>
          <b>{user.studentCode}</b>
        </div>
      ) : (
        <button type="button" className="pf-card-add" onClick={onEdit}>
          <IdCard className="ic ic-sm" />
          Thêm mã số sinh viên
        </button>
      )}
      <dl className="pf-card-facts">
        <div>
          <dt>Ngành</dt>
          <dd>{user.major?.name ?? '—'}</dd>
        </div>
        <div>
          <dt>Khoá</dt>
          <dd>{info?.cohort != null ? `K${info.cohort}` : info?.entryYear ? `Vào ${info.entryYear}` : '—'}</dd>
        </div>
        <div>
          <dt>Học tại trường</dt>
          <dd>{info?.onCampusTerm ?? '—'}</dd>
        </div>
        <div>
          <dt>Năm học</dt>
          <dd>{user.year ? `Năm ${user.year}` : '—'}</dd>
        </div>
      </dl>
    </div>
  );
}

/** Contact details, each one either filled or a clear gap, with how complete the profile is. */
function PersonalInfo({ onEdit }: { onEdit: () => void }) {
  const { user } = useAuth();
  if (!user) return null;
  const age = ageFrom(user.birthDate);
  const rows: Array<[string, ReactNode, boolean]> = [
    ['Email phụ', user.secondaryEmail, Boolean(user.secondaryEmail)],
    ['Số điện thoại', user.phone, Boolean(user.phone)],
    ['Ngày sinh', user.birthDate ? `${user.birthDate.split('-').reverse().join('/')}${age != null ? ` · ${age} tuổi` : ''}` : null, Boolean(user.birthDate)],
    ['Giới tính', user.gender ? GENDER[user.gender] : null, Boolean(user.gender)],
    ['Mã số sinh viên', user.studentCode, Boolean(user.studentCode)],
    ['Tham gia', fmtDate(user.createdAt), true],
  ];
  const done = rows.filter((r) => r[2]).length;
  const pct = Math.round((done / rows.length) * 100);
  return (
    <section className="pf-info" aria-label="Thông tin cá nhân">
      <header>
        <h2>Thông tin cá nhân</h2>
        <span className="pf-meter" title={`Hồ sơ đầy đủ ${pct}%`}>
          <i style={{ width: `${pct}%` }} />
        </span>
        <span className="pf-pct">{pct}%</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onEdit}>
          <Pencil className="ic ic-sm" />
          Cập nhật
        </button>
      </header>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd className={cn(!v && 'is-empty')}>{v || 'Chưa cập nhật'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function ProfilePage({ defaultTab = 'settings' }: { defaultTab?: Tab }) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab: Tab = ['saved', 'uploads', 'settings', 'certs'].includes(params.get('tab') ?? '') ? (params.get('tab') as Tab) : defaultTab;
  const quest = params.get('quest') === 'profile';
  const [editing, setEditing] = useState(quest);
  const [preview, setPreview] = useState<DocumentSummaryDto | null>(null);
  const toggleBookmark = useToggleBookmark();
  const download = useDownload();

  const { data: saved, isLoading: loadingSaved } = useSavedDocuments();
  const { data: uploads, isLoading: loadingUploads } = useDocuments({ uploaderId: user?.id, sort: 'recent', pageSize: 48 }, { enabled: Boolean(user) });

  const { data: certs } = useMyCertificates(Boolean(user));
  if (!user) return null;
  const list = tab === 'saved' ? (saved ?? []) : (uploads?.items ?? []);
  const loading = tab === 'saved' ? loadingSaved : loadingUploads;
  const avgRating = uploads?.items.length ? uploads.items.reduce((n, d) => n + d.ratingAvg, 0) / uploads.items.length : 0;

  return (
    <>
      <div className="container pf">
        <section className="pf-hero" style={{ ['--uc' as string]: user.university?.color ?? avatarColor(user.name) }}>
          <div className="pf-me">
            <div className="pf-me-top">
            <RibbonPin user={user}>
              <Avatar name={user.name} src={user.avatarUrl} size="xl" />
            </RibbonPin>
            <div className="pf-me-text">
              <h1>{user.name}</h1>
              <p className="pf-mail">
                {user.email}
                {user.emailVerified && (
                  <span className="pf-verified" title="Email đã xác minh">
                    <BadgeCheck className="ic ic-xs" />
                    Đã xác minh
                  </span>
                )}
              </p>
              <p className="pf-bio">{user.bio || 'Chưa có giới thiệu.'}</p>
              <div className="pf-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing(true)}>
                  <Pencil className="ic ic-sm" />
                  Sửa hồ sơ
                </button>
                <Link className="btn btn-secondary btn-sm" to="/app/upload">
                  <CloudUpload className="ic ic-sm" />
                  Tải tài liệu lên
                </Link>
              </div>
            </div>
            </div>
              <dl className="pf-stats">
                <div>
                  <dt>Thời gian học tích lũy</dt>
                  <dd>{fmtDuration(user.stats?.studySeconds ?? 0, { short: true })}</dd>
                </div>
                <div>
                  <dt>Tài liệu đã đăng</dt>
                  <dd>{user.stats?.uploads ?? uploads?.total ?? 0}</dd>
                </div>
                <div>
                  <dt>Lượt tải nhận được</dt>
                  <dd>{fmtInt(user.stats?.downloadsReceived ?? 0)}</dd>
                </div>
                <div>
                  <dt>Điểm đánh giá TB</dt>
                  <dd>{avgRating ? avgRating.toFixed(1) : '–'}</dd>
                </div>
                <div>
                  <dt>Đã lưu</dt>
                  <dd>{saved?.length ?? 0}</dd>
                </div>
                <div>
                  <dt>Đánh giá đã viết</dt>
                  <dd>{user.stats?.reviews ?? 0}</dd>
                </div>
              </dl>
          </div>
          <StudentCard onEdit={() => setEditing(true)} />
        </section>

        <PersonalInfo onEdit={() => setEditing(true)} />
        <InviteCard />
      </div>

      <div className="container">

        <div className="tabs profile-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'settings'} onClick={() => setParams({ tab: 'settings' })}>
            <Settings className="ic ic-sm" />
            Cài đặt tài khoản
          </button>
          <button type="button" role="tab" aria-selected={tab === 'saved'} onClick={() => setParams({ tab: 'saved' })}>
            <Bookmark className="ic ic-sm" />
            Đã lưu<span className="count">{saved?.length ?? 0}</span>
          </button>
          <button type="button" role="tab" aria-selected={tab === 'uploads'} onClick={() => setParams({ tab: 'uploads' })}>
            <FileText className="ic ic-sm" />
            Đã đăng<span className="count">{uploads?.total ?? 0}</span>
          </button>
          <button type="button" role="tab" aria-selected={tab === 'certs'} onClick={() => setParams({ tab: 'certs' })}>
            <Award className="ic ic-sm" />
            Chứng nhận<span className="count">{certs?.length ?? 0}</span>
          </button>
        </div>

        <div className="profile-body">
          {tab === 'settings' ? (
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
