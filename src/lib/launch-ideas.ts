import { extraLaunchIdeas } from "./launch-ideas-catalog";

export type LaunchIdea = {
  id: string;
  handle: string;
  targetXId: string;
  post: string;
  name: string;
  previousName?: string;
  symbol: string;
  image: string;
  artwork?: string;
  context: readonly [string, string];
  description: readonly [string, string];
};

export const launchIdeas: readonly LaunchIdea[] = [
  {
    id: "red-jelly",
    handle: "slymzcrew",
    targetXId: "2095431310085136384",
    post: "https://x.com/slymzcrew/status/2118374824171196712",
    name: "Red Candle Jelly",
    previousName: "红盘果冻",
    symbol: "REDJELLY",
    image: "ipfs://bafkreied62otosyjlxs643icrrpngsknx74lrdjn74j4y7u6mr7b4rtyiy",
    context: ["史莱姆晒出红色皮肤，调侃它和当天的仓位同色。", "Slymz posted a red slime to match the color of their portfolios."],
    description: ["今天的仓位，捏一捏还有弹性。", "Even on a red day, this jelly still has some bounce."],
  },
  {
    id: "boot-key",
    handle: "elysium_machine",
    targetXId: "2116823478011572224",
    post: "https://x.com/elysium_machine/status/2118017445805830422",
    name: "Boot Key",
    previousName: "开机键",
    symbol: "BOOTKEY",
    image: "ipfs://bafkreibk5sckhdy266rupsllcmqxdt4zc6mc5vrpeaduyt4acm4efnmvim",
    context: ["Elysium Machines 把发布预告写成了一次机器开机。", "Elysium Machines framed its launch announcement as a machine booting up."],
    description: ["别刷了，按开机键。", "Stop refreshing. Hit the power button."],
  },
  {
    id: "gate-9",
    handle: "Enter_Elysium",
    targetXId: "2088755563425636352",
    post: "https://x.com/Enter_Elysium/status/2112145430339588407",
    name: "Gate Nine",
    previousName: "九号门",
    symbol: "GATE9",
    image: "ipfs://bafkreibjxeuo574tei4tgmock3na762gu6wdxl3twzypfuwg2qgcm7maz4",
    context: ["Elysium 公布了 11 月 9 日的主网发布日期。", "Elysium announced November 9 as its mainnet launch date."],
    description: ["去 Elysium 的乘客，请到九号门。", "Passengers to Elysium, please proceed to Gate Nine."],
  },
  ...extraLaunchIdeas,
];

export function launchIdeaImage(idea: LaunchIdea) {
  return `/assets/launch-ideas/${idea.artwork ?? idea.id}.png`;
}

export function findLaunchIdea(id: unknown) {
  return launchIdeas.find(idea => idea.id === id);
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
  return launchIdeas.find(idea =>
    idea.targetXId === token.target?.id &&
    idea.symbol === token.symbol.trim().toUpperCase() &&
    (idea.name.toLowerCase() === name || idea.previousName === name),
  )?.id;
}

export function createDraftStorageKey(ideaId?: string) {
  return ideaId ? `stands-create-draft:${ideaId}` : "stands-create-draft";
}
