import type { Pose } from "./model";
import { handContours } from "./hand-contours";
import { turnContours } from "./turn-contours";
import { curve, turnGeometry } from "./turn";
export const handWeight = (p: Pose) => p.fist + p.thumb + p.peace + p.spread;
export const creaseWeight = (p: Pose) =>
  Math.min(1, p.fist * 0.65 + p.thumb * 0.4 + p.peace * 0.28);
const cache = new Map<string, string>();
export function handPath(angle: number, pose: Pose) {
  const base = turnGeometry(angle);
  if (handWeight(pose) < 0.00001) return base.hand;
  const key = [base.angle, pose.fist, pose.thumb, pose.peace, pose.spread].join(
    "|",
  );
  const cached = cache.get(key);
  if (cached) return cached;
  const q = base.angle / 90,
    i = Math.floor(q),
    j = (i + 1) % 4,
    t = (1 - Math.cos((q - i) * Math.PI)) / 2;
  const channels = [
    ["fist", pose.fist],
    ["thumb", pose.thumb],
    ["peace", pose.peace],
  ] as const;
  const sum = Math.min(1, handWeight(pose));
  const out = turnContours.hand[i].map((p, index) => {
    const end = turnContours.hand[j][index];
    let x = p[0] + (end[0] - p[0]) * t,
      y = p[1] + (end[1] - p[1]) * t;
    let ox = x * (1 - sum),
      oy = y * (1 - sum);
    for (const [key, weight] of channels) {
      if (weight === 0) continue;
      const a = handContours[key][i][index],
        b = handContours[key][j][index];
      ox += (a[0] + (b[0] - a[0]) * t) * weight;
      oy += (a[1] + (b[1] - a[1]) * t) * weight;
    }
    if (pose.spread) {
      const centers = [161, 278, 543, 426];
      const cx = centers[i] + (centers[j] - centers[i]) * t;
      const wrist = 404;
      const amount = Math.max(0, Math.min(1, (wrist - y) / 70));
      ox += (cx + (x - cx) * (1 + 0.09 * amount)) * pose.spread;
      oy += y * pose.spread;
    }
    return [ox, oy];
  });
  const result = curve(out);
  if (cache.size >= 64) cache.delete(cache.keys().next().value!);
  cache.set(key, result);
  return result;
}
