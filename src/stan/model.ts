import { normalizeTurn, viewAngle } from "./turn";
export const expressions = [
  "自在",
  "开心",
  "兴奋",
  "惊讶",
  "得意",
  "怀疑",
  "难过",
  "困倦",
  "无语",
  "生气",
  "眨眼",
  "思考",
] as const;
export const commonActions = [
  "待机",
  "挥手",
  "跳一下",
  "点头",
  "摇头",
  "思考",
  "困倦",
  "得意",
  "庆祝",
] as const;
export const HAND_PERIOD = 2.5;
export const handActions = ["张手", "握拳", "点赞", "比耶"] as const;
export const handGestures = ["自然", ...handActions] as const;
export const actions = [...commonActions, ...handActions] as const;
export const isHandAction = (action: string) =>
  handActions.includes(action as (typeof handActions)[number]);
export type Expression = (typeof expressions)[number];
export type Action = (typeof actions)[number];
export type BodyAction = (typeof commonActions)[number];
export type HandGesture = (typeof handGestures)[number];
export type View = "front" | "side" | "back";
export type Theme = "light" | "dark";
export type Clip = {
  id: string;
  action: BodyAction;
  hand: HandGesture;
  duration: number;
};
export type Settings = {
  theme: Theme;
  view: View;
  rotation: number;
  expression: Expression;
  action: BodyAction;
  hand: HandGesture;
  zoom: number;
  follow: boolean;
  loop: boolean;
  clips: Clip[];
};
export const durations: Record<Action, number> = {
  待机: 2,
  挥手: 2,
  跳一下: 1.5,
  点头: 1.5,
  摇头: 2,
  思考: 3,
  困倦: 3,
  得意: 2,
  庆祝: 3,
  张手: 2.5,
  握拳: 2.5,
  点赞: 2.5,
  比耶: 2.5,
};
export const descriptions: Record<Action, string> = {
  待机: "轻轻呼吸，自然眨眼",
  挥手: "向世界打个招呼",
  跳一下: "蓄力，起跳，轻轻落地",
  点头: "一点点认同",
  摇头: "温柔地说不",
  思考: "给灵感一点时间",
  困倦: "慢慢进入梦乡",
  得意: "今天也很不错",
  庆祝: "为好事欢呼",
  张手: "舒展手指，展开手掌",
  握拳: "轻轻合拢，再松开",
  点赞: "竖起拇指，肯定一下",
  比耶: "伸出两指，比个耶",
};
export const defaultClips = (): Clip[] =>
  ["待机", "挥手", "庆祝"].map((a, i) => ({
    id: `default-${i}`,
    action: a as BodyAction,
    hand: "自然",
    duration: durations[a as Action],
  }));
export const defaults = (): Settings => ({
  theme: "light",
  view: "front",
  rotation: 0,
  expression: "自在",
  action: "待机",
  hand: "自然",
  zoom: 100,
  follow: true,
  loop: true,
  clips: defaultClips(),
});
export const STORAGE = "stan-studio-v1";
const readBody = (action: Action): BodyAction =>
  commonActions.includes(action as BodyAction)
    ? (action as BodyAction)
    : "待机";
const readHand = (hand: HandGesture, legacy: Action): HandGesture =>
  handGestures.includes(hand)
    ? hand
    : isHandAction(legacy)
      ? (legacy as HandGesture)
      : "自然";
