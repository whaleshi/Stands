import type { BodyAction, HandGesture } from "./model";

export type Language = "zh-CN" | "en";
export const LANGUAGE_STORAGE = "stan-studio-language";

export function loadLanguage(): Language {
  try {
    return localStorage.getItem(LANGUAGE_STORAGE) === "en" ? "en" : "zh-CN";
  } catch {
    return "zh-CN";
  }
}

const english: Readonly<Record<string, string>> = {
  语言: "Language",
  主题: "Theme",
  浅色模式: "Light mode",
  深色模式: "Dark mode",
  重置: "Reset",
  帮助: "Help",
  使用帮助: "Studio help",
  关闭帮助: "Close help",
  角色预览: "Character preview",
  角色视角: "Character view",
  "点击 Stan 挥手": "Make Stan wave",
  "左右拖动连续旋转；方向键微调，Home 回到正面。":
    "Drag sideways to rotate. Use the arrow keys to adjust or Home to face front.",
  "拖动旋转 · 点击挥手": "Drag to rotate · Tap to wave",
  暂停角色动画: "Pause character animation",
  继续角色动画: "Resume character animation",
  "Stan 吉祥物": "Stan mascot",
  正面: "Front",
  侧面: "Side",
  背面: "Back",
  眼睛跟随: "Eye tracking",
  预览缩放: "Preview zoom",
  角色控制: "Character controls",
  控制面板: "Control panel",
  表情: "Expressions",
  动作: "Actions",
  导出: "Export",
  "选择一种表情，即时预览。": "Choose an expression to preview it.",
  当前表情: "Current expression",
  自在: "Relaxed",
  开心: "Happy",
  兴奋: "Excited",
  惊讶: "Surprised",
  得意: "Proud",
  怀疑: "Skeptical",
  难过: "Sad",
  困倦: "Sleepy",
  无语: "Unimpressed",
  生气: "Angry",
  眨眼: "Wink",
  思考: "Thinking",
  动作组合: "Combine actions",
  "身体与手势可同时选择。": "Pair a body action with a hand gesture.",
  加入时间轴: "Add to timeline",
  手部动作: "Hand gestures",
  身体动作: "Body actions",
  "手势：{name}": "Gesture: {name}",
  "添加{name}到时间轴": "Add {name} to timeline",
  "添加{name}": "Add {name}",
  自然: "Natural",
  张手: "Open palm",
  握拳: "Fist",
  点赞: "Thumbs up",
  比耶: "Peace sign",
  待机: "Idle",
  挥手: "Wave",
  跳一下: "Jump",
  点头: "Nod",
  摇头: "Shake head",
  庆祝: "Celebrate",
  "轻轻呼吸，自然眨眼": "Breathe and blink softly",
  向世界打个招呼: "Say hello to the world",
  "蓄力，起跳，轻轻落地": "Crouch, jump, and land softly",
  一点点认同: "Give a little nod",
  温柔地说不: "Gently say no",
  给灵感一点时间: "Take a moment to think",
  慢慢进入梦乡: "Slowly drift off",
  今天也很不错: "Stand a little taller",
  为好事欢呼: "Cheer for good news",
  "保存当前角色，或导出完整时间轴。": "Save the current pose or the full timeline.",
  图片尺寸: "Image size",
  透明背景: "Transparent background",
  "SVG 保留动画": "Animate SVG",
  "PNG 图片": "PNG image",
  "当前视角、表情与姿态": "Current angle, expression, and pose",
  "SVG 矢量": "SVG vector",
  "内嵌动画，可独立播放": "Standalone animated SVG",
  "分层矢量，可继续编辑": "Editable vector layers",
  "WebM 动画": "WebM animation",
  "完整时间轴 · {seconds} 秒 · 1024 × 1024": "Full timeline · {seconds} s · 1024 × 1024",
  "当前浏览器不支持 WebM": "This browser does not support WebM",
  请先添加时间轴片段: "Add a clip to the timeline first",
  "复制 SVG": "Copy SVG",
  "当前浏览器不支持 WebM 导出，请使用 Chrome 或 Edge。":
    "Use Chrome or Edge to export WebM.",
  "请先添加时间轴片段，再导出 WebM。":
    "Add a timeline clip before exporting WebM.",
  "WebM 使用当前配色与背景，按实际时长录制。导出时请保持页面在前台。":
    "WebM records in real time with the current colors and background. Keep this tab visible while exporting.",
  正在生成动画: "Rendering animation",
  取消导出: "Cancel export",
  "Stan · Stands 吉祥物": "Stan · Stands mascot",
  动画时间轴: "Animation timeline",
  恢复默认: "Restore defaults",
  回到开头: "Back to start",
  暂停时间轴: "Pause timeline",
  播放时间轴: "Play timeline",
  时间轴进度: "Timeline progress",
  循环: "Loop",
  "拖动片段 {index}": "Drag clip {index}",
  "拖动排序，也可使用左右方向键移动": "Drag or use the arrow keys to reorder",
  "删除片段 {index}": "Delete clip {index}",
  身体: "Body",
  手部: "Hand",
  "片段 {index} 身体动作": "Clip {index} body action",
  "片段 {index} 手部动作": "Clip {index} hand gesture",
  "片段 {index} 前移": "Move clip {index} earlier",
  "片段 {index} 后移": "Move clip {index} later",
  "片段 {index} 时长": "Clip {index} duration",
  添加动作: "Add action",
  "拖动排序 · 点击预览 · 时长": "Drag to reorder · Tap to preview · Duration",
  "0.5～8 秒": "0.5–8 s",
  "播放 / 暂停": "Play / pause",
  设置保存在当前浏览器: "Settings are saved in this browser",
  "你好，这里是 Stan Studio。": "Welcome to Stan Studio.",
  "选择表情和动作，让 Stan 表达你的想法。": "Choose expressions and actions to bring Stan to life.",
  "左右拖动角色连续旋转，轻点挥手；方向键微调角度，Home 回正面。":
    "Drag Stan sideways to rotate, or tap to wave. Use the arrow keys to adjust the angle or Home to face front.",
  "身体与手势可自由组合；加入时间轴后，也能分别调整每段的身体和手部动作。":
    "Mix body actions and hand gestures. You can edit each separately on the timeline.",
  "在「动作」中点击 +，把动作加入时间轴。": "Select + in Actions to add a clip to the timeline.",
  "拖动片段排序，或用左右箭头移动；时长可设为 0.5～8 秒。":
    "Drag clips or use the arrow buttons to reorder. Each clip can last 0.5–8 seconds.",
  "拖动进度条定位，空格键播放或暂停。":
    "Drag the playhead to seek. Press Space to play or pause.",
  "导出 PNG、独立动画 SVG 或完整时间轴 WebM。":
    "Export a PNG, a standalone animated SVG, or the full timeline as WebM.",
  "设置会保存在当前浏览器。系统开启减少动态效果时，预览会保持静止；手动导出动画仍包含动作。":
    "Settings are saved in this browser. Your system’s reduced motion setting keeps the preview still. Animated exports still include motion.",
  开始创作: "Start creating",
  "浏览器无法保存设置，本次操作仍可正常使用": "This browser could not save your settings.",
  请先添加一个动作: "Add an action to the timeline first.",
  "已添加「{name}」": "Added {name}",
  已恢复默认设置: "Default settings restored",
  时间轴已恢复默认: "Default timeline restored",
  "SVG 已复制": "SVG copied",
  "WebM 已导出": "WebM exported",
  文件已导出: "File exported",
  "复制失败，请允许浏览器访问剪贴板后重试。":
    "Could not copy the SVG. Allow clipboard access and try again.",
  "导出失败，请重试": "Export failed. Try again.",
  已取消导出: "Export canceled",
  "SVG 图像读取失败": "Could not load the SVG image.",
  浏览器无法创建画布: "This browser could not create a canvas.",
  "PNG 生成失败": "Could not generate the PNG.",
  "当前浏览器不支持 WebM，请使用 Chrome 或 Edge": "Use Chrome or Edge to export WebM.",
  请先在时间轴添加动作: "Add an action to the timeline first.",
  视频录制失败: "Could not record the video.",
  "视频数据为空，请重试": "The video is empty. Try again.",
  "Stan Studio — Stands 吉祥物表情、动作与动画工作台。":
    "Stan Studio — create expressions, poses, and animations for the Stands mascot.",
};

type Values = Record<string, string | number>;
export type Translate = (message: string, values?: Values) => string;

export function translator(language: Language): Translate {
  return (message, values) => {
    const copy =
      language === "en" && Object.hasOwn(english, message)
        ? english[message]
        : message;
    return values
      ? copy.replace(/\{(\w+)\}/g, (token, key: string) =>
          Object.hasOwn(values, key) ? String(values[key]) : token,
        )
      : copy;
  };
}

export function localizedCombination(
  t: Translate,
  action: BodyAction,
  hand: HandGesture,
) {
  return hand === "自然" ? t(action) : `${t(action)} · ${t(hand)}`;
}

export function clipCount(language: Language, count: number) {
  if (language === "zh-CN") return `${count} 个片段`;
  return `${count} ${count === 1 ? "clip" : "clips"}`;
}
