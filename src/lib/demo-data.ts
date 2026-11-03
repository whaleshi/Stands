import { allocate, emptyLedger, quote, RULES_VERSION, SUPPLY, WALLET, type Identity, type Store, type Token } from "./domain";
export type { Token } from "./domain";
export const identities: Identity[] = [
  { id: "1789024105310528001", handle: "kai_builds", name: "Kai Lin", art: "sun", color: "#ffcaa8" },
  { id: "1789024105310528002", handle: "mira_studio", name: "Mira Chen", art: "orbit", color: "#b6d8fd" },
  { id: "1789024105310528003", handle: "luna_signal", name: "Luna Wu", art: "flower", color: "#e7c8df" },
  { id: "1789024105310528004", handle: "noah_offline", name: "Noah Park", art: "mountain", color: "#c9dfb8" },
  { id: "1789024105310528005", handle: "boz", name: "Boz", art: "sun", color: "#f2d88c" },
  { id: "1789024105310528006", handle: "standssocial", name: "Stands", art: "brand", color: "#eee" },
];
export function resolveIdentity(raw: string): Identity | undefined {
  const handle = raw.trim().replace(/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\//i, "").replace(/^@/, "").replace(/\/$/, "").toLowerCase();
  return identities.find(p => p.handle.toLowerCase() === handle);
}
export function createInitialStore(at = Date.now()): Store {
  const rows = [
    ["mira", "Mira’s world", "MIRA", 1, "invite", 184, 428, 1280, 2, true, 1, 1, "为把日常拍成电影的人，留一个位置。", "A place for people who see everyday life as cinema."],
    ["kai", "Build with Kai", "KAI", 0, "invite", 126, 186, 660, 3, false, 1, 2, "献给还在认真创造的人。", "For people who keep building."],
    ["offline", "Go offline", "OFF", 3, "self", 98, 92, 470, 5, false, 2, 2, "关掉屏幕，去走一条没走过的路。", "Close the screen. Take a road you have never taken."],
    ["soft", "Soft Signal", "SOFT", 2, "invite", 142, 148, 810, 6, true, 3, 3, "柔和，但坚定。", "A quiet signal. A firm belief."],
    ["hours", "After Hours", "HOURS", 0, "invite", 82, 64, 360, 48, true, 1, 1, "灵感不按时下班。", "Inspiration does not clock out."],
    ["good", "Good Things", "GOOD", 4, "self", 67, 38, 190, 12, false, 1, 1, "小小的好事，也值得被支持。", "Small good things deserve support."],
    ["echo", "Echo Club", "ECHO", 0, "invite", 92, 28, 510, 192, false, 2, 4, "让每个想法被听见。", "Make room for every idea."],
    ["own", "Keep Building", "BUILD", 0, "invite", 75, 54, 240, 25, false, 1, 1, "继续创造。", "Keep building."],
  ] as const;
  const tokens: Token[] = rows.map((r, i) => {
    const [id, name, symbol, personIndex, mode, market, volume, totalVolume, hours, endorsed, buyTax, sellTax, description, descriptionEn] = r;
    const target = identities[personIndex];
    const creator = ["offline", "own"].includes(id) ? WALLET : "0x" + (i + 31).toString(16).padStart(40, "0");
    let t: Token = { id, name, symbol, description, descriptionEn, color: id === "hours" ? "#c9cdf7" : id === "echo" ? "#b6d8fd" : target.color,
      art: id === "hours" ? "moon" : id === "good" ? "smile" : id === "echo" ? "orbit" : target.art,
      mode, target: mode === "invite" ? target : undefined, rulesVersion: RULES_VERSION,
      creator, creatorName: creator === WALLET ? "Kai Lin" : ["Ari", "June", "Noah", "Rui", "Mel", "Boz", "Sky", "Kai"][i],
      address: "0x" + (10001 + i).toString(16).padStart(40, "0"), createdAt: at - hours * 3600000,
      endorsedAt: endorsed ? at - (hours - 1) * 3600000 : undefined,
      recipientWallet: endorsed && personIndex === 0 ? WALLET : undefined,
      buyTax, sellTax, sold: SUPPLY * (1 - Math.sqrt(60 / market)), volume, totalVolume,
      change: [18.4, 9.2, -2.6, 6.8, 4.1, 1.7, -3.2, 2.4][i],
      xUrl: "https://x.com/" + target.handle, telegramUrl: i % 2 === 0 ? "https://t.me/standssocial" : undefined,
      firstBuy: { hype: 0.4 + i * 0.05, quantity: (5 + i * 0.4) * 1e6 },
      creatorHolding: (4 + i * 0.3) * 1e6, ledger: emptyLedger(), trades: [], openingBought: {},
    };
    t.firstBuy.quantity = quote({ sold: 0, buyTax, sellTax } as Token, "buy", t.firstBuy.hype, 1).quantity;
    t.creatorHolding = t.firstBuy.quantity * .8;
    t = allocate(t, totalVolume * ((buyTax + sellTax) / 2) / 100, at);
    t.trades = [2.4, 1.25, 0.8, 0.5].map((hype, j) => ({
      id: id + "-" + j, wallet: "0x" + (1000 + i * 30 + j).toString(16).padStart(40, "0"),
      side: j === 2 ? "sell" : "buy", hype, quantity: hype / (market / SUPPLY),
      fee: hype * (j === 2 ? sellTax : buyTax) / 100, at: at - (j + 1) * 180000,
    }));
    return t;
  });
  return { version: 2, revision: 0, tokens, balance: 25,
    holdings: { hours: 1_250_000, offline: tokens.find(t => t.id === "offline")!.creatorHolding },
    withdrawals: [], events: [] };
}
export const STORAGE_KEY = "stands-release-v2";
export function validStore(raw: unknown): raw is Store {
  if (!raw || typeof raw !== "object") return false;
  const s = raw as Store;
  return s.version === 2 && Number.isInteger(s.revision) && Number.isFinite(s.balance) && s.balance >= 0 &&
    Array.isArray(s.tokens) && s.tokens.length > 0 && s.tokens.every(t => t.id && t.ledger &&
      (t.rulesVersion === undefined || t.rulesVersion === "legacy" || t.rulesVersion === RULES_VERSION) &&
      Number.isFinite(t.sold) && t.sold >= 0 && t.sold < SUPPLY && Object.values(t.ledger).every(v => Number.isFinite(v) && v >= 0) &&
      [t.buyTax, t.sellTax].every(v => Number.isInteger(v) && v >= 1 && v <= 10)) &&
    Array.isArray(s.withdrawals) && Array.isArray(s.events) && !!s.holdings;
}
export function readStore(): { store: Store; error: boolean } {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) { const s: unknown = JSON.parse(saved); if (validStore(s)) return { store: { ...s, tokens: s.tokens.map(t => t.id === "hours" && t.art === "moon" ? { ...t, color: "#c9cdf7" } : t) }, error: false }; return { store: createInitialStore(), error: true }; }
    const store = createInitialStore();
    const old = JSON.parse(localStorage.getItem("stands-tokens") || "[]") as Array<Record<string, unknown>>;
    const customs = Array.isArray(old) ? old.filter(t => typeof t.id === "string" && t.id.startsWith("new-")) : [];
    for (const item of customs) {
      const target = resolveIdentity(String(item.handle || "").replace(/_demo$/, ""));
      store.tokens.unshift({ ...store.tokens[1], id: String(item.id), name: String(item.name),
        symbol: String(item.symbol), description: String(item.description || ""), descriptionEn: undefined,
        image: typeof item.image === "string" ? item.image : undefined, art: "brand", color: "#ffcaa8",
        mode: target ? "invite" : "self", target, rulesVersion: "legacy", buyTax: 1, sellTax: 1, creator: WALLET, creatorName: "Kai Lin",
        xUrl: typeof item.xUrl === "string" ? item.xUrl : undefined,
        telegramUrl: typeof item.telegramUrl === "string" ? item.telegramUrl : undefined,
        websiteUrl: typeof item.websiteUrl === "string" ? item.websiteUrl : undefined,
        createdAt: Date.now(), endorsedAt: undefined, sold: 0, volume: 0, totalVolume: 0,
        firstBuy: { hype: 0, quantity: 0 }, creatorHolding: 0, ledger: emptyLedger(), trades: [], openingBought: {},
      });
    }
    return { store, error: false };
  } catch { return { store: createInitialStore(), error: true }; }
}