export function loadSettings(): Settings {
  const d = defaults();
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE) || "null");
    if (!s) return d;
    const view: View = ["front", "side", "back"].includes(s.view)
      ? s.view
      : d.view;
    return {
      ...d,
      theme: s.theme === "dark" ? "dark" : "light",
      view,
      rotation: Number.isFinite(s.rotation)
        ? normalizeTurn(s.rotation)
        : viewAngle[view],
      expression: expressions.includes(s.expression)
        ? s.expression
        : d.expression,
      action: readBody(s.action),
      hand: readHand(s.hand, s.action),
      zoom: [75, 100, 125, 150].includes(s.zoom) ? s.zoom : 100,
      follow: typeof s.follow === "boolean" ? s.follow : true,
      loop: typeof s.loop === "boolean" ? s.loop : true,
      clips: Array.isArray(s.clips)
        ? s.clips
            .filter(
              (c: Clip) =>
                c &&
                actions.includes(c.action) &&
                Number.isFinite(c.duration) &&
                typeof c.id === "string",
            )
            .map((c: Clip) => ({
              id: c.id,
              action: readBody(c.action),
              hand: readHand(c.hand, c.action),
              duration: Math.max(0.5, Math.min(8, c.duration)),
            }))
        : d.clips,
    };
  } catch {
    return d;
  }
}
export type Pose = {
  y: number;
  angle: number;
  sx: number;
  sy: number;
  arm: number;
  eyeX: number;
  eyeY: number;
  open: number;
  fist: number;
  thumb: number;
  peace: number;
  spread: number;
};
const neutral: Pose = {
  y: 0,
  angle: 0,
  sx: 1,
  sy: 1,
  arm: 0,
  eyeX: 0,
  eyeY: 0,
  open: 1,
  fist: 0,
  thumb: 0,
  peace: 0,
  spread: 0,
};
const wave = (t: number, period = 2) => Math.sin((t / period) * Math.PI * 2);
export function motion(action: Action, t: number, reduced = false): Pose {
  const p = { ...neutral };
  if (reduced) {
    if (action === "握拳") p.fist = 1;
    if (action === "点赞") p.thumb = 1;
    if (action === "比耶") p.peace = 1;
    if (action === "张手") p.spread = 1;
    return p;
  }
  p.sy = 1 + wave(t, 3.6) * 0.009;
  p.sx = 1 - wave(t, 3.6) * 0.004;
  const blink = t % 4.7;
  p.open = blink > 4.38 ? Math.max(0.06, Math.abs(blink - 4.54) / 0.16) : 1;
  const cycle = t % 1.5;
  switch (action) {
    case "张手":
    case "握拳":
    case "点赞":
    case "比耶": {
      const x = (t % HAND_PERIOD) / HAND_PERIOD;
      const smooth = (v: number) => {
        const a = Math.max(0, Math.min(1, v));
        return a * a * (3 - 2 * a);
      };
      const amount = smooth(x / 0.25) * (1 - smooth((x - 0.7) / 0.3));
      if (action === "握拳") p.fist = amount;
      if (action === "点赞") p.thumb = amount;
      if (action === "比耶") p.peace = amount;
      if (action === "张手") p.spread = amount;
      p.arm = (action === "点赞" ? -4 : action === "比耶" ? 3 : -2) * amount;
      break;
    }
    case "挥手":
      p.arm = wave(t, 1.1) * 13;
      p.angle = wave(t, 2.2) * 1.2;
      break;
    case "跳一下":
    case "庆祝": {
      const x = cycle / 1.5;
      const lift =
        x > 0.18 && x < 0.7 ? Math.sin(((x - 0.18) / 0.52) * Math.PI) : 0;
      p.y = -65 * lift;
      const squash =
        x < 0.18
          ? Math.sin((x / 0.18) * Math.PI) * 0.09
          : x > 0.7
            ? Math.sin(((x - 0.7) / 0.3) * Math.PI) * 0.07
            : 0;
      p.sy = 1 - squash + lift * 0.04;
      p.sx = 1 + squash * 0.7 - lift * 0.025;
      if (action === "庆祝") {
        p.arm = wave(t, 0.6) * 17;
        p.angle = wave(t, 1.5) * 3;
      }
      break;
    }
    case "点头":
      p.sy = 1 - Math.max(0, wave(t, 1.5)) * 0.045;
      p.angle = wave(t, 1.5) * 2;
      p.eyeY = Math.max(0, wave(t, 1.5)) * 5;
      break;
    case "摇头":
      p.angle = wave(t, 1.7) * 4;
      p.eyeX = wave(t, 1.7) * 4;
      break;
    case "思考":
      p.angle = -3 + wave(t, 4);
      p.eyeX = -7;
      p.eyeY = -5;
      p.arm = -4;
      break;
    case "困倦":
      p.sy = 0.97 + wave(t, 4) * 0.013;
      p.open = 0.16 + Math.max(0, wave(t, 4)) * 0.35;
      p.y = 4;
      break;
    case "得意":
      p.sy = 1.025 + wave(t, 3) * 0.005;
      p.arm = -9;
      p.angle = 2;
      p.open = 0.75;
      break;
  }
  return p;
}
export function mix(a: Pose, b: Pose, x: number): Pose {
  const p = { ...a };
  const f = x * x * (3 - 2 * x);
  for (const k of Object.keys(p) as (keyof Pose)[])
    p[k] = a[k] + (b[k] - a[k]) * f;
  return p;
}
// Hand deformation is independent of body movement and the waving shoulder.
// Keeping these channels separate also lets standalone SVGs loop them separately.
export function composeMotion(
  action: BodyAction,
  hand: HandGesture,
  t: number,
  reduced = false,
): Pose {
  const body = motion(action, t, reduced);
  if (hand === "自然") return body;
  const gesture = motion(hand, t, reduced);
  return {
    ...body,
    fist: gesture.fist,
    thumb: gesture.thumb,
    peace: gesture.peace,
    spread: gesture.spread,
  };
}
export const combinationName = (action: BodyAction, hand: HandGesture) =>
  hand === "自然" ? action : `${action} · ${hand}`;
