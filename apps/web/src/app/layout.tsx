import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components/AppShell";
import { LiveAnnouncerProvider } from "@/components/LiveAnnouncer";
import "./globals.css";

export const metadata: Metadata = {
  title: "OmniAI — All-in-One Autonomous AI Platform",
  description:
    "Unified multi-agent AI workspace combining Chat, Document RAG, Web Research, LangGraph Orchestration, and 12 specialized AI modules.",
};

export const viewport: Viewport = {
  colorScheme: "light dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <LiveAnnouncerProvider>
          <AppShell>{children}</AppShell>
        </LiveAnnouncerProvider>
      </body>
    </html>
  );
}
