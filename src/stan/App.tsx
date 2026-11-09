import { memo, useEffect, useRef, useState } from "react";
import {
  Sun,
  Moon,
  RotateCcw,
  HelpCircle,
  AlertCircle,
  Info,
  Smile,
  MoveUpRight,
  Download,
  Play,
  Pause,
  Check,
  Plus,
  Repeat2,
  GripVertical,
  X,
  Copy,
  ArrowDownToLine,
  Eye,
  Maximize2,
  SkipBack,
  ArrowLeft,
  ArrowRight,
  Film,
  FileCode2,
  Image as ImageIcon,
} from "lucide-react";
import Stan, { EyePair } from "./Stan";
import { LOGO_PATH, LOGO_VIEWBOX } from "./brand";
import {
  commonActions,
  handGestures,
  composeMotion,
  expressions,
  defaults,
  defaultClips,
  HAND_PERIOD,
  durations,
  loadSettings,
  locate,
  motion,
  timelinePose,
  totalDuration,
  viewNames,
  STORAGE,
  type BodyAction,
  type HandGesture,
  type Clip,
  type Settings,
  type View,
} from "./model";
import {
  clipCount,
  LANGUAGE_STORAGE,
  loadLanguage,
  localizedCombination,
  translator,
  type Translate,
} from "./i18n";
import { webmType } from "./capabilities";
import Select from "./Select";
import ActionPanel from "./ActionPanel";
import useTurnGesture from "./useTurnGesture";
import { viewAngle, viewAt } from "./turn";

