import { Globe, Send, ArrowUpRight } from "lucide-react";
import { useI18n } from "../../hooks/useI18n";
import type { Token } from "../../lib/demo-data";
import { normalizeProjectLink, type ProjectLinkKind } from "../../lib/project-links";
export default function TokenLinks({ token }: { token: Token }) {
  const { t } = useI18n();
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
  if (!links.length) return null;
  return (
    <nav className="token-social-links" aria-label={t("代币相关链接", "Project links")}>
      {links.map((link) => (
        <a
          key={link.kind}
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
      ))}
    </nav>
  );
}
