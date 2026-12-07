import { Field } from "@/components/ui/Field";

export type CountUnit = "pages" | "files";

export interface CountValue {
  unit: CountUnit;
  /** The number as typed; empty means no count. */
  value: string;
  /** True once the person has changed the unit or the number by hand: suggestions never overwrite it. */
  touched: boolean;
  /** True while the number is a suggestion taken from the file. */
  suggested: boolean;
}

export const emptyCount = (): CountValue => ({
  unit: "pages",
  value: "",
  touched: false,
  suggested: false,
});

/** The saved counts of a document, as the form shows them. */
export const countOf = (d: {
  pages?: number | null;
  fileCount?: number | null;
}): CountValue =>
  d.fileCount
    ? {
        unit: "files",
        value: String(d.fileCount),
        touched: false,
        suggested: false,
      }
    : {
        unit: "pages",
        value: d.pages ? String(d.pages) : "",
        touched: false,
        suggested: false,
      };

const parse = (v: string) => {
  const n = Number(v);
  return v.trim() !== "" && Number.isInteger(n) && n >= 1 ? n : null;
};

/** Only the chosen unit is filled; the other is an explicit null, so switching units clears the old value. */
export function countPayload(c: CountValue): {
  pages: number | null;
  fileCount: number | null;
} {
  const n = parse(c.value);
  return c.unit === "files"
    ? { pages: null, fileCount: n }
    : { pages: n, fileCount: null };
}

/** A count suggested by the uploaded file replaces the shown value unless the person already edited it. */
export function suggestCount(
  c: CountValue,
  pages: number | undefined,
): CountValue {
  if (c.touched) return c;
  return pages
    ? { unit: "pages", value: String(pages), touched: false, suggested: true }
    : { unit: "pages", value: "", touched: false, suggested: false };
}

export const countError = (c: CountValue) =>
  c.value.trim() !== "" && parse(c.value) === null
    ? "Nhập một số nguyên từ 1 trở lên."
    : "";

/** "Số trang / Số tệp": one unit at a time plus one whole number. Optional. */
export function CountField({
  id,
  value,
  onChange,
  error,
  disabled,
}: {
  id: string;
  value: CountValue;
  onChange: (next: CountValue) => void;
  error?: string;
  disabled?: boolean;
}) {
  const set = (patch: Partial<CountValue>) =>
    onChange({ ...value, ...patch, touched: true, suggested: false });
  const max = value.unit === "files" ? 20000 : 5000;
  return (
    <Field
      label="Số trang / Số tệp"
      htmlFor={id}
      error={error}
      hint={
        value.suggested
          ? "Gợi ý từ tệp, bạn có thể sửa."
          : "Không bắt buộc. Số trang của tệp được tự điền khi tải lên, nếu đọc được."
      }
    >
      <div className="count-field">
        <div className="seg" role="group" aria-label="Đơn vị">
          {(
            [
              ["pages", "Số trang"],
              ["files", "Số tệp"],
            ] as const
          ).map(([u, label]) => (
            <button
              key={u}
              type="button"
              aria-pressed={value.unit === u}
              disabled={disabled}
              onClick={() => value.unit !== u && set({ unit: u })}
            >
              {label}
            </button>
          ))}
        </div>
        <input
          className="input"
          id={id}
          type="number"
          inputMode="numeric"
          min={1}
          max={max}
          step={1}
          placeholder={value.unit === "files" ? "Ví dụ: 12" : "Ví dụ: 24"}
          value={value.value}
          disabled={disabled}
          aria-invalid={Boolean(error) || undefined}
          onKeyDown={(e) =>
            [".", ",", "e", "E", "-", "+"].includes(e.key) && e.preventDefault()
          }
          onChange={(e) => set({ value: e.target.value.replace(/\D/g, "") })}
        />
      </div>
    </Field>
  );
}
