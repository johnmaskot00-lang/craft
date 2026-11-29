import dns from "dns";
import { BlockList, isIP } from "node:net";
import { promisify } from "util";

const lookup = promisify(dns.lookup);

const globalIpv6 = new BlockList();
globalIpv6.addSubnet("2000::", 3, "ipv6");
const reservedIpv6 = new BlockList();
// Special-purpose, transition, and documentation ranges within global unicast.
reservedIpv6.addSubnet("2001::", 23, "ipv6");
reservedIpv6.addSubnet("2001:db8::", 32, "ipv6");
reservedIpv6.addSubnet("2002::", 16, "ipv6");
reservedIpv6.addSubnet("3ffe::", 15, "ipv6");

/** Reject non-public IP addresses in outbound URL checks. */
export function isPrivateIp(ip: string): boolean {
  // Preserve dotted IPv4-mapped addresses under the existing IPv4 policy.
  const addr = /^::ffff:([0-9.]+)$/.exec(ip)?.[1] ?? ip;
  const family = isIP(addr);
  if (family === 6) {
    return addr.includes("%") || !globalIpv6.check(addr, "ipv6") || reservedIpv6.check(addr, "ipv6");
  }
  if (family !== 4) return true;
  const [a, b] = addr.split(".").map(Number);
  if (a === 10) return true;                       // 10.0.0.0/8
  if (a === 127) return true;                      // loopback
  if (a === 0) return true;                        // 0.0.0.0/8
  if (a === 169 && b === 254) return true;         // link-local + cloud metadata 169.254.169.254
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true;         // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a >= 224) return true;                       // multicast / reserved
  return false;
}

/**
 * Validate that a user-supplied URL is a public http(s) URL, resolving DNS to
 * block SSRF to localhost / private / cloud-metadata addresses.
 * Throws on rejection. Returns the parsed URL on success.
 */
export async function assertPublicHttpUrl(urlString: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(urlString);
  } catch {
    throw new Error("Некорректный URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Разрешены только http/https");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) {
    throw new Error("Доступ к внутренним адресам запрещён");
  }
  // If the host is a literal IP, check it directly.
  if (isIP(host)) {
    if (isPrivateIp(host)) throw new Error("Доступ к внутренним адресам запрещён");
    return url;
  }
  // Resolve all addresses; reject if any is private.
  const results = await lookup(host, { all: true });
  if (!results.length) throw new Error("Не удалось разрешить адрес");
  for (const r of results) {
    if (isPrivateIp(r.address)) throw new Error("Доступ к внутренним адресам запрещён");
  }
  return url;
}

/**
 * Fetch after re-validating DNS to shrink SSRF TOCTOU window (DNS rebinding).
 * Still best-effort — prefer this over bare fetch for user-supplied URLs.
 */
export async function safeFetch(urlString: string, init?: RequestInit): Promise<Response> {
  await assertPublicHttpUrl(urlString);
  // Re-check immediately before connect (mitigates simple rebinding races).
  await assertPublicHttpUrl(urlString);
  return fetch(urlString, init);
}
