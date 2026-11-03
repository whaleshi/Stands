import LiveAccountDialog from "../account/AccountDialog";
import { readRoute, routePath } from "../../app/routes";
import { runtime } from "../../config/runtime";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion, useReducedMotion, useIsPresent } from "motion/react";
import { ArrowRight, ArrowDownLeft, ArrowUpRight, Check, Copy, LogOut, Wallet } from "lucide-react";
import { useI18n } from "../../hooks/useI18n";
import { useProduct } from "../../hooks/useProduct";
import { resolveIdentity } from "../../lib/demo-data";
import {
  available, confirmStand, createToken, deadline, executeTrade, fdv, GAS, ProductError,
  quote, short, status, SUPPLY, WALLET, SECOND_WALLET, withdraw, type Identity, type Store, type Token,
} from "../../lib/domain";
import { Artwork, MorphIcon } from "../ui/icons";
import { DeadlineNote } from "../shared/DeadlineNote";
import { Distribution } from "../shared/Distribution";
import { Fact } from "../ui/Fact";
import { Tray } from "../ui/Tray";
import { XMark } from "../ui/XMark";
import BrandState from "../ui/BrandState";
import SharePoster from "../token/SharePoster";
import ExternalTradeDialog from "../markets/ExternalExecution";
import { externalAssets, type MarketAsset } from "../../lib/market-catalog";
import type { ActionSheet, OpenSheet } from "../../types/actions";
function useAction() {
  const { online } = useProduct(), { error } = useI18n();
  const [busy, setBusy] = useState(false), [done, setDone] = useState(false), [issue, setIssue] = useState("");
  const active = useRef(true), lock = useRef(false);
  const present = useIsPresent(), visible = useRef(present);
  visible.current = present;
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  async function run(job: () => void) {
    if (lock.current) return;
    setIssue("");
    if (!online || !navigator.onLine) { setIssue("offline"); return; }
    lock.current = true; setBusy(true);
    await new Promise(resolve => setTimeout(resolve, 450));
    if (!active.current || !visible.current) return;
    try { if (!navigator.onLine) throw new ProductError("offline"); job(); if (active.current) setDone(true); }
    catch (reason) { if (active.current) setIssue(reason instanceof ProductError ? reason.message : "unexpected"); }
    finally { lock.current = false; if (active.current) setBusy(false); }
  }
  return { busy, done, run, issue, setIssue, errorText: issue ? error(issue) : "" };
}
function ErrorMessage({ text }: { text: string }) { return text ? <p className="field-error action-error" role="alert">{text}</p> : null; }
function Success({ title, children, color = "#b6d8fd", onDone, doneLabel }: { title: string; children?: ReactNode; color?: string; onDone: () => void; doneLabel?: string }) {
  const { t } = useI18n(), reduced = useReducedMotion();
  return <div className="success-content"><div className="celebration" style={{ "--object-color": color } as React.CSSProperties}>
    <motion.div initial={reduced ? false : { scale: .8, rotate: -8 }} animate={{ scale: 1, rotate: 0 }}><MorphIcon shape="check" size={35}/></motion.div>
    {!reduced && Array.from({ length: 8 }, (_, i) => <motion.i key={i} initial={{ opacity: 0, x: 0, y: 0 }} animate={{ opacity: [0, 1, 0], x: Math.cos(i * Math.PI / 4) * 68, y: Math.sin(i * Math.PI / 4) * 60, rotate: i * 45 }} transition={{ duration: .65, delay: .08 }}/>)}
  </div><h3>{title}</h3>{children}<button className="primary wide" onClick={onDone}>{doneLabel || t("完成", "Done")}<ArrowRight size={16}/></button></div>;
}
function TokenSummary({ token }: { token: Pick<Token, "name" | "symbol" | "art" | "color" | "image"> }) {
  return <div className="claim-object"><Artwork kind={token.art} color={token.color} image={token.image}/><div><h3>{token.name}</h3><span>{"$" + token.symbol} · Elysium</span></div></div>;
}
function WalletDialog({ onConnected, close, onTool }: { onConnected: () => void; close: () => void; onTool: (tool: "assets" | "deposit" | "withdraw") => void }) {
  const { t, n, error } = useI18n(), { store, wallet, connect, disconnect, update, storageError, balanceReady, address: walletAddress, live, wrongChain, authenticated, authBusy, authError, login } = useProduct(), a = useAction();
  return <Tray title={t("钱包", "Wallet")} onClose={close}><div className="wallet-content"><div className="wallet-art"><Wallet size={32}/></div>
    {wallet ? <><p className="wallet-address">{short(walletAddress)}<CopyButton value={walletAddress}/></p><div className="wallet-balance">{storageError || !balanceReady ? "—" : n(store.balance, 4)}<small>HYPE</small></div><p className="muted">{runtime.chainName}</p>{live && <><p className="muted">{authenticated ? t("已签名登录", "Signed in") : t("钱包已连接，尚未登录", "Wallet connected · Sign in required")}</p>{authError && <ErrorMessage text={error(authError)}/>}<button className="secondary wide" disabled={authBusy} onClick={() => { void login().catch(() => {}); }}>{authBusy ? t("正在登录…", "Signing in…") : authenticated ? t("重新签名验证", "Verify wallet again") : t("签名登录", "Sign in with wallet")}</button></>}{live && wrongChain && <button className="primary wide" onClick={() => { close(); connect(); }}>{t("切换网络", "Switch network")}</button>}<button className="secondary wide" onClick={() => { disconnect(); close(); }}><LogOut size={16}/>{t("断开连接", "Disconnect")}</button></> :
      <><h3>{t("连接钱包", "Connect your wallet")}</h3><div className="wallet-account"><Wallet size={20}/><span><b>{t("钱包账户", "Wallet account")}</b><small>{short(walletAddress)}</small></span><span>Elysium</span></div><ErrorMessage text={a.errorText}/>
        <button className="primary wide" disabled={a.busy || storageError} onClick={() => { if (live) { close(); connect(); return; } void a.run(() => {
          update(s => ({ ...s, events: [...s.events, { id: crypto.randomUUID(), name: "wallet" as const, tokenId: readRoute(location.pathname).id || undefined, source: new URLSearchParams(location.search).get("ref") || undefined, at: Date.now() }].slice(-500) }));
          connect(); onConnected();
        }); }}>{a.busy ? t("正在连接…", "Connecting…") : t("连接此钱包", "Connect wallet")}<ArrowRight size={16}/></button></>}
    <div className="wallet-tools"><button type="button" onClick={() => onTool("assets")}><Wallet size={17}/>{t("我的资产", "My assets")}</button><button type="button" onClick={() => onTool("deposit")}><ArrowDownLeft size={17}/>{t("充值 HYPE", "Deposit HYPE")}</button><button type="button" onClick={() => onTool("withdraw")}><ArrowUpRight size={17}/>{t("提现 HYPE", "Withdraw HYPE")}</button></div>
  </div></Tray>;
}
function CopyButton({ value }: { value: string }) {
  const { t } = useI18n(), [copied, setCopied] = useState(false), [failed, setFailed] = useState(false);
  return <button type="button" title={failed ? t("请手动复制", "Select to copy") : t("复制", "Copy")} aria-label={t("复制", "Copy")} onClick={async () => { try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { setFailed(true); } }}>{copied ? <Check size={14}/> : <Copy size={14}/>}</button>;
}
function AccountDialog({ onConnected, close }: { onConnected: () => void; close: () => void }) {
  const { t, error } = useI18n(), { store, update, online } = useProduct(), a = useAction();
  const [handle, setHandle] = useState(store.identity?.handle || "kai_builds"), [candidate, setCandidate] = useState<Identity | undefined>(() => resolveIdentity(store.identity?.handle || "kai_builds"));
  return <Tray title={t("关联 X 账号", "Link X account")} onClose={close}><div className="account-content"><div className="account-mark"><XMark size={29}/></div>
    <label className="dialog-label">{t("X 账号", "X account")}<input value={handle} placeholder="@kai_builds" onChange={e => { setHandle(e.target.value); setCandidate(undefined); a.setIssue(""); }}/></label>
    <div className="account-suggestions">{["kai_builds", "mira_studio", "luna_signal", "boz"].map(h => <button key={h} onClick={() => { setHandle(h); setCandidate(resolveIdentity(h)); a.setIssue(""); }}>@{h}</button>)}</div>
    {candidate && <div className="account-person"><Artwork kind={candidate.art} color={candidate.color}/><span><b>{candidate.name}</b><small>@{candidate.handle}</small></span><XMark size={16}/></div>}
    <ErrorMessage text={a.errorText}/>
    <button className="primary wide" disabled={a.busy || !online} onClick={() => {
      const found = candidate || resolveIdentity(handle);
      if (!found) { a.setIssue("resolveX"); return; }
      if (!candidate) { setCandidate(found); return; }
      a.run(() => { update(s => ({ ...s, identity: found, payoutWallet: s.identity?.id === found.id ? s.payoutWallet : s.tokens.find(p => p.target?.id === found.id && p.recipientWallet)?.recipientWallet })); onConnected(); });
    }}>{a.busy ? t("正在关联…", "Linking…") : candidate ? t("关联此账号", "Link this account") : t("核对账号", "Look up account")}<ArrowRight size={16}/></button>
    {store.identity && <button className="text-button wide" onClick={() => { try { update(s => ({ ...s, identity: undefined, payoutWallet: undefined })); close(); } catch { a.setIssue("storage"); } }}>{t("解除关联", "Unlink account")}</button>}
    <p className="micro">{t("关联账号不等于站台，每个代币仍需本人独立确认。", "Linking an account does not endorse a token. Each token requires separate confirmation.")}</p>
    {!online && <ErrorMessage text={error("offline")}/>}
  </div></Tray>;
}
function CreateDialog({ sheet, close, onCreated }: { sheet: Extract<ActionSheet, { type: "create" }>; close: () => void; onCreated: (token: Token) => void }) {
  const { t, n, compact, error } = useI18n(), { update, store } = useProduct(), a = useAction(), d = sheet.draft;
  const [created, setCreated] = useState<Token>();
  const q = d.initialBuy > 0 ? quote({ sold: 0, buyTax: d.buyTax, sellTax: d.sellTax } as Token, "buy", d.initialBuy, 1) : undefined;
  return <Tray title={t("确认发行", "Review launch")} onClose={close}>{a.done && created ?
    <Success title={t("代币已创建", "Token created")} color={created.color} onDone={() => onCreated(created)} doneLabel={t("查看代币", "View token")}/> : <>
      <TokenSummary token={{ name: d.name, symbol: d.symbol, image: d.image, art: "brand", color: "#eee" }}/>
      <dl className="facts dialog-facts"><Fact label={t("模式", "Mode")}>{d.mode === "self" ? t("自主发行", "Self-launch") : t("邀请本人站台", "Invite an endorser")}</Fact>
        {d.target && <Fact label={t("站台对象", "Invitee")}>@{d.target.handle}</Fact>}
        <Fact label={t("总供应量", "Supply")}>1,000,000,000</Fact><Fact label={t("首买前 FDV", "Pre-buy FDV")}>60 HYPE</Fact>
        <Fact label={t("买入 / 卖出费", "Buy / sell fee")}>{d.buyTax}% / {d.sellTax}%</Fact>
        <Fact label={t("首买金额", "Initial buy")}>{n(d.initialBuy, 4)} HYPE</Fact>
        {q && <><Fact label={t("首买数量 / 占比", "Initial tokens / share")}>{compact(q.quantity)} · {n(q.quantity / SUPPLY * 100)}%</Fact><Fact label={t("首买手续费", "Initial buy fee")}>{n(q.fee, 6)} HYPE</Fact><Fact label={t("首买后 FDV", "Post-buy FDV")}>{n(fdv({ sold: q.nextSold }))} HYPE</Fact><Fact label={t("首买价格影响", "Initial price impact")}>{n(q.impact)}%</Fact><Fact label={t("首买滑点容忍度", "Initial buy slippage")}>1%</Fact><Fact label={t("最低收到", "Minimum received")}>{compact(q.minReceived)} {d.symbol}</Fact></>}
        <Fact label={t("平台创建费", "Platform creation fee")}>0 HYPE</Fact><Fact label={t("预计 Gas", "Est. gas")}>{n(GAS, 5)} HYPE</Fact><Fact label={t("合计支付", "Total payment")}>{n(d.initialBuy + GAS, 5)} HYPE</Fact>
      </dl><Distribution mode={d.mode}/>
      {d.mode === "invite" && <p className="action-note">{t("从开池起 7 天内完成确认，可获得暂存的 45%；到期未确认则全部转入回购，之后确认只获得未来份额。", "Endorse within 7 days of pool creation to receive held rewards. At expiry, all unclaimed endorser shares go to buyback. Later endorsement earns future fees only.")}</p>}
      <p className="action-note">{t("创建时首买豁免。其他买入（含创建者追加）前 60 秒逐钱包累计上限 1%；卖出不重置。", "The initial buy is exempt. All other buys, including creator follow-ups, have a cumulative 1% cap per wallet for 60 seconds. Sells do not reset it.")}</p>
      <ErrorMessage text={a.errorText}/>
      <button className="primary wide" disabled={a.busy || d.initialBuy + GAS > store.balance} onClick={() => a.run(() => {
        let token: Token | undefined;
        update(s => { const result = createToken(s, d, WALLET); token = result.token; return { ...result.store, events: [...result.store.events, { id: crypto.randomUUID(), name: "create" as const, tokenId: token.id, at: Date.now() }].slice(-500) }; });
        setCreated(token); try { sessionStorage.removeItem("stands-create-draft"); } catch {}
      })}>{a.busy ? t("正在确认…", "Confirming…") : t("确认创建", "Confirm launch")}</button>
      {d.initialBuy + GAS > store.balance && <ErrorMessage text={error("balance")}/>}
    </>}</Tray>;
}
function TradeDialog({ sheet, token, close }: { sheet: Extract<ActionSheet, { type: "trade" }>; token: Token; close: () => void }) {
  const { t, n, compact } = useI18n(), { update, now } = useProduct(), a = useAction(), q = sheet.quote;
  const expired = now - sheet.quotedAt > 30000;
  return <Tray title={q.side === "buy" ? t("确认买入", "Review buy") : t("确认卖出", "Review sell")} onClose={close}>{a.done ? <Success title={t("交易已完成", "Trade completed")} color={token.color} onDone={close}><p>{q.side === "buy" ? compact(q.received) + " " + token.symbol : n(q.received, 6) + " HYPE"}</p></Success> : <>
    <TokenSummary token={token}/><dl className="facts dialog-facts"><Fact label={t("支付", "You pay")}>{q.side === "buy" ? n(q.input, 4) + " HYPE" : n(q.input, 0) + " " + token.symbol}</Fact><Fact label={t("预计收到", "Est. receive")}>{q.side === "buy" ? n(q.received, 0) + " " + token.symbol : n(q.received, 6) + " HYPE"}</Fact><Fact label={t("交易费", "Trading fee") + " · " + (q.side === "buy" ? token.buyTax : token.sellTax) + "%"}>{n(q.fee, 6)} HYPE</Fact><Fact label={t("滑点", "Slippage")}>{q.slippage}%</Fact><Fact label={t("价格影响", "Price impact")}>{n(q.impact)}%</Fact><Fact label={t("最低收到", "Minimum received")}>{q.side === "buy" ? n(q.minReceived, 0) + " " + token.symbol : n(q.minReceived, 6) + " HYPE"}</Fact><Fact label={t("预计 Gas", "Est. gas")}>{n(GAS, 5)} HYPE</Fact></dl>
    {q.impact > 5 && <p className="action-note negative">{t("价格影响较高，请确认金额。", "High price impact. Check your amount.")}</p>}
    {expired && <ErrorMessage text={t("报价已过期，请返回刷新。", "This quote expired. Go back for a fresh quote.")}/>}<ErrorMessage text={a.errorText}/>
    <button className="primary wide" disabled={a.busy || expired} onClick={() => a.run(() => {
      if (Date.now() - sheet.quotedAt > 30000) throw new ProductError("quoteChanged");
      update(s => {
        const first = !s.events.some(e => e.name === "first-trade" && e.tokenId === token.id);
        const next = executeTrade(s, token.id, q.side, q.input, q.slippage, WALLET, q.minReceived);
        return first ? { ...next, events: [...next.events, { id: crypto.randomUUID(), name: "first-trade" as const, tokenId: token.id, source: new URLSearchParams(location.search).get("ref") || undefined, at: Date.now() }].slice(-500) } : next;
      });
    })}>{a.busy ? t("正在确认…", "Confirming…") : q.side === "buy" ? t("确认买入", "Confirm buy") : t("确认卖出", "Confirm sell")}</button>
  </>}</Tray>;
}
function ClaimDialog({ token, close, open }: { token: Token; close: () => void; open: OpenSheet }) {
  const { t, n, date } = useI18n(), { store, update, now } = useProduct(), a = useAction();
  const [consent, setConsent] = useState(false);
  const state = status(token, now), expired = now >= deadline(token), match = store.identity?.id === token.target?.id;
  useEffect(() => { setConsent(false); }, [expired]);
  return <Tray title={t("确认站台", "Endorse token")} onClose={close}>{a.done ?
    <Success title={t("你已为这个代币站台", "You endorsed this token")} color={token.color} onDone={() => open({ type: "share", tokenId: token.id, sourceRole: "endorser" })} doneLabel={t("分享我的站台", "Share my endorsement")}><p>{token.endorsedAt! >= deadline(token) ? t("未来交易手续费的 45% 将归你所有。", "You will earn 45% of future trading fees.") : t("暂存奖励已归属，未来继续获得 45% 份额。", "Held rewards are yours. You will earn 45% of future trading fees.")}</p></Success> : <>
      <TokenSummary token={token}/><div className="claim-amount"><span>{expired ? t("确认后未来手续费份额", "Future fee share after endorsement") : t("确认后归属你的奖励", "Reward earned on endorsement")}</span><strong>{expired ? "45%" : n(token.ledger.pending, 4)}{!expired && <small>HYPE</small>}</strong></div>
      <dl className="facts claim-review"><Fact label={t("合约地址", "Contract address")}><span title={token.address}>{short(token.address)} <CopyButton value={token.address}/></span></Fact><Fact label={t("创建者", "Creator")}>{token.creatorName} · {short(token.creator)}</Fact><Fact label={t("首买金额 / 占比", "Initial buy / share")}>{n(token.firstBuy.hype, 4)} HYPE · {n(token.firstBuy.quantity / SUPPLY * 100)}%</Fact><Fact label={t("买入 / 卖出费", "Buy / sell fee")}>{token.buyTax}% / {token.sellTax}%</Fact><Fact label={t("当前 FDV", "Current FDV")}>{n(fdv(token))} HYPE</Fact><Fact label={t("截止时间", "Reward deadline")}>{date(deadline(token))}</Fact><Fact label={t("收款钱包", "Payout wallet")}>{short(WALLET)}</Fact></dl>
      <DeadlineNote token={token} now={now}/>
      <button className={"verify-button " + (match ? "verified" : "")} onClick={() => open({ type: "account", resume: { type: "claim", tokenId: token.id } })}><XMark size={17}/><span>@{store.identity?.handle || token.target?.handle}</span>{match ? <Check size={16}/> : t("切换账号", "Switch account")}</button>
      {!match && <ErrorMessage text={t("请使用 @" + token.target?.handle + " 对应的 X 身份。", "Use the X identity associated with @" + token.target?.handle + ".")}/>}
      <label className="consent"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)}/><span>{t("我认可当前代币并愿意公开支持，不承诺价格或持续运营；仅确认当前币。", "I endorse this token and am willing to support it publicly, without promising a price or ongoing operation. This applies only to this token.")}</span></label>
      <ErrorMessage text={a.errorText}/><button className="primary wide" disabled={!consent || !match || a.busy || state === "endorsed"} onClick={() => a.run(() => {
        if (!expired && Date.now() >= deadline(token)) throw new ProductError("quoteChanged");
        update(s => {
          if (!s.identity) throw new ProductError("identity");
          const next = confirmStand(s, token.id, s.identity, WALLET, consent);
          return { ...next, events: [...next.events, { id: crypto.randomUUID(), name: (expired ? "late-claim" : "claim") as "late-claim" | "claim", tokenId: token.id, at: Date.now() }].slice(-500) };
        });
      })}>{a.busy ? t("正在确认…", "Confirming…") : t("确认站台并认领", "Endorse & claim")}</button>
    </>}</Tray>;
}
function WithdrawDialog({ token, role, close }: { token: Token; role: "creator" | "recipient"; close: () => void }) {
  const { t, n } = useI18n(), { store, update } = useProduct(), a = useAction();
  const amount = available(token, role), received = useRef(amount);
  const destination = role === "creator" ? WALLET : store.payoutWallet || token.recipientWallet || WALLET;
  return <Tray title={t("领取收入", "Withdraw income")} onClose={close}>{a.done ?
    <Success title={t("收入已领取", "Income withdrawn")} color={token.color} onDone={close}><p>{n(received.current, 4)} HYPE · {short(destination)}</p></Success> : <>
      <TokenSummary token={token}/><div className="claim-amount"><span>{role === "creator" ? t("创建者可领取", "Creator available") : t("本人可领取", "Endorser available")}</span><strong>{n(amount, 4)}<small>HYPE</small></strong></div>
      <dl className="facts dialog-facts"><Fact label={t("收款钱包", "Payout wallet")}><span title={destination}>{short(destination)}</span></Fact><Fact label={t("领取费用", "Withdrawal fee")}>0 HYPE</Fact><Fact label={t("预计 Gas", "Est. gas")}>{n(GAS, 5)} HYPE</Fact></dl>
      <ErrorMessage text={a.errorText}/><button className="primary wide" disabled={a.busy || amount <= 0} onClick={() => a.run(() => { received.current = amount; update(s => withdraw(s, token.id, role, WALLET)); })}>{a.busy ? t("正在确认…", "Confirming…") : t("确认领取", "Confirm withdrawal")}</button>
    </>}</Tray>;
}
function PayoutDialog({ close }: { close: () => void }) {
  const { t, error } = useI18n(), { store, update } = useProduct(), a = useAction();
  const [handle, setHandle] = useState(""), [verified, setVerified] = useState(false), [address, setAddress] = useState(SECOND_WALLET), [consent, setConsent] = useState(false);
  return <Tray title={t("收款钱包", "Payout wallet")} onClose={close}>{a.done ?
    <Success title={t("收款钱包已更新", "Payout wallet updated")} onDone={close}><p>{short(address)}</p></Success> : <>
      <dl className="facts"><Fact label={t("当前收款钱包", "Current payout wallet")}>{store.payoutWallet ? short(store.payoutWallet) : "—"}</Fact><Fact label={t("X 账号", "X account")}>@{store.identity?.handle}</Fact></dl>
      <label className="dialog-label">{t("重新验证 X 账号", "Reverify X account")}<div className="resolve-input"><input aria-label={t("重新验证 X 账号", "Reverify X account")} value={handle} placeholder={"@" + store.identity?.handle} onChange={e => { setHandle(e.target.value); setVerified(false); a.setIssue(""); }}/><button className="secondary" onClick={() => {
        if (resolveIdentity(handle)?.id === store.identity?.id) { setVerified(true); a.setIssue(""); } else a.setIssue("identity");
      }}>{verified ? <Check size={17}/> : t("验证", "Verify")}</button></div></label>
      <label className="dialog-label">{t("新收款钱包", "New payout wallet")}<input value={address} onChange={e => { setAddress(e.target.value); setConsent(false); }} placeholder="0x…" spellCheck={false}/></label>
      <label className="consent"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)}/><span>{t("我控制此钱包，并确认将未来领取收入转入该地址。", "I control this wallet and confirm it as the destination for future withdrawals.")}</span></label>
      <p className="action-note">{t("已完成的转账不受影响。", "Completed transfers remain unchanged.")}</p>
      <ErrorMessage text={a.errorText}/><button className="primary wide" disabled={!verified || !consent || a.busy} onClick={() => a.run(() => {
        if (!/^0x[0-9a-fA-F]{40}$/.test(address)) throw new ProductError("walletAddress");
        update(s => { if (s.identity?.id !== resolveIdentity(handle)?.id) throw new ProductError("identity"); return { ...s, payoutWallet: address }; });
      })}>{a.busy ? t("正在确认…", "Confirming…") : t("确认新钱包", "Confirm new wallet")}</button>
      {!verified && !a.issue && <p className="micro">{t("需由原 X 身份和新钱包共同确认。", "Requires the original X identity and confirmation from the new wallet.")}</p>}
    </>}</Tray>;
}
function ShareDialog({ token, close, sourceRole }: { token: Token; close: () => void; sourceRole?: "creator" | "endorser" | "community" }) {
  const { t, n, date, language } = useI18n(), { store, now, update } = useProduct();
  const state = status(token, now);
  const role = sourceRole || (token.creator.toLowerCase() === WALLET.toLowerCase() ? "creator" : store.identity?.id === token.target?.id && token.endorsedAt ? "endorser" : "community");
  const source = role === "endorser" && store.identity?.id === token.target?.id ? "endorser-" + store.identity!.id + "-" + token.id : role === "creator" ? "creator-" + token.id : "community-" + token.id;
  const link = location.origin + routePath("detail", token.id, new URLSearchParams({ ref: source }));
  function makeDraft() {
    const tag = "@" + token.target?.handle, project = token.name + " $" + token.symbol;
    if (state === "self") return project + t(" 已在 Stands 发行。", " is live on Stands.") + "\n" + t("创建者：", "Created by ") + token.creatorName + "\n" + link;
    if (state === "endorsed") return tag + t(" 已认领 ", " has claimed the endorsement share for ") + project + t(" 的站台份额，正式公开站台。", " and publicly endorsed it.") + "\n" + t("每一份支持，都由本人确认。", "A public show of support, confirmed by the invitee.") + "\n" + link;
    if (state === "expired") return tag + t("，社区为你发起的 ", ", your community’s ") + project + t(" 站台邀请仍然有效。", " invitation is still open.") + "\n" + t("确认后可获得未来交易手续费的 45%。历史奖励已转入回购，不再可认领。", "Confirm to earn 45% of future trading fees. Past rewards went to buyback and cannot be claimed.") + "\n" + link;
    return tag + t("，你的站台邀请到了。", ", your Stands invitation is here.") + "\n" + project + t(" 已有 ", " has ") + n(token.ledger.pending, 4) + t(" HYPE 待认领奖励。", " HYPE in unclaimed rewards.") + "\n" + t("请在 ", "Confirm and claim by ") + date(deadline(token)) + t(" 前确认站台并认领，之后持续获得交易手续费的 45%。", " to receive the held rewards and earn 45% of future trading fees.") + "\n" + link;
  }
  const [draft, setDraft] = useState(makeDraft), [edited, setEdited] = useState(false), [copied, setCopied] = useState(false), [copyFailed, setCopyFailed] = useState(false);
  useEffect(() => { if (!edited) setDraft(makeDraft()); }, [language, state]);
  function record() { try { update(s => ({ ...s, events: [...s.events, { id: crypto.randomUUID(), name: "share" as const, tokenId: token.id, source, at: Date.now() }].slice(-500) })); } catch {} }
  return <Tray title={state === "self" ? t("分享项目", "Share project") : t("分享站台", "Share Stands")} onClose={close}>
    <SharePoster token={token} now={now}/>
    <label className="dialog-label share-editor">{t("分享文案", "Post draft")}<textarea rows={6} value={draft} onChange={e => { setDraft(e.target.value); setEdited(true); }}/></label>
    <div className="share-actions"><button className="secondary" onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); record(); setTimeout(() => setCopied(false), 2000); } catch { setCopyFailed(true); } }}>{copied ? <Check size={15}/> : <Copy size={15}/>} {copied ? t("已复制", "Copied") : t("复制链接", "Copy link")}</button>
      <a className="primary" href={"https://x.com/intent/tweet?text=" + encodeURIComponent(draft)} target="_blank" rel="noopener noreferrer" onClick={record}><XMark size={16}/>{t("发布到 X", "Post on X")}</a></div>
    {copyFailed && <p className="field-error" role="alert">{t("请长按下方链接复制。", "Select the link below to copy it.")}</p>}<input className="share-url" aria-label={t("分享链接", "Share link")} readOnly value={link} onFocus={e => e.currentTarget.select()}/>
  </Tray>;
}
function ExternalShareDialog({ asset, close }: { asset: MarketAsset; close: () => void }) {
  const { t, language } = useI18n();
  const url = new URL("/", location.origin);
  url.searchParams.set("asset", asset.id); url.searchParams.set("from", "markets");
  const link = url.href;
  const makeDraft = () => asset.name + " $" + asset.symbol + " · " + asset.source + "\n" + t("在 Stands 查看行情。", "Track it on Stands.") + "\n" + link;
  const [draft, setDraft] = useState(makeDraft), [edited, setEdited] = useState(false), [copied, setCopied] = useState(false), [failed, setFailed] = useState(false);
  useEffect(() => { if (!edited) setDraft(makeDraft()); }, [language]);
  useEffect(() => { if (!copied) return; const timer = setTimeout(() => setCopied(false), 2000); return () => clearTimeout(timer); }, [copied]);
  return <Tray title={t("分享代币", "Share token")} onClose={close}>
    <SharePoster asset={asset}/>
    <label className="dialog-label share-editor">{t("分享文案", "Post draft")}<textarea rows={5} value={draft} onChange={e => { setDraft(e.target.value); setEdited(true); }}/></label>
    <div className="share-actions"><button type="button" className="secondary" onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setFailed(false); } catch { setFailed(true); } }}>{copied ? <Check size={15}/> : <Copy size={15}/>} {copied ? t("已复制", "Copied") : t("复制链接", "Copy link")}</button><a className="primary" href={"https://x.com/intent/tweet?text=" + encodeURIComponent(draft)} target="_blank" rel="noopener noreferrer"><XMark size={16}/>{t("发布到 X", "Post on X")}</a></div>
    {failed && <p className="field-error" role="alert">{t("请长按下方链接复制。", "Select the link below to copy it.")}</p>}<input className="share-url" aria-label={t("分享链接", "Share link")} readOnly value={link} onFocus={e => e.currentTarget.select()}/>
  </Tray>;
}
export default function Dialogs({ sheet, close, open, onCreated, onWalletTool }: { sheet: ActionSheet; close: () => void; open: OpenSheet; onCreated: (token: Token) => void; onWalletTool: (tool: "assets" | "deposit" | "withdraw") => void }) {
  const { store, wallet, live } = useProduct(), { t } = useI18n();
  if (live && sheet.type === 'account') return <LiveAccountDialog close={close}/>;
  if (live && sheet.type === 'wallet') return <WalletDialog close={close} onConnected={close} onTool={onWalletTool}/>;
  if (live && !['external-share', 'external-trade', 'share', 'rules'].includes(sheet.type)) return <Tray title={t('功能接入中', 'Integration pending')} onClose={close}><BrandState title={t('等待 Stands 合约接入', 'Waiting for Stands contracts')} description={t('钱包已接入真实账户；发行、交易和认领将在合约接入后开放。', 'Wallets use real accounts. Launching, trading and claiming require configured contracts.')}/></Tray>;
  const requiresWallet = ["create", "trade", "external-trade", "claim", "withdraw", "payout"].includes(sheet.type);
  const requiresX = sheet.type === "claim" || sheet.type === "payout" || (sheet.type === "withdraw" && sheet.role === "recipient");
  if (sheet.type === "wallet" || (requiresWallet && !wallet)) return <WalletDialog key="wallet" close={close} onTool={onWalletTool} onConnected={() => { if (sheet.type === "wallet") sheet.resume ? open(sheet.resume) : close(); }}/>;
  if (sheet.type === "account" || (requiresX && !store.identity)) return <AccountDialog key="account" close={close} onConnected={() => { if (sheet.type === "account") sheet.resume ? open(sheet.resume) : close(); }}/>;
  if (sheet.type === "rules") return null;
  if (sheet.type === "create") return <CreateDialog sheet={sheet} close={close} onCreated={onCreated}/>;
  if (sheet.type === "payout") return <PayoutDialog close={close}/>;
  if (sheet.type === "external-trade") { const asset = externalAssets.find(row => row.id === sheet.assetId); return asset ? <ExternalTradeDialog quote={sheet.quote} asset={asset} close={close}/> : null; }
  if (sheet.type === "external-share") { const asset = externalAssets.find(row => row.id === sheet.assetId); return asset ? <ExternalShareDialog asset={asset} close={close}/> : null; }
  const token = "tokenId" in sheet ? store.tokens.find(p => p.id === sheet.tokenId) : undefined;
  if (!token) return <Tray title={t("未找到代币", "Token not found")} onClose={close}><BrandState kind="error" title={t("代币暂不可用", "Token unavailable")} actionLabel={t("返回", "Go back")} onAction={close}/></Tray>;
  if (sheet.type === "trade") return <TradeDialog sheet={sheet} token={token} close={close}/>;
  if (sheet.type === "claim") return <ClaimDialog token={token} close={close} open={open}/>;
  if (sheet.type === "withdraw") return <WithdrawDialog token={token} role={sheet.role} close={close}/>;
  if (sheet.type === "share") return <ShareDialog token={token} close={close} sourceRole={sheet.sourceRole}/>;
  return null;
}
