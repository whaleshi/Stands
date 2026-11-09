import { useI18n } from "../../hooks/useI18n";
import type { Token } from "../../lib/domain";
import { SELF_SPLIT, split } from "../../lib/domain";
export function Distribution({ token, mode, now }: { token?: Token; mode?: "self" | "invite"; now?: number }) {
  const { t } = useI18n(), projectShare=token?.hookLaunch ? token.hookLaunch.projectBps/100 : undefined;
  const parts = projectShare!==undefined ? [projectShare,0,0,100-projectShare] : token ? split(token, now) : mode === "self" ? SELF_SPLIT : [5, 45, 30, 20];
  const labels = [projectShare!==undefined?t("项目金库", "Project treasury"):t("创建者", "Creator"), t("站台份额", "Endorser"), t("平台运营", "Operations"), t("回购销毁", "Buyback")];
  return <div className="distribution"><div className="split-bar" aria-hidden="true">{parts.map((value, i) => value > 0 ? <span key={i} style={{ flex: value }} className={"split-" + i}/> : null)}</div>
    <div className="split-labels">{parts.map((value, i) => value > 0 ? <span key={i}><i className={"split-" + i}/>{labels[i]} <b>{value}%</b></span> : null)}</div></div>;
}
