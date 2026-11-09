import { useRef, useState } from 'react';
import { getAddress, isAddress, isAddressEqual, parseEther, type Hash } from 'viem';
import { useWalletClient } from 'wagmi';
import { useI18n } from '../../hooks/useI18n';
import { useProduct } from '../../hooks/useProduct';
import { contractError } from '../../lib/contract-errors';
import { assertHookLaunchDeployment, assertHookLaunchWallet, hookLaunchClient, prepareHookOpening } from '../../lib/custom-launch-client';
import type { Token } from '../../lib/domain';
import { isHookInitialBuy, previewHookFirstBuy, previewHookOpening } from '../create/hook-launch-preview';
import BrandState from '../ui/BrandState';

export function OpenHookTrading({ token, onOpened }: { token: Token; onOpened: () => void }) {
  const { t, error, n } = useI18n();
  const { address, wallet, connect, online, wrongChain } = useProduct();
  const { data: signer } = useWalletClient();
  const [amount, setAmount] = useState('');
  const [issue, setIssue] = useState('');
  const [busy, setBusy] = useState(false);
  const [hash, setHash] = useState<Hash>();
  const inFlight = useRef(false);
  const creator = isAddress(token.creator) ? getAddress(token.creator) : undefined;
  const isCreator = creator && isAddress(address) && isAddressEqual(address, creator);
  const first = amount.trim() || '0';
  const initial = previewHookOpening(token.hookLaunch!.supply);
  const value = isHookInitialBuy(first) ? parseEther(first) : undefined;
  const quote = initial && value ? previewHookFirstBuy(initial, first, token.buyTax) : undefined;
  const valid = value !== undefined && (value === 0n || !!quote);

  async function openTrading() {
    if (inFlight.current) return;
    if (!wallet || wrongChain) { connect(); return; }
    if (!isCreator || !signer || !token.onchain) return;
    inFlight.current = true;
    setBusy(true);
    setIssue('');
    let submitted = hash;
    try {
      if (!submitted) {
        if (!valid || value === undefined) return;
        await assertHookLaunchWallet(signer, creator);
        await assertHookLaunchDeployment(hookLaunchClient);
        const minimum = quote ? parseEther(quote.minimum.toFixed()) : 0n;
        const { request } = await prepareHookOpening(
          hookLaunchClient, creator, getAddress(token.address), BigInt(token.onchain.launchId), value, minimum,
        );
        await assertHookLaunchWallet(signer, creator);
        submitted = await signer.writeContract({ ...request, account: signer.account!, chain: signer.chain });
        setHash(submitted);
      }
      const receipt = await hookLaunchClient.waitForTransactionReceipt({
        hash: submitted, confirmations: 2, timeout: 35_000,
      });
      if (receipt.status !== 'success') {
        setHash(undefined);
        setIssue('contractTransactionFailed');
      } else {
        onOpened();
      }
    } catch (cause) {
      setIssue(submitted ? 'openingPending' : contractError(cause));
      if (!submitted) onOpened();
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  return <section className="panel trade-panel awaiting-opening">
    <BrandState compact title={t('待开盘', 'Awaiting opening')}
      description={t('创建钱包开启交易后，即可买卖。', 'Trading starts when the creator opens the pool.')}/>
    {isCreator && <>
      <label className="amount-label" htmlFor="hook-opening-buy">{t('开盘首买（选填）', 'Initial buy at opening (optional)')}</label>
      <label className="amount-input"><input id="hook-opening-buy" inputMode="decimal" maxLength={40}
        value={amount} onChange={event => setAmount(event.target.value)} placeholder="0" disabled={busy || !!hash}/><b>HYPE</b></label>
      {quote && <p className="micro">{t('最低收到', 'Minimum receive')} {n(quote.minimum.toFixed(), 8)} {token.symbol}</p>}
      <p className="micro">{t('交易开启后永久开放。', 'Trading stays open once enabled.')}</p>
    </>}
    {issue && <p role="alert" className="field-error">{issue === 'openingPending'
      ? t('交易已提交，可以继续查询链上回执。', 'Submitted. Check again for the on-chain receipt.')
      : error(issue)}</p>}
    {(!wallet || wrongChain || isCreator) && <button type="button" className="primary wide" disabled={
      !online || busy || (!!wallet && !wrongChain && (!signer || (!hash && !valid)))
    } onClick={() => void openTrading()}>
      {!wallet ? t('连接钱包', 'Connect wallet') : wrongChain ? t('切换网络', 'Switch network')
        : busy ? t('确认中…', 'Confirming…') : hash ? t('查询开盘交易', 'Check opening transaction')
          : t('开启交易', 'Open trading')}
    </button>}
  </section>;
}
