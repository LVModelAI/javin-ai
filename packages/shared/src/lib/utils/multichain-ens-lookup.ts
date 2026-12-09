// Import viem transport, viem chain, and ENSjs
import { fallback, http } from "viem";
import { mainnet } from "viem/chains";
import { createEnsPublicClient } from "@ensdomains/ensjs";

// viem's default mainnet RPC (eth.merkle.io) rate-limits Vercel's shared
// egress IPs, so spread requests across several keyless public endpoints.
// fallback() moves to the next transport when one errors (429s included).
const PUBLIC_MAINNET_RPCS = [
  "https://ethereum-rpc.publicnode.com",
  "https://eth.llamarpc.com",
  "https://eth.drpc.org",
  "https://1rpc.io/eth",
  "https://rpc.flashbots.net",
];

const client = createEnsPublicClient({
  chain: mainnet,
  transport: fallback(
    [
      ...PUBLIC_MAINNET_RPCS.map((url) =>
        http(url, { retryCount: 0, timeout: 8_000 }),
      ),
      http(undefined, { retryCount: 0, timeout: 8_000 }), // viem default, last resort
    ],
    { retryCount: 1 },
  ),
});

// Cache resolved names so repeated lookups in a warm function don't hit RPCs.
const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { value: string; expires: number }>();

// Use the client
export const multichainEnsLookup = async (name: string) => {
  const lowerCaseEnsName = name.toLowerCase();
  console.log("ens name:, ", lowerCaseEnsName);

  const cached = cache.get(lowerCaseEnsName);
  if (cached && cached.expires > Date.now()) {
    return cached.value;
  }

  try {
    const ethAddress = await client.getAddressRecord({
      name: lowerCaseEnsName,
    });
    const value = ethAddress?.value ?? "not found";
    cache.set(lowerCaseEnsName, { value, expires: Date.now() + CACHE_TTL_MS });
    return value;
  } catch (error) {
    console.error(`ENS lookup failed for ${lowerCaseEnsName}:`, error);
    return "lookup failed: ENS resolution is temporarily unavailable";
  }
};
