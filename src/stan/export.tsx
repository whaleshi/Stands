import { viewAngle } from "./turn";
import { webmType } from "./capabilities";
import { fixWebmDuration } from "@fix-webm-duration/fix";
import { preserveStreamBoundaries } from "./webm-headers";
import { renderToStaticMarkup } from "react-dom/server";
import Stan from "./Stan";
import {
  composeMotion,
  combinationName,
  timelinePose,
  totalDuration,
  type Pose,
  type Settings,
} from "./model";
export type ExportOptions = {
  size: number;
  transparent: boolean;
  animate: boolean;
};
export function filename(s: Settings, format: string) {
  const angle = s.rotation ?? viewAngle[s.view];
  const suffix =
    Math.abs(angle - viewAngle[s.view]) > 0.05
      ? `-${Math.round(angle * 10) / 10}deg`
      : "";
  const body = {
    待机: "idle",
    挥手: "wave",
    跳一下: "jump",
    点头: "nod",
    摇头: "shake",
    思考: "think",
    困倦: "sleepy",
    得意: "proud",
    庆祝: "celebrate",
  }[s.action];
  const gesture = {
    自然: "natural",
    张手: "open",
    握拳: "fist",
    点赞: "thumbs-up",
    比耶: "peace",
  }[s.hand];
  const combo = s.hand !== "自然" ? `-${body}-${gesture}` : "";
  return `Stan-${s.theme === "light" ? "charcoal" : "white"}-${s.view}${suffix}${combo}.${format}`;
}
export function svgMarkup(
  s: Settings,
  p: Pose,
  options: Pick<ExportOptions, "transparent" | "animate">,
) {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    renderToStaticMarkup(
      <Stan
        theme={s.theme}
        view={s.view}
        rotation={s.rotation ?? viewAngle[s.view]}
        expression={s.expression}
        label={`Stan · ${combinationName(s.action, s.hand)}`}
        pose={options.animate ? composeMotion(s.action, s.hand, 0) : p}
        animated={options.animate ? s.action : undefined}
        animatedHand={options.animate ? s.hand : undefined}
        background={!options.transparent}
      />,
    )
  );
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export async function rasterize(svg: string, canvas: HTMLCanvasElement) {
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const img = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("SVG 图像读取失败"));
      img.src = url;
    });
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("浏览器无法创建画布");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  } finally {
    URL.revokeObjectURL(url);
  }
}
export async function png(s: Settings, p: Pose, o: ExportOptions) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = o.size;
  await rasterize(
    svgMarkup(s, p, { transparent: o.transparent, animate: false }),
    canvas,
  );
  const blob = await new Promise<Blob>((res, rej) =>
    canvas.toBlob(
      (b) => (b ? res(b) : rej(new Error("PNG 生成失败"))),
      "image/png",
    ),
  );
  download(blob, filename(s, "png"));
  return blob;
}
export async function webm(
  s: Settings,
  progress: (n: number) => void,
  signal: AbortSignal,
) {
  const type = webmType();
  if (!type) throw new Error("当前浏览器不支持 WebM，请使用 Chrome 或 Edge");
  const total = totalDuration(s.clips);
  if (!total) throw new Error("请先在时间轴添加动作");
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const draw = (t: number) =>
    rasterize(
      svgMarkup(s, timelinePose(s.clips, t, false, s.loop), {
        transparent: false,
        animate: false,
      }),
      canvas,
    );
  await draw(0);
  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, {
    mimeType: type,
    videoBitsPerSecond: 6_000_000,
  });
  const chunks: Blob[] = [];
  const done = new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    recorder.onstop = () => resolve(new Blob(chunks, { type }));
    recorder.onerror = () => reject(new Error("视频录制失败"));
  });
  // MediaRecorder timestamps come from real time. Render against the same monotonic clock.
  let cancelled = false;
  const cancel = () => {
    cancelled = true;
    if (recorder.state !== "inactive") recorder.stop();
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    if (signal.aborted) throw new Error("已取消导出");
    recorder.start(100);
    const start = performance.now();
    let reportedAt = -Infinity;
    while (true) {
      if (cancelled) throw new Error("已取消导出");
      const frameStart = performance.now();
      const elapsed = (frameStart - start) / 1000;
      if (elapsed >= total) break;
      await draw(elapsed);
      // Updating a long editor timeline for every captured frame competes with
      // SVG rasterization. The progress display only needs ten updates a second.
      if (elapsed - reportedAt >= 0.1) {
        progress(Math.min(0.99, elapsed / total));
        reportedAt = elapsed;
      }
      const remaining = 1000 / 30 - (performance.now() - frameStart);
      await new Promise((r) => setTimeout(r, Math.max(0, remaining)));
    }
    if (recorder.state !== "inactive") recorder.stop();
    const raw = await done;
    const blob = await preserveStreamBoundaries(
      raw,
      await fixWebmDuration(raw, total * 1000, { logger: false }),
    );
    if (cancelled) throw new Error("已取消导出");
    if (blob.size < 100) throw new Error("视频数据为空，请重试");
    progress(1);
    download(blob, filename(s, "webm"));
    return blob;
  } finally {
    signal.removeEventListener("abort", cancel);
    if (recorder.state !== "inactive") recorder.stop();
    stream.getTracks().forEach((t) => t.stop());
  }
}
