import { useId } from "react";
import { Check } from "lucide-react";
import { useI18n } from "../../hooks/useI18n";
import { bn, BigNumber } from "../../lib/number";
import { Fact } from "../ui/Fact";
import {
  HOOK_PREVIEW_SLIPPAGE, HOOK_TARGET_FDV, HOOK_TICK_SPACING,
  hookFeeSplit, previewHookOpening, previewHookFirstBuy, isHookInitialBuy,
} from "./hook-launch-preview";

export type HookSettings = { supply: string; treasury: string; projectShare: string; opening: "immediate" | "manual" };

export function HookLaunchFields({ settings, canChooseOpening, onChange }: {
  settings: HookSettings;
  canChooseOpening: boolean;
  onChange: <K extends keyof HookSettings>(field: K, value: HookSettings[K]) => void;
}) {
  const { t } = useI18n();
  const split = hookFeeSplit(settings.projectShare);
  const openingId = useId();
  return <fieldset className="hook-launch-fields">
    <legend>{t("V4 发行配置", "V4 launch settings")}</legend>
    {canChooseOpening && <div className="hook-opening-choice">
      <span id={openingId} className="hook-opening-label">{t("开盘方式", "Trading starts")}</span>
      <div className="hook-opening-options" role="radiogroup" aria-labelledby={openingId}>
        {(["immediate", "manual"] as const).map(mode => <label key={mode}>
          <input type="radio" name={openingId} checked={settings.opening === mode} onChange={() => onChange("opening", mode)}/>
          <span>
            {mode === "immediate" ? t("立即开盘", "Open immediately") : t("手动开盘", "Open manually")}
            {settings.opening === mode && <Check size={14} aria-hidden="true"/>}
          </span>
        </label>)}
      </div>
      {settings.opening === "manual" && <small>{t("发币后，由创建钱包在代币详情页开启交易。开盘时可选首买。", "After launch, use the creator wallet to open trading on the token page. An initial buy is optional at opening.")}</small>}
    </div>}
    <div className="form-two">
      <div className="hook-launch-field">
        <label htmlFor="hook-supply">{t("代币总量", "Token supply")}</label>
        <input id="hook-supply" type="text" inputMode="numeric" autoComplete="off" required maxLength={21}
          value={settings.supply} aria-describedby="hook-supply-hint" onChange={event => onChange("supply", event.target.value)} />
        <small id="hook-supply-hint">{t(`填写正整数。目标初始 FDV 为 ${HOOK_TARGET_FDV} HYPE。`, `Enter a positive whole number. Target opening FDV is ${HOOK_TARGET_FDV} HYPE.`)}</small>
      </div>
      <div className="hook-launch-field">
        <label htmlFor="hook-share">{t("项目金库分成", "Project treasury share")}</label>
        <div className="unit-input"><input id="hook-share" type="number" min="0" max="100" step="1" required
          aria-describedby="hook-share-hint" value={settings.projectShare} onChange={event => onChange("projectShare", event.target.value)} /><span>%</span></div>
        <small id="hook-share-hint" aria-live="polite">{split
          ? t(`剩余 ${split.buyback}% 用于回购并销毁 STANDS。`, `The remaining ${split.buyback}% buys back and burns STANDS.`)
          : t("输入 0–100 的整数，查看回购销毁份额。", "Enter a whole share from 0 to 100 to see the buyback share.")}</small>
      </div>
    </div>
    <label>{t("项目金库地址", "Project treasury address")}
      <input type="text" autoComplete="off" spellCheck={false} required maxLength={42} placeholder="0x…"
        value={settings.treasury} onChange={event => onChange("treasury", event.target.value)} />
    </label>
  </fieldset>;
}

export function HookLaunchSummary({ settings, symbol, buyFee, sellFee, firstBuy }: {
  settings: HookSettings;
  symbol: string;
  buyFee: number;
  sellFee: number;
  firstBuy: string;
}) {
  const { t, n } = useI18n();
  const opening = previewHookOpening(settings.supply);
  const split = hookFeeSplit(settings.projectShare);
  const initial = firstBuy.trim() || "0";
  const quote = opening && previewHookFirstBuy(opening, initial, buyFee);
  const unit = symbol || t("枚", "tokens");

  return <div className="hook-launch-summary">
    <dl className="facts">
      <Fact label={t("报价资产", "Quote asset")}>HYPE</Fact>
      <Fact label={t("总供应量", "Total supply")}>{opening ? opening.supply.toFormat(0) : "—"}</Fact>
      <Fact label={t("目标初始 FDV", "Target opening FDV")}>{HOOK_TARGET_FDV} HYPE</Fact>
      <Fact label={t("目标开盘单价", "Target opening price")}>{opening ? `${bn(opening.targetPrice.toPrecision(10)).toString()} HYPE` : "—"}</Fact>
      <Fact label={t("对齐后初始 FDV", "Tick-aligned opening FDV")}>{opening ? `≈ ${opening.openingFdv.toFixed(3, BigNumber.ROUND_HALF_UP)} HYPE` : "—"}</Fact>
      <Fact label={t("对齐后开盘单价", "Tick-aligned opening price")}>{opening ? `≈ ${bn(opening.openingPrice.toPrecision(9)).toString()} HYPE` : "—"}</Fact>
      <Fact label={t("买入 / 卖出费率", "Buy / sell fee")}>{buyFee}% / {sellFee}%</Fact>
      {settings.opening === "manual"
        ? <Fact label={t("开盘方式", "Trading starts")}>{t("手动开盘", "Open manually")}</Fact>
        : <Fact label={t("首买金额", "Initial buy")}>{isHookInitialBuy(initial) ? `${n(initial, 18)} HYPE` : "—"}</Fact>}
      {quote && <>
        <Fact label={t("首买预计收到", "Estimated initial output")}>{n(quote.output.toFixed(), quote.output.lt(1e-8) ? 18 : 8)} {unit}</Fact>
        <Fact label={t("预估最低收到", "Estimated minimum output")}>{n(quote.minimum.toFixed(), quote.minimum.lt(1e-8) ? 18 : 8)} {unit}</Fact>
      </>}
    </dl>
    {quote && <p className="hook-launch-hint">{t(`首买按 ${HOOK_PREVIEW_SLIPPAGE}% 滑点估算。`, `Initial buy estimate uses ${HOOK_PREVIEW_SLIPPAGE}% slippage.`)}</p>}
    <div className="hook-split">
      <h3>{t("手续费分账", "Fee split")}</h3>
      {split && <div className="hook-split-bar" aria-hidden="true"><span style={{ width: `${split.project}%` }}/></div>}
      <dl className="facts">
        <Fact label={t("项目金库", "Project treasury")}>{split ? `${split.project}%` : "—"}</Fact>
        <Fact label={t("STANDS 回购销毁", "STANDS buyback and burn")}>{split ? `${split.buyback}%` : "—"}</Fact>
        <Fact label={t("项目金库地址", "Project treasury address")}>{settings.treasury.trim() || "—"}</Fact>
        <Fact label={t("LP 规则", "LP policy")}>{t("单边 LP 本金锁定", "Locked single-sided LP principal")}</Fact>
      </dl>
    </div>
    <p className="hook-launch-hint">{t(`原生 HYPE 报价 · 单边代币流动性 · Tick 间距 ${HOOK_TICK_SPACING}`, `Native HYPE quote · Single-sided token liquidity · Tick spacing ${HOOK_TICK_SPACING}`)}</p>
  </div>;
}
