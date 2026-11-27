import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Agenduhs Local — private meetings in your browser",
  description: "Plan and run a meeting in your browser. Share with a small group, then keep a Markdown, PDF, or DOCX copy. No account or installation.",
  referrer: "no-referrer",
  icons: { icon: "/agenduhs-mark.png" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
