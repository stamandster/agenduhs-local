export type PrivatePoll = {
  id: string;
  question: string;
  options: string[];
  status: "draft" | "open" | "closed";
  responses: { voterId: string; voterName: string; optionIndex: number }[];
};

export type PrivateTopic = {
  id: string;
  ownerPeerId?: string;
  title: string;
  presenter: string;
  plannedMinutes: number;
  description: string;
  minutes: string;
  decisions: string[];
  actions: string[];
  polls: PrivatePoll[];
};

export type PrivateMeeting = {
  version: 1;
  revision: number;
  title: string;
  hostName: string;
  description: string;
  scheduledAt: string;
  status: "planned" | "live" | "completed";
  topics: PrivateTopic[];
};

export function newPrivateMeeting(hostName = ""): PrivateMeeting {
  return { version: 1, revision: 0, title: "Untitled meeting", hostName, description: "", scheduledAt: "", status: "planned", topics: [] };
}

function oneLine(value: string, limit: number) {
  return value.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, limit);
}

function quote(value: string) {
  return (value || "").split(/\r?\n/).map((line) => line ? `> ${line}` : ">").join("\n");
}

function unquote(value: string) {
  return value.split(/\r?\n/).filter((line) => line.startsWith(">")).map((line) => line.replace(/^> ?/, "")).join("\n").trim();
}

export function privateMeetingMarkdown(meeting: PrivateMeeting) {
  const lines = [
    `<!-- agenduhs-private-meeting:1 revision:${meeting.revision} -->`,
    `# ${oneLine(meeting.title, 120) || "Untitled meeting"}`,
    "",
    `- Created by: ${oneLine(meeting.hostName, 80) || "Not recorded"}`,
    `- Scheduled: ${meeting.scheduledAt || "Now"}`,
    `- Status: ${meeting.status}`,
    "",
  ];
  if (meeting.description.trim()) lines.push("## Description", "", "<!-- field:meeting-description -->", quote(meeting.description.slice(0, 4000)), "");
  lines.push("## Agenda");
  for (const topic of meeting.topics) {
    lines.push("", `<!-- topic:${topic.id} -->`, `### ${oneLine(topic.title, 120) || "Untitled topic"}`, `- Presenter: ${oneLine(topic.presenter, 80) || "Unassigned"}`, `- Planned minutes: ${topic.plannedMinutes}`, "", "<!-- field:description -->", quote(topic.description), "", "<!-- field:minutes -->", quote(topic.minutes), "", "<!-- field:decisions -->", ...topic.decisions.map((item) => `- ${oneLine(item, 1000)}`), "", "<!-- field:actions -->", ...topic.actions.map((item) => `- [ ] ${oneLine(item, 1000)}`), "", "<!-- field:polls -->");
    for (const poll of topic.polls) lines.push("", `<!-- poll-data:${encodeURIComponent(JSON.stringify(poll))} -->`, `#### Poll: ${oneLine(poll.question, 200)}`, `- Status: ${poll.status}`, ...poll.options.map((option, index) => `- ${index + 1}. ${oneLine(option, 120)}`), ...poll.responses.map((response) => `- Response: ${oneLine(response.voterName, 80)} — ${oneLine(poll.options[response.optionIndex] || "", 120)}`));
  }
  lines.push("", "<!-- end:agenduhs-private-meeting -->", "");
  return lines.join("\n");
}

function field(block: string, name: string) {
  const match = block.match(new RegExp(`<!-- field:${name} -->([\\s\\S]*?)(?=<!-- field:|<!-- topic:|<!-- end:|$)`));
  return match?.[1]?.trim() || "";
}

