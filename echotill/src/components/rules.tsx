"use client";

import Link from "next/link";
import { deployment } from "@/lib/contracts";
import { DAY, TERM, raw } from "@/lib/market";
import { useApp } from "./providers";
import { PageHeading } from "./ui";
import { Icon } from "./icons";

export function Rules() {
  const { t, market } = useApp();
  const symbol = deployment.tokenSymbol;
  const status = market?.status;
  const threshold = status?.referralMinimum === undefined ? undefined : raw(status.referralMinimum) + " HYPE";
  const testLaunch = deployment.tokenName.startsWith("Test ");
  const holdingWallets = status?.minimumHolders ?? 0;
  const holderCondition = holdingWallets > 1
    ? t(` across at least ${holdingWallets} holding wallets`, `，且至少有 ${holdingWallets} 个钱包持有亮机`)
    : "";
  const days = TERM / DAY;
  const titles = {
    launch: t(`Buy ${symbol}`, `买入 ${symbol}`),
    ownership: t("Light a till", "点亮机器"),
    attribution: t("Share and earn", "分享赚佣金"),
    rewards: t("Claim HYPE", "领取 HYPE"),
    market: t("Buy or sell a till", "买卖机器"),
    fees: t("Trading fees", "交易手续费"),
  };
  const feeRows = [
    [t("Till owner", "机主佣金"), "0.8%", "0%", "0%"],
    [t("Buyer cashback", "买家返现"), "0.2%", "0%", "0%"],
    [t("Shared rewards", "亮机公共奖励"), "1.2%", "2.2%", "2.2%"],
    [t("Project treasury", "项目金库"), "1.0%", "1.0%", "1.0%"],
    [t("Stands buyback", "Stands 回购销毁"), "0.8%", "0.8%", "0.8%"],
  ];

  return (
    <main id="main" className="page-width app-page page-rules">
      <PageHeading title={t("How to play", "怎么玩")} />
      <div className="rules-layout">
        <nav className="rules-nav" aria-label={t("How to play contents", "玩法目录")} data-ui>
          {Object.entries(titles).map(([id, title]) => <a key={id} href={"#" + id}>{title}</a>)}
        </nav>

        <div className="rules-content">
          <section id="launch" className="panel rules-panel" data-ui>
            <h2>{titles.launch}</h2>
            <p>{t(
              `Connect your wallet, switch to Elysium, and buy ${symbol} with HYPE on Swap. Use Buy enough to light to see how much you need for your first till.`,
              `连接钱包并切到 Elysium，在「交易」用 HYPE 买入 ${symbol}。点「买够点亮」，就能看到点亮第一台机器还需要花多少。`,
            )}</p>
            <Link className="button primary rules-link" href="/swap">
              {t("Open Swap", "打开交易")}<Icon name="arrow" size={16} />
            </Link>
          </section>

          <section id="ownership" className="panel rules-panel" data-ui>
            <h2>{titles.ownership}</h2>
            <p>{t(
              `Every whole ${symbol} in your wallet gives you an unlit slot. In My Tills, choose Light on a slot and confirm. This burns 1 ${symbol} and gives you a numbered till you can share or sell.`,
              `钱包里每有 1 枚完整 ${symbol}，「我的机器」里就有一个未点亮的机位。点「点亮」并确认，销毁 1 枚 ${symbol} 后，你会得到一台可分享、可出售的编号机器。`,
            )}</p>
            <p>{t(
              "Once shared rewards have started, lit tills share HYPE based on their edition’s weight. Check Rarity to see the five editions and their weights.",
              "公共奖励启动后，亮机按机型权重分得 HYPE。五种机型的外观和权重都可以在「稀有度」查看。",
            )}</p>
            <div className="rules-actions">
              <Link className="text-link rules-link" href="/desk">{t("Open My Tills", "打开我的机器")}<Icon name="arrow" size={16} /></Link>
              <Link className="text-link rules-link" href="/rarity">{t("View editions", "查看机型图鉴")}<Icon name="arrow" size={16} /></Link>
            </div>
          </section>

          <section id="attribution" className="panel rules-panel" data-ui>
            <h2>{titles.attribution}</h2>
            <p>{t(
              `Pick a lit till in My Tills, tap Share, and send its link to someone who wants to buy ${symbol}.`,
              `在「我的机器」找到一台亮机，点「分享」，把链接发给想买 ${symbol} 的玩家。`,
            )}</p>
            {testLaunch && <p className="rules-example">{threshold ? t(
              `The public release uses a 0.1 HYPE first-buy minimum before fees. The Test Till market currently connected here uses ${threshold} before fees.`,
              `正式发布版首笔归属门槛为扣费前 0.1 HYPE。本站当前连接的 Test Till 测试池，首笔交易按扣费前 ${threshold} 的链上门槛结算。`,
            ) : t(
              "The public release uses a 0.1 HYPE first-buy minimum before fees. Test Till uses its own on-chain minimum.",
              "正式发布版首笔归属门槛为扣费前 0.1 HYPE。Test Till 测试池按其合约门槛结算。",
            )}</p>}
            <dl className="rules-cases">
              <div><dt>{t("First buy", "首单")}</dt><dd>{t(
                `When a buyer with no active attribution makes a qualifying purchase through your link${threshold ? ` (at least ${threshold} before fees)` : ""}, the order starts ${days} days of attribution. You earn a commission on that first order.`,
                `买家用没有有效归属的钱包，通过你的链接完成合格买入${threshold ? `（扣费前至少 ${threshold}）` : ""}。成交后开启 ${days} 天归属，这一单就有佣金。`,
              )}</dd></div>
              <div><dt>{t("Repeat buys", "复购")}</dt><dd>{t(
                "During that window, fee-paying buys on Echotill from the same wallet still count toward the original till. That includes smaller buys and buys through a different till’s link. Repeat buys do not extend the window.",
                "归属期内，同一钱包在官网完成有手续费的买入，佣金继续记给原机器。小额复购或从其他机器链接进入也适用。复购不会延长归属期。",
              )}</dd></div>
              <div><dt>{t("After expiry", "到期后")}</dt><dd>{t(
                "A direct purchase settles as a regular buy. Another qualifying purchase through a till starts a new window.",
                "官网直购按普通买入结算。再次通过机器链接完成符合门槛的买入，就会开启新一期归属。",
              )}</dd></div>
            </dl>
            <p className="rules-example">{t(
              "Say a buyer spends 1 HYPE through your till on Monday and returns with the same wallet on Friday to spend another 1 HYPE. You earn 0.008 HYPE on each order, and the buyer gets 0.002 HYPE cashback each time.",
              "例如，买家周一通过你的机器买入 1 HYPE，周五用同一钱包回官网再买 1 HYPE。你两次各得 0.008 HYPE 佣金，买家每次各得 0.002 HYPE 返现。",
            )}</p>
            <p>{t(
              "To start attribution, the buyer and till owner use different wallets. If the buyer later takes over that same till, their own orders settle as regular buys while they own it.",
              "开启归属时，买家和机主须是不同钱包。买家后来接手原归属的机器，持有期间自己的订单按普通买入结算。",
            )}</p>
          </section>

          <section id="rewards" className="panel rules-panel" data-ui>
            <h2>{titles.rewards}</h2>
            {testLaunch && <p className="rules-example">{t(
              "Public release: Shared rewards start once 16 tills are lit, regardless of how many wallets hold them. The accumulated pool releases linearly over 60 minutes. New shared rewards are allocated by edition weight as trades are settled.",
              "正式版累计点亮 16 台机器即启动公共奖励，持有钱包数量不限。此前累积的奖励在 60 分钟内线性释放，之后新增的公共奖励按结算时的机型权重分配。",
            )}</p>}
            {status && <p>{t(
              `${testLaunch ? "For Test Till, shared" : "Shared"} rewards start once at least ${status.minimumLit} tills are lit${holderCondition}. The accumulated pool releases linearly over ${status.rewardDuration / 60} minutes. New shared rewards are allocated by edition weight as trades are settled.`,
              `${testLaunch ? "Test Till 测试池" : ""}累计点亮至少 ${status.minimumLit} 台机器${holderCondition}后启动公共奖励。此前累积的奖励在 ${status.rewardDuration / 60} 分钟内线性释放，之后新增的公共奖励按结算时的机型权重分配。`,
            )}</p>}
            <p>{t(
              "Once trades have settled, Claim HYPE collects available commissions, cashback and released shared rewards together. Withdraw machine sale proceeds separately in the same ledger.",
              "成交结算后，点「领取 HYPE」可一次领取已入账的佣金、返现和已释放的公共奖励。机器售出所得在同一账本里单独领取。",
            )}</p>
            <Link className="text-link rules-link" href="/desk">{t("View rewards ledger", "查看收益账本")}<Icon name="arrow" size={16} /></Link>
          </section>

          <section id="market" className="panel rules-panel" data-ui>
            <h2>{titles.market}</h2>
            <p>{t(
              "Buy a lit till with HYPE in the Market. To sell yours, choose List for sale in My Tills and set a fixed price and expiry. The site offers 1, 7, 14 or 30 days and defaults to 7. Use Cancel listing before it sells to remove the order on-chain.",
              "在「市场」可以用 HYPE 买入亮机。想出售自己的机器，在「我的机器」点「挂单出售」并设置固定价格和有效期。网页提供 1、7、14 或 30 天，默认 7 天。成交前可用「取消挂单」在链上下架。",
            )}</p>
            <p>{t(
              "To take a till off the market, cancel its listing. If the site needs to restore approval to list it again, it cancels any remaining order first.",
              "想下架机器，请取消挂单。如果重新挂牌需要恢复授权，网站会先取消尚未到期的旧挂单。",
            )}</p>
            <p>{t(
              "Machine sales have a 0% marketplace fee. The seller keeps past earnings and claims the sale proceeds from their ledger. The new owner receives shared rewards going forward and commissions from existing buyers for the rest of their attribution windows.",
              "机器市场费为 0%。成交前已赚到的收益归原机主，售出价款也记入原机主账本。新机主获得接手后的公共奖励，以及原有买家在剩余归属期内产生的新佣金。",
            )}</p>
            <Link className="text-link rules-link" href="/market">{t("Open Machine Market", "打开机器市场")}<Icon name="arrow" size={16} /></Link>
          </section>

          <section id="fees" className="panel rules-panel" data-ui>
            <h2>{titles.fees}</h2>
            <p>{t(
              `Buying ${symbol} costs 4% of the HYPE you pay. Selling ${symbol} costs 4% of the HYPE proceeds before fees. The table uses those same amounts as its base. Network gas is paid separately.`,
              `买入 ${symbol}，从支付的 HYPE 中扣 4%。卖出 ${symbol}，从扣费前卖得的 HYPE 中扣 4%。下表也按这两个扣费前金额计算。网络 Gas 另付。`,
            )}</p>
            <table className="rules-table">
              <caption className="sr-only">{t("How the 4% trading fee is split", "4% 交易手续费如何分配")}</caption>
              <thead><tr><th scope="col">{t("Recipient", "收益方")}</th><th scope="col">{t("Attributed buy", "归属买入")}</th><th scope="col">{t("Regular buy", "普通买入")}</th><th scope="col">{t("Sell", "卖出")}</th></tr></thead>
              <tbody>{feeRows.map(([label, attributed, regular, sell]) => (
                <tr key={label}><th scope="row">{label}</th><td>{attributed}</td><td>{regular}</td><td>{sell}</td></tr>
              ))}</tbody>
              <tfoot><tr><th scope="row">{t("Total", "合计")}</th><td>4%</td><td>4%</td><td>4%</td></tr></tfoot>
            </table>
          </section>
        </div>
      </div>
    </main>
  );
}
