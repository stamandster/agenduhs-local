"use client";

import { useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import Image from "next/image";
import QRCode from "qrcode";
import { AlertCircle, ArrowDown, ArrowRight, ArrowUp, CheckCircle2, Clock3, Copy, Download, FileUp, Plus, Trash2, UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { DateTimePicker } from "@/components/ui/date-time-picker";
import { TurnstileWidget } from "@/components/ui/turnstile-widget";
import { Wordmark } from "@/components/ui/wordmark";
import { MeetingHeadingEdit } from "@/components/ui/meeting-heading-edit";
import { newPrivateMeeting, parsePrivateMeetingMarkdown, privateMeetingMarkdown, type PrivateMeeting, type PrivatePoll, type PrivateTopic } from "@/lib/private-meeting-markdown";
import { PrivatePeerSession } from "@/lib/private-peer-session";
import { privateMeetingDocx, privateMeetingPdf } from "@/lib/private-meeting-export";
import { examplePrivateMeeting } from "@/lib/private-example";

const portableMode = process.env.NEXT_PUBLIC_AGENDUHS_PORTABLE === "1";
const desktopMode = process.env.NEXT_PUBLIC_AGENDUHS_DESKTOP === "1";

async function saveDesktopFile(blob: Blob, filename: string) {
  const [{ save }, { writeFile }] = await Promise.all([
    import("@tauri-apps/plugin-dialog"),
    import("@tauri-apps/plugin-fs"),
  ]);
  const extension = filename.split(".").at(-1)!;
  const path = await save({
    title: "Save meeting record",
    defaultPath: filename,
    filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
  });
  if (!path) return false;
  await writeFile(path, new Uint8Array(await blob.arrayBuffer()));
  return true;
}

function fileStem(title: string) {
  return title.normalize("NFKD").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 55) || "private-meeting";
}

function saveMarkdownFile(markdown: string, filename: string) {
  const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function saveRecordFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

type PrivateTab = "agenda" | "people" | "manage";
const privateTabs: { id: PrivateTab; label: string }[] = [
  { id: "agenda", label: "Agenda" },
  { id: "people", label: "People" },
  { id: "manage", label: "Manage meeting" },
];
function initials(value: string) { const words = value.trim().split(/\s+/).filter(Boolean); return (words.length > 1 ? `${words[0][0]}${words.at(-1)![0]}` : words[0]?.slice(0, 2) || "?").toLocaleUpperCase(); }
function avatarColor(value: string) { let hash = 0; for (const character of value) hash = (hash * 31 + character.charCodeAt(0)) >>> 0; return `hsl(${(hash * 137 + 165) % 360} 47% 33%)`; }

type PendingConfirmation =
  | { kind: "new" }
  | { kind: "open"; file: File }
  | { kind: "remove"; topicId: string; topicTitle: string }
  | { kind: "transfer"; personName: string }
  | { kind: "end" }
  | { kind: "pair"; invite: string };

function confirmationCopy(pending: PendingConfirmation, shared: boolean) {
  switch (pending.kind) {
    case "new": return { title: "Start a new meeting?", description: shared ? "This replaces the meeting for everyone connected. Download a copy first if you want to keep the current work." : "This replaces the current meeting in this tab. Download a copy first if you want to keep it.", action: "Start new meeting" };
    case "open": return { title: "Open this Markdown file?", description: shared ? "This replaces the meeting for everyone connected. Download a copy first if you want to keep the current work." : "This replaces the current meeting in this tab. Download a copy first if you want to keep it.", action: "Open file" };
    case "remove": return { title: `Remove “${pending.topicTitle}”?`, description: "This removes the topic and its notes from the current meeting.", action: "Remove topic" };
    case "transfer": return { title: `Transfer ownership to ${pending.personName}?`, description: "They will control meeting details, the record, and when collaboration ends. You will become a participant.", action: "Transfer ownership" };
    case "end": return { title: "End collaboration for everyone?", description: "Connected people will lose the live session. Download a Markdown copy first if you want to keep this meeting.", action: "End collaboration" };
    case "pair": return { title: "Join this meeting?", description: "Joining replaces the current working copy when the other device connects. Save Markdown first if you want to keep your work.", action: "Join meeting" };
  }
}

export function PrivateMeetingWorkspace() {
  const [meeting, setMeeting] = useState<PrivateMeeting>(() => newPrivateMeeting());
  const [activeTab, setActiveTab] = useState<PrivateTab>("agenda");
  const [dirty, setDirty] = useState(false);
  const [name, setName] = useState("");
  const [identityReady, setIdentityReady] = useState(false);
  const [shareNeedsVerification, setShareNeedsVerification] = useState(false);
  const [routeReady, setRouteReady] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [exporting, setExporting] = useState<"pdf" | "docx" | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<PendingConfirmation | null>(null);
  const [decisionDrafts, setDecisionDrafts] = useState<Record<string, string>>({});
  const [actionDrafts, setActionDrafts] = useState<Record<string, string>>({});
  const [pollChoices, setPollChoices] = useState<Record<string, number>>({});
  const [localVoterId, setLocalVoterId] = useState("");
  const [incomingInvite, setIncomingInvite] = useState(false);
  const [exampleMode, setExampleMode] = useState(false);
  const [collaborationOpen, setCollaborationOpen] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [qrUrl, setQrUrl] = useState("");
  const [peerStatus, setPeerStatus] = useState({ connected: 0, peerChoices: [] as { id: string; name: string }[], ownerId: "", peers: 0, ready: true, owner: false, error: "" });
  const [joining, setJoining] = useState(false);
  const [sessionHost, setSessionHost] = useState(false);
  const [localPeerId, setLocalPeerId] = useState("");
  const [hasSession, setHasSession] = useState(false);
  const [relayAvailable, setRelayAvailable] = useState(false);
  const [selectedOwner, setSelectedOwner] = useState("");
  const [pairingInput, setPairingInput] = useState("");
  const [pairingOutput, setPairingOutput] = useState("");
  const [pairingSubmitted, setPairingSubmitted] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const sessionRef = useRef<PrivatePeerSession | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    if (!message) return;
    const timeout = window.setTimeout(() => setMessage((current) => current === message ? "" : current), 7000);
    return () => window.clearTimeout(timeout);
  }, [message]);

  useEffect(() => {
    mountedRef.current = true;
    const params = new URLSearchParams(location.search);
    const room = desktopMode ? null : params.get("room");
    const demo = params.get("demo") === "1" && !room;
    let active = true;
    queueMicrotask(() => { if (active) { setIncomingInvite(!!room); setExampleMode(demo); setRouteReady(true); } });
    return () => { active = false; mountedRef.current = false; sessionRef.current?.close(); sessionRef.current = null; };
  }, []);

  useEffect(() => {
    if (portableMode || !hasSession || !sessionHost || !shareUrl || qrUrl) return;
    let active = true;
    void QRCode.toDataURL(shareUrl, { width: 220, margin: 2 }).then((url) => { if (active) setQrUrl(url); });
    return () => { active = false; };
  }, [hasSession, sessionHost, shareUrl, qrUrl]);

  async function verifyPrivateAccess(token: string) {
    const response = await fetch("/api/private-sessions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "verify", turnstileToken: token }), cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not verify private meeting access.");
  }

  async function enterPrivateMeeting() {
    const enteredName = name.trim().replace(/\s+/g, " ");
    if (!enteredName || enteredName.length > 80) { setError("Enter your name to continue."); return; }
    setName(enteredName); setError("");
    if (!incomingInvite) {
      if (exampleMode) {
        setMeeting(examplePrivateMeeting(enteredName)); setLocalVoterId(crypto.randomUUID()); setIdentityReady(true); setDirty(true); setShareNeedsVerification(!portableMode);
        history.replaceState(null, "", desktopMode ? "/" : "/meet");
        return;
      }
      if (!portableMode && !turnstileToken) { setError("Complete the verification before continuing."); return; }
      setJoining(true);
      try {
        if (!portableMode) await verifyPrivateAccess(turnstileToken);
        setMeeting(newPrivateMeeting(enteredName)); setLocalVoterId(crypto.randomUUID()); setIdentityReady(true); setDirty(true);
      } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not verify private meeting access."); }
      finally { setJoining(false); setTurnstileToken(""); setTurnstileResetKey((value) => value + 1); }
      return;
    }
    const room = new URLSearchParams(location.search).get("room") || "";
    const secret = new URLSearchParams(location.hash.slice(1)).get("key") || "";
    if (!secret) { setError("This invite is missing its private key. Ask the host for the complete link or scan the QR code."); return; }
    setJoining(true); setPeerStatus({ connected: 0, peerChoices: [], ownerId: "", peers: 0, ready: false, owner: false, error: "" });
    try {
      const session = await PrivatePeerSession.join(room, secret, enteredName, (next) => { setMeeting(next); setDirty(true); }, (status) => { setPeerStatus(status); setSessionHost(status.owner); if (status.connected > 0) setCollaborationOpen(true); });
      if (!mountedRef.current) { session.close(); return; }
      sessionRef.current = session; setLocalPeerId(session.access.peerId); setLocalVoterId(crypto.randomUUID()); setHasSession(true); setIdentityReady(true); setShareUrl(session.inviteUrl); setRelayAvailable(session.access.relayAvailable);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not join the private meeting."); }
    finally { setJoining(false); }
  }

  async function verifySharing() {
    if (!turnstileToken || joining) return;
    setJoining(true); setError("");
    try { await verifyPrivateAccess(turnstileToken); setShareNeedsVerification(false); setMessage("Verification complete. You can create a private invite."); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not verify private meeting access."); }
    finally { setJoining(false); setTurnstileToken(""); setTurnstileResetKey((value) => value + 1); }
  }

  async function startCollaboration() {
    if (!identityReady || sessionRef.current || joining) return;
    setJoining(true); setError(""); setMessage("");
    try {
      const session = await PrivatePeerSession.create(meeting, name, (next) => { setMeeting(next); setDirty(true); }, (status) => { setPeerStatus(status); setSessionHost(status.owner); if (status.connected > 0) setCollaborationOpen(true); });
      if (!mountedRef.current) { session.close(); return; }
      sessionRef.current = session; setLocalPeerId(session.access.peerId); setSessionHost(true); setShareUrl(session.inviteUrl); setRelayAvailable(session.access.relayAvailable);
      setHasSession(true);
      setQrUrl(await QRCode.toDataURL(session.inviteUrl, { width: 220, margin: 2 }));
      history.replaceState(null, "", session.inviteUrl);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not start private collaboration.";
      if (message === "Verify before sharing a private meeting.") setShareNeedsVerification(true);
      setError(message);
    }
    finally { setJoining(false); }
  }

  async function pairDevice(invite?: string) {
    if (joining || sessionRef.current) return;
    setJoining(true); setError(""); setMessage("");
    try {
      if (isTauri() && !(await invoke<boolean>("allow_local_pairing"))) {
        throw new Error("Allow local network access in your device settings to connect another device.");
      }
      const { session, code } = await PrivatePeerSession.pairLocally(
        invite === undefined ? meeting : null,
        name,
        (next) => { if (mountedRef.current) { setMeeting(next); setDirty(true); } },
        (status) => {
          if (!mountedRef.current) return;
          setPeerStatus(status);
          setSessionHost(status.owner);
          setCollaborationOpen(status.connected > 0);
        },
        invite,
      );
      if (!mountedRef.current) { session.close(); return; }
      sessionRef.current = session;
      setHasSession(true);
      setLocalPeerId(session.access.peerId);
      setSessionHost(session.isOwner);
      setPairingOutput(code);
      setPairingInput("");
      setPairingSubmitted(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not pair these devices."); }
    finally { setJoining(false); }
  }

  async function copyPairingCode() {
    try {
      await navigator.clipboard.writeText(pairingOutput);
      setMessage("Pairing code copied.");
    } catch { setError("Select the code and copy it using your device’s copy command."); }
  }

  async function connectReply() {
    if (!sessionRef.current || joining) return;
    setJoining(true); setError("");
    try {
      await sessionRef.current.acceptLocalReply(pairingInput);
      setPairingSubmitted(true);
      setPairingInput("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not connect this device."); }
    finally { setJoining(false); }
  }

  function leaveCollaboration() {
    sessionRef.current?.close(); sessionRef.current = null;
    setIncomingInvite(false); setCollaborationOpen(false); setShareNeedsVerification(!sessionHost); setSessionHost(false); setLocalPeerId(""); setHasSession(false); setShareUrl(""); setQrUrl(""); setSelectedOwner(""); setPeerStatus({ connected: 0, peerChoices: [], ownerId: "", peers: 0, ready: true, owner: false, error: "" });
    setPairingInput(""); setPairingOutput(""); setPairingSubmitted(false);
    if (!desktopMode) history.replaceState(null, "", "/meet");
    setMessage(desktopMode ? "Collaboration ended. Save a Markdown copy to keep this meeting." : "Collaboration ended in this tab. Download this copy to keep it."); setDirty(true);
  }

  async function transferOwnership() {
    if (!selectedOwner || !sessionRef.current) return;
    setError("");
    try { await sessionRef.current.transferOwnership(selectedOwner); setSessionHost(false); setSelectedOwner(""); setMessage("Ownership transferred. You can leave collaboration and keep a local copy."); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not transfer ownership."); }
  }

  async function endCollaboration() {
    if (!sessionRef.current) return;
    setError("");
    try { await sessionRef.current.endCollaboration(); leaveCollaboration(); setMessage("Collaboration ended for everyone. Download this local copy to keep it."); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not end collaboration."); }
  }

  function startNewMeeting() {
    const next = newPrivateMeeting(name);
    sessionRef.current?.replace(next);
    setMeeting(next); setActiveTab("agenda"); setDirty(true); setMessage(""); setError("");
  }

  function removeTopic(topicId: string) {
    if (hasSession && !sessionHost) sessionRef.current?.removeGuestTopic(topicId);
    else change({ ...meeting, topics: meeting.topics.filter((entry) => entry.id !== topicId) });
  }

  function confirmAction() {
    const pending = confirmation;
    setConfirmation(null);
    if (!pending) return;
    if (pending.kind === "new") startNewMeeting();
    if (pending.kind === "open") void openFile(pending.file);
    if (pending.kind === "remove") removeTopic(pending.topicId);
    if (pending.kind === "transfer") void transferOwnership();
    if (pending.kind === "end") void endCollaboration();
    if (pending.kind === "pair") void pairDevice(pending.invite);
  }

  function change(next: PrivateMeeting) { if (hasSession && !sessionHost) return; sessionRef.current?.update(meeting, next); setMeeting(next); setDirty(true); setMessage(""); setError(""); }
  function changeStatus(next: PrivateMeeting["status"]) {
    if (!canManage || next === meeting.status) return;
    if ((meeting.status === "planned" && next !== "live") || (meeting.status === "live" && next !== "completed") || (meeting.status === "completed" && next !== "live")) return;
    change({ ...meeting, status: next, topics: next === "completed" ? meeting.topics.map((topic) => ({ ...topic, polls: topic.polls.map((poll) => poll.status === "open" ? { ...poll, status: "closed" as const } : poll) })) : meeting.topics });
    setMessage(next === "live" ? meeting.status === "completed" ? "Meeting reopened." : "Meeting started." : "Meeting completed.");
  }
  function scheduleForLater(now: Date) {
    if (meeting.scheduledAt) return;
    const date = new Date(Math.ceil((now.getTime() + 60_000) / 300_000) * 300_000);
    const pad = (value: number) => String(value).padStart(2, "0");
    change({ ...meeting, scheduledAt: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}` });
  }
  function updateTopic(id: string, updates: Partial<PrivateTopic>) {
    if (hasSession && !sessionHost) {
      const topic = meeting.topics.find((entry) => entry.id === id);
      if (!topic || meeting.status !== "planned" || topic.ownerPeerId !== sessionRef.current?.access.peerId) return;
      const allowed = Object.fromEntries(Object.entries(updates).filter(([key]) => ["title", "presenter", "plannedMinutes", "description"].includes(key))) as Partial<Pick<PrivateTopic, "title" | "presenter" | "plannedMinutes" | "description">>;
      if (!Object.keys(allowed).length) return;
      sessionRef.current?.updateGuestTopic(id, allowed);
      setMeeting((current) => ({ ...current, topics: current.topics.map((entry) => entry.id === id ? { ...entry, ...allowed } : entry) }));
      setDirty(true);
      return;
    }
    change({ ...meeting, topics: meeting.topics.map((topic) => topic.id === id ? { ...topic, ...updates } : topic) });
  }

  async function openFile(file: File | undefined) {
    if (!file) return;
    setError(""); setMessage("");
    try {
      if (file.size > 2_000_000) throw new Error("This file is too large for a private meeting.");
      const loaded = parsePrivateMeetingMarkdown(await file.text());
      sessionRef.current?.replace(loaded);
      setMeeting(loaded);
      setActiveTab("agenda");
      setDirty(!!sessionRef.current);
      setDecisionDrafts({}); setActionDrafts({}); setPollChoices({});
      setMessage(`Opened revision ${loaded.revision}. Changes stay in this browser session until you download a new copy.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not open this meeting file."); }
    finally { if (fileInput.current) fileInput.current.value = ""; }
  }

  async function download() {
    const next = { ...meeting, revision: meeting.revision + 1 };
    const markdown = privateMeetingMarkdown(next);
    const filename = `${fileStem(next.title)}-r${String(next.revision).padStart(3, "0")}.md`;
    if (desktopMode) {
      try {
        if (!(await saveDesktopFile(new Blob([markdown]), filename))) return;
        setMeeting(next);
        setDirty(false);
        setMessage("Markdown saved. Open it from Manage meeting to continue working later.");
      } catch (cause) { setError(String(cause)); }
      return;
    }
    saveMarkdownFile(markdown, filename);
    sessionRef.current?.update(meeting, next);
    setMeeting(next);
    setDirty(false);
    setMessage("Download started. Check that the Markdown file is in your Downloads folder before closing this tab. Keep an older revision as a backup.");
  }

  async function downloadRecord(format: "pdf" | "docx") {
    if (exporting) return;
    const label = format === "pdf" ? "PDF" : "DOCX";
    setExporting(format);
    setError("");
    try {
      const blob = format === "pdf" ? await privateMeetingPdf(meeting) : await privateMeetingDocx(meeting);
      const filename = `${fileStem(meeting.title)}-record.${format}`;
      if (desktopMode) {
        if (await saveDesktopFile(blob, filename)) setMessage(`${label} saved. Save a Markdown copy to reopen and edit this meeting later.`);
      } else {
        saveRecordFile(blob, filename);
        setMessage(`${label} download started. Download the Markdown file too if you want to reopen and edit this meeting later.`);
      }
    } catch (cause) {
      setError(cause instanceof Error ? `Could not create ${label}: ${cause.message}` : `Could not create ${label}.`);
    } finally { setExporting(null); }
  }

  async function downloadExample() {
    const example = examplePrivateMeeting();
    const markdown = privateMeetingMarkdown(example);
    const filename = "agenduhs-private-meeting-example.md";
    if (desktopMode) {
      try {
        if (await saveDesktopFile(new Blob([markdown]), filename)) setMessage("Example Markdown saved. Open it here to try editing a meeting.");
      } catch (cause) { setError(String(cause)); }
      return;
    }
    saveMarkdownFile(markdown, filename);
    setMessage("Example Markdown downloaded. Open it here to try editing a meeting, or use it in a Markdown app.");
  }

  function addTopic() {
    if (meeting.topics.length >= 50) { setError("A private meeting can hold up to 50 agenda topics."); return; }
    const topic = { id: crypto.randomUUID(), title: "New topic", presenter: "", plannedMinutes: 0, description: "", minutes: "", decisions: [], actions: [], polls: [] };
    if (hasSession && !sessionHost) { if (meeting.status === "planned") sessionRef.current?.addGuestTopic(topic); return; }
    change({ ...meeting, topics: [...meeting.topics, topic] });
  }

  function moveTopic(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= meeting.topics.length) return;
    const topics = [...meeting.topics];
    [topics[index], topics[target]] = [topics[target], topics[index]];
    change({ ...meeting, topics });
  }

  function addItem(topic: PrivateTopic, kind: "decisions" | "actions") {
    const value = (kind === "decisions" ? decisionDrafts[topic.id] : actionDrafts[topic.id])?.trim();
    if (!value) return;
    updateTopic(topic.id, { [kind]: [...topic[kind], value.slice(0, 1000)] });
    if (kind === "decisions") setDecisionDrafts((current) => ({ ...current, [topic.id]: "" }));
    else setActionDrafts((current) => ({ ...current, [topic.id]: "" }));
  }

  function addPoll(topic: PrivateTopic) {
    if (!canManage || meeting.status === "completed" || topic.polls.length >= 5) return;
    const poll: PrivatePoll = { id: crypto.randomUUID(), question: "New poll question", options: ["Option 1", "Option 2"], status: "draft", responses: [] };
    updateTopic(topic.id, { polls: [...topic.polls, poll] });
  }

  function updatePoll(topic: PrivateTopic, poll: PrivatePoll, next: PrivatePoll) {
    if (!canManage || poll.status !== "draft" || meeting.status === "completed") return;
    updateTopic(topic.id, { polls: topic.polls.map((entry) => entry.id === poll.id ? next : entry) });
  }

  function setPollStatus(topic: PrivateTopic, poll: PrivatePoll, status: "open" | "closed") {
    if (!canManage || meeting.status !== "live" || (status === "open" ? poll.status !== "draft" : poll.status !== "open")) return;
    if (status === "open" && (!poll.question.trim() || poll.options.length < 2 || poll.options.some((option) => !option.trim()) || new Set(poll.options.map((option) => option.trim().toLocaleLowerCase())).size !== poll.options.length)) { setError("Enter a question and at least two different options before opening this poll."); return; }
    updateTopic(topic.id, { polls: topic.polls.map((entry) => entry.id === poll.id ? { ...entry, status } : entry) });
  }

  function votePoll(topic: PrivateTopic, poll: PrivatePoll) {
    const optionIndex = pollChoices[poll.id];
    if (meeting.status !== "live" || poll.status !== "open" || !Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= poll.options.length) return;
    if (hasSession && !sessionHost) { sessionRef.current?.voteGuestPoll(topic.id, poll.id, optionIndex); setMessage("Vote sent to the meeting owner."); return; }
    const responses = [...poll.responses.filter((response) => response.voterId !== localVoterId), { voterId: localVoterId, voterName: name, optionIndex }];
    updateTopic(topic.id, { polls: topic.polls.map((entry) => entry.id === poll.id ? { ...entry, responses } : entry) });
    setMessage("Your response was recorded.");
  }

  const canManage = !hasSession || sessionHost;
  const canEditTopic = (topic: PrivateTopic) => canManage || (meeting.status === "planned" && topic.ownerPeerId === localPeerId);
  const confirmCopy = confirmation ? confirmationCopy(confirmation, hasSession) : null;
  const noticeError = identityReady && !shareNeedsVerification && !!error;
  const notice = noticeError ? error : message;
  const onlinePeople = identityReady ? [
    { id: localPeerId || "local", name, role: canManage ? "Owner" : "Participant" },
    ...peerStatus.peerChoices.map((person) => ({ ...person, role: person.id === peerStatus.ownerId ? "Owner" : "Participant" })),
  ] : [];
  const scheduledLabel = meeting.scheduledAt ? new Date(meeting.scheduledAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Meet now";
  const plannedMinutes = meeting.topics.reduce((total, topic) => total + topic.plannedMinutes, 0);
  const decisionCount = meeting.topics.reduce((total, topic) => total + topic.decisions.length, 0);
  const actionCount = meeting.topics.reduce((total, topic) => total + topic.actions.length, 0);
  function selectTab(tab: PrivateTab) { setActiveTab(tab); }
  function openPeople() {
    selectTab("people");
    requestAnimationFrame(() => {
      const tab = document.getElementById("private-tab-people");
      tab?.focus({ preventScroll: true });
      tab?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    });
  }
  function handleTabKey(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const index = privateTabs.findIndex((tab) => tab.id === activeTab);
    const next = event.key === "Home" ? 0 : event.key === "End" ? privateTabs.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + privateTabs.length) % privateTabs.length;
    selectTab(privateTabs[next].id);
    document.getElementById(`private-tab-${privateTabs[next].id}`)?.focus();
  }

  return <>
    <Dialog open={routeReady && !identityReady} onOpenChange={() => {}} dismissible={false} title={incomingInvite ? "Join private meeting" : exampleMode ? "Try an example meeting" : "Create private meeting"} description={incomingInvite ? "Enter the name others will see while you are connected." : exampleMode ? portableMode ? "Enter your name to open an editable sample." : "Enter your name to open an editable sample. Verification is needed only if you invite others." : portableMode ? "Enter your name to start a private meeting on this device." : "Enter your name and complete verification to start a private meeting."}>
      <form className="form-stack" onSubmit={(event) => { event.preventDefault(); void enterPrivateMeeting(); }}>
        <label className="field-label">Your name<input autoFocus className="field" autoComplete="name" maxLength={80} required value={name} onChange={(event) => setName(event.target.value)} /></label>
        {!portableMode && !incomingInvite && !exampleMode && <TurnstileWidget onToken={setTurnstileToken} resetKey={turnstileResetKey} />}
        {error && <p className="form-error" role="alert">{error}</p>}
        <Button type="submit" disabled={joining || !name.trim() || (!portableMode && !incomingInvite && !exampleMode && !turnstileToken)}>{joining ? incomingInvite ? "Joining…" : portableMode ? "Opening…" : "Verifying…" : incomingInvite ? "Join meeting" : exampleMode ? "Open example" : "Create meeting"} <ArrowRight size={16} aria-hidden="true" /></Button>
      </form>
    </Dialog>
    <Dialog open={!!confirmation} onOpenChange={(open) => { if (!open) setConfirmation(null); }} title={confirmCopy?.title || "Confirm action"} description={confirmCopy?.description}>
      <div className="dialog-actions"><Button type="button" variant="secondary" onClick={() => setConfirmation(null)}>Cancel</Button><Button type="button" variant={confirmation?.kind === "remove" || confirmation?.kind === "end" ? "danger" : "primary"} onClick={confirmAction}>{confirmCopy?.action || "Continue"}</Button></div>
    </Dialog>
    <main className="private-workspace">
    <header className="site-shell site-header private-header"><Wordmark /><span className="header-note">{collaborationOpen ? "Open for collaboration" : "Private meeting"}</span></header>
    <div className="private-workspace-inner">
      <section className="private-meeting-heading" aria-label="Private meeting">
        <div className="private-meeting-heading-main">
          <p className="eyebrow">PRIVATE WORKSPACE</p>
          <MeetingHeadingEdit label="title" value={meeting.title} placeholder="Untitled meeting" editable={canManage} maxLength={120} onSave={(title) => { change({ ...meeting, title }); return true; }} />
          <MeetingHeadingEdit label="description" value={meeting.description} placeholder={desktopMode ? "Save a Markdown copy to keep the meeting." : "Work in this browser tab. Download a Markdown copy to keep the meeting."} editable={canManage} maxLength={4000} onSave={(description) => { change({ ...meeting, description }); return true; }} />
          {identityReady && <div className="meeting-meta">
            <span><Clock3 size={16} aria-hidden="true" />{scheduledLabel}</span>
            <span>Created by {meeting.hostName || "an earlier private meeting"}</span>
            {!desktopMode && <button type="button" className="presence-trigger" onClick={openPeople} aria-label={`View people online: ${onlinePeople.length}`}>
              <span className="presence-label" aria-hidden="true">Online</span>
              <span className="presence-stack">{onlinePeople.slice(0, 5).map((person) => <span className="presence-avatar" key={person.id} style={{ backgroundColor: avatarColor(person.id) }} title={`${person.name} · ${person.role}`} aria-hidden="true">{initials(person.name)}</span>)}{onlinePeople.length > 5 && <span className="presence-overflow" aria-hidden="true">+{onlinePeople.length - 5}</span>}</span>
            </button>}
          </div>}
        </div>
        {identityReady && <div className="private-heading-actions"><span className={`status-pill status-${meeting.status === "planned" ? "pre-meeting" : meeting.status === "live" ? "in-progress" : "completed"}`}>{meeting.status === "planned" ? "Planned" : meeting.status === "live" ? "In progress" : "Completed"}</span>{!desktopMode && <Button type="button" variant="secondary" onClick={openPeople}><UserPlus size={16} aria-hidden="true" /> {canManage && !portableMode ? "Invite people" : "View people"}</Button>}</div>}
      </section>
      {identityReady && <div className="private-warning" role="note"><strong>{desktopMode ? "Save before you leave." : "Download before you leave."}</strong> {desktopMode ? "Closing the app clears its working copy. Save a Markdown file to reopen this meeting later." : "Closing this tab clears its working copy. Check that each Markdown download completes, and keep an older revision for recovery."} {collaborationOpen && "Others may keep their copies."}</div>}
      {identityReady && !confirmation && notice && <div className={`private-feedback${noticeError ? " private-feedback-error" : ""}`} role={noticeError ? "alert" : "status"} aria-live={noticeError ? "assertive" : "polite"}>{noticeError ? <AlertCircle size={19} aria-hidden="true" /> : <CheckCircle2 size={19} aria-hidden="true" />}<span>{notice}</span><button type="button" className="icon-button" aria-label="Dismiss notification" onClick={() => { setMessage(""); setError(""); }}><X size={16} /></button></div>}
      {identityReady && <div className="private-workspace-grid"><div className="private-workspace-main">
      <div className="private-tabbar"><div className="workspace-tabs" role="tablist" aria-label="Private meeting sections" onKeyDown={handleTabKey}>{privateTabs.map((tab) => <button type="button" role="tab" id={`private-tab-${tab.id}`} aria-controls={`private-panel-${tab.id}`} aria-selected={activeTab === tab.id} tabIndex={activeTab === tab.id ? 0 : -1} key={tab.id} onClick={() => selectTab(tab.id)}>{tab.label}</button>)}</div></div>
      {desktopMode && <div className="private-tab-panel" role="tabpanel" id="private-panel-people" aria-labelledby="private-tab-people" hidden={activeTab !== "people"}>
        <section className="private-panel" aria-labelledby="local-pairing-heading">
          <div className="private-share-heading-row">
            <h2 id="local-pairing-heading">Connect another device</h2>
            {hasSession && <Button type="button" variant="secondary" onClick={sessionHost && peerStatus.connected ? () => setConfirmation({ kind: "end" }) : leaveCollaboration}>
              {peerStatus.connected ? sessionHost ? "End collaboration" : "Leave collaboration" : "Cancel pairing"}
            </Button>}
          </div>
          {!hasSession ? <div className="form-stack">
            <p>Connect one other device running Agenduhs Local on the same network. Exchange codes directly with the person you trust. Codes contain connection details and expire after ten minutes.</p>
            <div><Button type="button" disabled={joining} onClick={() => void pairDevice()}>Create invite</Button></div>
            <label className="field-label">Invite code<textarea className="field" rows={3} maxLength={48_000} value={pairingInput} onChange={(event) => setPairingInput(event.target.value)} /></label>
            <div><Button type="button" variant="secondary" disabled={joining || !pairingInput.trim()} onClick={() => setConfirmation({ kind: "pair", invite: pairingInput })}>Join with invite</Button></div>
          </div> : peerStatus.connected ? <p role="status">Connected{peerStatus.peerChoices.length ? ` with ${peerStatus.peerChoices[0].name}` : ""}.{!peerStatus.ready && " Loading the meeting…"}</p> : <div className="form-stack">
            <p role="status">{sessionHost && !pairingSubmitted ? "Send your invite code to the other device. Paste the reply here when they send it back." : sessionHost ? "Waiting for the other device to connect." : "Send this reply code back to the host to connect."}</p>
            {(!sessionHost || !pairingSubmitted) && <>
              <label className="field-label">{sessionHost ? "Your invite code" : "Your reply code"}<textarea className="field" rows={3} readOnly value={pairingOutput} onFocus={(event) => event.currentTarget.select()} /></label>
              <div><Button type="button" variant="secondary" onClick={() => void copyPairingCode()}>Copy code</Button></div>
            </>}
            {sessionHost && !pairingSubmitted && <>
              <label className="field-label">Reply code<textarea className="field" rows={3} maxLength={48_000} value={pairingInput} onChange={(event) => setPairingInput(event.target.value)} /></label>
              <div><Button type="button" disabled={joining || !pairingInput.trim()} onClick={() => void connectReply()}>Connect device</Button></div>
            </>}
          </div>}
          {joining && <p role="status">Preparing a direct connection…</p>}
          {peerStatus.error && <p className="form-error" role="alert">{peerStatus.error}</p>}
        </section>
      </div>}
      {identityReady && (!hasSession || peerStatus.ready) && <>
      <div className="private-tab-panel" role="tabpanel" id="private-panel-agenda" aria-labelledby="private-tab-agenda" hidden={activeTab !== "agenda"}>
      <section className="private-agenda" aria-labelledby="private-agenda-heading"><div className="private-section-heading"><div><h2 id="private-agenda-heading">Agenda and record</h2><p>{canManage ? "Keep topic notes, decisions, and actions together." : "Add or edit your own topics before the meeting starts. The owner manages minutes and decisions."}</p></div>{(canManage || meeting.status === "planned") && <Button type="button" onClick={addTopic} disabled={meeting.topics.length >= 50}><Plus size={16} aria-hidden="true" /> Add topic</Button>}</div>
        {meeting.topics.length === 0 && <div className="private-panel private-empty">No topics yet. Add one to start your agenda.</div>}
        {meeting.topics.map((topic, index) => <article className="private-panel private-topic" key={topic.id}>
          <div className="private-topic-heading"><span className="private-topic-number">{String(index + 1).padStart(2, "0")}</span><h3>{topic.title || "Untitled topic"}</h3><div className="private-topic-controls">
            {canManage && <><Button type="button" variant="secondary" size="small" aria-label={`Move ${topic.title} up`} disabled={index === 0} onClick={() => moveTopic(index, -1)}><ArrowUp size={15} /></Button><Button type="button" variant="secondary" size="small" aria-label={`Move ${topic.title} down`} disabled={index === meeting.topics.length - 1} onClick={() => moveTopic(index, 1)}><ArrowDown size={15} /></Button></>}
            {canEditTopic(topic) && <Button type="button" variant="secondary" size="small" aria-label={`Remove ${topic.title}`} onClick={() => setConfirmation({ kind: "remove", topicId: topic.id, topicTitle: topic.title })}><Trash2 size={15} /></Button>}
          </div></div>
          <div className="private-details-grid"><label className="field-label">Topic title<input className="field" maxLength={120} value={topic.title} disabled={!canEditTopic(topic)} onChange={(event) => updateTopic(topic.id, { title: event.target.value })} /></label><label className="field-label">Presenter<input className="field" maxLength={80} value={topic.presenter} disabled={!canEditTopic(topic)} onChange={(event) => updateTopic(topic.id, { presenter: event.target.value })} /></label><label className="field-label">Planned minutes<input className="field" type="number" min={0} max={240} value={topic.plannedMinutes} disabled={!canEditTopic(topic)} onChange={(event) => updateTopic(topic.id, { plannedMinutes: Math.max(0, Math.min(240, Number(event.target.value) || 0)) })} /></label></div>
          <label className="field-label">Description<textarea className="field field-textarea" maxLength={4000} value={topic.description} disabled={!canEditTopic(topic)} onChange={(event) => updateTopic(topic.id, { description: event.target.value })} /></label><label className="field-label">Minutes<textarea className="field field-textarea" maxLength={8000} value={topic.minutes} disabled={!canManage} onChange={(event) => updateTopic(topic.id, { minutes: event.target.value })} /></label>
          {(["decisions", "actions"] as const).map((kind) => <div className="private-list" key={kind}><h4>{kind === "decisions" ? "Decisions" : "Action items"}</h4>{topic[kind].length === 0 && <p>No {kind === "decisions" ? "decisions" : "actions"} recorded.</p>}{topic[kind].map((item, itemIndex) => <div className="private-list-row" key={`${kind}-${itemIndex}`}><span>{item}</span>{canManage && <Button type="button" variant="secondary" size="small" aria-label={`Remove ${kind === "decisions" ? "decision" : "action"}: ${item}`} onClick={() => updateTopic(topic.id, { [kind]: topic[kind].filter((_, position) => position !== itemIndex) })}><Trash2 size={14} /></Button>}</div>)}{canManage && <div className="private-add-row"><input className="field" aria-label={`New ${kind === "decisions" ? "decision" : "action item"} for ${topic.title}`} maxLength={1000} value={kind === "decisions" ? decisionDrafts[topic.id] || "" : actionDrafts[topic.id] || ""} onChange={(event) => kind === "decisions" ? setDecisionDrafts((current) => ({ ...current, [topic.id]: event.target.value })) : setActionDrafts((current) => ({ ...current, [topic.id]: event.target.value }))} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addItem(topic, kind); } }} /><Button type="button" variant="secondary" onClick={() => addItem(topic, kind)}>Add</Button></div>}</div>)}
          <div className="private-polls"><div className="private-polls-heading"><h4>Polls</h4>{canManage && meeting.status !== "completed" && <Button type="button" variant="secondary" size="small" disabled={topic.polls.length >= 5} onClick={() => addPoll(topic)}><Plus size={15} aria-hidden="true" /> Add poll</Button>}</div>
            {topic.polls.length === 0 && <p>No polls for this topic.</p>}
            {topic.polls.map((poll) => { const ownVote = poll.responses.find((response) => response.voterId === (canManage ? localVoterId : localPeerId)); const selected = pollChoices[poll.id] ?? ownVote?.optionIndex; return <div className="private-poll-card" key={poll.id}>
              <div className="private-poll-top"><strong>{poll.status === "draft" ? "Draft poll" : poll.status === "open" ? "Open poll" : "Closed poll"}</strong>{canManage && poll.status === "draft" && meeting.status !== "completed" && <Button type="button" variant="secondary" size="small" aria-label={`Remove poll: ${poll.question}`} onClick={() => updateTopic(topic.id, { polls: topic.polls.filter((entry) => entry.id !== poll.id) })}><Trash2 size={14} aria-hidden="true" /></Button>}</div>
              {canManage && poll.status === "draft" ? <><label className="field-label">Question<input className="field" maxLength={200} value={poll.question} disabled={meeting.status === "completed"} onChange={(event) => updatePoll(topic, poll, { ...poll, question: event.target.value })} /></label><div className="private-poll-options">{poll.options.map((option, optionIndex) => <div className="private-poll-option-edit" key={optionIndex}><label className="field-label">Option {optionIndex + 1}<input className="field" maxLength={120} value={option} disabled={meeting.status === "completed"} onChange={(event) => updatePoll(topic, poll, { ...poll, options: poll.options.map((entry, index) => index === optionIndex ? event.target.value : entry) })} /></label>{poll.options.length > 2 && meeting.status !== "completed" && <Button type="button" variant="secondary" size="small" aria-label={`Remove option ${optionIndex + 1}`} onClick={() => updatePoll(topic, poll, { ...poll, options: poll.options.filter((_, index) => index !== optionIndex) })}><Trash2 size={14} aria-hidden="true" /></Button>}</div>)}</div><div className="private-poll-actions">{poll.options.length < 6 && meeting.status !== "completed" && <Button type="button" variant="secondary" size="small" onClick={() => updatePoll(topic, poll, { ...poll, options: [...poll.options, `Option ${poll.options.length + 1}`] })}>Add option</Button>}{meeting.status === "planned" && <span className="private-poll-hint">Start the meeting to open this poll.</span>}{meeting.status === "live" && <Button type="button" size="small" onClick={() => setPollStatus(topic, poll, "open")}>Open poll</Button>}</div></> : <><p className="private-poll-question">{poll.question}</p>{poll.status === "open" && meeting.status === "live" && <fieldset className="private-poll-vote"><legend>Choose one response</legend>{poll.options.map((option, optionIndex) => <label key={optionIndex}><input type="radio" name={`private-poll-${poll.id}`} checked={selected === optionIndex} onChange={() => setPollChoices((current) => ({ ...current, [poll.id]: optionIndex }))} />{option}</label>)}<Button type="button" size="small" disabled={selected === undefined} onClick={() => votePoll(topic, poll)}>{ownVote ? "Change vote" : "Submit vote"}</Button></fieldset>}{(poll.status === "closed" || canManage) && <div className="private-poll-results"><p>{poll.responses.length} {poll.responses.length === 1 ? "response" : "responses"}. Poll results are not a decision.</p><ul>{poll.options.map((option, optionIndex) => <li key={optionIndex}><span>{option}</span><strong>{poll.responses.filter((response) => response.optionIndex === optionIndex).length}</strong></li>)}</ul></div>}{canManage && poll.status === "open" && meeting.status === "live" && <Button type="button" variant="secondary" size="small" onClick={() => setPollStatus(topic, poll, "closed")}>Close poll</Button>}</>}
            </div>; })}
          </div>
        </article>)}
      </section>
      </div>
      {!desktopMode && <div className="private-tab-panel" role="tabpanel" id="private-panel-people" aria-labelledby="private-tab-people" hidden={activeTab !== "people"}>
        <div className="tab-intro"><h2>People</h2><p>See who is connected and share the invite when you are ready.</p></div>
        <div className="private-people-layout">
          <section className="private-panel private-roster" aria-labelledby="private-roster-heading"><h2 id="private-roster-heading">People online</h2><p>{onlinePeople.length} {onlinePeople.length === 1 ? "person" : "people"} in this meeting</p><ul className="presence-list">{onlinePeople.map((person) => <li className="presence-person" key={person.id}><span className="presence-avatar" style={{ backgroundColor: avatarColor(person.id) }} aria-hidden="true">{initials(person.name)}</span><div><strong>{person.name}{person.id === (localPeerId || "local") ? " (you)" : ""}</strong><span>{person.role}</span></div></li>)}</ul>
          <div className="private-share-section" aria-labelledby="private-share-heading"><div className="private-share-heading-row"><h3 id="private-share-heading">Share this meeting</h3>{hasSession ? <Button type="button" variant="secondary" onClick={sessionHost ? () => setConfirmation({ kind: "end" }) : leaveCollaboration}>{sessionHost ? "End collaboration" : "Leave collaboration"}</Button> : !shareNeedsVerification && <Button type="button" disabled={joining} onClick={() => void startCollaboration()}>{joining ? "Starting collaboration…" : "Start collaboration"} <ArrowRight size={16} aria-hidden="true" /></Button>}</div><div className="private-share-content">
          {hasSession ? <>
            <p role="status">{peerStatus.connected ? `${peerStatus.connected} other ${peerStatus.connected === 1 ? "browser" : "browsers"} connected` : "Waiting for another browser to connect."}{!peerStatus.ready && " Loading the shared meeting…"}</p>
            {sessionHost && <><p>{portableMode ? "Copy this link into another browser tab on this computer." : "This invite stays active while collaboration is open and the owner remains connected. Up to 15 browsers can join. Anyone with the complete link can read the meeting and submit their own topics."}</p><div className="private-share-link"><input className="field" readOnly value={shareUrl} aria-label="Private collaboration invite link" /><Button type="button" variant="secondary" onClick={() => void navigator.clipboard.writeText(shareUrl).then(() => setMessage("Invite link copied.")).catch(() => setError("Could not copy the link. Select and copy it instead."))}><Copy size={16} aria-hidden="true" /> Copy link</Button></div>{!portableMode && <div className="private-qr-container">{qrUrl ? <Image className="private-qr" src={qrUrl} alt="QR code for the private collaboration invite" width={220} height={220} unoptimized /> : <span role="status">Generating QR code…</span>}</div>}{peerStatus.peerChoices.length > 0 && <div className="private-owner-transfer"><label className="field-label">New owner<select className="field" value={selectedOwner} onChange={(event) => setSelectedOwner(event.target.value)}><option value="">Choose a connected person</option>{peerStatus.peerChoices.map((peer) => <option key={peer.id} value={peer.id}>{peer.name}</option>)}</select></label><Button type="button" variant="secondary" disabled={!selectedOwner} onClick={() => setConfirmation({ kind: "transfer", personName: peerStatus.peerChoices.find((peer) => peer.id === selectedOwner)?.name || "this person" })}>Transfer ownership</Button></div>}</>}
            {!relayAvailable && <p>Direct connections may fail on some restricted networks. Participants may see each other’s network addresses.</p>}
          </> : shareNeedsVerification ? <><p>Complete verification to share this local copy with others.</p><div className="private-share-verification"><TurnstileWidget onToken={setTurnstileToken} resetKey={turnstileResetKey} />{error && <p className="form-error" role="alert">{error}</p>}<Button type="button" disabled={joining || !turnstileToken} onClick={() => void verifySharing()}>{joining ? "Verifying…" : "Verify to share"} <ArrowRight size={16} aria-hidden="true" /></Button></div></> : <p>{portableMode ? "Open the invite in another browser tab on this computer. Other devices cannot use this local-only link. The invite stays active until you end collaboration or close this app." : "Invite up to 14 others by link or QR code. The invite remains active until the owner ends collaboration or closes their tab. Participants can add and edit their own topics before the meeting starts."}</p>}
          {peerStatus.error && <p className="form-error" role="alert">{peerStatus.error}</p>}
          </div></div></section>
        </div>
      </div>}
      <div className="private-tab-panel" role="tabpanel" id="private-panel-manage" aria-labelledby="private-tab-manage" hidden={activeTab !== "manage"}>
      <div className="private-manage-head"><div className="tab-intro"><h2>Manage meeting</h2><p>Update the details and work with local meeting files.</p></div><div className="private-toolbar">{canManage && <><Button type="button" variant="secondary" onClick={() => dirty || hasSession ? setConfirmation({ kind: "new" }) : startNewMeeting()}>New meeting</Button><Button type="button" variant="secondary" onClick={() => fileInput.current?.click()}><FileUp size={16} aria-hidden="true" /> Open Markdown</Button><Button type="button" variant="secondary" onClick={downloadExample}><Download size={16} aria-hidden="true" /> Example Markdown</Button><input ref={fileInput} className="sr-only" type="file" accept=".md,text/markdown,text/plain" aria-label="Choose a private meeting Markdown file" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) { if (dirty || hasSession) setConfirmation({ kind: "open", file }); else void openFile(file); } }} /></>}</div></div>
      <section className="private-panel" aria-labelledby="private-details-heading">
        <h2 id="private-details-heading">Meeting details</h2>
        <p className="private-created-by">Created by {meeting.hostName || "an earlier private meeting"}</p>
        <div className="private-details-grid">
          <div className="field-label"><span>When</span>{canManage ? <>
            <div className="schedule-mode-switch" role="group" aria-label="Meeting time">
              <button type="button" aria-pressed={!meeting.scheduledAt} className={!meeting.scheduledAt ? "selected" : ""} disabled={meeting.status === "completed"} onClick={() => change({ ...meeting, scheduledAt: "" })}>Meet now</button>
              <button type="button" aria-pressed={!!meeting.scheduledAt} className={meeting.scheduledAt ? "selected" : ""} disabled={meeting.status === "completed"} onClick={() => scheduleForLater(new Date())}>Schedule for later</button>
            </div>
            {meeting.scheduledAt && <DateTimePicker value={meeting.scheduledAt} disabled={meeting.status === "completed"} onChange={(scheduledAt) => { if (meeting.status !== "completed") change({ ...meeting, scheduledAt }); }} />}
          </> : <p className="private-schedule-readonly">{meeting.scheduledAt ? new Date(meeting.scheduledAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Meet now"}</p>}</div>
          <div className="field-label"><span>Status</span><div className="schedule-mode-switch private-status-switch" role="group" aria-label="Meeting status"><button type="button" aria-pressed={meeting.status === "planned"} className={meeting.status === "planned" ? "selected" : ""} disabled={!canManage || meeting.status !== "planned"} onClick={() => changeStatus("planned")}>Planned</button><button type="button" aria-pressed={meeting.status === "live"} className={meeting.status === "live" ? "selected" : ""} disabled={!canManage || meeting.status === "live"} onClick={() => changeStatus("live")}>{meeting.status === "planned" ? "Start meeting" : meeting.status === "completed" ? "Reopen meeting" : "In progress"}</button><button type="button" aria-pressed={meeting.status === "completed"} className={meeting.status === "completed" ? "selected" : ""} disabled={!canManage || meeting.status !== "live"} onClick={() => changeStatus("completed")}>{meeting.status === "live" ? "Complete meeting" : "Completed"}</button></div></div>
        </div>
      </section>
      </div>
      <div className="private-bottom-save"><span>{dirty ? "There are unsaved changes." : `Revision ${meeting.revision} is ready to reopen from Markdown.`}</span><div className="private-record-downloads"><Button type="button" onClick={download}><Download size={16} aria-hidden="true" /> Markdown</Button><Button type="button" variant="secondary" disabled={!!exporting} onClick={() => void downloadRecord("pdf")}>{exporting === "pdf" ? "Creating…" : "PDF"}</Button><Button type="button" variant="secondary" disabled={!!exporting} onClick={() => void downloadRecord("docx")}>{exporting === "docx" ? "Creating…" : "DOCX"}</Button></div></div>
      </>}
      </div><aside className="private-workspace-rail" aria-label="Meeting at a glance"><div className="rail-block meeting-glance"><div className="section-kicker">MEETING AT A GLANCE</div><div className="rail-stat"><strong>{meeting.topics.length}</strong><span>agenda topics</span></div><div className="rail-stat"><strong>{plannedMinutes}</strong><span>planned minutes</span></div><div className="rail-divider" /><div className="rail-small"><span>Decisions</span><strong>{decisionCount}</strong></div><div className="rail-small"><span>Action items</span><strong>{actionCount}</strong></div><div className="private-record-downloads"><Button onClick={download}><Download size={16} aria-hidden="true" /> Markdown</Button><Button variant="secondary" disabled={!!exporting} onClick={() => void downloadRecord("pdf")}>{exporting === "pdf" ? "Creating…" : "PDF"}</Button><Button variant="secondary" disabled={!!exporting} onClick={() => void downloadRecord("docx")}>{exporting === "docx" ? "Creating…" : "DOCX"}</Button></div><p className="private-rail-save-status">{dirty ? "There are unsaved changes." : `Revision ${meeting.revision} is ready to reopen from Markdown.`}</p></div><p className="private-rail-note"><strong>{desktopMode ? "Save before you leave." : "Download before you leave."}</strong> {desktopMode ? "Save Markdown to reopen the meeting." : "Closing this tab clears its working copy. Check each download and keep an older revision for recovery."}</p></aside></div>}
    </div>
    </main>
  </>;
}