export const totalDuration = (clips: Clip[]) =>
  clips.reduce((s, c) => s + c.duration, 0);
export function locate(clips: Clip[], t: number) {
  let start = 0;
  for (let i = 0; i < clips.length; i++) {
    const c = clips[i];
    if (t < start + c.duration || i === clips.length - 1)
      return { clip: c, index: i, local: Math.max(0, t - start), start };
    start += c.duration;
  }
  return null;
}
export function timelinePose(
  clips: Clip[],
  t: number,
  reduced = false,
  loop = false,
) {
  const at = locate(clips, t);
  if (!at) return motion("待机", 0, reduced);
  const current = composeMotion(
    at.clip.action,
    at.clip.hand,
    at.local,
    reduced,
  );
  if (reduced) return current;
  if (
    loop &&
    at.index === clips.length - 1 &&
    at.clip.duration - at.local < 0.22
  ) {
    const first = clips[0];
    return mix(
      current,
      composeMotion(
        first.action,
        first.hand,
        at.local - at.clip.duration,
        reduced,
      ),
      Math.max(0, Math.min(1, (at.local - at.clip.duration + 0.22) / 0.22)),
    );
  }
  if (at.index > 0 && at.local < 0.22) {
    const prev = clips[at.index - 1];
    return mix(
      composeMotion(prev.action, prev.hand, prev.duration + at.local, reduced),
      current,
      at.local / 0.22,
    );
  }
  return current;
}
export const viewNames: Record<View, string> = {
  front: "正面",
  side: "侧面",
  back: "背面",
};

const previewTime: Record<Action, number> = {
  待机: 0,
  挥手: 0.3,
  跳一下: 0.65,
  点头: 0.3,
  摇头: 0.4,
  思考: 0,
  困倦: 0,
  得意: 0.4,
  庆祝: 0.6,
  张手: 1,
  握拳: 1,
  点赞: 1,
  比耶: 1,
};
export const actionThumbnails = Object.fromEntries(
  actions.map((action) => [action, motion(action, previewTime[action])]),
) as Record<Action, Pose>;
export const gestureThumbnails = Object.fromEntries(
  handGestures.map((hand) => [hand, composeMotion("待机", hand, 1, true)]),
) as Record<HandGesture, Pose>;
