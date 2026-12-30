/**
 * Where to cut a long column into pages of `full` pixels: always between two lines, never through a picture or a
 * table row that would fit on one page.
 */
export function cutPages(solid: { y: number; h: number }[], from: number, to: number, full: number, taken: (at: number) => number = () => 0): number[] {
  const list = solid.filter((s) => s.h > 0 && s.h < full).sort((a, b) => a.y - b.y);
  const cuts = [from];
  let at = from;
  for (;;) {
    // Less room when the page starts with a table's title row again.
    const room = full - (at > from ? taken(at) : 0);
    if (to - at <= room + 1) break;
    let cut = at + room;
    for (let moved = true; moved; ) {
      moved = false;
      for (const s of list) {
        if (s.y < cut - 1 && s.y + s.h > cut + 1 && s.y > at + 1) {
          cut = s.y;
          moved = true;
        }
        if (s.y > cut) break;
      }
    }
    at = cut > at + room * 0.15 ? cut : at + room;
    cuts.push(at);
  }
  return cuts;
}
