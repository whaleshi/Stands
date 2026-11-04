import { Fragment } from "react";
import { Globe, Send, ArrowUpRight } from "lucide-react";
import { runtime } from "../../config/runtime";
import { useI18n } from "../../hooks/useI18n";
import { short, type Token } from "../../lib/domain";
import { normalizeProjectLink, type ProjectLinkKind } from "../../lib/project-links";
import { CopyButton } from "../ui/CopyButton";

const explorerBase = runtime.explorerUrl.trim() ||
  (runtime.chainId === 99901 ? "https://elysiumexplore.com" : "");

type LinkedToken = Pick<Token, "address" | "xUrl" | "telegramUrl" | "websiteUrl"> & {
  onchain?: Token["onchain"] | true;
};

export default function TokenLinks({ token, contractFirst = false }: { token: LinkedToken; contractFirst?: boolean }) {
  const { t } = useI18n();
  const address = /^0x[\da-f]{40}$/i.test(token.address) ? token.address : null;
  const explorerHref = address && token.onchain && /^https?:\/\//i.test(explorerBase)
    ? `${explorerBase.replace(/\/+$/, "")}/address/${address}`
    : null;
  const links = (
    [
      { kind: "x", label: "X", value: token.xUrl },
      { kind: "telegram", label: "Telegram", value: token.telegramUrl },
      { kind: "website", label: t("网站", "Website"), value: token.websiteUrl },
    ] as const
  ).flatMap((item) => {
    try {
      const href = normalizeProjectLink(
        item.value || "",
        item.kind as ProjectLinkKind,
      );
      return href ? [{ ...item, href }] : [];
    } catch {
      return [];
    }
  });
  if (!links.length && !address) return null;
  const websiteFirst = (kind: ProjectLinkKind) => kind === "website" ? 0 : kind === "x" ? 1 : 2;
  const ordered = contractFirst ? [...links].sort((a, b) => websiteFirst(a.kind) - websiteFirst(b.kind)) : links;
  const contract = address && (
    <div className="token-contract-chip">
      <CopyButton key={address} value={address} label={t("复制合约地址", "Copy contract address")}/>
      {explorerHref ? (
        <a
          href={explorerHref}
          target="_blank"
          rel="noopener noreferrer"
          title={address}
          aria-label={t("在区块浏览器查看合约地址", "View contract address in block explorer") + " " + short(address)}
        >
          {short(address)}
          <ArrowUpRight size={12} aria-hidden="true"/>
        </a>
      ) : <span title={address}>{short(address)}</span>}
    </div>
  );
  return (
    <nav className="token-social-links" aria-label={t("代币相关链接", "Project links")}>
      {contractFirst && contract}
      {ordered.map((link) => (
        <Fragment key={link.kind}>
          <a
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            title={link.href}
            aria-label={t("在新标签页打开 ", "Open in new tab: ") + link.label}
          >
            {link.kind === "x" ? (
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77z" />
              </svg>
            ) : link.kind === "telegram" ? (
              <Send size={15} />
            ) : (
              <Globe size={15} />
            )}
            {link.label}
            <ArrowUpRight size={12} />
          </a>
          {!contractFirst && link.kind === "x" && contract}
        </Fragment>
      ))}
      {!contractFirst && !links.some((link) => link.kind === "x") && contract}
    </nav>
  );
}
