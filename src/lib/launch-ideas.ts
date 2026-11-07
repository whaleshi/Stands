import { extraLaunchIdeas } from "./launch-ideas-catalog";
import { currentLaunchIdeas } from "./launch-ideas-current";
import { launchIdeaPostMedia } from "./launch-idea-media";

export type LaunchIdea = {
  id: string;
  handle: string;
  targetXId: string;
  post: string;
  name: string;
  previousName?: string;
  symbol: string;
  legacyImage?: string;
  context: readonly [string, string];
  description: readonly [string, string];
};

const archivedLaunchIdeas: readonly LaunchIdea[] = [
  {
    id: "red-jelly",
    handle: "slymzcrew",
    targetXId: "2095431310085136384",
    post: "https://x.com/slymzcrew/status/2118374824171196712",
    name: "Red Candle Jelly",
    previousName: "红盘果冻",
    symbol: "REDJELLY",
    legacyImage: "ipfs://bafkreied62otosyjlxs643icrrpngsknx74lrdjn74j4y7u6mr7b4rtyiy",
    context: ["slymz 展示了红色史莱姆皮肤，调侃当天全红的仓位。", "Slymz shared a red slime trait to match a day of red portfolios."],
    description: ["灵感来自 slymz 的红色史莱姆，把红盘这件事留给一只果冻。", "A jelly for red days, inspired by the red slime in Slymz’s original post."],
  },
  {
    id: "boot-key",
    handle: "elysium_machine",
    targetXId: "2116823478011572224",
    post: "https://x.com/elysium_machine/status/2118017445805830422",
    name: "Boot Key",
    previousName: "开机键",
    symbol: "BOOTKEY",
    legacyImage: "ipfs://bafkreibk5sckhdy266rupsllcmqxdt4zc6mc5vrpeaduyt4acm4efnmvim",
    context: ["Elysium Machines 在发布预告中写到，持有一枚 $MACHINE，钱包里就会出现一台机器。", "In its launch announcement, Elysium Machines said holding one $MACHINE makes a machine appear in the wallet."],
    description: ["一枚代币，就是机器的开机键。灵感来自 Elysium Machines 的发布预告。", "One token, one power switch. Inspired by the Elysium Machines launch teaser."],
  },
  {
    id: "gate-9",
    handle: "Enter_Elysium",
    targetXId: "2088755563425636352",
    post: "https://x.com/Enter_Elysium/status/2112145430339588407",
    name: "Gate Nine",
    previousName: "九号门",
    symbol: "GATE9",
    legacyImage: "ipfs://bafkreibjxeuo574tei4tgmock3na762gu6wdxl3twzypfuwg2qgcm7maz4",
    context: ["Elysium 公布了 11 月 9 日的主网发布日期。", "Elysium announced November 9 as its mainnet launch date."],
    description: ["一张通往 Elysium 的登机牌，日期取自原帖公布的 11 月 9 日。", "A boarding pass to Elysium, dated November 9 after the original mainnet announcement."],
  },
  ...extraLaunchIdeas,
];

export const launchIdeas = currentLaunchIdeas.filter(idea => launchIdeaMedia(idea)?.kind === "photo");
const knownLaunchIdeas = [...currentLaunchIdeas, ...archivedLaunchIdeas];

export function launchIdeaMedia(idea: LaunchIdea) {
  const postId = idea.post.split("/").at(-1);
  const attachment = postId && launchIdeaPostMedia[postId];
  if (attachment) return { ...attachment, path: `/assets/idea-posts/${postId}.jpg` };
}

export function findLaunchIdea(id: unknown) {
  return knownLaunchIdeas.find(idea => idea.id === id);
}

export function publishedLaunchIdea(token: {
  launchIdeaId?: string;
  name: string;
  symbol: string;
  target?: { id: string };
  mode: string;
  platformToken?: boolean;
}) {
  if (token.mode !== "invite" || token.platformToken || !token.target) return undefined;
  if (token.launchIdeaId) {
    const idea = findLaunchIdea(token.launchIdeaId);
    return idea?.targetXId === token.target.id ? idea.id : undefined;
  }
  // Launches created before attribution was added can still match a preset.
  const name = token.name.trim().toLowerCase();
  return knownLaunchIdeas.find(idea =>
    idea.targetXId === token.target?.id &&
    idea.symbol === token.symbol.trim().toUpperCase() &&
    (idea.name.toLowerCase() === name || idea.previousName === name),
  )?.id;
}

export function createDraftStorageKey(ideaId?: string) {
  return ideaId ? `stands-create-draft:${ideaId}` : "stands-create-draft";
}
