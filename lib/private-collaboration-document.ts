import * as Y from "yjs";
import { newPrivateMeeting, type PrivateMeeting, type PrivatePoll, type PrivateTopic } from "@/lib/private-meeting-markdown";

type TextField = "title" | "hostName" | "presenter" | "description" | "minutes" | "polls";
function text(map: Y.Map<unknown>, field: TextField, value: string) {
  let entry = map.get(field);
  if (!(entry instanceof Y.Text)) { entry = new Y.Text(); map.set(field, entry); }
  const current = (entry as Y.Text).toString();
  if (current === value) return;
  let start = 0;
  while (start < current.length && start < value.length && current[start] === value[start]) start++;
  let end = 0;
  while (end < current.length - start && end < value.length - start && current[current.length - end - 1] === value[value.length - end - 1]) end++;
  (entry as Y.Text).delete(start, current.length - start - end);
  (entry as Y.Text).insert(start, value.slice(start, value.length - end));
}
function list(map: Y.Map<unknown>, field: "decisions" | "actions", values: string[]) {
  let entry = map.get(field);
  if (!(entry instanceof Y.Array)) { entry = new Y.Array<string>(); map.set(field, entry); }
  const array = entry as Y.Array<string>;
  if (array.toArray().join("\u0000") === values.join("\u0000")) return;
  if (array.length) array.delete(0, array.length);
  if (values.length) array.push(values);
}
function topicMap(doc: Y.Doc, id: string) {
  const topics = doc.getMap<Y.Map<unknown>>("topics");
  let map = topics.get(id);
  if (!map) { map = new Y.Map<unknown>(); topics.set(id, map); }
  return map;
}
function writeTopic(doc: Y.Doc, topic: PrivateTopic, previous?: PrivateTopic) {
  const map = topicMap(doc, topic.id);
  if (!previous || previous.ownerPeerId !== topic.ownerPeerId) map.set("ownerPeerId", topic.ownerPeerId || "");
  if (!previous || previous.title !== topic.title) text(map, "title", topic.title);
  if (!previous || previous.presenter !== topic.presenter) text(map, "presenter", topic.presenter);
  if (!previous || previous.description !== topic.description) text(map, "description", topic.description);
  if (!previous || previous.minutes !== topic.minutes) text(map, "minutes", topic.minutes);
  if (!previous || previous.plannedMinutes !== topic.plannedMinutes) map.set("plannedMinutes", topic.plannedMinutes);
  if (!previous || previous.decisions.join("\u0000") !== topic.decisions.join("\u0000")) list(map, "decisions", topic.decisions);
  if (!previous || previous.actions.join("\u0000") !== topic.actions.join("\u0000")) list(map, "actions", topic.actions);
  if (!previous || JSON.stringify(previous.polls) !== JSON.stringify(topic.polls)) text(map, "polls", JSON.stringify(topic.polls));
}

export function writePrivateMeeting(doc: Y.Doc, next: PrivateMeeting, previous?: PrivateMeeting) {
  doc.transact(() => {
    const meeting = doc.getMap<unknown>("meeting");
    if (!previous || previous.title !== next.title) text(meeting, "title", next.title);
    if (!previous || previous.hostName !== next.hostName) text(meeting, "hostName", next.hostName);
    if (!previous || previous.description !== next.description) text(meeting, "description", next.description);
    if (!previous || previous.scheduledAt !== next.scheduledAt) meeting.set("scheduledAt", next.scheduledAt);
    if (!previous || previous.status !== next.status) meeting.set("status", next.status);
    if (!previous || previous.revision !== next.revision) meeting.set("revision", next.revision);
    const topics = doc.getMap<Y.Map<unknown>>("topics");
    const order = doc.getArray<string>("order");
    const nextIds = next.topics.map((topic) => topic.id);
    if (order.toArray().join("\u0000") !== nextIds.join("\u0000")) { if (order.length) order.delete(0, order.length); if (nextIds.length) order.push(nextIds); }
    const oldById = new Map(previous?.topics.map((topic) => [topic.id, topic]));
    for (const topic of next.topics) writeTopic(doc, topic, oldById.get(topic.id));
    if (previous) for (const topic of previous.topics) if (!nextIds.includes(topic.id)) topics.delete(topic.id);
    meeting.set("initialized", true);
  }, "local");
}

export function replacePrivateMeeting(doc: Y.Doc, next: PrivateMeeting) {
  doc.transact(() => {
    const meeting = doc.getMap<unknown>("meeting");
    const topics = doc.getMap<Y.Map<unknown>>("topics");
    const order = doc.getArray<string>("order");
    meeting.clear(); topics.clear(); if (order.length) order.delete(0, order.length);
  }, "local");
  writePrivateMeeting(doc, next);
}

function string(value: unknown, max: number, fallback = "") { return typeof value === "string" ? value.slice(0, max) : fallback; }
function readText(map: Y.Map<unknown>, key: string, max: number) { const value = map.get(key); return value instanceof Y.Text ? value.toString().slice(0, max) : ""; }
function readList(map: Y.Map<unknown>, key: string) { const value = map.get(key); return value instanceof Y.Array ? value.toArray().filter((item): item is string => typeof item === "string").slice(0, 100).map((item) => item.slice(0, 1000)) : []; }
function readPolls(map: Y.Map<unknown>): PrivatePoll[] {
  try {
    const value = JSON.parse(readText(map, "polls", 80_000));
    return Array.isArray(value) ? value.slice(0, 5).filter((poll): poll is PrivatePoll => poll && typeof poll.id === "string" && typeof poll.question === "string" && Array.isArray(poll.options) && Array.isArray(poll.responses)) : [];
  } catch { return []; }
}
export function readPrivateMeeting(doc: Y.Doc): PrivateMeeting | null {
  const meeting = doc.getMap<unknown>("meeting");
  if (meeting.get("initialized") !== true) return null;
  const topics = doc.getMap<Y.Map<unknown>>("topics");
  const order = doc.getArray<string>("order");
  const seen = new Set<string>();
  const result: PrivateTopic[] = [];
  for (const id of order.toArray()) {
    if (result.length >= 50) break;
    if (seen.has(id) || !/^[0-9a-f-]{36}$/.test(id)) continue;
    seen.add(id);
    const map = topics.get(id);
    if (!(map instanceof Y.Map)) continue;
    const number = Number(map.get("plannedMinutes"));
    result.push({ id, ownerPeerId: string(map.get("ownerPeerId"), 36), title: readText(map, "title", 120), presenter: readText(map, "presenter", 80), description: readText(map, "description", 4000), minutes: readText(map, "minutes", 8000), plannedMinutes: Number.isInteger(number) ? Math.max(0, Math.min(240, number)) : 0, decisions: readList(map, "decisions"), actions: readList(map, "actions"), polls: readPolls(map) });
  }
  const status = meeting.get("status");
  const revision = Number(meeting.get("revision"));
  return { ...newPrivateMeeting(), title: readText(meeting, "title", 120), hostName: readText(meeting, "hostName", 80), description: readText(meeting, "description", 4000), scheduledAt: string(meeting.get("scheduledAt"), 40), status: status === "live" || status === "completed" ? status : "planned", revision: Number.isSafeInteger(revision) && revision >= 0 ? revision : 0, topics: result };
}
