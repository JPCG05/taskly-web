// How many of a row's pills fit: all of them with the small + after them (extra), else as many as leave room for
// "All lists" (more). gap: between two pills.
export function fitting(widths: number[], room: number, more: number, extra: number, gap = 2): number {
  const used = (count: number) => widths.slice(0, count).reduce((sum, width) => sum + width + gap, 0);
  if (used(widths.length) + extra + gap <= room) return widths.length;
  let count = 0;
  while (count < widths.length - 1 && used(count + 1) + more + gap <= room) count += 1;
  return count;
}
