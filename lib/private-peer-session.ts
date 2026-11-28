import * as Y from "yjs";
import { readPrivateMeeting, replacePrivateMeeting, writePrivateMeeting } from "@/lib/private-collaboration-document";
import type { PrivateMeeting, PrivateTopic } from "@/lib/private-meeting-markdown";

type Access = { roomId: string; peerId: string; hostPeerId: string; peerToken: string; iceServers: RTCIceServer[]; relayAvailable: boolean };
type SignalBody = { type: "offer" | "answer"; description: RTCSessionDescriptionInit } | { type: "candidate"; candidate: RTCIceCandidateInit };
type PeerConnection = { pc: RTCPeerConnection; channel: RTCDataChannel | null; name: string; pendingCandidates: RTCIceCandidateInit[]; pieces: Map<string, { total: number; parts: string[]; received: number; at: number }> };
type SnapshotHandler = (meeting: PrivateMeeting) => void;
type StatusHandler = (status: { connected: number; peerChoices: { id: string; name: string }[]; ownerId: string; peers: number; ready: boolean; owner: boolean; error: string }) => void;
type GuestEdit = { type: "guest-edit"; action: "add"; topic: PrivateTopic } | { type: "guest-edit"; action: "update"; id: string; changes: Partial<Pick<PrivateTopic, "title" | "presenter" | "plannedMinutes" | "description">> } | { type: "guest-edit"; action: "remove"; id: string } | { type: "guest-edit"; action: "vote"; id: string; pollId: string; optionIndex: number };
const endpoint = "/api/private-sessions";
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const pairingPrefix = "agenduhs-pair-v1:";
const pairingMinutes = 10 * 60_000;
type Pairing = { id: string; guestId: string; expires: number; description: RTCSessionDescriptionInit };

function readPairing(code: string, type: "offer" | "answer"): Pairing {
  const trimmed = code.trim();
  if (trimmed.length > 48_000 || !trimmed.startsWith(pairingPrefix)) throw new Error("Paste a complete pairing code.");
  try {
    const data = JSON.parse(decoder.decode(fromBase64url(trimmed.slice(pairingPrefix.length)))) as Pairing;
    const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
    if (!uuid.test(data.id) || !uuid.test(data.guestId) || data.id === data.guestId || !Number.isSafeInteger(data.expires) ||
        data.expires <= Date.now() || data.expires > Date.now() + pairingMinutes + 60_000 ||
        data.description?.type !== type || typeof data.description.sdp !== "string" ||
        !data.description.sdp.startsWith("v=0") || !data.description.sdp.includes("m=application") ||
        /^m=(audio|video)/im.test(data.description.sdp)) {
      throw new Error("Invalid pairing");
    }
    return data;
  } catch { throw new Error("This pairing code is invalid or expired. Ask for a new code."); }
}

async function pairingCode(pc: RTCPeerConnection, id: string, guestId: string, expires: number) {
  if (pc.iceGatheringState !== "complete") {
    await new Promise<void>((resolve, reject) => {
      function changed() {
        if (pc.iceGatheringState !== "complete") return;
        clearTimeout(timer);
        pc.removeEventListener("icegatheringstatechange", changed);
        resolve();
      }
      const timer = setTimeout(() => {
        pc.removeEventListener("icegatheringstatechange", changed);
        reject(new Error("Could not prepare the local connection. Check your network and try again."));
      }, 12_000);
      pc.addEventListener("icegatheringstatechange", changed);
      changed();
    });
  }
  const description = pc.localDescription?.toJSON();
  if (!description?.sdp?.includes("a=candidate:")) throw new Error("No local network connection was found.");
  return pairingPrefix + base64url(encoder.encode(JSON.stringify({ id, guestId, expires, description })));
}

