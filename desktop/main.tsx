import { createRoot } from "react-dom/client";
import { PrivateMeetingWorkspace } from "@/components/private-meeting-workspace";
import "@/app/globals.css";

createRoot(document.getElementById("root")!).render(<PrivateMeetingWorkspace />);
