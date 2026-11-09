import type { Pose } from './model';
import { raisedContours } from './raised-contours';
import { curve, turnGeometry, turnValue } from './turn';

const cache = new Map<string, string>();

// One paint operation for the C1-continuous palm / wrist / forearm boundary.
// Hand channels change only the palm vertices; the forearm stays unchanged.
// Avoid clipped paint pieces: their antialiasing can leave a hairline at a cuff.
export function raisedArmPath(angle: number, pose: Pose) {
  const a = turnGeometry(angle).angle;
  const key = [a, pose.fist, pose.thumb, pose.peace, pose.spread].join('|');
  const cached = cache.get(key);
  if (cached) return cached;
  const q = a / 90, i = Math.floor(q), j = (i + 1) % 4;
  const t = (1 - Math.cos((q - i) * Math.PI)) / 2;
  const weights = [
    ['open', Math.max(0, 1 - pose.fist - pose.thumb - pose.peace)],
    ['fist', pose.fist], ['thumb', pose.thumb], ['peace', pose.peace],
  ] as const;
  const cx = turnValue([161, 278, 543, 426], a);
  const points = raisedContours.open[i].map((_, index) => {
    let x = 0, y = 0;
    for (const [shape, weight] of weights) {
      if (!weight) continue;
      const from = raisedContours[shape][i][index], to = raisedContours[shape][j][index];
      x += (from[0] + (to[0] - from[0]) * t) * weight;
      y += (from[1] + (to[1] - from[1]) * t) * weight;
    }
    const spread = Math.max(0, Math.min(1, (365 - y) / 70)) * pose.spread;
    return [x + (x - cx) * .09 * spread, y];
  });
  const d = curve(points);
  if (cache.size >= 64) cache.delete(cache.keys().next().value!);
  cache.set(key, d);
  return d;
}

export const wristLayerY = (angle: number) => turnValue([397, 390, 397, 390], angle);
