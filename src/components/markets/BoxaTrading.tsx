import {lazy,Suspense,useEffect,useMemo,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useWalletClient} from 'wagmi';
import {erc20Abi,isAddress,multicall3Abi,type Address,type Hex} from 'viem';
import {ArrowLeft, ArrowUpRight, Check, Share2} from 'lucide-react';
import {runtime} from '../../config/runtime';
import {MULTICALL3_ADDRESS} from '../../config/multicall';
import {useI18n} from '../../hooks/useI18n';
import {useHypePrice} from '../../hooks/useHypePrice';
import {useProduct} from '../../hooks/useProduct';
import {standsClient} from '../../lib/stands-client';
import {bn,BigNumber,formatCompactNumber} from '../../lib/number';
import {externalMarketAdapter,approveBoxa,boxaTradeResult,inspectExternalPool,parseBoxaAmount,quoteBoxa,submitBoxa,type BoxaPool,type BoxaQuote} from '../../lib/boxa';
import {boxaCandles, boxaDirectory, boxaMarketAsset, externalMarketImage} from '../../lib/boxa-directory';
import {assetValuation} from '../../lib/market-catalog';
import {usdCompact, usdPrice} from '../../lib/market';
import {short} from '../../lib/domain';
import type {BoxaDirectoryToken,ExternalMarketSource} from '../../../shared/boxa-directory';
import {Artwork} from '../ui/icons';
import {Fact} from '../ui/Fact';
import TokenLinks from '../token/TokenLinks';
import BrandState from '../ui/BrandState';
import FeatureBoundary from '../ui/FeatureBoundary';
import {Tray} from '../ui/Tray';
import '../dialogs/onchain-dialog.css';
import BoxaTrades from './BoxaTrades';
import './boxa-trading.css';
const show=(raw:bigint|undefined,decimals=18)=>raw===undefined?'—':formatCompactNumber(String(raw),{decimals});
const PriceChart = lazy(() => import('../shared/PriceChart'));
type BoxaTradingProps = { tokenAddress: string; source: ExternalMarketSource; theme: 'light' | 'dark'; onBack: () => void; backLabel: string };
export default function BoxaTrading(props: BoxaTradingProps) {
  return runtime.mode === 'live' ? <LiveBoxaTrading {...props}/> : null;
}