function base64url(bytes: Uint8Array) {
  let text = "";
  for (let index = 0; index < bytes.length; index += 8192) text += String.fromCharCode(...bytes.subarray(index, index + 8192));
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromBase64url(value: string) {
  const encoded = value.replace(/-/g, "+").replace(/_/g, "/");
  const text = atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "="));
  return Uint8Array.from(text, (character) => character.charCodeAt(0));
}
function validName(value: string) {
  const name = value.trim().replace(/\s+/g, " ");
  if (!name || name.length > 80 || /[\x00-\x1f\x7f]/.test(name)) throw new Error("Enter a name with up to 80 characters.");
  return name;
}
async function request(body: Record<string, unknown>): Promise<Access> {
  const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Could not start private collaboration.");
  return result as Access;
}

export class PrivatePeerSession {
  readonly access: Access;
  readonly secret: string;
  readonly doc = new Y.Doc();
  readonly inviteUrl: string;
  readonly localName: string;
  private key: CryptoKey | null;
  private manual: { peerId: string; expires: number } | null = null;
  private peers = new Map<string, PeerConnection>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private cursor = 0;
  private polling = false;
  private closed = false;
  private ready = false;
  private ownerId: string;
  private error = "";
  private onSnapshot: SnapshotHandler;
  private onStatus: StatusHandler;

  private constructor(access: Access, secret: string, key: CryptoKey | null, localName: string, onSnapshot: SnapshotHandler, onStatus: StatusHandler) {
    this.access = access; this.secret = secret; this.key = key; this.localName = localName; this.onSnapshot = onSnapshot; this.onStatus = onStatus; this.ownerId = access.hostPeerId;
    this.inviteUrl = `${location.origin}/meet?room=${encodeURIComponent(access.roomId)}#key=${secret}`;
    this.doc.on("update", (update: Uint8Array, origin: unknown) => {
      const snapshot = readPrivateMeeting(this.doc);
      if (snapshot) { this.ready = true; this.onSnapshot(snapshot); this.status(); }
      if (origin !== "remote" && this.isOwner) for (const peer of this.peers.values()) if (peer.channel?.readyState === "open") void this.sendUpdate(peer.channel, update);
    });
  }

