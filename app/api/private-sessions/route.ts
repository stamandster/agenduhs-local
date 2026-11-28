import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { clientAddress } from "@/lib/client-address";
import { limitedBody } from "@/lib/http";
import { privateIceServers } from "@/lib/private-ice";
import { createPrivateRoom, endPrivateRoom, hasPrivateAccess, issuePrivateAccess, joinPrivateRoom, leavePrivateRoom, pollPrivateRoom, signalPrivatePeer, transferPrivateRoom } from "@/lib/private-sessions";
import { sameOrigin } from "@/lib/same-origin";
import { verifyTurnstileToken } from "@/lib/turnstile";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store" };
const accessCookie = "agenduhs_private_access";
const portableMode = process.env.NEXT_PUBLIC_AGENDUHS_PORTABLE === "1" && process.env.AGENDUHS_PORTABLE_MODE === "1";
const iceServers = (peerId: string) => portableMode ? { iceServers: [], relayAvailable: false } : privateIceServers(peerId);
const validId = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f-]{36}$/.test(value);
const error = (message: string, status: number) => NextResponse.json({ error: message }, { status, headers: noStore });

function acceptsHost(request: Request) {
  return !portableMode || request.headers.get("host") === `127.0.0.1:${process.env.PORT}`;
}

export async function GET(request: Request) {
  if (!acceptsHost(request)) return error("Invalid request host.", 403);
  const url = new URL(request.url);
  const roomId = url.searchParams.get("room");
  const peerId = url.searchParams.get("peer");
  const after = Number(url.searchParams.get("after") ?? "0");
  const token = request.headers.get("x-agenduhs-private-peer") ?? "";
  if (!validId(roomId) || !validId(peerId) || !Number.isSafeInteger(after) || after < 0 || token.length !== 43) return error("Invalid session request.", 400);
  const result = pollPrivateRoom(roomId, peerId, token, after);
  return result ? NextResponse.json(result, { headers: noStore }) : error("Private session is no longer available.", 410);
}

export async function POST(request: Request) {
  if (!acceptsHost(request) || !sameOrigin(request)) return error("Invalid request origin.", 403);
  const bytes = await limitedBody(request, 36_000);
  if (!bytes) return error("Request is too large.", 413);
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Invalid body");
    body = parsed as Record<string, unknown>;
  } catch { return error("Invalid session request.", 400); }
  const address = clientAddress(request) ?? "unknown";
  if (body.action === "verify") {
    if (portableMode) return error("Verification is not used in the portable app.", 404);
    const verification = await verifyTurnstileToken(body.turnstileToken, address === "unknown" ? null : address);
    if (verification === "unavailable") return error("Verification is unavailable right now. Please try again later.", 503);
    if (verification === "invalid") return error("Verification failed or expired. Please try again.", 400);
    const response = NextResponse.json({ ok: true }, { headers: noStore });
    response.cookies.set(accessCookie, issuePrivateAccess(), { httpOnly: true, sameSite: "lax", secure: new URL(request.url).protocol === "https:", path: "/api/private-sessions" });
    return response;
  }
  if (body.action === "create") {
    if (!portableMode && !hasPrivateAccess((await cookies()).get(accessCookie)?.value)) return error("Verify before sharing a private meeting.", 403);
    const created = createPrivateRoom(address);
    return created ? NextResponse.json({ ...created, ...iceServers(created.peerId) }, { status: 201, headers: noStore }) : error("Private session limit reached. Try again later.", 429);
  }
  if (!validId(body.roomId)) return error("Invalid room.", 400);
  if (body.action === "join") {
    const joined = joinPrivateRoom(body.roomId, address);
    return joined ? NextResponse.json({ ...joined, ...iceServers(joined.peerId) }, { status: 201, headers: noStore }) : error("This invite has expired or the room is full.", 410);
  }
  if (!validId(body.peerId) || typeof body.peerToken !== "string" || body.peerToken.length !== 43) return error("Invalid peer access.", 403);
  if (body.action === "signal" && validId(body.to) && typeof body.sealed === "string") {
    return signalPrivatePeer(body.roomId, body.peerId, body.peerToken, body.to, body.sealed) ? NextResponse.json({ ok: true }, { headers: noStore }) : error("Could not deliver connection message.", 403);
  }
  if (body.action === "transfer" && validId(body.to)) return transferPrivateRoom(body.roomId, body.peerId, body.peerToken, body.to) ? NextResponse.json({ ok: true }, { headers: noStore }) : error("Only the current owner can transfer to a connected person.", 403);
  if (body.action === "end") return endPrivateRoom(body.roomId, body.peerId, body.peerToken) ? NextResponse.json({ ok: true }, { headers: noStore }) : error("Only the current owner can end collaboration.", 403);
  if (body.action === "leave") return leavePrivateRoom(body.roomId, body.peerId, body.peerToken) ? NextResponse.json({ ok: true }, { headers: noStore }) : error("Private session is no longer available.", 410);
  return error("Invalid session action.", 400);
}
