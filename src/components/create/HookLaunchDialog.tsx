import { useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getAddress, isAddress, isHash, parseEther } from 'viem';
import { useWalletClient } from 'wagmi';
import { runtime } from '../../config/runtime';
import { useI18n } from '../../hooks/useI18n';
import { hookLaunchOpening } from '../../lib/contracts';
import { useProduct } from '../../hooks/useProduct';
import { ApiError, api } from '../../lib/api';
import { contractError } from '../../lib/contract-errors';
import {
  assertHookLaunchDeployment, assertHookLaunchWallet, canCreateHookLaunch, confirmHookLaunch,
  hookLaunchClient, hookLaunchRpc, prepareHookLaunch, type PendingHookLaunch,
} from '../../lib/custom-launch-client';
import { ipfsImageUri } from '../../lib/ipfs';
import { Artwork } from '../ui/icons';
import { Tray } from '../ui/Tray';
import type { HookSettings } from './HookLaunchPreview';
import { previewHookFirstBuy, previewHookOpening } from './hook-launch-preview';

type Draft = HookSettings & {
  name: string; symbol: string; description: string; image?: string;
  first: string; buyTax: number; sellTax: number; x: string; telegram: string; website: string;
};
const pendingKey = 'stands:v4-launch-transaction';
const explorer = (runtime.explorerUrl || 'https://elyscan.fun').replace(/\/+$/, '');

export function loadPendingHookLaunch(): PendingHookLaunch | null {
  try {
    const pending = JSON.parse(sessionStorage.getItem(pendingKey) || 'null');
    return isHash(pending?.hash ?? '') && isAddress(pending?.creator ?? '') &&
      (pending.factory === undefined || isAddress(pending.factory)) ? pending : null;
  } catch { return null; }
}

async function uploadImage(source: string | undefined) {
  if (!source) return undefined;
  const pinned = ipfsImageUri(source);
  if (pinned) return pinned;
  if (!/^data:image\/(webp|png|jpeg);base64,/.test(source)) throw new Error('invalidImage');
  const blob = await (await fetch(source)).blob();
  const file = new File([blob], 'token.' + blob.type.split('/')[1], { type: blob.type });
  return (await api.pinImage(file)).uri;
}

