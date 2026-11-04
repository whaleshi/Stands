import { Check } from "lucide-react";
import { useProduct } from "../../hooks/useProduct";
import { useI18n } from "../../hooks/useI18n";
import { Tray } from "../ui/Tray";
import { XMark } from "../ui/XMark";
import { Artwork } from '../ui/icons';
import { short } from '../../lib/domain';
export default function LiveAccountDialog({ close }: { close: () => void }) {
  const { store, wallet, address, authenticated, authBusy, authError, login, linkX, unlinkX, connect } = useProduct();
  const { t, error } = useI18n();
  const identity = store.identity;
  const run = (action: () => Promise<unknown>) => { void action().catch(() => {}); };
  return <Tray title={t('关联 X 账号', 'Link X account')} onClose={close}><div className="account-content live-account-content">
    <div className="account-mark"><XMark size={29}/></div>
    {wallet && <p className="muted">{t('当前钱包：', 'Current wallet: ')}{short(address)}</p>}
    {identity && <div className="account-person"><Artwork kind={identity.art} color={identity.color} image={identity.avatarUrl}/><span><b>{identity.name}</b><small>@{identity.handle}</small></span><Check size={16} role="img" aria-label={t("已关联", "Linked")}/></div>}
    {authError && <p className="field-error" role="alert">{error(authError)}</p>}
    {!wallet ? <button className="primary wide" onClick={() => { close(); connect(); }}>{t('连接钱包', 'Connect wallet')}</button> :
      !authenticated ? <><p className="section-note">{t('签名验证钱包后，即可授权绑定你的 X 账号。', 'Verify your wallet with a signature, then authorize your X account.')}</p><button className="primary wide" disabled={authBusy} onClick={() => run(login)}>{authBusy ? t('正在登录…', 'Signing in…') : t('签名登录', 'Sign in with wallet')}</button></> :
      <><button className="primary wide" disabled={authBusy} onClick={() => run(linkX)}>{authBusy ? t('正在处理…', 'Processing…') : identity ? t('重新验证 X 账号', 'Verify X again') : t('授权并绑定 X', 'Authorize and link X')}</button>
      {identity && <button className="text-button wide" disabled={authBusy} onClick={() => run(unlinkX)}>{t('解除关联', 'Unlink account')}</button>}</>}
    <p className="micro">{t('每个代币仍需独立确认站台。已发生的链上转账不会因解绑而改变。', 'Each token requires its own endorsement. Unlinking does not change past on-chain transfers.')}</p>
  </div></Tray>;
}
