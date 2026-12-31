import { useEffect, useState } from 'react';
import { useOnChange, usePageParams } from '@/lib/usePageParams';
import { History, Trash2 } from 'lucide-react';
import { useActivity, useClearActivity } from './api';
import { AdminHead, ConfirmDialog, EmptyBlock, Pager, type ConfirmState } from './ui';
import { useToast } from '@/providers/ToastProvider';
import { toApiError } from '@/lib/api';
import { ActivityLine } from './OverviewPage';
import { useAdminCrumbs } from './AdminShell';
import { Picker } from '@/components/ui/Picker';

const ENTITIES: Array<[string, string]> = [
  ['', 'Tất cả'],
  ['document', 'Tài liệu'],
  ['university', 'Trường'],
  ['faculty', 'Khoa'],
  ['major', 'Ngành'],
  ['curriculum', 'Chương trình'],
  ['subject', 'Môn học'],
  ['term', 'Kỳ học'],
  ['folder', 'Thư mục'],
  ['user', 'Người dùng'],
  ['student', 'Sinh viên'],
  ['apiKey', 'Khoá API'],
  ['shrine', 'Lời nguyện'],
  ['userLog', 'Nhật ký người dùng'],
];

const SIZES = [30, 60, 100] as const;

export function ActivityPage() {
  const [entity, setEntity] = useState('');
  const { page, size, setPage, setSize } = usePageParams('admin-activity', SIZES, 30);
  const { data, isLoading } = useActivity({ page, pageSize: size, entity: entity || undefined });
  useAdminCrumbs([{ label: 'Nhật ký thay đổi' }]);
  useOnChange(() => setPage(1), [entity]);
  const clear = useClearActivity();
  const toast = useToast();
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [range, setRange] = useState('all');
  const kind = ENTITIES.find(([k]) => k === entity)?.[1];
  const ask = () =>
    setConfirm({
      title: 'Xoá vĩnh viễn nhật ký thay đổi?',
      body: `${range === 'all' ? 'Xoá toàn bộ' : `Xoá các mục cũ hơn ${range} ngày`}${entity ? ` thuộc mục “${kind}”` : ''}. Xoá cứng, không khôi phục được.`,
      confirmLabel: 'Xoá vĩnh viễn',
      typeToConfirm: 'XOA',
      run: () =>
        clear.mutateAsync({ days: range === 'all' ? null : Number(range), entity: entity || null }).then(
          (r) =>
            r.removed > 0
              ? toast.success('Đã xoá nhật ký', `${r.removed} mục đã bị xoá vĩnh viễn.`)
              : toast.info(
                  'Không có mục nào để xoá',
                  range === 'all' ? 'Nhật ký đang trống.' : `Không có mục nào cũ hơn ${range} ngày. Chọn “Tất cả” để xoá cả các mục gần đây.`,
                ),
          (e) => {
            toast.error('Không xoá được nhật ký', toApiError(e).message);
            throw e;
          },
        ),
    });

  return (
    <>
      <AdminHead
        title="Nhật ký thay đổi"
        description="Mọi thao tác trong trang quản trị, mới nhất trước."
        actions={
          <div className="act-clear">
            <Picker className="select select-sm" value={range} onChange={(e) => setRange(e.target.value)} aria-label="Phạm vi xoá">
              <option value="all">Tất cả</option>
              <option value="7">Cũ hơn 7 ngày</option>
              <option value="30">Cũ hơn 30 ngày</option>
              <option value="90">Cũ hơn 90 ngày</option>
            </Picker>
            <button type="button" className="btn btn-danger btn-sm" onClick={ask}>
              <Trash2 className="ic ic-sm" />
              Xoá nhật ký
            </button>
          </div>
        }
      />
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
      <section className="adm-panel">
        <div className="adm-tabs" role="tablist">
          {ENTITIES.map(([key, label]) => (
            <button key={key || 'all'} type="button" role="tab" className="adm-tab" aria-selected={entity === key} onClick={() => setEntity(key)}>
              {label}
            </button>
          ))}
        </div>
        {isLoading ? (
          <div style={{ padding: 18 }}>
            <div className="skel" style={{ height: 240 }} />
          </div>
        ) : !data?.items.length ? (
          <EmptyBlock icon={History} title="Chưa có thay đổi nào" text="Các thao tác thêm, sửa, xoá và duyệt sẽ được ghi lại ở đây." />
        ) : (
          <ul className="feed">
            {data.items.map((a) => (
              <ActivityLine key={a.id} a={a} />
            ))}
          </ul>
        )}
        {data && data.total > 0 && <Pager page={page} total={data.total} size={size} sizes={SIZES} unit="thay đổi" onPage={setPage} onSize={setSize} />}
      </section>
    </>
  );
}
