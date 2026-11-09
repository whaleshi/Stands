import { memo } from "react";
import { Check, Play, Plus } from "lucide-react";
import Stan from "./Stan";
import { localizedCombination, type Translate } from "./i18n";
import { handPath } from "./hand-geometry";
import {
  commonActions,
  handGestures,
  gestureThumbnails,
  actionThumbnails,
  descriptions,
  type BodyAction,
  type HandGesture,
  type Settings,
} from "./model";

const HandPreview = memo(function HandPreview({ hand }: { hand: HandGesture }) {
  return (
    <svg viewBox="50 180 220 240" aria-hidden="true">
      <path d={handPath(0, gestureThumbnails[hand])} fill="currentColor" />
    </svg>
  );
});
export default function ActionPanel({
  settings: s,
  t,
  onBody,
  onHand,
  onAdd,
}: {
  settings: Settings;
  t: Translate;
  onBody: (action: BodyAction) => void;
  onHand: (hand: HandGesture) => void;
  onAdd: (action: BodyAction) => void;
}) {
  return (
    <>
      <div className="section-heading">
        <h2>{t("动作组合")}</h2>
        <p>{t("身体与手势可同时选择。")}</p>
      </div>
      <div className="combination-bar">
        <span aria-live="polite">{localizedCombination(t, s.action, s.hand)}</span>
        <button className="add-combination" onClick={() => onAdd(s.action)}>
          <Plus size={15} />
          {t("加入时间轴")}
        </button>
      </div>
      <section className="action-group" aria-label={t("手部动作")}>
        <h3>{t("手部动作")}</h3>
        <div className="gesture-grid">
          {handGestures.map((hand) => (
            <button
              key={hand}
              className={`gesture-card ${s.hand === hand ? "selected" : ""}`}
              aria-label={t("手势：{name}", { name: t(hand) })}
              aria-pressed={s.hand === hand}
              onClick={() => onHand(hand)}
            >
              <HandPreview hand={hand} />
              <span>{t(hand)}</span>
              {s.hand === hand && <Check className="gesture-check" size={12} />}
            </button>
          ))}
        </div>
      </section>
      <section className="action-group" aria-label={t("身体动作")}>
        <h3>{t("身体动作")}</h3>
        <div className="action-list">
          {commonActions.map((a) => (
            <div
              key={a}
              className={`action-card ${s.action === a ? "selected" : ""}`}
            >
              <button
                className="action-preview"
                aria-pressed={s.action === a}
                onClick={() => onBody(a)}
              >
                <span className="action-symbol">
                  <Stan
                    label={t("Stan 吉祥物")}
                    theme={s.theme}
                    view="front"
                    expression={a === "困倦" ? "困倦" : s.expression}
                    pose={actionThumbnails[a]}
                  />
                </span>
                <span>
                  <strong>{t(a)}</strong>
                  <small>{t(descriptions[a])}</small>
                </span>
                <Play size={13} />
              </button>
              <button
                className="add-action icon-button"
                aria-label={t("添加{name}到时间轴", { name: t(a) })}
                title={t("添加{name}", { name: localizedCombination(t, a, s.hand) })}
                onClick={() => onAdd(a)}
              >
                <Plus size={16} />
              </button>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
