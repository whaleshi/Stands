export type ProjectLinkKind = "x" | "telegram" | "website";
export const projectLinkFields = [
  {
    kind: "x",
    label: "X",
    placeholder: "https://x.com/yourproject",
    error: "请输入 X 链接，或 @账号。",
  },
  {
    kind: "telegram",
    label: "Telegram",
    placeholder: "https://t.me/yourcommunity",
    error: "请输入 Telegram 链接，或 @账号。",
  },
  {
    kind: "website",
    label: "网页",
    placeholder: "https://your.site",
    error: "请输入有效的网页链接。",
  },
] as const;
export function normalizeProjectLink(
  raw: string,
  kind: ProjectLinkKind,
): string | undefined {
  const text = raw.trim();
  if (!text) return undefined;
  const message = projectLinkFields.find((f) => f.kind === kind)!.error;
  let value = text;
  if (kind !== "website" && /^@?[a-zA-Z0-9_]+$/.test(value)) {
    value = `https://${kind === "x" ? "x.com" : "t.me"}/${value.replace(/^@/, "")}`;
  }
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) value = `https://${value}`;
  try {
    const url = new URL(value);
    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.username ||
      url.password
    )
      throw new Error();
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (
      kind === "x" &&
      !["x.com", "twitter.com", "mobile.twitter.com"].includes(host)
    )
      throw new Error();
    if (kind === "telegram" && !["t.me", "telegram.me"].includes(host))
      throw new Error();
    if (kind !== "website") url.protocol = "https:";
    return url.href;
  } catch {
    throw new Error(message);
  }
}
