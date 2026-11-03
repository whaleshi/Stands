import { formatBigNumberDown } from "../../../lib/number";
import { useMemo, useState } from "react";
import { Stage } from "../../kit/stage";
import { Count } from "../../kit/motion/Count";
import { Roll } from "../../kit/motion/Roll";
import { Row } from "../../kit/parts/Row";
import { useReducedMotion } from "../../kit/reduced-motion";
import type { Act } from "../../kit/act";
import { Artwork } from "../../ui/icons";
import VerifiedMark from "../../ui/VerifiedMark";
import { useI18n } from "../../../hooks/useI18n";
import "./story.css";

type Kind = "confirm" | "fees" | "external-fees" | "deadline";
type State = { step: number; distributed: number; day: number };
const START: State = { step: 0, distributed: 0, day: 0 };
const POSTER: State = { step: 3, distributed: 3, day: 8 };
const POINTER = { at: "endorse-one", style: "arrow" as const, ripple: true };
const money = (value: number) => formatBigNumberDown(value, 2) + " HYPE";
// Adapted from Stageshow's payout-flow: retained rows, causal arrivals,
// staggered amounts and a completed payoff. This script never touches product state.
async function perform(kind: Kind, a: Act<State>) {
  await a.wait(1200);
  if (kind === "confirm") {
    a.mark("review"); await a.move("endorse-one", { duration: 850 }); await a.wait(600);
    await a.click("endorse-one"); await a.set({ step: 1 }); await a.wait(1500);
    a.mark("confirmed"); await a.set({ step: 2 }); await a.wait(2000);
    a.mark("only-this-token"); await a.set({ step: 3 }); await a.wait(2200);
  } else if (kind === "fees" || kind === "external-fees") {
    a.mark("fee"); await a.set({ step: 1 }); await a.wait(1400);
    for (let i = 1; i <= (kind === "external-fees" ? 2 : 3); i++) { a.mark((kind === "external-fees" ? ["buyback", "platform-revenue"] : ["creator", "operations", "buyback"])[i - 1]); await a.set({ distributed: i }); await a.wait(1600); }
    a.mark("allocated"); await a.set({ step: 3 }); await a.wait(kind === "external-fees" ? 3600 : 2200);
  } else {
    a.mark("before-deadline"); await a.set({ step: 1, day: 6 }); await a.wait(2400);
    a.mark("deadline"); await a.set({ step: 2, day: 7 }); await a.wait(2600);
    a.mark("late-confirmation"); await a.set({ step: 3, day: 8 }); await a.wait(2500);
  }
}
export default function RuleStory({ kind, theme }: { kind: Kind; theme: "light" | "dark" }) {
  const { t, language } = useI18n(), reduced = useReducedMotion();
  const [revision, setRevision] = useState(0), [result, setResult] = useState(false), [finished, setFinished] = useState(false);
  const script = useMemo(() => async (act: Act<State>) => { await perform(kind, act); setFinished(true); }, [kind]);
  const fees = kind === "fees" || kind === "external-fees", external = kind === "external-fees";
  const feeRows = external ? [[t("回购资金池", "Buyback fund"), 20, .2], [t("平台收入钱包", "Platform revenue"), 80, .8]] : [[t("创建者", "Creator"), 10, .1], [t("平台运营", "Operations"), 30, .3], [t("回购销毁", "Buyback & burn"), 60, .6]];
  const title = kind === "external-fees" ? t("外部币 1% 服务费如何分配", "How the external 1% fee is split") : kind === "confirm" ? t("一枚代币，一次确认", "One token. One confirmation.") : kind === "fees" ? t("1 HYPE 手续费如何分配", "Where 1 HYPE in fees goes") : t("确认时间决定奖励归属", "Timing determines reward ownership");
  const caption = external ? t("买入 100 HYPE，Stands 服务费 1 HYPE：0.2 HYPE 回购，0.8 HYPE 平台收入。99 HYPE 交由原协议交易，原协议费与 Gas 另计。归集不等于已销毁。", "A 100 HYPE buy pays a 1 HYPE Stands fee: 0.2 HYPE to buybacks, 0.8 HYPE to platform revenue. The original protocol trades the remaining 99 HYPE; its fees and gas are separate. Collection is not a burn.") : kind === "confirm" ? t("同一个 X 身份收到两份邀请，确认 $KAI 不会同时确认 $BUILD。", "The same X identity has two invitations. Endorsing KAI does not endorse BUILD.") : kind === "fees" ? t("自主发行 · 买入 100 HYPE，费率 1%；99 HYPE 兑换代币，1 HYPE 按比例分账。", "Self-launch: a 100 HYPE buy at 1% uses 99 HYPE for tokens and allocates the 1 HYPE fee.") : t("同为 0.45 HYPE 暂存奖励，超时后转入回购；晚确认只获得未来 45% 份额。", "A held 0.45 HYPE reward goes to buyback on expiry. Late confirmation earns only the future 45% share.");
  const tokens = useMemo(() => ({ "--ss-font": '"Manrope Variable", "PingFang SC", sans-serif', "--ss-canvas": "var(--surface)", "--ss-surface": "var(--ground)", "--ss-chrome": "var(--ground)", "--ss-text": "var(--muted)", "--ss-text-strong": "var(--ink)", "--ss-text-faint": "var(--ink)", "--ss-line": "var(--border)", "--ss-radius-lg": "20px", "--ss-radius-md": "16px", "--ss-accent": "var(--blue)" }), []);
  return <figure className="rule-story" id={"rule-story-" + kind} data-story={kind} aria-labelledby={"rule-story-title-" + kind}>
    <figcaption><span id={"rule-story-title-" + kind}>{title}</span>{!reduced && <button type="button" className="story-control" onClick={() => { if (!finished && !result) { setResult(true); setFinished(true); } else { setResult(false); setFinished(false); } setRevision(value => value + 1); }}>{finished || result ? t("再看一次", "Replay") : t("查看结果", "Show result")}</button>}</figcaption>
    <div aria-hidden="true"><Stage<State> key={revision + language} width={720} height={kind === "confirm" ? 280 : fees ? 336 : 296} compact={{ below: 600, width: 358, height: kind === "confirm" ? 316 : fees ? 424 : 392 }} initial={result ? POSTER : START} poster={POSTER} play="once" script={result ? undefined : script} cursor={kind === "confirm" ? POINTER : undefined} theme={theme} palette="mono" fidelity="realistic" tokens={tokens} className="rs">
      {(s, _rect, layout) => <div className={"rs-scene rs-" + kind} data-layout={layout} data-step={s.step} data-distributed={s.distributed}>
        {kind === "confirm" ? <><div className="rs-confirm-grid"><div className="rs-account"><span className="rs-kicker">{t("指定 X 身份", "Designated X identity")}</span><div className="rs-account-person"><span className="rs-art"><Artwork kind="sun" color="#ffcaa8"/></span><span><b>Kai Lin</b><small>@kai_builds</small></span></div><span className="rs-account-note">{t("逐币确认", "Per-token consent")}</span></div><div className="rs-invitations"><div className="rs-list-label">{t("收到的邀请", "Invitations")}</div>{["Build with Kai", "Keep Building"].map((name, i) => <Row key={name} className="rs-row" lead={<span className="rs-art"><Artwork kind="sun" color="#ffcaa8"/></span>} title={name} subtitle={i === 0 ? "$KAI" : "$BUILD"} pad={12}><div className="rs-confirm-state" data-done={i === 0 && s.step >= 2 || undefined}><div className="rs-confirm-action" data-target={i === 0 ? "endorse-one" : "endorse-other"} data-cursor="pointer"><Roll variant="fade">{i === 0 && s.step === 1 ? t("确认中", "Confirming") : t("确认", "Confirm")}</Roll></div><div className="rs-confirm-mark"><VerifiedMark label={t("本人已站台", "Endorsed")} animated={false} size={22}/></div></div></Row>)}<div className="rs-claim-note"><Roll variant="fade">{s.step >= 3 ? t("只有 $KAI 已站台", "Only KAI is endorsed") : t("每枚代币独立确认", "Each token is separate")}</Roll></div></div></div></> : fees ? <><div className="rs-fee-grid"><div className="rs-order"><span className="rs-kicker">{external ? t("外部代币 · 买入", "External token · Buy") : t("自主发行 · 买入", "Self-launch · Buy")}</span><div className="rs-order-amount">100 <span>HYPE</span></div><div className="rs-order-line"><span>{external ? t("Stands 服务费", "Stands service fee") : t("买入费", "Buy fee")}</span><b>1%</b></div><div className="rs-order-line"><span>{t("用于兑换", "For tokens")}</span><b>99 HYPE</b></div><div className="rs-fee-receipt" data-in={s.step >= 1 || undefined}><span>{external ? t("Stands 实际服务费", "Actual Stands service fee") : t("实际手续费", "Actual fee")}</span><b>1.00 HYPE</b></div></div><div className="rs-allocation"><div className="rs-list-label">{t("手续费分账", "Fee allocation")}</div>{feeRows.map(([label, percent, value], i) => <div key={i} className="rs-allocation-row" data-lit={s.distributed > i || undefined}><Row className="rs-row" title={<span>{label} <small>{percent}%</small></span>} meta={<Count value={s.distributed > i ? Number(value) : 0} duration={700} format={money}/>} pad={12}/></div>)}<div className="rs-split" aria-hidden="true">{(external ? [20,80] : [10,30,60]).map((share,i)=><span key={i} style={{flex:share,opacity:s.distributed>i?1:.15}}/>)}</div>{external && <div className="rs-fee-status">{t("成交后归集，按批次买入并销毁", "Collected after execution; purchases and burns run in batches")}</div>}</div></div></> : <><div className="rs-time-head"><span>{t("7 天站台窗口", "7-day endorsement window")}</span><Count value={s.day} duration={1000} format={value=>language === "zh" ? `第 ${Math.round(value)} 天` : `Day ${Math.round(value)}`}/></div><div className="rs-timeline"><div className="rs-time-rail"><span style={{width:`${s.day / 8 * 100}%`}}/><i/></div><div className="rs-time-labels"><span>{t("创建", "Launch")}</span><b>168h</b><span>{t("第 8 天", "Day 8")}</span></div></div><div className="rs-deadline-cases"><div><Row className="rs-row" title={t("截止前确认", "Before the deadline")} subtitle={<Roll variant="fade">{s.step >= 1 ? t("暂存奖励归本人", "Held reward earned") : t("暂存中", "Reward held")}</Roll>} meta={<Count value={.45} format={money}/>} pad={12}/><div className="rs-case-note" data-in={s.step >= 1 || undefined}>{t("未来继续获得 45%", "Future share stays at 45%")}</div></div><div><Row className="rs-row" title={t("超时后确认", "After the deadline")} subtitle={<Roll variant="fade">{s.step >= 2 ? t("历史奖励转入回购", "Past reward goes to buyback") : t("暂存中", "Reward held")}</Roll>} meta={<Count value={.45} format={money}/>} pad={12}/><div className="rs-case-note" data-in={s.step >= 3 || undefined}>{t("仅获得未来 45%", "Earns future 45% only")}</div></div></div></>}
      </div>}
    </Stage></div><p className="rule-story-caption">{caption}</p>
  </figure>;
}