function BoxaPrice({ data, theme, source }: { data: BoxaDirectoryToken; theme: BoxaTradingProps['theme']; source: ExternalMarketSource }) {
  const { t, n } = useI18n();
  const { hypeUsd, stale } = useHypePrice(true);
  const [span, setSpan] = useState<'6h' | '24h'>('6h');
  const [paused, setPaused] = useState(false);
  const cache = useQueryClient();
  const history = useQuery({
    queryKey: ['boxa-candles', data.address.toLowerCase(), span, source],
    queryFn: ({ signal }) => boxaCandles(data.address, span, signal, source),
    staleTime: 15_000,
    refetchInterval: paused ? false : source === 'ronspad' ? 35_000 : 20_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const usdReady = bn(hypeUsd).isFinite();
  const chart = useMemo(() => {
    if (!history.data || !usdReady) return { candles: [], points: [], volumes: [] };
    const toUsd = (value: number) => bn(value).times(hypeUsd).toNumber();
    const candles = history.data.candles.map(({ time, open, high, low, close }) => ({
      time, open: toUsd(open), high: toUsd(high), low: toUsd(low), close: toUsd(close),
    }));
    const points = candles.map(bar => ({ time: bar.time, value: bar.close }));
    const last = points.at(-1);
    if (last && history.data.observedAt > last.time) points.push({ time: history.data.observedAt, value: last.value });
    const volumes = history.data.candles.map(bar => ({ time: bar.time, value: toUsd(bar.volumeHype) }));
    return { candles, points, volumes };
  }, [history.data, hypeUsd, usdReady]);
  const asset = boxaMarketAsset(data, hypeUsd, source);
  const stats = [
    { label: asset.valuation === 'MC' ? t('市值', 'Market cap') : 'FDV', value: assetValuation(asset), format: usdCompact },
    { label: t('24h 成交额', '24h volume'), value: asset.windows['24'].volumeUsd, format: usdCompact },
    { label: t('持币地址', 'Holders'), value: asset.holders, format: (v: number) => n(v, 0) },
    { label: t('前 10 持仓', 'Top 10 hold'), value: asset.top10, format: (v: number) => n(v) + '%' },
    { label: t('流动性', 'Liquidity'), value: asset.liquidityUsd, format: usdCompact },
  ].filter(item => Number.isFinite(item.value));
  const priceUsd = Number.isFinite(asset.priceUsd);
  const priceHype = typeof data.priceHype === 'number' && Number.isFinite(data.priceHype);
  const change = asset.windows['24'].change;
  return <section className="panel price-panel boxa-price-panel">
    {(priceUsd || priceHype || Number.isFinite(change)) && <div className="price-head"><div>
      {(priceUsd || priceHype) && <><span className="muted">{t('价格', 'Price')} · {priceUsd ? 'USD' : 'HYPE'}</span>
        <div className="price">{priceUsd ? usdPrice(asset.priceUsd) : n(data.priceHype!, 10)}</div></>}
      {Number.isFinite(change) && <span className={change > 0 ? 'positive' : change < 0 ? 'negative' : 'muted'}>
        {change > 0 ? '+' : ''}{n(change)}% <span className="muted">24h</span>
      </span>}
    </div></div>}
    {!!stats.length && <dl className="detail-market-stats">{stats.map(({ label, value, format }) =>
      <div key={label}><dt>{label}</dt><dd>{format(value)}</dd></div>
    )}</dl>}
    <FeatureBoundary title={t('图表暂不可用', 'Chart unavailable')}>
      <Suspense fallback={<BrandState compact kind="loading" title={t('加载图表', 'Loading chart')}/>}>
        <PriceChart
          theme={theme} base={asset.priceUsd} symbol={asset.symbol} buyTax={0} sellTax={0} createdAt={asset.createdAt}
          loading={history.isPending || (!usdReady && !stale && !history.isError)}
          loadError={(!history.data && history.isError) || (!usdReady && stale)}
          onRetry={() => {
            void history.refetch();
            if (!usdReady) void cache.invalidateQueries({ queryKey: ['hype-usd'] });
          }}
          history={chart.points} candleHistory={chart.candles} volumeHistory={chart.volumes} candleWidth={history.data?.candleWidth}
          empty={!chart.points.length} frozen defaultLine={false}
          onRangeChange={seconds => setSpan(seconds === 86400 ? '24h' : '6h')} onPauseChange={setPaused}
          contextLabel={`${asset.symbol} / HYPE · ${asset.source}`}
        />
      </Suspense>
    </FeatureBoundary>
  </section>;
}

function LiveBoxaTrading({ tokenAddress, source, theme, onBack, backLabel }: BoxaTradingProps) {
  const { t } = useI18n();
  const { address } = useProduct();
  const [shared, setShared] = useState(false);
  const token = isAddress(tokenAddress) ? tokenAddress : undefined;
  const adapter = externalMarketAdapter(source);
  const venue = source === 'ronspad' ? 'Ronspad' : 'Boxa';
  const directory = useQuery({
    queryKey: ['boxa-directory-token', token, source],
    enabled: !!token,
    queryFn: async ({ signal }) => (await boxaDirectory(token!, 'volume', '24', 0, signal, source)).items[0] ?? null,
    staleTime: 30_000,
  });
  const pool = useQuery({
    queryKey: ['boxa-pool', adapter, token],
    enabled: !!token,
    queryFn: () => inspectExternalPool(standsClient, token!, source),
  });
  const data = directory.data;
  const official = token && (source === 'ronspad' ? `https://ronspad.fun/token?token=${token}` : `https://boxa.club/asset?address=${token}`);
  const name = (typeof data?.name === 'string' && data.name.trim()) || pool.data?.symbol || t(`${venue} 代币`, `${venue} token`);
  const symbol = (typeof data?.symbol === 'string' && data.symbol.trim()) || pool.data?.symbol;
  const creator = typeof data?.creator === 'string' && isAddress(data.creator, { strict: false }) ? data.creator : undefined;
  const image = data && externalMarketImage(data, source);
  async function share() {
    try {
      const url = new URL(location.href);
      url.search = new URLSearchParams({from:'markets',source}).toString();
      await navigator.clipboard.writeText(url.href);
      setShared(true);
    } catch {
      setShared(false);
    }
  }
  return <div className="detail-page external-detail-page boxa-detail">
    <button type="button" className="back" onClick={onBack}><ArrowLeft size={16}/>{backLabel}</button>
    <header className="detail-heading">
      <div className="token-identity">
        <Artwork kind="brand" color="#eee" image={image}/>
        <div><h1>{name}{symbol && <span>{'$' + symbol}</span>}</h1>
          <div className="detail-person">
            {creator && <span title={creator}>{t('创建者', 'By')} {short(creator)}</span>}
            {official && <a href={official} className="external-source-badge" target="_blank" rel="noopener noreferrer">{venue}<ArrowUpRight size={12}/></a>}
          </div>
        </div>
      </div>
      <button type="button" className="secondary" aria-label={t('复制代币链接', 'Copy token link')} onClick={() => void share()}>
        {shared ? <Check size={16}/> : <Share2 size={16}/>}
        {shared ? t('已复制', 'Copied') : t('分享', 'Share')}
      </button>
    </header>
    {data?.description && <p className="detail-description">{data.description}</p>}
    {token && <TokenLinks contractFirst token={{ address: token, onchain: true, websiteUrl: data?.websiteUrl, xUrl: data?.xUrl, telegramUrl: data?.telegramUrl }}/>}
    <div className="detail-grid">
      <div className="detail-main">
        {data && <BoxaPrice data={data} theme={theme} source={source}/>}
        {pool.data?.ready && token && <BoxaTrades address={token} symbol={symbol} source={source}/>}
      </div>
      <aside className="detail-side">
        {pool.isPending && token && <section className="panel trade-panel"><BrandState compact kind="loading" title={t('正在核验交易池', 'Verifying pool')}/></section>}
        {(!token || pool.isError) && <section className="panel trade-panel">
          <BrandState compact kind="error" title={t('站内交易暂不可用', 'Trading unavailable')}/>
          {official && <a href={official} target="_blank" rel="noopener noreferrer">{t(`在 ${venue} 查看`, `View on ${venue}`)}</a>}
        </section>}
        {pool.data && <BoxaTrade key={`${pool.data.token}:${address.toLowerCase()}`} pool={pool.data} source={source} venue={venue}/>}
      </aside>
    </div>
  </div>;
}
type Pending={hash:Hex;kind:'approve'|'trade';account:Address;quote?:Record<keyof BoxaQuote,string|boolean>};
function BoxaTrade({pool,source,venue}:{pool:BoxaPool;source:ExternalMarketSource;venue:string}){
 const {t}=useI18n(),{address,wallet,wrongChain,online,connect}=useProduct(),{data:walletClient}=useWalletClient(),cache=useQueryClient();
 const [buy,setBuy]=useState(() => new URLSearchParams(location.search).get('side') !== 'sell');
 const [amount,setAmount]=useState(''),[slip,setSlip]=useState('1'),[busy,setBusy]=useState(false),[issue,setIssue]=useState('');
 const adapter = externalMarketAdapter(source);
 const storageKey=['stands-boxa',adapter,pool.token,address].join(':');
 const [pending,setPending]=useState<Pending|null>(() => {
  try {
   const value = JSON.parse(localStorage.getItem(storageKey) || 'null');
   return value && /^0x[0-9a-f]{64}$/i.test(value.hash) && value.account.toLowerCase() === address.toLowerCase() ? value : null;
  } catch { return null; }
 });
 const [review,setReview]=useState(!!pending),[reviewQuote,setReviewQuote]=useState<BoxaQuote>();
 const [result,setResult]=useState<{hash: Hex; actual?: ReturnType<typeof boxaTradeResult>; status: 'success' | 'approved' | 'reverted' | 'unverified'}>();
 const [syncingApproval,setSyncingApproval]=useState(false);
 function save(value:Pending|null){setPending(value);try{if(value)localStorage.setItem(storageKey,JSON.stringify(value));else localStorage.removeItem(storageKey);}catch{}}
 const balance=useQuery({queryKey:['boxa-balance',pool.token,address,adapter],enabled:wallet&&online&&!wrongChain,refetchInterval:5000,staleTime:5000,queryFn:async()=>{
  const results=await standsClient.multicall({allowFailure:false,multicallAddress:MULTICALL3_ADDRESS,contracts:[{address:MULTICALL3_ADDRESS,abi:multicall3Abi,functionName:'getEthBalance',args:[address as Address]},{address:pool.token,abi:erc20Abi,functionName:'balanceOf',args:[address as Address]},{address:pool.token,abi:erc20Abi,functionName:'allowance',args:[address as Address,adapter]}]});
  return {hype:results[0] as bigint,tokens:results[1] as bigint,allowance:results[2] as bigint};
 }});
 let raw=0n,bps=0;try{raw=parseBoxaAmount(amount,buy?18:pool.decimals);bps=bn(slip).times(100).toNumber();}catch{}
 const ready=pool.enabled&&pool.authorized&&pool.ready;
 const needsApproval=!buy&&raw>0n&&balance.data!==undefined&&balance.data.allowance<raw;
 const funds = buy ? balance.data?.hype : balance.data?.tokens;
 const insufficient = funds !== undefined && (buy ? raw >= funds : raw > funds);
 const valid = raw > 0n && Number.isInteger(bps) && bps >= 10 && bps <= 5000;
 const [debouncedInput,setDebouncedInput]=useState(0n);
 useEffect(() => {
  const timer = setTimeout(() => setDebouncedInput(raw), 500);
  return () => clearTimeout(timer);
 }, [raw]);
 const canQuote = ready && wallet && online && !wrongChain && valid && raw === debouncedInput
  && funds !== undefined && !insufficient && !needsApproval && !pending;
 const quote=useQuery({
  queryKey:['boxa-quote',pool.token,address,buy,amount,slip,adapter],
  enabled:canQuote,
  queryFn:()=>quoteBoxa(standsClient,pool,address as Address,buy,raw,bps,source),
  refetchInterval: review ? false : 30_000,
  refetchOnWindowFocus: false,
  retry: false,
 });
 const receipt=useQuery({queryKey:['boxa-receipt',pending?.hash],enabled:!!pending&&online,refetchInterval:query=>query.state.data?false:2000,queryFn:async()=>{try{return await standsClient.getTransactionReceipt({hash:pending!.hash});}catch(e){if((e as Error).name==='TransactionReceiptNotFoundError')return null;throw e;}}});
 useEffect(() => {
  if (!pending || !receipt.data) return;
  let outcome: NonNullable<typeof result> = { hash: pending.hash, status: 'reverted' };
  if (receipt.data.status === 'success') {
   outcome = { hash: pending.hash, status: pending.kind === 'approve' ? 'success' : 'unverified' };
   if (pending.kind === 'trade' && pending.quote) {
    const q = pending.quote;
    try {
     const actual = boxaTradeResult(receipt.data, { token: q.token as Address, account: q.account as Address,
      poolId: q.poolId as Hex, buy: q.buy === true, input: BigInt(q.input), output: BigInt(q.output),
      minimum: BigInt(q.minimum), deadline: BigInt(q.deadline) }, source);
     outcome = { hash: pending.hash, status: 'success', actual };
    } catch { /* Keep the mined transaction visible when the trade event cannot be verified. */ }
   }
  }
  setPending(null);
  try { localStorage.removeItem(storageKey); } catch {}
  const balanceRefresh = cache.invalidateQueries({queryKey:['boxa-balance',pool.token,address,adapter]});
  if (pending.kind === 'trade') {
   setResult(outcome);
   setReviewQuote(undefined);
   if (outcome.status !== 'reverted') setAmount('');
   for (const key of [['boxa-trades',pool.token.toLowerCase()], ['wallet-token'], ['platform']]) {
    void cache.invalidateQueries({queryKey:key});
   }
  } else if (outcome.status === 'reverted' || raw === 0n) {
   if (outcome.status === 'success') outcome = { ...outcome, status: 'approved' };
   setResult(outcome);
  } else {
   setSyncingApproval(true);
   void balanceRefresh.finally(() => setSyncingApproval(false));
  }
 }, [receipt.data,pending,cache,storageKey,pool.token,address,raw,adapter,source]);
 function closeReview() {
  if (busy) return;
  setReview(false);
  setReviewQuote(undefined);
  setResult(undefined);
  setIssue('');
 }
 function openReview() {
  setIssue('');
  if (!pending) setResult(undefined);
  setReviewQuote(quote.isError ? undefined : quote.data);
  setReview(true);
 }
 async function execute() {
  if (!walletClient || busy || pending || syncingApproval || wrongChain || !online || !valid || insufficient) return;
  setBusy(true);
  setIssue('');
  try {
   if (needsApproval) {
    const hash = await approveBoxa(standsClient,walletClient,pool.token,address as Address,raw,source);
    save({hash,kind:'approve',account:address as Address});
    return;
   }
   const q = reviewQuote ?? quote.data;
   if (!q || q.input !== raw || q.buy !== buy || q.account.toLowerCase() !== address.toLowerCase()) return;
   const hash = await submitBoxa(standsClient,walletClient,q,source);
   save({hash,kind:'trade',account:address as Address,quote:{
    ...q,input:String(q.input),output:String(q.output),minimum:String(q.minimum),deadline:String(q.deadline),
   }});
  } catch (e) {
   if ((e as Error).message === 'boxa-quote-expired') {
    const updated = await quote.refetch();
    setReviewQuote(updated.isError ? undefined : updated.data);
    setIssue(t('原报价已过期，请核对新报价后再确认。','The quote expired. Review the updated quote before confirming.'));
   } else {
    setIssue((e as {shortMessage?:string}).shortMessage || t('操作未提交，请重新核对报价与钱包提示。','Not submitted. Review the quote and wallet.'));
   }
  } finally {
   setBusy(false);
  }
 }
 const unit = buy ? 'HYPE' : pool.symbol;
 const receiveUnit = buy ? pool.symbol : 'HYPE';
 const receiveDecimals = buy ? pool.decimals : 18;
 const waiting = busy || !!pending || syncingApproval;
 const activeQuote = canQuote && !quote.isError ? quote.data : undefined;
 useEffect(() => {
  if (review && !reviewQuote && activeQuote && !result) setReviewQuote(activeQuote);
 }, [review, reviewQuote, activeQuote, result]);
 const reviewed = reviewQuote ?? activeQuote;
 const quoting = !needsApproval && valid && (quote.isFetching || raw !== debouncedInput);
 const explorerLink = (hash: Hex) => <a className="wallet-address" href={`https://elyscan.fun/tx/${hash}`} target="_blank" rel="noopener noreferrer">{hash}</a>;
 return <><section className="panel trade-panel boxa-verified">
  <div className="segmented trade-switch">
   {[true, false].map(value => <button type="button" key={String(value)} className={value === buy ? 'active' : ''}
    aria-pressed={value === buy} disabled={waiting} onClick={() => {setBuy(value);setAmount('');setIssue('');}}>
    {value ? t('买入', 'Buy') : t('卖出', 'Sell')}
   </button>)}
  </div>
  <div className="amount-label"><span>{t('支付数量', 'You pay')}</span>
   <span>{t('余额', 'Balance')} {show(funds, buy ? 18 : pool.decimals)} {unit}</span>
  </div>
  <label className="amount-input"><input aria-label={t('交易数量', 'Trade amount')} inputMode="decimal"
   placeholder="0" value={amount} disabled={waiting} onChange={e => {setAmount(e.target.value);setIssue('');}}/><b>{unit}</b></label>
  <div className="quick-amounts">{(buy ? [0.1, 0.5, 1] : [25, 50, 100]).map(value =>
   <button type="button" key={value} disabled={waiting || (!buy && !funds)}
    onClick={() => {setAmount(buy ? String(value) : bn(String(funds)).times(value).div(100).integerValue(BigNumber.ROUND_DOWN).shiftedBy(-pool.decimals).toFixed());setIssue('');}}>
    {value}{buy ? ' HYPE' : '%'}
   </button>
  )}</div>
  <dl className="facts">
   <Fact label={t('预计收到', 'Estimated receive')}>{show(activeQuote?.output, receiveDecimals)} {receiveUnit}</Fact>
   <Fact label={t('最低收到', 'Minimum receive')}>{show(activeQuote?.minimum, receiveDecimals)} {receiveUnit}</Fact>
   <Fact label={t('预计 Stands 服务费 · 1%', 'Estimated Stands fee · 1%')}>{show(activeQuote && (buy ? activeQuote.input / 100n : activeQuote.output / 99n))} HYPE</Fact>
  </dl>
  <label className="slippage">{t('滑点容忍度', 'Slippage tolerance')}<span><input aria-label={t('滑点百分比', 'Slippage percentage')}
   type="number" min="0.1" max="50" step="0.1" value={slip} disabled={waiting} onChange={e => setSlip(e.target.value)}/>%</span></label>
  {!wallet || wrongChain
   ? <button type="button" className="primary wide" onClick={connect}>{wallet ? t('切换网络', 'Switch network') : t('连接钱包', 'Connect wallet')}</button>
   : <button type="button" className="primary wide" disabled={busy || (!pending && (!ready || !valid || !balance.data || insufficient || !online || quoting || (!needsApproval && !activeQuote)))}
      onClick={openReview}>
      {pending ? t('查看交易进度', 'View transaction status') : quoting ? t('报价中…', 'Quoting…') : t('预览交易', 'Review trade')}
    </button>}
  <p className="micro">{t(`Stands 服务费 1%，报价已计入 ${venue} 协议费。`, `Stands service fee is 1%. Quotes include ${venue} protocol fees.`)}</p>
  {insufficient && <p className="field-error" role="alert">{t('余额不足，请预留 Gas。', 'Insufficient balance. Leave enough for gas.')}</p>}
  {quote.isError && canQuote && <p className="field-error" role="alert">{t('报价失败，请检查数量和余额。', 'Quote failed. Check amount and balance.')} <button type="button" className="text-button" onClick={() => void quote.refetch()}>{t('重试', 'Retry')}</button></p>}
  {!review && result && <button type="button" className="text-button wide" onClick={() => setReview(true)}>{t('查看交易结果','View transaction result')}</button>}
 </section>
 {review && <Tray className="onchain-dialog" title={t('确认交易','Review trade')} onClose={closeReview}>
  {result ? <>
   <h3 role="status">{result.status === 'success' ? t('链上交易已确认','Transaction confirmed')
    : result.status === 'approved' ? t('卖出授权已确认','Sell approval confirmed')
    : result.status === 'reverted' ? t('链上执行失败','Transaction reverted')
    : t('交易已上链，成交详情暂无法核对','Mined. Trade details could not be verified')}</h3>
   {explorerLink(result.hash)}
   {result.actual && <dl className="facts dialog-facts">
    <Fact label={t('实际净到账','Actual net receive')}>{show(result.actual.buy ? result.actual.tokenAmount : result.actual.netHype, result.actual.buy ? pool.decimals : 18)} {result.actual.buy ? pool.symbol : 'HYPE'}</Fact>
    <Fact label={t('实际 Stands 服务费','Actual Stands fee')}>{show(result.actual.serviceFee)} HYPE</Fact>
   </dl>}
   <button type="button" className="primary wide" onClick={closeReview}>{t('完成','Done')}</button>
  </> : pending ? <>
   <h3 role="status">{pending.kind === 'approve' ? t('等待授权确认','Waiting for approval') : t('等待链上确认','Awaiting on-chain confirmation')}</h3>
   {explorerLink(pending.hash)}
   {receipt.isError && <p className="field-error" role="alert">{t('暂时无法读取回执，请刷新状态。','Receipt unavailable. Refresh status.')}</p>}
   <button type="button" className="secondary wide" onClick={() => void receipt.refetch()}>{t('刷新状态','Refresh status')}</button>
  </> : <>
   <dl className="facts dialog-facts">
    <Fact label={t('钱包','Wallet')}>{address}</Fact>
    <Fact label={t('代币','Token')}>{pool.symbol}</Fact>
    <Fact label={t('支付','Pay')}>{show(raw,buy ? 18 : pool.decimals)} {unit}</Fact>
    {reviewed && <Fact label={t('最低收到','Minimum received')}>{show(reviewed.minimum,receiveDecimals)} {receiveUnit}</Fact>}
   </dl>
   {needsApproval && !syncingApproval && <p className="action-note">{t('卖出前需授权本次交易数量，授权确认后会更新报价。','Approve this sell amount to get a quote.')}</p>}
   {issue && <p className="field-error" role="alert">{issue}</p>}
   {quote.isError && !needsApproval && !reviewed && <button type="button" className="secondary wide" onClick={() => void quote.refetch()}>{t('重新报价','Refresh quote')}</button>}
   <button type="button" className="primary wide" disabled={busy || syncingApproval || !online || wrongChain || !walletClient || (!needsApproval && !reviewed)} onClick={() => void execute()}>
    {busy ? t('等待钱包确认…','Waiting for wallet…') : syncingApproval ? t('正在同步授权…','Syncing approval…') : needsApproval ? t('授权本次卖出数量','Approve this sell amount')
     : !reviewed ? t('报价中…','Quoting…') : t('确认并发送交易','Confirm and send transaction')}
   </button>
  </>}
 </Tray>}</>;
}
