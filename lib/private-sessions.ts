import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

const rateWindow = 10 * 60_000;
const peerLifetime = 3 * 60_000;
const signalLifetime = 60_000;
const maximumRooms = 100;
const maximumPeers = 15;
const accessLifetime = 8 * 60 * 60_000;
const maximumAccessTokens = 1000;

type Peer = { id: string; token: string; lastSeen: number };
type Signal = { id: number; from: string; to: string; sealed: string; createdAt: number };
type Room = { id: string; hostId: string; peers: Map<string, Peer>; signals: Signal[]; nextSignalId: number };
const globalRooms = globalThis as typeof globalThis & { __agenduhsPrivateRooms?: Map<string, Room>; __agenduhsPrivateRate?: Map<string, number[]>; __agenduhsPrivateAccess?: Map<string, number> };
const rooms = globalRooms.__agenduhsPrivateRooms ?? new Map<string, Room>();
const rate = globalRooms.__agenduhsPrivateRate ?? new Map<string, number[]>();
const accessTokens = globalRooms.__agenduhsPrivateAccess ?? new Map<string, number>();
globalRooms.__agenduhsPrivateRooms = rooms;
globalRooms.__agenduhsPrivateRate = rate;
globalRooms.__agenduhsPrivateAccess = accessTokens;

function token() { return randomBytes(32).toString("base64url"); }
function accessHash(value: string) { return createHash("sha256").update(value).digest("hex"); }
function equalToken(a: string, b: string) {
  if (a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}
function sweep(now = Date.now()) {
  for (const [id, room] of rooms) {
    for (const [peerId, peer] of room.peers) if (now - peer.lastSeen > peerLifetime) room.peers.delete(peerId);
    room.signals = room.signals.filter((signal) => now - signal.createdAt < signalLifetime);
    if (!room.peers.has(room.hostId)) rooms.delete(id);
  }
  for (const [key, times] of rate) {
    const recent = times.filter((at) => now - at < rateWindow);
    if (recent.length) rate.set(key, recent); else rate.delete(key);
  }
  for (const [hash, expiresAt] of accessTokens) if (now >= expiresAt) accessTokens.delete(hash);
}

export function issuePrivateAccess() {
  sweep();
  if (accessTokens.size >= maximumAccessTokens) accessTokens.delete(accessTokens.keys().next().value!);
  const value = token();
  accessTokens.set(accessHash(value), Date.now() + accessLifetime);
  return value;
}

export function hasPrivateAccess(value: string | undefined) {
  if (!value || !/^[A-Za-z0-9_-]{43}$/.test(value)) return false;
  const expiresAt = accessTokens.get(accessHash(value));
  return expiresAt !== undefined && Date.now() < expiresAt;
}
function limit(key: string, maximum: number) {
  const now = Date.now();
  const recent = (rate.get(key) ?? []).filter((at) => now - at < rateWindow);
  if (recent.length >= maximum) return false;
  recent.push(now); rate.set(key, recent);
  return true;
}

export function createPrivateRoom(address: string) {
  sweep();
  if (rooms.size >= maximumRooms || (address !== "unknown" && !limit(`create:${address}`, 5))) return null;
  const now = Date.now();
  const id = randomUUID();
  const peer: Peer = { id: randomUUID(), token: token(), lastSeen: now };
  const room: Room = { id, hostId: peer.id, peers: new Map([[peer.id, peer]]), signals: [], nextSignalId: 0 };
  rooms.set(id, room);
  return { roomId: id, peerId: peer.id, hostPeerId: peer.id, peerToken: peer.token };
}

export function joinPrivateRoom(roomId: string, address: string) {
  sweep();
  const room = rooms.get(roomId);
  if (!room || room.peers.size >= maximumPeers || (address !== "unknown" && !limit(`join:${address}`, 20))) return null;
  const peer: Peer = { id: randomUUID(), token: token(), lastSeen: Date.now() };
  room.peers.set(peer.id, peer);
  return { roomId, peerId: peer.id, hostPeerId: room.hostId, peerToken: peer.token };
}

function authorizedRoom(roomId: string, peerId: string, peerToken: string) {
  sweep();
  const room = rooms.get(roomId);
  const peer = room?.peers.get(peerId);
  if (!room || !peer || !equalToken(peer.token, peerToken)) return null;
  peer.lastSeen = Date.now();
  return { room, peer };
}

export function pollPrivateRoom(roomId: string, peerId: string, peerToken: string, after: number) {
  const access = authorizedRoom(roomId, peerId, peerToken);
  if (!access) return null;
  const { room } = access;
  return { peers: [...room.peers.keys()].filter((id) => id !== peerId), hostPeerId: room.hostId, signals: room.signals.filter((signal) => signal.to === peerId && signal.id > after).map(({ id, from, sealed }) => ({ id, from, sealed })), cursor: room.nextSignalId };
}

export function transferPrivateRoom(roomId: string, peerId: string, peerToken: string, to: string) {
  const access = authorizedRoom(roomId, peerId, peerToken);
  if (!access || access.room.hostId !== peerId || !access.room.peers.has(to) || to === peerId) return false;
  access.room.hostId = to;
  return true;
}

export function endPrivateRoom(roomId: string, peerId: string, peerToken: string) {
  const access = authorizedRoom(roomId, peerId, peerToken);
  if (!access || access.room.hostId !== peerId) return false;
  rooms.delete(roomId);
  return true;
}

export function signalPrivatePeer(roomId: string, peerId: string, peerToken: string, to: string, sealed: string) {
  const access = authorizedRoom(roomId, peerId, peerToken);
  if (!access || !access.room.peers.has(to) || to === peerId || sealed.length > 32_000 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(sealed)) return false;
  const room = access.room;
  room.signals.push({ id: ++room.nextSignalId, from: peerId, to, sealed, createdAt: Date.now() });
  if (room.signals.length > 300) room.signals.splice(0, room.signals.length - 300);
  return true;
}

export function leavePrivateRoom(roomId: string, peerId: string, peerToken: string) {
  const access = authorizedRoom(roomId, peerId, peerToken);
  if (!access) return false;
  access.room.peers.delete(peerId);
  if (peerId === access.room.hostId || !access.room.peers.size) rooms.delete(roomId);
  return true;
}
