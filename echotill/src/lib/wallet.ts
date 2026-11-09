import type SignClient from "@walletconnect/sign-client";
import { createPublicClient, defineChain, http, isAddress, type Address } from "viem";
import { CHAIN_ID, EXPLORER, RPC } from "./market";

export const elysiumChain = defineChain({
  id: CHAIN_ID,
  name: "Elysium",
  nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
  blockExplorers: { default: { name: "Opsis", url: EXPLORER } },
  contracts: { multicall3: { address: "0xcA11bde05977b3631167028862bE2a173976CA11" } },
});

export const elysium = createPublicClient({ chain: elysiumChain, transport: http(RPC, { timeout: 8000, retryCount: 1, retryDelay: 1000 }) });
export const elysiumWalletParams = {
  chainId: `0x${CHAIN_ID.toString(16)}`,
  chainName: elysiumChain.name,
  nativeCurrency: elysiumChain.nativeCurrency,
  rpcUrls: elysiumChain.rpcUrls.default.http,
  blockExplorerUrls: [EXPLORER],
};

const projectId = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID;
const caip = `eip155:${CHAIN_ID}`;
const userDisconnected = { code: 6000, message: "User disconnected." };
export const walletConnectEnabled = Boolean(projectId);
let clientPromise: Promise<SignClient> | undefined;

export function walletConnectClient() {
  if (!projectId) throw new Error("WalletConnect is not configured");
  clientPromise ??= import("@walletconnect/sign-client").then(({ SignClient }) => SignClient.init({
    projectId,
    customStoragePrefix: "echotill",
    metadata: {
      name: "Echotill",
      description: "The Elysium till that remembers.",
      url: window.location.origin,
      icons: [window.location.origin + "/images/till-original.png"],
    },
  })).catch((error: unknown) => { clientPromise = undefined; throw error; });
  return clientPromise;
}

type WalletConnectSession = ReturnType<SignClient["session"]["get"]>;

export function elysiumAccounts(session: WalletConnectSession) {
  return Object.values(session.namespaces).filter((item) => item.methods.includes("eth_sendTransaction")).flatMap((item) => item.accounts).flatMap((account) => {
    if (!account.startsWith(caip + ":")) return [];
    const address = account.slice(caip.length + 1);
    return isAddress(address, { strict: false }) ? [address.toLowerCase() as Address] : [];
  });
}

export async function closeWalletConnect(topic: string) {
  const client = await walletConnectClient();
  if (client.session.keys.includes(topic)) await client.disconnect({ topic, reason: userDisconnected });
}

export async function pairWalletConnect(signal: AbortSignal, showCode: (uri: string) => void) {
  const client = await walletConnectClient();
  signal.throwIfAborted();
  const { uri, approval } = await client.connect({
    optionalNamespaces: { eip155: { chains: [caip], methods: ["eth_sendTransaction"], events: ["accountsChanged", "chainChanged"] } },
  });
  const pairingTopic = uri?.match(/^wc:([\da-f]{64})@2\?/i)?.[1];
  const cancel = () => {
    if (pairingTopic) void client.core.pairing.disconnect({ topic: pairingTopic }).catch(() => undefined);
  };
  if (signal.aborted) cancel();
  else if (uri) showCode(uri);
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const session = await approval();
    if (signal.aborted) {
      await closeWalletConnect(session.topic);
      signal.throwIfAborted();
    }
    return session;
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}