type Tab = "expression" | "action" | "export";
function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`toggle ${checked ? "on" : ""}`}
      onClick={onChange}
    >
      <span className="toggle-track">
        <span className="toggle-thumb" />
      </span>
    </button>
  );
}
const Face = memo(function Face({
  expression,
}: {
  expression: Settings["expression"];
}) {
  return (
    <svg className="face" viewBox="275 391 156 111" aria-hidden="true">
      <EyePair expression={expression} />
    </svg>
  );
});
function DurationInput({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (value: number) => void;
  label: string;
}) {
  const [draft, setDraft] = useState(String(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setDraft(String(value));
  }, [value]);
  return (
    <input
      type="number"
      aria-label={label}
      min="0.5"
      max="8"
      step="0.5"
      inputMode="decimal"
      aria-describedby="duration-hint"
      aria-invalid={
        draft !== "" &&
        (!Number.isFinite(Number(draft)) ||
          Number(draft) < 0.5 ||
          Number(draft) > 8)
      }
      value={draft}
      onFocus={() => {
        focused.current = true;
      }}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = e.target.valueAsNumber;
        if (Number.isFinite(n) && n >= 0.5 && n <= 8) onChange(n);
      }}
      onBlur={() => {
        focused.current = false;
        const parsed = Number(draft);
        const next =
          draft.trim() && Number.isFinite(parsed)
            ? Math.max(0.5, Math.min(8, parsed))
            : value;
        setDraft(String(next));
        onChange(next);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}
function Mark() {
  return (
    <svg
      width="25"
      height="29"
      viewBox={LOGO_VIEWBOX}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d={LOGO_PATH} />
    </svg>
  );
}
function App() {
  const [s, setS] = useState(loadSettings);
  const [language, setLanguage] = useState(loadLanguage);
  const t = translator(language);
  const alternateLanguage = language === "en" ? "zh-CN" : "en";
  const [tab, setTab] = useState<Tab>("expression");
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [clock, setClock] = useState(0);
  const [running, setRunning] = useState(true);
  const [timelineMode, setTimelineMode] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const [toast, setToast] = useState<{
    message: string | ((t: Translate) => string);
  } | null>(null);
  const [toastKind, setToastKind] = useState<"success" | "error" | "info">(
    "success",
  );
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [oneWave, setOneWave] = useState<number | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [size, setSize] = useState(1024);
  const [transparent, setTransparent] = useState(true);
  const [animate, setAnimate] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [reduced, setReduced] = useState(
    () => matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const progressRef = useRef<AbortController | null>(null);
  const poseRef = useRef(motion("待机", 0));
  const savedRef = useRef(false);
  const helpRef = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const helpOpener = useRef<HTMLElement | null>(null);
  const openHelp = (event: React.MouseEvent<HTMLButtonElement>) => {
    helpOpener.current = event.currentTarget;
    setHelp(true);
  };
  useEffect(() => {
    panelRef.current?.scrollTo({ top: 0, behavior: "instant" });
  }, [tab]);
  const total = totalDuration(s.clips);
  const current = locate(s.clips, time);
  const canWebm = !!webmType();
  const patch = (v: Partial<Settings>) => setS((prev) => ({ ...prev, ...v }));
  const turnGesture = useTurnGesture({
    angle: s.rotation,
    onChange: (rotation) => {
      patch({ rotation, view: viewAt(rotation) });
      setLook({ x: 0, y: 0 });
    },
    onTap: () => {
      setRunning(true);
      setOneWave(clock);
    },
  });
  const notify = (
    message: string | ((t: Translate) => string),
    kind: "success" | "error" | "info" = "success",
  ) => {
    setToastKind(kind);
    setToast({ message });
  };
  useEffect(() => {
    document.documentElement.lang = language;
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute(
        "content",
        translator(language)("Stan Studio — Stands 吉祥物表情、动作与动画工作台。"),
      );
    try {
      localStorage.setItem(LANGUAGE_STORAGE, language);
    } catch {
      // Language still applies for this session when storage is unavailable.
    }
  }, [language]);
  useEffect(() => {
    document.documentElement.dataset.theme = s.theme;
    const persist = () => {
      try {
        localStorage.setItem(STORAGE, JSON.stringify(s));
        savedRef.current = true;
      } catch {
        if (!savedRef.current)
          notify("浏览器无法保存设置，本次操作仍可正常使用", "info");
      }
    };
    if (turnGesture.dragging) {
      const timer = setTimeout(persist, 180);
      return () => clearTimeout(timer);
    }
    persist();
  }, [s, turnGesture.dragging]);
  useEffect(() => {
    const m = matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => setReduced(m.matches);
    m.addEventListener("change", change);
    return () => m.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if (!help || !helpRef.current) return;
    const dialog = helpRef.current;
    const previousOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    dialog.showModal();
    return () => {
      dialog.close();
      document.documentElement.style.overflow = previousOverflow;
      helpOpener.current?.focus({ preventScroll: true });
    };
  }, [help]);
  useEffect(() => {
    let raf = 0,
      last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      if (running && !busy) setClock((v) => v + dt);
      if (playing && !busy && total > 0) {
        setTime((v) => {
          const next = v + dt;
          if (next >= total) {
            if (s.loop) return next % total;
            setPlaying(false);
            return total;
          }
          return next;
        });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running, playing, total, s.loop, busy]);
  useEffect(() => {
    if (time > total) setTime(total);
    if (!total) setPlaying(false);
  }, [total, time]);
  useEffect(() => {
    if (oneWave === null) return;
    const timeout = setTimeout(() => setOneWave(null), 2200);
    return () => clearTimeout(timeout);
  }, [oneWave]);
  useEffect(() => () => progressRef.current?.abort(), []);
  const playTimeline = () => {
    if (!s.clips.length) {
      notify("请先添加一个动作", "info");
      return;
    }
    setTimelineMode(true);
    setOneWave(null);
    setRunning(true);
    if (time >= total) setTime(0);
    setPlaying((v) => !v);
  };
  const playRef = useRef(playTimeline);
  playRef.current = playTimeline;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (
        e.code === "Space" &&
        !["INPUT", "SELECT", "TEXTAREA", "BUTTON"].includes(el.tagName) &&
        !el.isContentEditable &&
        !helpRef.current?.open
      ) {
        e.preventDefault();
        playRef.current();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  let pose = timelineMode
    ? timelinePose(s.clips, time, reduced, s.loop)
    : composeMotion(s.action, s.hand, clock, reduced);
  if (oneWave !== null)
    pose = {
      ...pose,
      ...motion("挥手", clock - oneWave, reduced),
      fist: pose.fist,
      thumb: pose.thumb,
      peace: pose.peace,
      spread: pose.spread,
    };
  poseRef.current = pose;
  const chooseAction = (action: BodyAction) => {
    patch({
      action,
      hand: timelineMode && current ? current.clip.hand : s.hand,
    });
    setTimelineMode(false);
    setPlaying(false);
    setRunning(true);
    setClock(0);
    setOneWave(null);
  };
  const chooseHand = (hand: HandGesture) => {
    patch({
      hand,
      action: timelineMode && current ? current.clip.action : s.action,
    });
    setTimelineMode(false);
    setPlaying(false);
    setRunning(true);
    setClock(0);
    setOneWave(null);
  };
  const addClip = (action: BodyAction) => {
    const hand = timelineMode && current ? current.clip.hand : s.hand;
    const clip: Clip = {
      id: crypto.randomUUID(),
      action,
      hand,
      duration:
        hand === "自然"
          ? durations[action]
          : Math.max(durations[action], HAND_PERIOD),
    };
    setS((prev) => ({ ...prev, clips: [...prev.clips, clip] }));
    setSelected(clip.id);
    notify((translate) =>
      translate("已添加「{name}」", {
        name: localizedCombination(translate, action, hand),
      }),
    );
  };
  const seek = (t: number) => {
    setOneWave(null);
    setTimelineMode(true);
    setTime(Math.max(0, Math.min(total, t)));
  };
  const selectClip = (clip: Clip, index: number) => {
    setSelected(clip.id);
    setPlaying(false);
    seek(s.clips.slice(0, index).reduce((sum, c) => sum + c.duration, 0));
    patch({ action: clip.action, hand: clip.hand });
  };
  const editClip = (
    id: string,
    change: Partial<Pick<Clip, "action" | "hand">>,
  ) => {
    const index = s.clips.findIndex((c) => c.id === id);
    const clips = s.clips.map((c) => (c.id === id ? { ...c, ...change } : c));
    const clip = clips[index];
    if (!clip) return;
    patch({ clips, action: clip.action, hand: clip.hand });
    setSelected(id);
    setPlaying(false);
    setOneWave(null);
    setTimelineMode(true);
    setTime(
      clips.slice(0, index).reduce((sum, c) => sum + c.duration, 0) +
        Math.min(1, clip.duration / 2),
    );
  };
  const reorder = (id: string, to: number) =>
    setS((prev) => {
      const arr = [...prev.clips];
      const from = arr.findIndex((c) => c.id === id);
      if (from < 0 || to < 0 || to >= arr.length) return prev;
      const [c] = arr.splice(from, 1);
      arr.splice(to, 0, c);
      return { ...prev, clips: arr };
    });
  const reset = () => {
    progressRef.current?.abort();
    setS(defaults());
    setPlaying(false);
    setTime(0);
    setClock(0);
    setRunning(true);
    setTimelineMode(false);
    setOneWave(null);
    setSelected(null);
    setLook({ x: 0, y: 0 });
    notify("已恢复默认设置");
  };
  const exportFile = async (kind: "png" | "svg" | "copy" | "webm") => {
    setBusy(true);
    const snapshot = structuredClone(
      timelineMode && current
        ? { ...s, action: current.clip.action, hand: current.clip.hand }
        : s,
    );
    const captured = {
      ...poseRef.current,
      eyeX: poseRef.current.eyeX + look.x,
      eyeY: poseRef.current.eyeY + look.y,
    };
    try {
      const Export = await import("./export");
      if (kind === "png")
        await Export.png(snapshot, captured, {
          size,
          transparent,
          animate: false,
        });
      if (kind === "svg")
        Export.download(
          new Blob(
            [Export.svgMarkup(snapshot, captured, { transparent, animate })],
            { type: "image/svg+xml" },
          ),
          Export.filename(snapshot, "svg"),
        );
      if (kind === "copy")
        await navigator.clipboard.writeText(
          Export.svgMarkup(snapshot, captured, { transparent, animate }),
        );
      if (kind === "webm") {
        progressRef.current = new AbortController();
        setProgress(0);
        await Export.webm(snapshot, setProgress, progressRef.current.signal);
      }
      notify(
        kind === "copy"
          ? "SVG 已复制"
          : kind === "webm"
            ? "WebM 已导出"
            : "文件已导出",
      );
    } catch (e) {
      notify(
        kind === "copy"
          ? "复制失败，请允许浏览器访问剪贴板后重试。"
          : e instanceof Error
            ? e.message
            : "导出失败，请重试",
        e instanceof Error && e.message === "已取消导出" ? "info" : "error",
      );
    } finally {
      setBusy(false);
      setProgress(null);
      progressRef.current = null;
    }
  };
  const togglePreview = () => {
    if (timelineMode) {
      if (playing) {
        setPlaying(false);
        setRunning(false);
      } else {
        setRunning(true);
        playTimeline();
      }
    } else setRunning((v) => !v);
  };
  return (
    <div className="studio">
      <header className="topbar">
        <div className="identity">
          <Mark />
          <h1>Stan Studio</h1>
          <span className="brand-divider" />
          <span className="by-stands">By Stands.social</span>
        </div>
        <div className="top-actions">
          <div
            className="language-picker top-segments"
            role="group"
            aria-label={t("语言")}
          >
            <button
              lang="zh-CN"
              aria-pressed={language === "zh-CN"}
              className={language === "zh-CN" ? "active" : ""}
              onClick={() => setLanguage("zh-CN")}
            >
              中文
            </button>
            <button
              lang="en"
              aria-label="English"
              aria-pressed={language === "en"}
              className={language === "en" ? "active" : ""}
              onClick={() => setLanguage("en")}
            >
              EN
            </button>
          </div>
          <button
            className="language-compact"
            lang={alternateLanguage}
            aria-label={alternateLanguage === "en" ? "English" : "中文"}
            onClick={() => setLanguage(alternateLanguage)}
          >
            {alternateLanguage === "en" ? "EN" : "中文"}
          </button>
          <div className="theme-picker top-segments" role="group" aria-label={t("主题")}>
            <button
              aria-label={t("浅色模式")}
              aria-pressed={s.theme === "light"}
              className={s.theme === "light" ? "active" : ""}
              onClick={() => patch({ theme: "light" })}
            >
              <Sun size={16} />
            </button>
            <button
              aria-label={t("深色模式")}
              aria-pressed={s.theme === "dark"}
              className={s.theme === "dark" ? "active" : ""}
              onClick={() => patch({ theme: "dark" })}
            >
              <Moon size={16} />
            </button>
          </div>
          <span className="top-divider" />
          <button className="text-button" aria-label={t("重置")} onClick={reset}>
            <RotateCcw size={15} />
            <span>{t("重置")}</span>
          </button>
          <button
            className="help-button icon-button"
            aria-label={t("帮助")}
            onClick={openHelp}
          >
            <HelpCircle size={19} />
          </button>
        </div>
      </header>
      <main>
        <div className="workspace">
          <section className="preview-panel" aria-label={t("角色预览")}>
            <div className="preview-caption">
              <span>
                <span className="live-dot" />
                {t("角色预览")}
              </span>
              <span>
                STAN / {t(viewNames[s.view])} · {Math.round(s.rotation)}°
              </span>
            </div>
            <div
              className="stage"
              onPointerMove={(e) => {
                if (
                  !s.follow ||
                  turnGesture.dragging ||
                  e.pointerType === "touch"
                )
                  return;
                const rect = e.currentTarget.getBoundingClientRect();
                setLook({
                  x: Math.max(
                    -18,
                    Math.min(
                      18,
                      ((e.clientX - rect.left - rect.width / 2) / rect.width) *
                        48,
                    ),
                  ),
                  y: Math.max(
                    -12,
                    Math.min(
                      12,
                      ((e.clientY - rect.top - rect.height / 2) / rect.height) *
                        32,
                    ),
                  ),
                });
              }}
              onPointerLeave={() => setLook({ x: 0, y: 0 })}
            >
              <button
                className={`character-button ${turnGesture.dragging ? "is-turning" : ""}`}
                aria-label={t("点击 Stan 挥手")}
                aria-describedby="stan-turn-help"
                aria-description={t("左右拖动连续旋转；方向键微调，Home 回到正面。")}
                {...{
                  onPointerDown: turnGesture.onPointerDown,
                  onPointerMove: turnGesture.onPointerMove,
                  onPointerUp: turnGesture.onPointerUp,
                  onPointerCancel: turnGesture.onPointerCancel,
                  onLostPointerCapture: turnGesture.onLostPointerCapture,
                  onClick: turnGesture.onClick,
                  onKeyDown: turnGesture.onKeyDown,
                }}
                style={{ "--zoom": s.zoom / 100 } as React.CSSProperties}
              >
                <Stan
                  theme={s.theme}
                  view={s.view}
                  rotation={s.rotation}
                  expression={s.expression}
                  pose={pose}
                  look={s.follow ? look : { x: 0, y: 0 }}
                  label={t("Stan 吉祥物")}
                  className="main-stan"
                />
              </button>
              <span className="stage-hint" id="stan-turn-help">
                {t("拖动旋转 · 点击挥手")}
              </span>
              <button
                className="preview-pause icon-button"
                aria-label={running ? t("暂停角色动画") : t("继续角色动画")}
                onClick={togglePreview}
              >
                {running ? <Pause size={16} /> : <Play size={16} />}
              </button>
            </div>
            <div className="preview-toolbar">
              <div className="views" role="group" aria-label={t("角色视角")}>
                {(["front", "side", "back"] as View[]).map((v) => (
                  <button
                    key={v}
                    aria-pressed={Math.abs(s.rotation - viewAngle[v]) < 0.05}
                    className={
                      Math.abs(s.rotation - viewAngle[v]) < 0.05 ? "active" : ""
                    }
                    onClick={() => patch({ view: v, rotation: viewAngle[v] })}
                  >
                    {t(viewNames[v])}
                  </button>
                ))}
              </div>
              <div className="preview-tools">
                <label className="follow-control">
                  <Eye size={15} />
                  <span>{t("眼睛跟随")}</span>
                  <Toggle
                    label={t("眼睛跟随")}
                    checked={s.follow}
                    onChange={() => {
                      patch({ follow: !s.follow });
                      setLook({ x: 0, y: 0 });
                    }}
                  />
                </label>
                <span className="toolbar-divider" />
                <div className="zoom-control">
                  <Maximize2 size={14} />
                  <Select
                    label={t("预览缩放")}
                    value={s.zoom}
                    onChange={(zoom) => patch({ zoom })}
                    options={[75, 100, 125, 150].map((value) => ({
                      value,
                      label: `${value}%`,
                    }))}
                  />
                </div>
              </div>
            </div>
          </section>
          <aside className="control-panel" aria-label={t("角色控制")}>
            <nav className="tabs" role="tablist" aria-label={t("控制面板")}>
              {(
                [
                  { id: "expression", name: t("表情"), icon: Smile },
                  { id: "action", name: t("动作"), icon: MoveUpRight },
                  { id: "export", name: t("导出"), icon: Download },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  role="tab"
                  id={`tab-${item.id}`}
                  aria-controls={`panel-${item.id}`}
                  aria-selected={tab === item.id}
                  tabIndex={tab === item.id ? 0 : -1}
                  className={tab === item.id ? "active" : ""}
                  onClick={() => setTab(item.id)}
                  onKeyDown={(e) => {
                    if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
                      const tabs: Tab[] = ["expression", "action", "export"];
                      const next =
                        tabs[
                          (tabs.indexOf(tab) +
                            (e.key === "ArrowRight" ? 1 : 2)) %
                            3
                        ];
                      setTab(next);
                      document.getElementById(`tab-${next}`)?.focus();
                    }
                  }}
                >
                  <item.icon size={16} />
                  {item.name}
                </button>
              ))}
            </nav>
            <div
              className="panel-content"
              ref={panelRef}
              role="tabpanel"
              id={`panel-${tab}`}
              aria-labelledby={`tab-${tab}`}
            >
              {tab === "expression" && (
                <>
                  <div className="section-heading">
                    <h2>{t("表情")}</h2>
                    <p>{t("选择一种表情，即时预览。")}</p>
                  </div>
                  <div className="expression-grid">
                    {expressions.map((e) => (
                      <button
                        key={e}
                        aria-pressed={s.expression === e}
                        className={`expression-card ${s.expression === e ? "selected" : ""}`}
                        onClick={() => patch({ expression: e })}
                      >
                        <Face expression={e} />
                        <span>{t(e)}</span>
                        {s.expression === e && (
                          <Check size={12} className="selected-check" />
                        )}
                      </button>
                    ))}
                  </div>
                  <div className="panel-note">
                    <span className="tiny-dot" />
                    {t("当前表情")}<span>{t(s.expression)}</span>
                  </div>
                </>
              )}
              {tab === "action" && (
                <ActionPanel
                  settings={
                    timelineMode && current
                      ? {
                          ...s,
                          action: current.clip.action,
                          hand: current.clip.hand,
                        }
                      : s
                  }
                  t={t}
                  onBody={chooseAction}
                  onHand={chooseHand}
                  onAdd={addClip}
                />
              )}
              {tab === "export" && (
                <>
                  <div className="section-heading">
                    <h2>{t("导出")}</h2>
                    <p>{t("保存当前角色，或导出完整时间轴。")}</p>
                  </div>
                  <div className="export-options">
                    <div className="setting-row">
                      <span>{t("图片尺寸")}</span>
                      <Select
                        label={t("图片尺寸")}
                        value={size}
                        onChange={setSize}
                        menuWidth={160}
                        options={[512, 1024, 2048].map((value) => ({
                          value,
                          label: `${value} × ${value}`,
                        }))}
                      />
                    </div>
                    <div className="setting-row">
                      <span>{t("透明背景")}</span>
                      <Toggle
                        label={t("透明背景")}
                        checked={transparent}
                        onChange={() => setTransparent(!transparent)}
                      />
                    </div>
                    <div className="setting-row">
                      <span>{t("SVG 保留动画")}</span>
                      <Toggle
                        label={t("SVG 保留动画")}
                        checked={animate}
                        onChange={() => setAnimate(!animate)}
                      />
                    </div>
                  </div>
                  <div className="export-cards">
                    <button disabled={busy} onClick={() => exportFile("png")}>
                      <ImageIcon size={19} />
                      <span>
                        <strong>{t("PNG 图片")}</strong>
                        <small>{t("当前视角、表情与姿态")}</small>
                      </span>
                      <ArrowDownToLine size={16} />
                    </button>
                    <button disabled={busy} onClick={() => exportFile("svg")}>
                      <FileCode2 size={19} />
                      <span>
                        <strong>{t("SVG 矢量")}</strong>
                        <small>
                          {animate
                            ? t("内嵌动画，可独立播放")
                            : t("分层矢量，可继续编辑")}
                        </small>
                      </span>
                      <ArrowDownToLine size={16} />
                    </button>
                    <button
                      disabled={busy || !canWebm || !s.clips.length}
                      aria-describedby="export-support"
                      title={
                        !canWebm
                          ? t("当前浏览器不支持 WebM")
                          : !s.clips.length
                            ? t("请先添加时间轴片段")
                            : undefined
                      }
                      onClick={() => exportFile("webm")}
                    >
                      <Film size={19} />
                      <span>
                        <strong>{t("WebM 动画")}</strong>
                        <small>
                          {t("完整时间轴 · {seconds} 秒 · 1024 × 1024", {
                            seconds: total.toFixed(1),
                          })}
                        </small>
                      </span>
                      <ArrowDownToLine size={16} />
                    </button>
                  </div>
                  <button
                    className="copy-button"
                    disabled={busy}
                    onClick={() => exportFile("copy")}
                  >
                    <Copy size={15} />
                    {t("复制 SVG")}
                  </button>
                  <p className="export-note" id="export-support">
                    {!canWebm
                      ? t("当前浏览器不支持 WebM 导出，请使用 Chrome 或 Edge。")
                      : !s.clips.length
                        ? t("请先添加时间轴片段，再导出 WebM。")
                        : t("WebM 使用当前配色与背景，按实际时长录制。导出时请保持页面在前台。")}
                  </p>
                  {progress !== null && (
                    <div className="export-progress" role="status">
                      <div>
                        <span>{t("正在生成动画")}</span>
                        <span>{Math.round(progress * 100)}%</span>
                      </div>
                      <progress value={progress} max={1} />
                      <button onClick={() => progressRef.current?.abort()}>
                        {t("取消导出")}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
            <div className="panel-footer">
              <span>{t("Stan · Stands 吉祥物")}</span>
              <Mark />
            </div>
          </aside>
        </div>
        <section className="timeline" aria-label={t("动画时间轴")}>
          <div className="timeline-heading">
            <div className="timeline-title">
              <Film size={17} />
              <h2>{t("动画时间轴")}</h2>
              <span>{clipCount(language, s.clips.length)}</span>
            </div>
            <button
              className="text-button timeline-reset"
              onClick={() => {
                patch({ clips: defaultClips() });
                setTime(0);
                setPlaying(false);
                setSelected(null);
                notify("时间轴已恢复默认");
              }}
            >
              <RotateCcw size={13} />
              {t("恢复默认")}
            </button>
          </div>
          <div className="timeline-controls">
            <div className="transport">
              <button
                className="icon-button"
                aria-label={t("回到开头")}
                onClick={() => {
                  seek(0);
                  setPlaying(false);
                }}
              >
                <SkipBack size={16} />
              </button>
              <button
                className="play-button"
                aria-label={playing ? t("暂停时间轴") : t("播放时间轴")}
                onClick={playTimeline}
              >
                {playing ? (
                  <Pause size={17} />
                ) : (
                  <Play size={17} fill="currentColor" />
                )}
              </button>
              <span className="time-display">
                {time.toFixed(1)}
                <span> / {total.toFixed(1)} s</span>
              </span>
            </div>
            <div
              className="scrubber-wrap"
              style={
                {
                  "--progress": `${total ? (time / total) * 100 : 0}%`,
                } as React.CSSProperties
              }
            >
              <input
                className="scrubber"
                type="range"
                aria-label={t("时间轴进度")}
                min="0"
                max={total || 1}
                step="0.01"
                value={time}
                disabled={!total}
                onChange={(e) => seek(Number(e.target.value))}
              />
            </div>
            <button
              className={`loop-button ${s.loop ? "active" : ""}`}
              aria-pressed={s.loop}
              aria-label={t("循环")}
              onClick={() => patch({ loop: !s.loop })}
            >
              <Repeat2 size={16} />
              <span>{t("循环")}</span>
            </button>
          </div>
          <div className="timeline-scroll">
            <div className="timeline-track">
              {s.clips.map((clip, i) => (
                <div
                  key={clip.id}
                  data-clip-id={clip.id}
                  draggable
                  className={`clip ${selected === clip.id ? "selected" : ""} ${timelineMode && current?.index === i ? "current" : ""} ${dropTarget === clip.id ? "drop-target" : ""} ${dragging === clip.id ? "dragging" : ""}`}
                  style={{ flexBasis: Math.max(236, clip.duration * 75) }}
                  onDragStart={(e) => {
                    setDragging(clip.id);
                    e.dataTransfer.setData("text/plain", clip.id);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDropTarget(clip.id);
                  }}
                  onDragLeave={() => setDropTarget(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    reorder(e.dataTransfer.getData("text/plain"), i);
                    setDragging(null);
                    setDropTarget(null);
                  }}
                  onDragEnd={() => {
                    setDragging(null);
                    setDropTarget(null);
                  }}
                >
                  <div className="clip-top">
                    <button
                      className="grip drag-handle"
                      draggable
                      aria-label={t("拖动片段 {index}", { index: i + 1 })}
                      title={t("拖动排序，也可使用左右方向键移动")}
                      onKeyDown={(e) => {
                        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                          e.preventDefault();
                          reorder(
                            clip.id,
                            i + (e.key === "ArrowRight" ? 1 : -1),
                          );
                        }
                      }}
                    >
                      <GripVertical size={13} />
                    </button>
                    <button
                      draggable
                      className="clip-name"
                      onClick={() => selectClip(clip, i)}
                    >
                      <span className="clip-index">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      {localizedCombination(t, clip.action, clip.hand)}
                    </button>
                    <button
                      aria-label={t("删除片段 {index}", { index: i + 1 })}
                      className="delete-clip"
                      onClick={() => {
                        patch({
                          clips: s.clips.filter((c) => c.id !== clip.id),
                        });
                        if (selected === clip.id) setSelected(null);
                      }}
                    >
                      <X size={13} />
                    </button>
                  </div>
                  <div
                    className="clip-channels"
                    onPointerDown={(e) => e.stopPropagation()}
                    onDragStart={(e) => e.preventDefault()}
                  >
                    <label>
                      <span>{t("身体")}</span>
                      <Select
                        label={t("片段 {index} 身体动作", { index: i + 1 })}
                        value={clip.action}
                        menuWidth={language === "en" ? 144 : undefined}
                        options={commonActions.map((value) => ({
                          value,
                          label: t(value),
                        }))}
                        onChange={(action) => editClip(clip.id, { action })}
                      />
                    </label>
                    <label>
                      <span>{t("手部")}</span>
                      <Select
                        label={t("片段 {index} 手部动作", { index: i + 1 })}
                        value={clip.hand}
                        menuWidth={language === "en" ? 144 : undefined}
                        options={handGestures.map((value) => ({
                          value,
                          label: t(value),
                        }))}
                        onChange={(hand) => editClip(clip.id, { hand })}
                      />
                    </label>
                  </div>
                  <div className="clip-bottom">
                    <div className="clip-moves">
                      <button
                        disabled={i === 0}
                        aria-label={t("片段 {index} 前移", { index: i + 1 })}
                        onClick={() => reorder(clip.id, i - 1)}
                      >
                        <ArrowLeft size={13} />
                      </button>
                      <button
                        disabled={i === s.clips.length - 1}
                        aria-label={t("片段 {index} 后移", { index: i + 1 })}
                        onClick={() => reorder(clip.id, i + 1)}
                      >
                        <ArrowRight size={13} />
                      </button>
                    </div>
                    <label className="duration">
                      <DurationInput
                        label={t("片段 {index} 时长", { index: i + 1 })}
                        value={clip.duration}
                        onChange={(duration) =>
                          setS((prev) => ({
                            ...prev,
                            clips: prev.clips.map((c) =>
                              c.id === clip.id ? { ...c, duration } : c,
                            ),
                          }))
                        }
                      />
                      s
                    </label>
                  </div>
                  {timelineMode && current?.index === i && (
                    <div
                      className="clip-progress"
                      style={{
                        width: `${Math.min(1, current.local / clip.duration) * 100}%`,
                      }}
                    />
                  )}
                </div>
              ))}
              <button
                className="add-clip"
                onClick={() => {
                  setTab("action");
                  document.getElementById("tab-action")?.scrollIntoView({
                    behavior: reduced ? "instant" : "smooth",
                    block: "nearest",
                  });
                }}
              >
                <Plus size={19} />
                <span>{t("添加动作")}</span>
              </button>
            </div>
          </div>
          <div className="timeline-foot">
            <span>
              {t("拖动排序 · 点击预览 · 时长")}{" "}
              <span id="duration-hint">{t("0.5～8 秒")}</span>
            </span>
            <span className="keyboard-hint">
              <kbd>Space</kbd> {t("播放 / 暂停")}
            </span>
          </div>
        </section>
      </main>
      <footer className="page-footer">
        <span>
          <Mark /> Stands.social
        </span>
        <span>{t("设置保存在当前浏览器")}</span>
        <button
          className="mobile-help text-button"
          aria-label={t("使用帮助")}
          onClick={openHelp}
        >
          <HelpCircle size={14} />
          {t("帮助")}
        </button>
        <span>
          Stan Studio <span className="version">1.0</span>
        </span>
      </footer>
      {toast && (
        <div
          className="toast"
          role={toastKind === "error" ? "alert" : "status"}
        >
          {toastKind === "error" ? (
            <AlertCircle size={16} />
          ) : toastKind === "info" ? (
            <Info size={16} />
          ) : (
            <Check size={16} />
          )}
          {typeof toast.message === "string" ? t(toast.message) : toast.message(t)}
        </div>
      )}
      <dialog
        ref={helpRef}
        className="help-dialog"
        aria-labelledby="help-title"
        aria-describedby="help-summary"
        onKeyDown={(e) => {
          if (e.key !== "Tab") return;
          const items = Array.from(
            e.currentTarget.querySelectorAll<HTMLElement>(
              'button:not(:disabled),input:not(:disabled),[href],[tabindex="0"]',
            ),
          ).filter((el) => el.getClientRects().length);
          const first = items[0],
            last = items.at(-1);
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last?.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first?.focus();
          }
        }}
        onCancel={(e) => {
          e.preventDefault();
          setHelp(false);
        }}
        onClick={(e) => {
          if (e.target !== e.currentTarget) return;
          const rect = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom
          )
            setHelp(false);
        }}
      >
        <div className="dialog-tools">
          <Mark />
          <button
            className="dialog-close icon-button"
            aria-label={t("关闭帮助")}
            onClick={() => setHelp(false)}
          >
            <X size={19} />
          </button>
        </div>
        <h2 id="help-title">{t("你好，这里是 Stan Studio。")}</h2>
        <p id="help-summary">{t("选择表情和动作，让 Stan 表达你的想法。")}</p>
        <ul>
          <li>{t("左右拖动角色连续旋转，轻点挥手；方向键微调角度，Home 回正面。")}</li>
          <li>
            {t("身体与手势可自由组合；加入时间轴后，也能分别调整每段的身体和手部动作。")}
          </li>
          <li>{t("在「动作」中点击 +，把动作加入时间轴。")}</li>
          <li>{t("拖动片段排序，或用左右箭头移动；时长可设为 0.5～8 秒。")}</li>
          <li>{t("拖动进度条定位，空格键播放或暂停。")}</li>
          <li>{t("导出 PNG、独立动画 SVG 或完整时间轴 WebM。")}</li>
        </ul>
        <p className="help-sub">
          {t("设置会保存在当前浏览器。系统开启减少动态效果时，预览会保持静止；手动导出动画仍包含动作。")}
        </p>
        <button className="primary-button" onClick={() => setHelp(false)}>
          {t("开始创作")}
        </button>
      </dialog>
    </div>
  );
}
export default App;