  static async pairLocally(initial: PrivateMeeting | null, localName: string, onSnapshot: SnapshotHandler, onStatus: StatusHandler, invite?: string) {
    const name = validName(localName);
    const offer = invite === undefined ? null : readPairing(invite, "offer");
    const roomId = offer?.id ?? crypto.randomUUID();
    const expires = offer?.expires ?? Date.now() + pairingMinutes;
    const hostPeerId = roomId;
    const guestId = offer?.guestId ?? crypto.randomUUID();
    const peerId = offer ? guestId : hostPeerId;
    const remoteId = offer ? hostPeerId : guestId;
    const session = new PrivatePeerSession({ roomId, peerId, hostPeerId, peerToken: "", iceServers: [], relayAvailable: false }, "", null, name, onSnapshot, onStatus);
    session.manual = { peerId: remoteId, expires };
    let pc: RTCPeerConnection;
    try {
      pc = new RTCPeerConnection({ iceServers: [] });
      session.peers.set(remoteId, { pc, channel: null, name: "", pendingCandidates: [], pieces: new Map() });
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed" || pc.connectionState === "closed") {
          session.error = "The local connection ended. Keep a copy of the meeting before leaving.";
          session.closePeer(remoteId);
        } else session.status();
      };
      if (offer) {
        pc.ondatachannel = (event) => session.bindChannel(remoteId, event.channel);
        await pc.setRemoteDescription(offer.description);
        await pc.setLocalDescription(await pc.createAnswer());
      } else {
        if (!initial) throw new Error("Open a meeting before inviting someone.");
        writePrivateMeeting(session.doc, initial);
        session.bindChannel(remoteId, pc.createDataChannel("agenduhs-private", { ordered: true }));
        await pc.setLocalDescription(await pc.createOffer());
      }
      const code = await pairingCode(pc, roomId, guestId, expires);
      return { session, code };
    } catch (cause) {
      session.close();
      throw cause;
    }
  }

  async acceptLocalReply(code: string) {
    if (!this.manual || !this.isOwner) throw new Error("Create an invite first.");
    const reply = readPairing(code, "answer");
    const pc = this.peers.get(this.manual.peerId)?.pc;
    if (reply.id !== this.access.roomId || reply.guestId !== this.manual.peerId || reply.expires !== this.manual.expires || pc?.signalingState !== "have-local-offer") {
      throw new Error("This reply does not match your current invite.");
    }
    await pc.setRemoteDescription(reply.description);
  }

  static async create(initial: PrivateMeeting, localName: string, onSnapshot: SnapshotHandler, onStatus: StatusHandler) {
    const name = validName(localName);
    const secret = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const access = await request({ action: "create" });
    const key = await crypto.subtle.importKey("raw", fromBase64url(secret), "AES-GCM", false, ["encrypt", "decrypt"]);
    const session = new PrivatePeerSession(access, secret, key, name, onSnapshot, onStatus);
    writePrivateMeeting(session.doc, initial);
    session.start();
    return session;
  }

  static async join(roomId: string, secret: string, localName: string, onSnapshot: SnapshotHandler, onStatus: StatusHandler) {
    const name = validName(localName);
    if (!/^[0-9a-f-]{36}$/.test(roomId) || !/^[A-Za-z0-9_-]{43}$/.test(secret)) throw new Error("This private invite link is incomplete.");
    const key = await crypto.subtle.importKey("raw", fromBase64url(secret), "AES-GCM", false, ["encrypt", "decrypt"]);
    const access = await request({ action: "join", roomId });
    const session = new PrivatePeerSession(access, secret, key, name, onSnapshot, onStatus);
    session.start();
    return session;
  }

  private start() { this.status(); this.timer = setInterval(() => void this.poll(), 1200); void this.poll(); }
  get isOwner() { return this.ownerId === this.access.peerId; }
  private status() { const connected = [...this.peers.entries()].filter(([, peer]) => peer.channel?.readyState === "open"); this.onStatus({ connected: connected.length, peerChoices: connected.filter(([, peer]) => !!peer.name).map(([id, peer]) => ({ id, name: peer.name })), ownerId: this.ownerId, peers: this.peers.size, ready: this.ready, owner: this.isOwner, error: this.error }); }
  private async poll() {
    if (this.polling || this.closed) return;
    this.polling = true;
    try {
      const url = `${endpoint}?room=${this.access.roomId}&peer=${this.access.peerId}&after=${this.cursor}`;
      const response = await fetch(url, { headers: { "x-agenduhs-private-peer": this.access.peerToken }, cache: "no-store" });
      if (!response.ok) throw new Error(response.status === 410 ? "This private session has ended. Download your current copy." : "Connection check failed. Retrying…");
      const result: { peers: string[]; hostPeerId: string; signals: { id: number; from: string; sealed: string }[]; cursor: number } = await response.json();
      this.ownerId = result.hostPeerId;
      for (const id of result.peers) if (!this.peers.has(id)) void this.connect(id);
      for (const id of this.peers.keys()) if (!result.peers.includes(id)) this.closePeer(id);
      for (const signal of result.signals) {
        try { await this.handleSignal(signal.from, await this.unseal(signal.from, this.access.peerId, signal.sealed)); }
        catch { this.error = "A connection message could not be verified. Check that everyone used the same invite link."; }
      }
      this.cursor = result.cursor;
      if (this.error === "Connection check failed. Retrying…") this.error = "";
      this.status();
    } catch (cause) { this.error = cause instanceof Error ? cause.message : "Connection check failed. Retrying…"; this.status(); }
    finally { this.polling = false; }
  }

  private async seal(to: string, value: SignalBody) {
    if (!this.key) throw new Error("Private signaling is unavailable.");
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const additionalData = encoder.encode(`${this.access.roomId}:${this.access.peerId}:${to}`);
    const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData }, this.key, encoder.encode(JSON.stringify(value)));
    return `${base64url(iv)}.${base64url(new Uint8Array(ciphertext))}`;
  }
  private async unseal(from: string, to: string, sealed: string): Promise<SignalBody> {
    if (!this.key) throw new Error("Private signaling is unavailable.");
    const [iv, ciphertext] = sealed.split(".");
    const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64url(iv), additionalData: encoder.encode(`${this.access.roomId}:${from}:${to}`) }, this.key, fromBase64url(ciphertext));
    return JSON.parse(decoder.decode(plaintext)) as SignalBody;
  }
  private async signal(to: string, value: SignalBody) {
    if (this.closed) return;
    const sealed = await this.seal(to, value);
    const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "signal", roomId: this.access.roomId, peerId: this.access.peerId, peerToken: this.access.peerToken, to, sealed }), cache: "no-store" });
    if (!response.ok) throw new Error("Could not exchange a connection message.");
  }

  private async connect(id: string) {
    if (this.closed || this.peers.has(id)) return;
    const pc = new RTCPeerConnection({ iceServers: this.access.iceServers });
    const peer: PeerConnection = { pc, channel: null, name: "", pendingCandidates: [], pieces: new Map() };
    this.peers.set(id, peer);
    pc.onicecandidate = (event) => { if (event.candidate) void this.signal(id, { type: "candidate", candidate: event.candidate.toJSON() }).catch(() => { this.error = "Connection setup failed. Retrying…"; this.status(); }); };
    pc.ondatachannel = (event) => this.bindChannel(id, event.channel);
    pc.onconnectionstatechange = () => { if (pc.connectionState === "failed" || pc.connectionState === "closed") this.closePeer(id); else this.status(); };
    try {
      if (this.access.peerId < id) {
        this.bindChannel(id, pc.createDataChannel("agenduhs-private", { ordered: true }));
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await this.signal(id, { type: "offer", description: offer });
      }
      this.status();
    } catch { this.closePeer(id); this.error = "Could not connect to another browser. Retrying…"; this.status(); }
  }
  private async handleSignal(from: string, signal: SignalBody) {
    if (!this.peers.has(from)) await this.connect(from);
    const peer = this.peers.get(from);
    if (!peer) return;
    if (signal.type === "candidate") {
      if (peer.pc.remoteDescription) await peer.pc.addIceCandidate(signal.candidate);
      else peer.pendingCandidates.push(signal.candidate);
      return;
    }
    await peer.pc.setRemoteDescription(signal.description);
    for (const candidate of peer.pendingCandidates.splice(0)) await peer.pc.addIceCandidate(candidate);
    if (signal.type === "offer") {
      const answer = await peer.pc.createAnswer();
      await peer.pc.setLocalDescription(answer);
      await this.signal(from, { type: "answer", description: answer });
    }
  }
  private bindChannel(id: string, channel: RTCDataChannel) {
    const peer = this.peers.get(id);
    if (!peer) return;
    peer.channel = channel;
    channel.onopen = () => { channel.send(JSON.stringify({ type: "name", value: this.localName })); if (this.isOwner) void this.sendUpdate(channel, Y.encodeStateAsUpdate(this.doc)); this.status(); };
    channel.onclose = () => this.status();
    channel.onerror = () => { this.error = "A browser connection was interrupted. Edits already received remain in this tab."; this.status(); };
    channel.onmessage = (event: MessageEvent<string>) => this.receiveUpdate(id, peer, event.data);
  }
  private async sendUpdate(channel: RTCDataChannel, update: Uint8Array) {
    if (update.byteLength > 2_500_000) { this.error = "This meeting is too large to sync. Download a copy and reduce its size."; this.status(); return; }
    const id = crypto.randomUUID();
    const total = Math.ceil(update.byteLength / 12_000);
    for (let index = 0; index < total && channel.readyState === "open"; index++) {
      while (channel.bufferedAmount > 256_000 && channel.readyState === "open") await new Promise((resolve) => setTimeout(resolve, 25));
      if (channel.readyState !== "open") break;
      channel.send(JSON.stringify({ id, index, total, data: base64url(update.subarray(index * 12_000, (index + 1) * 12_000)) }));
    }
  }
  private receiveUpdate(id: string, peer: PeerConnection, raw: string) {
    try {
      if (raw.length > 18_000 || peer.pieces.size > 10) return;
      const packet: { type?: string; value?: string; id: string; index: number; total: number; data: string } = JSON.parse(raw);
      if (packet.type === "name") { if (typeof packet.value === "string") { peer.name = validName(packet.value); this.status(); } return; }
      if (packet.type === "guest-edit") { if (this.isOwner && peer.name) this.applyGuestEdit(id, packet as unknown as GuestEdit); return; }
      if (id !== this.ownerId || this.isOwner) return;
      if (!/^[0-9a-f-]{36}$/.test(packet.id) || !Number.isInteger(packet.index) || !Number.isInteger(packet.total) || packet.total < 1 || packet.total > 210 || packet.index < 0 || packet.index >= packet.total || packet.data.length > 16_000) return;
      let entry = peer.pieces.get(packet.id);
      if (!entry) { entry = { total: packet.total, parts: Array(packet.total).fill(""), received: 0, at: Date.now() }; peer.pieces.set(packet.id, entry); }
      if (entry.total !== packet.total || entry.parts[packet.index]) return;
      entry.parts[packet.index] = packet.data; entry.received++;
      for (const [key, value] of peer.pieces) if (Date.now() - value.at > 30_000) peer.pieces.delete(key);
      if (entry.received !== entry.total) return;
      peer.pieces.delete(packet.id);
      const parts = entry.parts.map(fromBase64url);
      const update = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
      let offset = 0; for (const part of parts) { update.set(part, offset); offset += part.length; }
      if (update.byteLength <= 2_500_000) Y.applyUpdate(this.doc, update, "remote");
    } catch { this.error = "A shared edit could not be read. Ask the other person to reconnect."; this.status(); }
  }
  private applyGuestEdit(peerId: string, edit: GuestEdit) {
    const current = readPrivateMeeting(this.doc);
    if (!current) return;
    if (edit.action === "vote") {
      if (current.status !== "live" || typeof edit.id !== "string" || typeof edit.pollId !== "string" || !Number.isInteger(edit.optionIndex)) return;
      const topic = current.topics.find((item) => item.id === edit.id);
      const poll = topic?.polls.find((item) => item.id === edit.pollId && item.status === "open");
      const peerName = this.peers.get(peerId)?.name;
      if (!topic || !poll || !peerName || edit.optionIndex < 0 || edit.optionIndex >= poll.options.length) return;
      const responses = [...poll.responses.filter((response) => response.voterId !== peerId), { voterId: peerId, voterName: peerName, optionIndex: edit.optionIndex }];
      this.update(current, { ...current, topics: current.topics.map((item) => item.id === topic.id ? { ...item, polls: item.polls.map((entry) => entry.id === poll.id ? { ...entry, responses } : entry) } : item) });
      return;
    }
    if (current.status !== "planned") return;
    if (edit.action === "add") {
      const topic = edit.topic;
      if (!topic || current.topics.length >= 50 || typeof topic.id !== "string" || !/^[0-9a-f-]{36}$/.test(topic.id) || current.topics.some((item) => item.id === topic.id) || typeof topic.title !== "string" || !topic.title.trim() || topic.title.length > 120) return;
      const safe: PrivateTopic = { id: topic.id, ownerPeerId: peerId, title: topic.title.trim(), presenter: "", plannedMinutes: 0, description: "", minutes: "", decisions: [], actions: [], polls: [] };
      this.update(current, { ...current, topics: [...current.topics, safe] });
      return;
    }
    if (typeof edit.id !== "string") return;
    const topic = current.topics.find((item) => item.id === edit.id);
    if (!topic || topic.ownerPeerId !== peerId) return;
    if (edit.action === "remove") { this.update(current, { ...current, topics: current.topics.filter((item) => item.id !== edit.id) }); return; }
    if (edit.action !== "update" || !edit.changes || typeof edit.changes !== "object" || Array.isArray(edit.changes)) return;
    const changes = edit.changes;
    if (Object.keys(changes).some((key) => !["title", "presenter", "plannedMinutes", "description"].includes(key))) return;
    if (changes.title !== undefined && (typeof changes.title !== "string" || !changes.title.trim() || changes.title.length > 120)) return;
    if (changes.presenter !== undefined && (typeof changes.presenter !== "string" || changes.presenter.length > 80)) return;
    if (changes.description !== undefined && (typeof changes.description !== "string" || changes.description.length > 4000)) return;
    if (changes.plannedMinutes !== undefined && (!Number.isInteger(changes.plannedMinutes) || changes.plannedMinutes < 0 || changes.plannedMinutes > 240)) return;
    this.update(current, { ...current, topics: current.topics.map((item) => item.id === edit.id ? { ...item, ...changes } : item) });
  }
  private sendGuestEdit(edit: GuestEdit) {
    if (this.isOwner) return;
    const channel = this.peers.get(this.ownerId)?.channel;
    if (channel?.readyState !== "open") { this.error = "The owner is not connected. Try again when they return."; this.status(); return; }
    channel.send(JSON.stringify(edit));
  }
  addGuestTopic(topic: PrivateTopic) { this.sendGuestEdit({ type: "guest-edit", action: "add", topic }); }
  updateGuestTopic(id: string, changes: Partial<Pick<PrivateTopic, "title" | "presenter" | "plannedMinutes" | "description">>) { this.sendGuestEdit({ type: "guest-edit", action: "update", id, changes }); }
  removeGuestTopic(id: string) { this.sendGuestEdit({ type: "guest-edit", action: "remove", id }); }
  voteGuestPoll(id: string, pollId: string, optionIndex: number) { this.sendGuestEdit({ type: "guest-edit", action: "vote", id, pollId, optionIndex }); }
  async transferOwnership(to: string) {
    if (!this.isOwner || !this.peers.has(to)) throw new Error("Choose a connected person to become the owner.");
    await request({ action: "transfer", roomId: this.access.roomId, peerId: this.access.peerId, peerToken: this.access.peerToken, to });
    this.ownerId = to; this.status();
    const channel = this.peers.get(to)?.channel;
    if (channel?.readyState === "open") void this.sendUpdate(channel, Y.encodeStateAsUpdate(this.doc));
  }
  async endCollaboration() {
    if (!this.isOwner) throw new Error("Only the owner can end collaboration.");
    if (this.manual) return;
    await request({ action: "end", roomId: this.access.roomId, peerId: this.access.peerId, peerToken: this.access.peerToken });
  }
  private closePeer(id: string) { const peer = this.peers.get(id); if (!peer) return; this.peers.delete(id); peer.channel?.close(); peer.pc.close(); this.status(); }
  update(previous: PrivateMeeting, next: PrivateMeeting) { if (this.isOwner) writePrivateMeeting(this.doc, next, previous); }
  replace(next: PrivateMeeting) { if (this.isOwner) replacePrivateMeeting(this.doc, next); }
  close() {
    if (this.closed) return;
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    for (const id of this.peers.keys()) this.closePeer(id);
    this.doc.destroy();
    if (!this.manual) void fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "leave", roomId: this.access.roomId, peerId: this.access.peerId, peerToken: this.access.peerToken }), keepalive: true }).catch(() => {});
  }
}
