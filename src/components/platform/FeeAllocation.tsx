import { bn } from "../../lib/number";
import { useState } from 'react';
import { useI18n } from '../../hooks/useI18n';
import { SELF_SPLIT } from '../../lib/domain';
import { EXTERNAL_FEE } from '../../lib/external-fees';
import './fee-allocation.css';
const scenarios = ['endorsed', 'pending', 'expired', 'self', 'external', 'platform'] as const;
type Scenario = typeof scenarios[number];
const allocations: Record<Scenario, readonly number[]> = {
  platform: [0, 0, 80, 20],
  self: SELF_SPLIT,
  pending: [5, 45, 30, 20],
  endorsed: [5, 45, 30, 20],
  expired: [5, 0, 30, 65],
  external: [0, 0, bn(EXTERNAL_FEE.incomeShare).times(100).toNumber(), bn(EXTERNAL_FEE.buybackShare).times(100).toNumber()],
};
export default function FeeAllocation() {
  const { t } = useI18n(), [scenario, setScenario] = useState<Scenario>('endorsed');
  const values = allocations[scenario];
  const names: Record<Scenario, string> = { self: t('自主发行', 'Self-launch'), pending: t('待站台', 'Awaiting endorsement'), endorsed: t('已站台', 'Endorsed'), expired: t('超时未站台', 'Expired invite'), platform: t('平台币交易', 'Platform-token trade'), external: t('外部交易', 'External trade') };
  const recipients = [t('创建者', 'Creator'), scenario === 'pending' ? t('站台份额 · 暂存', 'Endorser share · Held') : t('站台对象', 'Endorser'), t('平台收入', 'Platform revenue'), t('回购', 'Buyback')];
  const notes: Record<Scenario, string> = {
    platform: t('配置回购后：80% 进入平台收入、20% 用于回购销毁；配置前手续费全部进入平台收入。官方回购买入免手续费。', 'After buyback configuration: 80% platform revenue and 20% buybacks/burns. Before configuration, all fees go to revenue. Official buybacks are fee-exempt.'),
    self: t('新发行按此比例分配；历史代币沿用发行时规则。', 'New launches use this split. Existing tokens retain their launch rules.'),
    pending: t('45% 暂存，截止前确认后归本人；暂存金额不用于回购。', '45% is held until endorsement before the deadline; held rewards do not fund buybacks.'),
    endorsed: t('本人获得 45%；已归属但未领取的收入不过期。', 'The endorser earns 45%. Earned but unclaimed income does not expire.'),
    expired: t('回购 65% = 基础 20% + 到期份额 45%；晚确认仅恢复未来份额。', '65% buyback = 20% base + 45% expired share. Late endorsement restores only future rewards.'),
    external: t('买卖各另收 1% 服务费，本图分配这笔服务费；不按交易总额分配。', 'Buys and sells each add a 1% service fee. This chart splits that fee, not the trade amount.'),
  };
  return <div className="fee-allocation">
    <div className="allocation-scenarios" role="group" aria-label={t('分配场景', 'Allocation scenario')}>{scenarios.map(key => <button key={key} type="button" aria-pressed={scenario === key} onClick={() => setScenario(key)}>{names[key]}</button>)}</div>
    <div className="allocation-body" data-scenario={scenario}>
      <div className="allocation-chart" role="img" aria-label={names[scenario] + '：' + recipients.map((name, i) => values[i] > 0 ? name + ' ' + values[i] + '%' : '').filter(Boolean).join('，')}>
        <svg viewBox="0 0 240 240" aria-hidden="true"><defs><pattern id="allocation-held" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><rect width="6" height="6" fill="var(--allocation-endorser)"/><path d="M0 0V6" stroke="var(--surface)" strokeWidth="2"/></pattern></defs>
          <circle className="allocation-track" cx="120" cy="120" r="92"/>
          {values.map((share, i) => <circle key={i} className={'allocation-arc allocation-role-' + i} cx="120" cy="120" r="92" pathLength="100" stroke={scenario === 'pending' && i === 1 ? 'url(#allocation-held)' : undefined} strokeDasharray={`${Math.max(0, share - 1)} ${100 - Math.max(0, share - 1)}`} strokeDashoffset={-values.slice(0, i).reduce((sum, value) => sum + value, 0) - .5} opacity={share ? 1 : 0}/>)}</svg>
        <div className="allocation-center" aria-hidden="true"><strong>1 <span>HYPE</span></strong><span>{t('手续费分配', 'Fee allocation')}</span><small>{t('规则示例', 'Rule example')}</small></div>
      </div>
      <dl className="allocation-legend">{values.map((share, i) => share > 0 ? <div className={'allocation-recipient allocation-role-' + i} key={i}><dt><i className={scenario === 'pending' && i === 1 ? 'allocation-held' : ''}/>{recipients[i]}</dt><dd><strong>{share}<span>%</span></strong><small>{bn(share).div(100).toFixed(2)} HYPE</small></dd></div> : null)}</dl>
    </div>
    <p className="allocation-note">{notes[scenario]}</p>
  </div>;
}
