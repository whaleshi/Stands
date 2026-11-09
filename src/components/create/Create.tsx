import {useQuery,useQueryClient} from '@tanstack/react-query';
import { ipfsImageUri } from "../../lib/ipfs";
import { useEffect, useState, useRef, useCallback, type FormEvent } from "react";
import { ArrowRight, Check } from "lucide-react";
import { isAddress, zeroAddress } from "viem";
import { useI18n } from "../../hooks/useI18n";
import { api, ApiError } from "../../lib/api";
import { resolveIdentity } from "../../lib/demo-data";
import { quote, type CreateDraft, type Token, type Identity, type Quote } from "../../lib/domain";
import { Artwork } from "../ui/icons";
import { Fact } from "../ui/Fact";
import { Distribution } from "../shared/Distribution";
import { useProduct } from "../../hooks/useProduct";
import TokenImageUpload from "./TokenImageUpload";
import FeeSelect from "./FeeSelect";
import { HookLaunchFields, HookLaunchSummary, type HookSettings } from "./HookLaunchPreview";
import HookLaunchDialog, { loadPendingHookLaunch } from "./HookLaunchDialog";
import { hookLaunch } from "../../lib/contracts";
import { runtime } from "../../config/runtime";
import { hookFeeSplit, isHookInitialBuy, previewHookFirstBuy, previewHookOpening } from "./hook-launch-preview";
import { bn } from "../../lib/number";
import { normalizeProjectLink, type ProjectLinkKind } from "../../lib/project-links";
import type { OpenSheet } from "../../types/actions";
import { createDraftStorageKey, launchIdeaMedia, type LaunchIdea } from "../../lib/launch-ideas";
const blank = { name: "", symbol: "", description: "", image: undefined as string | undefined, imageRemoved: false, mode: "invite" as "self" | "invite", modeChosen: false, handle: "", buyTax: 1, sellTax: 1, first: "", x: "", telegram: "", website: "" };
type Fields = typeof blank;
type HookDraft = Fields & HookSettings;
type LaunchMode = Fields["mode"] | "hook";
const hookDefaults: HookDraft = { ...blank, mode: "self", supply: "1000000000", treasury: "", projectShare: "80" };
const hookDraftKey = "stands:v4-launch-draft";
function loadHookDraft(): { selected: boolean; draft: HookDraft } {
  try {
    const saved = JSON.parse(sessionStorage.getItem(hookDraftKey) || "null");
    if (saved && typeof saved.draft?.name === "string" && typeof saved.draft.symbol === "string") {
      return { selected: saved.selected === true, draft: { ...hookDefaults, ...saved.draft, symbol: saved.draft.symbol.trim().toUpperCase() } };
    }
  } catch { /* The form can be used without browser storage. */ }
  return { selected: false, draft: hookDefaults };
}
function loadDraft(storageKey: string, defaults: Fields, idea?: LaunchIdea): Fields {
  try {
    const data = JSON.parse(sessionStorage.getItem(storageKey) || "null");
    if (!data || typeof data.name !== "string") return defaults;
    // Migrate an untouched old default; keep intentional choices and existing work.
    const hasWork = ["name", "symbol", "description", "image", "handle", "first", "x", "telegram", "website"].some(key => !!data[key]) || (data.buyTax != null && data.buyTax !== 1) || (data.sellTax != null && data.sellTax !== 1);
    const savedImage = ipfsImageUri(data.image);
    return { ...defaults, ...data,
      name: data.name === idea?.previousName && data.symbol === defaults.symbol ? defaults.name : data.name,
      image: data.imageRemoved === true || savedImage === idea?.legacyImage ? undefined : savedImage,
      handle: typeof data.handle === "string" ? data.handle.trim().replace(/^@+/, "") : defaults.handle,
      mode: data.mode === "self" && (hasWork || data.modeChosen) ? "self" : "invite",
    };
  } catch { return defaults; }
}
export default function Create({ open, idea }: { open: OpenSheet; idea?: LaunchIdea }) {
  const { t, n, compact, error } = useI18n(), { store, wallet, live } = useProduct();
  const hookAvailable = live ? runtime.chainId === hookLaunch.chainId : import.meta.env.DEV;
  const launchModes: readonly LaunchMode[] = hookAvailable ? ["invite", "self", "hook"] : ["invite", "self"];
  const storageKey = createDraftStorageKey(idea?.id);
  const [standardFields, setStandardFields] = useState(() => loadDraft(storageKey, idea ? {
    ...blank,
    name: idea.name,
    symbol: idea.symbol,
    description: t(idea.description[0], idea.description[1]),
    handle: idea.handle,
    modeChosen: true,
  } : blank, idea));
  const [hookPreviewSelected, setHookPreview] = useState(() => loadHookDraft().selected || !!loadPendingHookLaunch());
  const hookPreview = hookAvailable && hookPreviewSelected;
  const [hookDraft, setHookDraft] = useState(() => loadHookDraft().draft);
  const [reviewHook, setReviewHook] = useState(() => !!loadPendingHookLaunch());
  const fields = hookPreview ? hookDraft : standardFields;
  const selectedMode = hookPreview ? "hook" : fields.mode;
  const sourceMedia = !hookPreview && idea && !fields.imageRemoved && !fields.image ? launchIdeaMedia(idea) : undefined;
  const previewImage = fields.image ?? sourceMedia?.path;
  const [target, setTarget] = useState<Identity | undefined>(undefined);
  const [imageBusy, setImageBusy] = useState(false), [issue, setIssue] = useState(""), [lookupIssue, setLookupIssue] = useState(""), [lookupBusy, setLookupBusy] = useState(false), [consent, setConsent] = useState(true);
  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(standardFields));
      if (hookAvailable) sessionStorage.setItem(hookDraftKey, JSON.stringify({ selected: hookPreviewSelected, draft: hookDraft }));
    } catch { /* The form can be used without browser storage. */ }
  }, [standardFields, storageKey, hookAvailable, hookDraft, hookPreviewSelected]);
  function setFields(update: (current: Fields) => Fields) {
    if (hookPreview) setHookDraft(draft => ({ ...draft, ...update(draft) }));
    else setStandardFields(update);
  }
  const set = <K extends keyof Fields>(key: K, value: Fields[K]) => { setFields(f => ({ ...f, [key]: value })); setIssue(""); };
  function selectMode(mode: LaunchMode) {
    if (mode === selectedMode) return;
    if (mode !== "hook") setStandardFields(current => ({ ...current, mode, modeChosen: true }));
    if (hookPreview !== (mode === "hook")) setImageBusy(false);
    setHookPreview(mode === "hook");
    setIssue("");
  }
  const queryClient=useQueryClient();
  const [lookupHandle,setLookupHandle]=useState('');
  const identityQuery=useQuery({queryKey:['x-user',lookupHandle],queryFn:({signal})=>api.xUser(lookupHandle,signal),enabled:live&&fields.mode==='invite'&&!!lookupHandle});
  useEffect(()=>{if(!live||!lookupHandle)return;if(identityQuery.data)setTarget(identityQuery.data);if(identityQuery.error)setLookupIssue(identityQuery.error instanceof ApiError?identityQuery.error.code:'xLookupUnavailable');setLookupBusy(identityQuery.isPending);},[identityQuery.data,identityQuery.error,identityQuery.isPending,lookupHandle,live]);
  const lookupTimer = useRef<number | undefined>(undefined);
  const lookupRequest = useRef<AbortController | null>(null);
  const resolve = useCallback(async (handle: string) => {
    window.clearTimeout(lookupTimer.current);
    lookupRequest.current?.abort();
    const controller = new AbortController(); lookupRequest.current = controller;
    setLookupHandle(handle.trim().replace(/^@/, "").toLowerCase()); setLookupBusy(true); setLookupIssue(""); setTarget(undefined);
    try {
      const identity = live ? await queryClient.fetchQuery({queryKey:['x-user',handle.trim().replace(/^@/, '').toLowerCase()],queryFn:({signal})=>api.xUser(handle.trim().replace(/^@/, ''),signal)}) : resolveIdentity(handle);
      if (!controller.signal.aborted) { setTarget(identity); if (!identity) setLookupIssue("xUserNotFound"); }
    } catch (cause) {
      if (!controller.signal.aborted) setLookupIssue(cause instanceof ApiError ? cause.code : "xLookupUnavailable");
    } finally { if (!controller.signal.aborted) setLookupBusy(false); }
  }, [live]);
  useEffect(() => {
    lookupRequest.current?.abort(); setLookupHandle(""); setTarget(undefined); setLookupIssue(""); setLookupBusy(false);
    if (fields.mode !== "invite" || !fields.handle.trim()) return;
    if (!/^@?[a-zA-Z0-9_]{1,15}$/.test(fields.handle.trim())) { setLookupIssue("invalidXUsername"); return; }
    lookupTimer.current = window.setTimeout(() => void resolve(fields.handle), 600);
    return () => { window.clearTimeout(lookupTimer.current); lookupRequest.current?.abort(); };
  }, [fields.handle, fields.mode, resolve]);
  const initial = Math.max(0, Number(fields.first) || 0);
  let initialQuote: Quote | undefined;
  try { if (!hookPreview && initial && !live) initialQuote = quote({ sold: 0, buyTax: fields.buyTax, sellTax: fields.sellTax } as Token, "buy", initial, 1); } catch {}
  const hookIssue = issue === "hookSupply" ? t("请输入发行范围内的正整数总量。", "Enter a positive whole number within the V4 supply limit.")
    : issue === "hookShare" ? t("请输入 0–100 的整数分成比例。", "Enter a whole treasury share from 0 to 100.")
    : issue ? error(issue) : "";
  const hookSummary = <HookLaunchSummary settings={hookDraft} symbol={fields.symbol}
    buyFee={fields.buyTax} sellFee={fields.sellTax} firstBuy={fields.first} />;
  function submit(e: FormEvent) {
    e.preventDefault(); setIssue("");
    if (hookPreview && loadPendingHookLaunch()) { setReviewHook(true); return; }
    if (!fields.name.trim() || !/^[A-Z0-9]{1,12}$/.test(fields.symbol)) { setIssue("fields"); return; }
    const identity = fields.mode === "invite" ? target : undefined;
    if (fields.mode === "invite" && !identity) { setIssue("resolveX"); return; }
    if (!Number.isFinite(Number(fields.first)) || Number(fields.first) < 0) { setIssue("amount"); return; }
    if (!hookPreview && !consent) { setIssue("consent"); return; }
    const links: Partial<Record<ProjectLinkKind, string>> = {};
    for (const key of ["x", "telegram", "website"] as const) {
      try { links[key] = normalizeProjectLink(fields[key], key); }
      catch { setIssue(key === "x" ? "projectX" : key === "telegram" ? "projectTelegram" : "projectWebsite"); return; }
    }
    if (hookPreview) {
      if (new TextEncoder().encode(hookDraft.name.trim()).length > 96) { setIssue("fields"); return; }
      const opening = previewHookOpening(hookDraft.supply);
      if (!opening) { setIssue("hookSupply"); return; }
      if (!hookFeeSplit(hookDraft.projectShare)) { setIssue("hookShare"); return; }
      const treasury = hookDraft.treasury.trim();
      if (!isAddress(treasury) || treasury === zeroAddress) { setIssue("walletAddress"); return; }
      const firstBuy = fields.first.trim() || "0";
      if (!isHookInitialBuy(firstBuy)) { setIssue("amount"); return; }
      if (bn(firstBuy).gt(0) && !previewHookFirstBuy(opening, firstBuy, fields.buyTax)) { setIssue("liquidity"); return; }
      setReviewHook(true);
      return;
    }
    if (!live && initial > 0 && !initialQuote) { setIssue("liquidity"); return; }
    const draft: CreateDraft = { name: fields.name, symbol: fields.symbol, description: fields.description, image: live ? fields.image : previewImage,
      mode: fields.mode, target: identity, buyTax: fields.buyTax, sellTax: fields.sellTax, initialBuy: initial, initialBuyText: fields.first || "0",
      xUrl: links.x, telegramUrl: links.telegram, websiteUrl: links.website };
    open({ type: "create", draft, ideaId: idea?.id, useIdeaMedia: live && !!sourceMedia });
  }
  return <div className="create-page">
    <div className="page-heading"><h1>{t("创建代币", "Create a token")}</h1><button className="text-button" onClick={() => open({ type: "rules" })}>{t("玩法规则", "How it works")} <ArrowRight size={15}/></button></div>
    <div className="create-grid">
      <form className="panel create-form release-form" onSubmit={submit}>
        <fieldset><legend>{t("发行模式", "Launch mode")}</legend>
          <div className="mode-options" role="radiogroup" aria-label={t("发行模式", "Launch mode")}>
            {launchModes.map((mode, index) => <button type="button" role="radio" aria-checked={selectedMode === mode}
              className={selectedMode === mode ? "chosen" : ""} tabIndex={selectedMode === mode ? 0 : -1} key={mode} onClick={() => selectMode(mode)}
              onKeyDown={event => {
                const offset = ["ArrowUp", "ArrowLeft"].includes(event.key) ? -1 : ["ArrowDown", "ArrowRight"].includes(event.key) ? 1 : 0;
                if (!offset) return;
                event.preventDefault();
                const next = (index + offset + launchModes.length) % launchModes.length;
                selectMode(launchModes[next]);
                (event.currentTarget.parentElement?.children[next] as HTMLButtonElement | undefined)?.focus();
              }}>
              <b>{mode === "hook" ? t("V4 Hook 发行 · 白名单", "V4 Hook launch · Allowlist") : mode === "self" ? t("自主发行", "Self-launch") : t("邀请本人站台", "Invite an endorser")}{mode === "hook" && <span className="launch-mode-new">NEW</span>}</b>
              <span>{mode === "hook" ? t("自定义代币总量和分账 Hook 金库", "Custom token supply and fee split · Hook vault") : mode === "self" ? t("创建者 10% · 平台 30% · 回购 60%", "Creator 10% · Operations 30% · Buyback 60%") : t("创建者 5% · 本人 45% · 平台 30% · 回购 20%", "Creator 5% · Endorser 45% · Operations 30% · Buyback 20%")}</span>
              {selectedMode === mode && <Check size={16} aria-hidden="true"/>}
            </button>)}
          </div>
        </fieldset>
        {hookPreview && <HookLaunchFields settings={hookDraft}
          onChange={(field, value) => { setHookDraft(draft => ({ ...draft, [field]: value })); setIssue(""); }} />}
        <div className="form-two"><label>{t("代币名称", "Token name")}<input required maxLength={40} value={fields.name} onChange={e => set("name", e.target.value)} placeholder="Stands.social"/></label>
          <label>{t("代币简称", "Symbol")}<input required maxLength={12} pattern="[A-Za-z0-9]{1,12}" value={fields.symbol} onChange={e => set("symbol", e.target.value.trim().toUpperCase())} placeholder="STAND" autoCapitalize="characters"/></label></div>
        <TokenImageUpload key={hookPreview ? "hook" : "regular"} value={previewImage} sourceMedia={sourceMedia?.kind} previewOnly={hookPreview}
          onChange={image => { setFields(fields => ({ ...fields, image, imageRemoved: !image })); setIssue(""); }} onBusyChange={setImageBusy}/>
        <label className="description-field"><span className="field-caption">{t("简介", "Description")}<span className="optional">{t("选填", "Optional")}</span></span><textarea rows={3} maxLength={280} value={fields.description} onChange={e => set("description", e.target.value)} placeholder={t("介绍一下这个代币", "What is this token about?")}/><small className="counter">{fields.description.length}/280</small></label>
        {!hookPreview && idea && <small className="muted">{t(idea.context[0], idea.context[1])}{" "}<a href={idea.post} target="_blank" rel="noopener noreferrer">{t("查看 X 原帖", "View the original X post")}</a></small>}
        {fields.mode === "invite" && <fieldset><legend>{t("站台对象", "Endorser")}</legend>
          <div className="resolve-input"><label className="x-handle-input"><span aria-hidden="true">@</span><input aria-label={t("站台对象 X 账号", "Endorser X account")} autoComplete="off" value={fields.handle} placeholder="standssocial" required onChange={e => { set("handle", e.target.value.trim().replace(/^@+/, "")); lookupRequest.current?.abort(); setLookupHandle(""); setTarget(undefined); setLookupIssue(""); }}/></label><button type="button" className="secondary" disabled={lookupBusy || !fields.handle.trim()} onClick={() => void resolve(fields.handle)}>{lookupBusy ? t("查询中…", "Looking up…") : t("核对账号", "Look up")}</button></div>
          {!live && <div className="account-suggestions">{["kai_builds", "mira_studio", "boz"].map(handle => <button type="button" key={handle} onClick={() => { set("handle", handle);  }}>@{handle}</button>)}</div>}
          {target ? <div className="resolved-person"><Artwork kind={target.art} color={target.color} image={target.avatarUrl}/><span><b>{target.name}</b><small>@{target.handle}</small></span><Check size={17}/></div> : lookupIssue && <p className="field-error" role="alert">{error(lookupIssue)}</p>}
          <small className="endorser-help">{t("按 X 用户 ID 绑定；项目 X 链接单独填写。", "Bound to the X user ID. The project X link is separate.")}</small>
        </fieldset>}
        <fieldset className="project-links-fields"><legend>{t("项目链接", "Project links")} <span>{t("选填", "Optional")}</span></legend><div className="project-link-inputs">
          {(["x", "telegram", "website"] as const).map(kind => <label key={kind}><span className="project-link-label">{kind === "x" ? "X" : kind === "telegram" ? "Telegram" : t("网站", "Website")}</span><input value={fields[kind]} onChange={e => set(kind, e.target.value)} placeholder={kind === "x" ? "https://x.com/yourproject" : kind === "telegram" ? "https://t.me/yourcommunity" : "https://your.site"}/></label>)}
        </div></fieldset>
        <fieldset><legend>{t("交易费率", "Trading fees")}</legend><div className="form-two fee-fields">
          {(["buyTax", "sellTax"] as const).map(key => <FeeSelect key={key} label={key === "buyTax" ? t("买入费率", "Buy fee") : t("卖出费率", "Sell fee")} value={fields[key]} onChange={value => set(key, value)}/>)}
        </div><small>{t("创建后固定；无额外终端费，普通转账不收税。", "Fixed after launch. No extra terminal fee or transfer tax.")}</small></fieldset>
        <label><span className="field-caption">{t("创建时首买", "Initial buy")} <span className="optional">{t("选填", "Optional")}</span></span><div className="unit-input"><input type={hookPreview ? "text" : "number"} inputMode="decimal" min="0" step="any" maxLength={hookPreview ? 40 : undefined} value={fields.first} onChange={e => set("first", e.target.value)} placeholder="0"/><span>HYPE</span></div>
          {initialQuote && <small>{t("预计获得 ", "Est. receive ")}{compact(initialQuote.quantity)} {fields.symbol || t("枚", "tokens")} · {t("买入费 ", "Fee ")}{n(initialQuote.fee, 4)} HYPE</small>}
          <small>{hookPreview ? t("首买预计收到按所选买入费率计算。", "Estimated initial output includes the selected buy fee.") : t("仅创建时这笔首买豁免 1% 额度，仍收取买入费。", "Only this initial buy is exempt from the 1% opening cap. Buy fees still apply.")}</small>
        </label>
        {!hookPreview && <label className="consent"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)}/><span>{t("我确认发行模式、对象和费率创建后不可修改。", "I understand the mode, endorser and fees cannot be changed after launch.")}</span></label>}
        {issue && <p role="alert" className="field-error">{hookIssue}</p>}
        <button className="primary wide" type="submit" disabled={imageBusy || (!hookPreview && lookupBusy)}>{imageBusy ? t("图片处理中…", "Processing image…") : hookPreview ? t("预览发行参数", "Review launch settings") : t("预览并创建", "Review launch")}<ArrowRight size={17}/></button>
      </form>
      <aside className="create-preview"><section className="panel launch-preview">
        <Artwork kind="brand" color="#eee" image={previewImage}/><h2>{fields.name || t("你的代币", "Your token")}</h2><p className="muted">{"$" + (fields.symbol || "TOKEN")}</p>
        {hookPreview ? hookSummary : <>
        <dl className="facts"><Fact label={t("网络", "Network")}>Elysium</Fact><Fact label={t("总供应量", "Total supply")}>1,000,000,000</Fact><Fact label={t("首买前 FDV", "Pre-buy FDV")}>{live?"≈60.225574 HYPE":"60 HYPE"}</Fact><Fact label={t("开盘单价", "Opening price")}>0.00000006 HYPE</Fact><Fact label={t("创建费", "Creation fee")}>0 HYPE</Fact><Fact label={t("首买 + 预计 Gas", "Initial buy + est. gas")}>{n(initial + .00012, 5)} HYPE</Fact><Fact label={t("钱包余额", "Wallet balance")}>{wallet ? n(store.balance, 4) + " HYPE" : "—"}</Fact></dl>
        <h3>{t("手续费分配", "Fee distribution")}</h3><Distribution mode={fields.mode}/>
        <p className="micro">{t("单边代币流动性 · V4 官方池 · LP 锁定", "Token-only initial liquidity · Official V4 pool · Locked LP")}</p>
        {fields.mode === "invite" && <p className="micro">{t("7 天内确认可获得暂存的 45%；超时全部转入回购，之后确认只获得未来份额。", "Endorse within 7 days to receive the held 45% share. After expiry, past rewards go to buyback; later endorsement earns future fees only.")}</p>}
        </>}
      </section></aside>
    </div>
    {hookPreview && reviewHook && <HookLaunchDialog draft={hookDraft} summary={hookSummary}
      close={() => setReviewHook(false)} onComplete={() => { setReviewHook(false); setHookDraft(hookDefaults); }}/>}
  </div>;
}
