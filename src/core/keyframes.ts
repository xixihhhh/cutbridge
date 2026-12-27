import type { ClipKeyframe } from "./ir.js";
import { compareRational, toSeconds, type RationalTime } from "./rational.js";

const sorted = (points: ClipKeyframe[]) => [...points].sort((a, b) => compareRational(a.offset, b.offset));

/** Evaluate in chronological order. The IR has no handles for Bézier or ease curves. */
export function keyframeSampler(points: ClipKeyframe[], fallback: number) {
  const ordered = sorted(points);
  let index = 0;
  return (time: RationalTime) => {
    if (!ordered.length) return { value: fallback };
    while (ordered[index + 1] && compareRational(ordered[index + 1]!.offset, time) <= 0) index++;
    const left = ordered[index]!;
    const right = ordered[index + 1];
    const interpolation = left.interpolation ?? "linear";
    if (!right || compareRational(time, left.offset) <= 0 || interpolation === "hold") {
      return { value: left.value, interpolation };
    }
    const t = (toSeconds(time) - toSeconds(left.offset)) / (toSeconds(right.offset) - toSeconds(left.offset));
    return {
      value: left.value + (right.value - left.value) * t,
      interpolation,
      approximate: interpolation !== "linear",
    };
  };
}

/** Vector parameters need a value on both axes at every authored time. */
export function vectorKeyframes(xs: ClipKeyframe[], ys: ClipKeyframe[], defaultX: number, defaultY: number) {
  const samples = sorted([...xs, ...ys]).filter((p, i, all) => !i || compareRational(p.offset, all[i - 1]!.offset) !== 0);
  const x = keyframeSampler(xs, defaultX), y = keyframeSampler(ys, defaultY);
  return samples.map(({ offset, interpolation }) => ({ offset, x: x(offset).value, y: y(offset).value, interpolation }));
}
