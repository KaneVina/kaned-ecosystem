/** Whole minutes in a number of seconds. */
export const minutes = (s: number) => Math.floor(s / 60);

/** "12 phút", "1 giờ 5 phút", "2 giờ". */
export const hm = (s: number) => {
  const m = minutes(s);
  return m >= 60 ? `${Math.floor(m / 60)} giờ ${m % 60 ? `${m % 60} phút` : ''}`.trim() : `${m} phút`;
};

/** A stable hue (0–359) for a masked email, so a person keeps their chip colour. */
export function hueOf(text: string) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h % 360;
}