function parsePolls(block: string): PrivatePoll[] {
  const entries = [...field(block, "polls").matchAll(/<!-- poll-data:([^>]+) -->/g)];
  if (entries.length > 5) throw new Error("A private agenda topic has too many polls.");
  const ids = new Set<string>();
  return entries.map((entry) => {
    let poll: PrivatePoll;
    try { poll = JSON.parse(decodeURIComponent(entry[1])) as PrivatePoll; }
    catch { throw new Error("The meeting file has an invalid poll."); }
    if (!poll || typeof poll !== "object" || typeof poll.id !== "string" || !/^[0-9a-f-]{36}$/.test(poll.id) || ids.has(poll.id) || typeof poll.question !== "string" || poll.question.length > 200 || !Array.isArray(poll.options) || poll.options.length < 2 || poll.options.length > 6 || poll.options.some((option) => typeof option !== "string" || option.length > 120) || !["draft", "open", "closed"].includes(poll.status) || !Array.isArray(poll.responses) || poll.responses.length > 100 || poll.responses.some((response) => !response || typeof response.voterId !== "string" || !response.voterId || response.voterId.length > 80 || typeof response.voterName !== "string" || !response.voterName || response.voterName.length > 80 || !Number.isInteger(response.optionIndex) || response.optionIndex < 0 || response.optionIndex >= poll.options.length) || new Set(poll.responses.map((response) => response.voterId)).size !== poll.responses.length) throw new Error("The meeting file has an invalid poll.");
    if (poll.status !== "draft" && (!poll.question.trim() || poll.options.some((option) => !option.trim()) || new Set(poll.options.map((option) => option.trim().toLocaleLowerCase())).size !== poll.options.length)) throw new Error("The meeting file has an invalid poll.");
    ids.add(poll.id);
    return poll;
  });
}

export function parsePrivateMeetingMarkdown(source: string): PrivateMeeting {
  if (source.length > 2_000_000) throw new Error("This file is too large for a private meeting.");
  const header = source.match(/^<!-- agenduhs-private-meeting:(\d+) revision:(\d+) -->\r?\n/);
  if (!header) throw new Error("Choose an Agenduhs private meeting Markdown file.");
  if (Number(header[1]) !== 1) throw new Error("This meeting file uses a newer format. Open it with a newer version of Agenduhs.");
  const title = source.match(/^# (.+)$/m)?.[1]?.trim() || "";
  const hostName = source.match(/^- Created by: (.*)$/m)?.[1]?.trim() || "";
  const scheduledAt = source.match(/^- Scheduled: (.*)$/m)?.[1]?.trim() || "";
  const status = source.match(/^- Status: (planned|live|completed)$/m)?.[1];
  const agendaStart = source.indexOf("\n## Agenda");
  const description = agendaStart < 0 ? "" : unquote(field(source.slice(0, agendaStart), "meeting-description"));
  const rawTopics = [...source.matchAll(/<!-- topic:([0-9a-f-]{36}) -->([\s\S]*?)(?=<!-- topic:|<!-- end:agenduhs-private-meeting -->|$)/g)];
  if (!title || title.length > 120 || hostName.length > 80 || description.length > 4000 || !status || !Number.isSafeInteger(Number(header[2])) || rawTopics.length > 50 || (scheduledAt !== "Not set" && scheduledAt !== "Now" && scheduledAt && !Number.isFinite(Date.parse(scheduledAt)))) throw new Error("The meeting file has invalid details.");
  const ids = new Set<string>();
  const topics = rawTopics.map((match) => {
    const id = match[1];
    const block = match[2];
    const topicTitle = block.match(/^### (.+)$/m)?.[1]?.trim() || "";
    const presenter = block.match(/^- Presenter: (.*)$/m)?.[1]?.trim() || "";
    const plannedMinutes = Number(block.match(/^- Planned minutes: (\d+)$/m)?.[1] || 0);
    const description = unquote(field(block, "description"));
    const minutes = unquote(field(block, "minutes"));
    const decisions = field(block, "decisions").split(/\r?\n/).filter((line) => line.startsWith("- ")).map((line) => line.slice(2).trim());
    const actions = field(block, "actions").split(/\r?\n/).filter((line) => line.startsWith("- [ ] ")).map((line) => line.slice(6).trim());
    const polls = parsePolls(block);
    if (ids.has(id) || !topicTitle || topicTitle.length > 120 || presenter.length > 80 || !Number.isInteger(plannedMinutes) || plannedMinutes < 0 || plannedMinutes > 240 || description.length > 4000 || minutes.length > 8000 || [...decisions, ...actions].some((item) => !item || item.length > 1000)) throw new Error("The meeting file has an invalid agenda topic.");
    ids.add(id);
    return { id, title: topicTitle, presenter: presenter === "Unassigned" ? "" : presenter, plannedMinutes, description, minutes, decisions, actions, polls };
  });
  return { version: 1, revision: Number(header[2]), title, hostName: hostName === "Not recorded" ? "" : hostName, description, scheduledAt: scheduledAt === "Not set" || scheduledAt === "Now" ? "" : scheduledAt, status: status as PrivateMeeting["status"], topics };
}
