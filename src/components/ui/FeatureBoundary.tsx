import { Component, type ReactNode } from "react";
import BrandState from "./BrandState";
import { useI18n } from "../../hooks/useI18n";
function Failure({ title }: { title: string }) { const { t } = useI18n(); return <BrandState kind="error" title={title} description={t("请检查网络连接后重试。", "Check your connection and retry.")} actionLabel={t("重新加载", "Reload")} onAction={() => window.location.reload()} compact/>; }
export default class FeatureBoundary extends Component<
  { children: ReactNode; title: string },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <Failure title={this.props.title}/>
    ) : (
      this.props.children
    );
  }
}
