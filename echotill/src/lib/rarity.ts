export const COLLECTION_SIZE = 4096;

export const EDITIONS = [
  { key: "counter", name: ["Counter", "柜台型"], rarity: ["Common", "普通"], supply: 2048, weight: 100, image: "/images/machines/counter.webp" },
  { key: "relay", name: ["Relay", "中继型"], rarity: ["Uncommon", "进阶"], supply: 1024, weight: 125, image: "/images/machines/relay.webp" },
  { key: "duplex", name: ["Duplex", "双联型"], rarity: ["Rare", "稀有"], supply: 640, weight: 175, image: "/images/machines/duplex.webp" },
  { key: "vault", name: ["Vault", "金库型"], rarity: ["Epic", "史诗"], supply: 320, weight: 200, image: "/images/machines/vault.webp" },
  { key: "archive", name: ["Archive", "档案型"], rarity: ["Legendary", "传说"], supply: 64, weight: 300, image: "/images/machines/archive.webp" },
] as const;

export type Edition = typeof EDITIONS[number];

export const formatEditionWeight = (edition: Edition) => (edition.weight / 100).toFixed(2) + "×";

export function editionOf(id: number): Edition {
  if (!Number.isInteger(id) || id < 1 || id > COLLECTION_SIZE) throw new RangeError("Invalid till number");
  // An odd multiplier permutes the 4,096 slots without changing the edition caps.
  let rank = ((id - 1) * 2285 + 3352) % COLLECTION_SIZE;
  for (const edition of EDITIONS) {
    if (rank < edition.supply) return edition;
    rank -= edition.supply;
  }
  throw new Error("Edition caps do not cover the collection");
}

export function editionCounts(ids: readonly number[]) {
  const counts = new Map<Edition["key"], number>();
  for (const id of ids) {
    const key = editionOf(id).key;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}
