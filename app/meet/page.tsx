import type { Metadata } from "next";
import { PrivateMeetingWorkspace } from "@/components/private-meeting-workspace";

export const metadata: Metadata = {
  title: "Private meeting | Agenduhs Local",
  description: "A local meeting workspace with optional browser-to-browser collaboration.",
  robots: { index: false, follow: false },
};

export default function MeetingPage() { return <PrivateMeetingWorkspace />; }
