import { createHmac } from "node:crypto";

export function privateIceServers(peerId: string) {
  const servers: { urls: string; username?: string; credential?: string }[] = [
    { urls: process.env.AGENDUHS_PRIVATE_STUN_URL || "stun:stun.l.google.com:19302" },
  ];
  const urls = process.env.AGENDUHS_PRIVATE_TURN_URLS?.split(",").map((url) => url.trim()).filter((url) => /^turns?:[^\s]+$/i.test(url));
  const secret = process.env.AGENDUHS_PRIVATE_TURN_SECRET;
  if (urls?.length && secret) {
    const username = `${Math.floor(Date.now() / 1000) + 3600}:${peerId}`;
    servers.push({ urls: urls[0], username, credential: createHmac("sha1", secret).update(username).digest("base64") });
  }
  return { iceServers: servers, relayAvailable: !!(urls?.length && secret) };
}
