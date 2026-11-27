import { newPrivateMeeting, type PrivateMeeting } from "@/lib/private-meeting-markdown";

export function examplePrivateMeeting(hostName = "Your name"): PrivateMeeting {
  return {
    ...newPrivateMeeting(hostName), revision: 1,
    title: "Example planning meeting",
    description: "Review progress, agree on next steps, and record who will follow up.",
    topics: [
      { id: crypto.randomUUID(), title: "Welcome and goals", presenter: "Morgan", plannedMinutes: 5, description: "Confirm what the group needs to decide today.", minutes: "Morgan outlined the goal and confirmed the agenda.", decisions: [], actions: [], polls: [] },
      { id: crypto.randomUUID(), title: "Project updates", presenter: "Alex", plannedMinutes: 10, description: "Share progress, blockers, and any changes to the timeline.", minutes: "Alex reported that the first milestone is complete and identified one blocker.", decisions: [], actions: [], polls: [] },
      { id: crypto.randomUUID(), title: "Decision needed", presenter: "Jordan", plannedMinutes: 15, description: "Compare the options and agree on the next approach.", minutes: "The group reviewed the options and chose a two-week trial.", decisions: ["Run a two-week trial before making a permanent change."], actions: ["Alex will prepare the trial plan by Friday."], polls: [{ id: crypto.randomUUID(), question: "Which approach should we try first?", options: ["Two-week trial", "Continue the current approach", "Discuss again next meeting"], status: "draft", responses: [] }] },
      { id: crypto.randomUUID(), title: "Next steps", presenter: "Morgan", plannedMinutes: 10, description: "Review owners, deadlines, and the next check-in.", minutes: "Morgan summarized the follow-up plan and next check-in date.", decisions: [], actions: [], polls: [] },
    ],
  };
}