export default function HookLaunchDialog({ draft, summary, close, onComplete }: {
  draft: Draft; summary: ReactNode; close: () => void; onComplete: () => void;
}) {
  const { t, error } = useI18n();
  const { address, connect, live, wrongChain } = useProduct();
  const { data: wallet } = useWalletClient();
  const [pending, setPending] = useState(loadPendingHookLaunch);
  const [result, setResult] = useState<Awaited<ReturnType<typeof confirmHookLaunch>>>();
  const [stage, setStage] = useState<'preparing' | 'wallet' | 'confirming'>();
  const [issue, setIssue] = useState('');
  const inFlight = useRef(false);
  const pinnedMetadata = useRef<string>(undefined);
  const creator = isAddress(address) ? getAddress(address) : undefined;
  const manual = draft.opening === 'manual';
  const unavailable = manual && !hookLaunchOpening;
  const access = useQuery({
    queryKey: ['hook-launch-access', creator],
    queryFn: () => canCreateHookLaunch(hookLaunchClient, creator!),
    enabled: !!creator && live && !wrongChain && !pending,
    staleTime: 0,
    retry: false,
  });

  async function submit() {
    if (inFlight.current || result || (unavailable && !pending)) return;
    if (!pending && (!creator || wrongChain || !wallet)) { connect(); return; }
    setIssue('');
    inFlight.current = true;
    let transaction = pending;
    try {
      if (!transaction) {
        if (!live || !creator || !wallet) return;
        setStage('preparing');
        await assertHookLaunchWallet(wallet, creator);
        await assertHookLaunchDeployment(hookLaunchClient);
        if (!await canCreateHookLaunch(hookLaunchClient, creator)) throw new Error('hookAccess');
        const first = manual ? '0' : draft.first.trim() || '0';
        const value = parseEther(first);
        const opening = previewHookOpening(draft.supply);
        const quote = opening && previewHookFirstBuy(opening, first, draft.buyTax);
        if (value > 0n && !quote) throw new Error('liquidity');
        if (!pinnedMetadata.current) {
          const image = await uploadImage(draft.image);
          pinnedMetadata.current = (await api.pinMetadata({
            name: draft.name.trim(), symbol: draft.symbol, description: draft.description,
            image, x: draft.x, telegram: draft.telegram, website: draft.website,
          })).uri;
        }
        const { request } = await prepareHookLaunch(hookLaunchClient, creator, {
          config: {
            name: draft.name.trim(), symbol: draft.symbol, metadataURI: pinnedMetadata.current,
            wholeSupply: BigInt(draft.supply), treasury: getAddress(draft.treasury.trim()),
            buyBps: draft.buyTax * 100, sellBps: draft.sellTax * 100, projectBps: Number(draft.projectShare) * 100,
          },
          value, minimumOut: quote ? parseEther(quote.minimum.toFixed()) : 0n, manual,
        });
        await assertHookLaunchWallet(wallet, creator);
        setStage('wallet');
        const signer = { account: wallet.account!, chain: wallet.chain };
        const hash = request.functionName === 'createPending'
          ? await wallet.writeContract({ ...request, ...signer })
          : await wallet.writeContract({ ...request, ...signer });
        transaction = { hash, creator, factory: request.address };
        setPending(transaction);
        try { sessionStorage.setItem(pendingKey, JSON.stringify(transaction)); } catch { /* The current dialog still tracks the hash. */ }
      }
      setStage('confirming');
      setResult(await confirmHookLaunch(hookLaunchClient, transaction));
    } catch (cause) {
      setIssue(transaction ? 'hookPending' : cause instanceof ApiError ? cause.code : contractError(cause));
    } finally {
      setStage(undefined);
      inFlight.current = false;
    }
  }

  function finish() {
    try { sessionStorage.removeItem(pendingKey); } catch { /* Storage may be unavailable. */ }
    if (result?.state === 'confirmed') onComplete();
    else close();
  }

  const issueText = issue === 'hookPending'
    ? t('交易已提交，暂未查到最终回执。可以继续查询。', 'The transaction was submitted. Check again for the final receipt.')
    : issue === 'hookAccess'
      ? t('当前钱包暂不可发行。请确认钱包已加入白名单，且发行未暂停。', 'This wallet cannot launch. Check its allowlist access and whether launches are paused.')
      : issue === 'rpcRelayRestricted'
        ? t(`当前钱包 RPC 拒绝转发发币交易。请将钱包中的 Elysium RPC 改为 ${hookLaunchRpc} 后重试。`, `Your wallet RPC rejected the launch transaction. Set the Elysium RPC to ${hookLaunchRpc} and retry.`)
        : issue ? error(issue) : '';
  const txLink = (hash: string) => <a className="wallet-address" href={explorer + '/tx/' + hash} target="_blank" rel="noreferrer">{hash}</a>;

  return <Tray title={t('确认 V4 白名单发行', 'Confirm V4 allowlist launch')} onClose={() => {
    if (!stage) { if (result) finish(); else close(); }
  }} className="hook-launch-review onchain-dialog">
    {result ? <>
      <h3>{result.state === 'confirmed'
        ? t('代币已在 Elysium 发行', 'Token launched on Elysium')
        : result.state === 'failed' ? t('链上交易执行失败', 'The on-chain transaction reverted')
          : t('这笔交易未返回发行事件', 'The transaction did not emit a launch event')}</h3>
      {result.state === 'confirmed' && <>
        <p className="action-note">{t('代币地址', 'Token address')}</p>
        <a className="wallet-address" href={explorer + '/address/' + result.token} target="_blank" rel="noreferrer">{result.token}</a>
        <p className="action-note">{t('V4 池 ID', 'V4 pool ID')}</p>
        <code className="wallet-address">{result.poolId}</code>
        <a className="secondary wide" href={'/token/' + result.token} onClick={finish}>{t('查看代币', 'View token')}</a>
      </>}
      <p className="action-note">{t('交易哈希', 'Transaction hash')}</p>
      {txLink(result.hash)}
      <button type="button" className="secondary wide" onClick={finish}>{t('完成', 'Done')}</button>
    </> : pending ? <>
      <p role="status" className="action-note">{stage ? t('正在等待链上确认…', 'Waiting for confirmations…') : t('交易已提交', 'Transaction submitted')}</p>
      {txLink(pending.hash)}
      {issueText && <p className="field-error" role="alert">{issueText}</p>}
      <button type="button" className="primary wide" disabled={!!stage} onClick={() => void submit()}>{t('查询交易回执', 'Check transaction receipt')}</button>
    </> : <>
      <div className="claim-object"><Artwork kind="brand" color="#eee" image={draft.image}/><div><h3>{draft.name.trim()}</h3><span>${draft.symbol} · Elysium</span></div></div>
      {summary}
      <p className="action-note">{t('发行后，总量、买卖费率、分账比例和金库地址将锁定。确认后会先上传代币资料，再打开钱包。', 'Launch locks the supply, trading fees, fee split, and treasury. Confirm to upload token metadata and open your wallet.')}</p>
      {creator && <p className="wallet-address">{creator}</p>}
      {access.data === false && !wrongChain && <p className="field-error" role="alert">{t('当前钱包暂不可发行。请确认钱包已加入白名单，且发行未暂停。', 'This wallet cannot launch. Check its allowlist access and whether launches are paused.')}</p>}
      {issueText && <p className="field-error" role="alert">{issueText}</p>}
      {unavailable && <p className="action-note">{t('手动开盘需要连接新版发行合约。', 'Manual opening requires the new launch contract.')}</p>}
      <button type="button" className="primary wide" disabled={unavailable || !live || !!stage || (access.data === false && !wrongChain)}
        onClick={() => void submit()}>
        {stage === 'preparing' ? t('准备发行交易…', 'Preparing launch…')
          : stage === 'wallet' ? t('请在钱包中确认…', 'Confirm in your wallet…')
            : wrongChain ? t('切换至 Elysium', 'Switch to Elysium')
              : !creator || !wallet ? t('连接钱包', 'Connect wallet')
                : t('用钱包签名发币', 'Sign and launch')}
      </button>
      {access.data === false && !wrongChain && <button type="button" className="secondary wide" disabled={access.isFetching} onClick={() => void access.refetch()}>{t('重新检查发行权限', 'Check launch access again')}</button>}
      <button type="button" className="secondary wide" disabled={!!stage} onClick={close}>{t('返回编辑', 'Back to editing')}</button>
    </>}
  </Tray>;
}
