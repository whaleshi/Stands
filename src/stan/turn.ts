import { turnContours } from "./turn-contours";
export const normalizeTurn = (angle: number) => ((angle % 360) + 360) % 360;
export const viewAngle = { front: 0, side: 90, back: 180 } as const;
export function viewAt(angle: number): "front" | "side" | "back" {
  const a = normalizeTurn(angle);
  return a >= 135 && a < 225 ? "back" : a >= 45 && a < 315 ? "side" : "front";
}
const round = (n: number) => Math.round(n * 1000) / 1000;
type Part = keyof typeof turnContours;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export function turnValue(values: readonly number[], angle: number) {
  const q = normalizeTurn(angle) / 90,
    i = Math.floor(q),
    t = (1 - Math.cos((q - i) * Math.PI)) / 2;
  return lerp(values[i], values[(i + 1) % 4], t);
}
export function curve(points: readonly (readonly number[])[]) {
  const n = points.length;
  let path = `M${points[0].map(round).join(" ")}`;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i + n - 1) % n],
      p1 = points[i],
      p2 = points[(i + 1) % n],
      p3 = points[(i + 2) % n];
    path += ` C${round(p1[0] + (p2[0] - p0[0]) / 6)} ${round(p1[1] + (p2[1] - p0[1]) / 6)} ${round(p2[0] - (p3[0] - p1[0]) / 6)} ${round(p2[1] - (p3[1] - p1[1]) / 6)} ${round(p2[0])} ${round(p2[1])}`;
  }
  return path + " Z";
}
const cache = new Map<number, ReturnType<typeof calculate>>();
function calculate(angle: number) {
  const q = angle / 90,
    index = Math.floor(q),
    next = (index + 1) % 4,
    t = (1 - Math.cos((q - index) * Math.PI)) / 2;
  const paths = {} as Record<Part, string>;
  for (const part of Object.keys(turnContours) as Part[]) {
    const a =
      part === "body" && index === 2
        ? turnContours.body[0]
        : turnContours[part][index];
    const b =
      part === "body" && next === 2
        ? turnContours.body[0]
        : turnContours[part][next];
    paths[part] = curve(
      a.map((p, i) => [lerp(p[0], b[i][0], t), lerp(p[1], b[i][1], t)]),
    );
  }
  const radians = (angle * Math.PI) / 180,
    sin = Math.sin(radians),
    cos = Math.cos(radians);
  const signed = angle > 180 ? angle - 360 : angle;
  const fade = (start: number, end: number, value: number) => {
    const x = Math.max(0, Math.min(1, (value - start) / (end - start)));
    return x * x * (3 - 2 * x);
  };
  return {
    ...paths,
    angle,
    sin,
    cos,
    signed,
    face: 1 - fade(90, 98, Math.abs(signed)),
    secondEye: 1 - fade(42, 72, Math.abs(signed)),
    nearArm: Math.max(0, sin),
    farFootOpacity: Math.abs(cos),
    pivot: `${round(turnValue([213, 286, 491, 418], angle))} ${round(turnValue([491, 394, 491, 394], angle))}`,
    frameX: turnValue([320, 356, 384, 348], angle) - 420,
    faceCenter: turnValue([354, 356, 354, 348], angle),
  };
}
export function turnGeometry(angle: number) {
  const a = (Math.round(normalizeTurn(angle) * 100) / 100) % 360;
  let result = cache.get(a);
  if (!result) {
    result = calculate(a);
    if (cache.size >= 128) cache.delete(cache.keys().next().value!);
    cache.set(a, result);
  }
  return result;
}
export type TurnGeometry = ReturnType<typeof turnGeometry>;
