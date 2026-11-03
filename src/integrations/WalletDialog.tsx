import { useProduct } from '../product';
import { useI18n } from '../i18n';
import { Tray } from '../ui';
import { runtime } from './config';
export default function WalletDialog({ close }: { close: () => void }) {
  const { wallet, address, connect, disconnect, wrongChain, balanceReady, store } = useProduct();
  const { t, n } = useI18n();
  return <Tray title={t('钱包', 'Wallet')} onClose={close}><div className="wallet-content">
    <h3>{wallet ? t('已连接钱包', 'Wallet connected') : t('连接钱包', 'Connect wallet')}</h3>
    {wallet && <><p className="wallet-address">{address}</p><div className="wallet-balance">{balanceReady ? n(store.balance, 6) : '—'}<small>HYPE</small></div></>}
    <p className="muted">{runtime.chainName} · Chain ID {runtime.chainId}</p>
    {wrongChain && <p role="alert">{t('请切换至目标网络后继续。', 'Switch to the configured network to continue.')}</p>}
    {(!wallet || wrongChain) && <button className="primary wide" onClick={() => { close(); connect(); }}>{wrongChain ? t('切换网络', 'Switch network') : t('选择钱包', 'Choose wallet')}</button>}
    {wallet && <button className="secondary wide" onClick={() => { disconnect(); close(); }}>{t('断开连接', 'Disconnect')}</button>}
  </div></Tray>;
}
