import assert from "node:assert/strict";

const base = process.env.AGENDUHS_TEST_URL || "http://127.0.0.1:3001";
async function post(body, origin = base, cookie = "") {
  const response = await fetch(`${base}/api/private-sessions`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] || "" };
}
async function poll(roomId, peerId, peerToken, after = 0) {
  const response = await fetch(`${base}/api/private-sessions?room=${roomId}&peer=${peerId}&after=${after}`, { headers: { "x-agenduhs-private-peer": peerToken } });
  return { status: response.status, body: await response.json() };
}

assert.equal((await post({ action: "create" }, "https://not-agenduhs.example")).status, 403);
assert.equal((await post({ action: "create" })).status, 403);
assert.equal((await post({ action: "create" }, base, "agenduhs_private_access=invalid")).status, 403);
const testToken = process.env.AGENDUHS_TEST_TURNSTILE_TOKEN;
if (!testToken) {
  console.log("Private room creation requires a verified Turnstile session. Set AGENDUHS_TEST_TURNSTILE_TOKEN for the full test.");
  process.exit(0);
}
assert.equal((await post({ action: "verify", turnstileToken: "" })).status, 400);
const verified = await post({ action: "verify", turnstileToken: testToken });
assert.equal(verified.status, 200, JSON.stringify(verified.body));
assert.ok(verified.cookie.startsWith("agenduhs_private_access="));
const created = await post({ action: "create" }, base, verified.cookie);
assert.equal(created.status, 201, JSON.stringify(created.body));
assert.ok(created.body.roomId && created.body.peerId && created.body.peerToken);
assert.equal((await poll(created.body.roomId, created.body.peerId, "invalid")).status, 400);
assert.equal((await poll(created.body.roomId, created.body.peerId, "A".repeat(43))).status, 410);
assert.equal((await post({ action: "join", roomId: "invalid" })).status, 400);
const guest = await post({ action: "join", roomId: created.body.roomId });
assert.equal(guest.status, 201, JSON.stringify(guest.body));
assert.equal(guest.body.hostPeerId, created.body.peerId);
assert.ok((await poll(created.body.roomId, created.body.peerId, created.body.peerToken)).body.peers.includes(guest.body.peerId));
assert.equal((await post({ action: "signal", roomId: created.body.roomId, peerId: created.body.peerId, peerToken: "A".repeat(43), to: guest.body.peerId, sealed: "a.b" })).status, 403);
assert.equal((await post({ action: "signal", roomId: created.body.roomId, peerId: created.body.peerId, peerToken: created.body.peerToken, to: guest.body.peerId, sealed: "encrypted.connection.message" })).status, 403);
const sealed = "a".repeat(16) + "." + "b".repeat(64);
assert.equal((await post({ action: "signal", roomId: created.body.roomId, peerId: created.body.peerId, peerToken: created.body.peerToken, to: guest.body.peerId, sealed })).status, 200);
const received = await poll(created.body.roomId, guest.body.peerId, guest.body.peerToken);
assert.equal(received.status, 200);
assert.equal(received.body.signals.length, 1);
assert.equal(received.body.signals[0].sealed, sealed);
const additionalGuests = [];
for (let index = 0; index < 13; index++) {
  const added = await post({ action: "join", roomId: created.body.roomId });
  assert.equal(added.status, 201, `Guest ${index + 3} should be admitted`);
  additionalGuests.push(added.body);
}
assert.equal((await poll(created.body.roomId, created.body.peerId, created.body.peerToken)).body.peers.length, 14);
assert.equal((await post({ action: "join", roomId: created.body.roomId })).status, 410);
for (const added of additionalGuests) {
  assert.equal((await post({ action: "leave", roomId: created.body.roomId, peerId: added.peerId, peerToken: added.peerToken })).status, 200);
}
assert.equal((await post({ action: "transfer", roomId: created.body.roomId, peerId: guest.body.peerId, peerToken: guest.body.peerToken, to: created.body.peerId })).status, 403);
assert.equal((await post({ action: "transfer", roomId: created.body.roomId, peerId: created.body.peerId, peerToken: created.body.peerToken, to: guest.body.peerId })).status, 200);
assert.equal((await poll(created.body.roomId, guest.body.peerId, guest.body.peerToken)).body.hostPeerId, guest.body.peerId);
assert.equal((await post({ action: "end", roomId: created.body.roomId, peerId: created.body.peerId, peerToken: created.body.peerToken })).status, 403);
const lateGuest = await post({ action: "join", roomId: created.body.roomId });
assert.equal(lateGuest.status, 201, "The invite remains active after ownership transfer");
assert.equal((await post({ action: "leave", roomId: created.body.roomId, peerId: created.body.peerId, peerToken: created.body.peerToken })).status, 200);
assert.equal((await post({ action: "end", roomId: created.body.roomId, peerId: guest.body.peerId, peerToken: guest.body.peerToken })).status, 200);
assert.equal((await poll(created.body.roomId, created.body.peerId, created.body.peerToken)).status, 410);
console.log("Private access, peer authorization, 15-browser limit, ownership transfer, persistent invite, and owner-only end passed.");
