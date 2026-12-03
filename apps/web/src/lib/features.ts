import {
  BarChart3,
  Bot,
  CalendarClock,
  Code2,
  FileText,
  Globe,
  Headphones,
  Image as ImageIcon,
  LayoutDashboard,
  MessageSquare,
  Mic,
  Newspaper,
  Share2,
  ShieldCheck,
  TrendingUp,
  Video,
  type LucideIcon,
} from "lucide-react";

export interface OmniFeatureItem {
  id: string;
  href: string;
  label: string;
  badge: string;
  category: "Core Platform" | "Specialist Ecosystem";
  keywords: string;
  icon: LucideIcon;
}

export const OMNIAI_FEATURES: OmniFeatureItem[] = [
  {
    id: "home",
    href: "/",
    label: "Command Center",
    badge: "Hub",
    category: "Core Platform",
    keywords: "hub home jarvis neural graph orchestrator",
    icon: LayoutDashboard,
  },
  {
    id: "daily",
    href: "/daily",
    label: "Daily Assistant & News",
    badge: "Daily",
    category: "Core Platform",
    keywords: "news briefing tasks reminders mac workspace screen",
    icon: Newspaper,
  },
  {
    id: "chat",
    href: "/chat",
    label: "AI Chat Assistant",
    badge: "S1",
    category: "Core Platform",
    keywords: "chat conversation llm ollama freellmapi",
    icon: MessageSquare,
  },
  {
    id: "documents",
    href: "/documents",
    label: "Document Intelligence",
    badge: "S2",
    category: "Core Platform",
    keywords: "rag pdf docs upload vector search notes quiz",
    icon: FileText,
  },
  {
    id: "research",
    href: "/research",
    label: "AI Research Agent",
    badge: "S3",
    category: "Core Platform",
    keywords: "web search report research sources",
    icon: Globe,
  },
  {
    id: "admin",
    href: "/admin",
    label: "Admin & Governance",
    badge: "S8",
    category: "Core Platform",
    keywords: "admin metrics audit logs models settings",
    icon: ShieldCheck,
  },
  {
    id: "orchestrator",
    href: "/modules/orchestrator",
    label: "Multi-Agent Orchestrator",
    badge: "S4",
    category: "Specialist Ecosystem",
    keywords: "langgraph multi agent workflow planner",
    icon: Bot,
  },
  {
    id: "image-studio",
    href: "/modules/image-studio",
    label: "AI Image Studio",
    badge: "S5",
    category: "Specialist Ecosystem",
    keywords: "image diffusion poster design",
    icon: ImageIcon,
  },
  {
    id: "video-studio",
    href: "/modules/video-studio",
    label: "AI Video Studio",
    badge: "S5",
    category: "Specialist Ecosystem",
    keywords: "video script storyboard diffusion",
    icon: Video,
  },
  {
    id: "voice-assistant",
    href: "/modules/voice-assistant",
    label: "AI Voice, Face & Screen",
    badge: "S5",
    category: "Specialist Ecosystem",
    keywords: "voice mic speech face recognition screen monitor",
    icon: Mic,
  },
  {
    id: "coding-agent",
    href: "/modules/coding-agent",
    label: "AI Coding Agent",
    badge: "S6",
    category: "Specialist Ecosystem",
    keywords: "code python typescript sql debug test",
    icon: Code2,
  },
  {
    id: "data-analyst",
    href: "/modules/data-analyst",
    label: "AI Data Analyst",
    badge: "S6",
    category: "Specialist Ecosystem",
    keywords: "data analytics charts sql csv",
    icon: BarChart3,
  },
  {
    id: "social-media",
    href: "/modules/social-media",
    label: "AI Social Media",
    badge: "S7",
    category: "Specialist Ecosystem",
    keywords: "social linkedin x instagram youtube approval",
    icon: Share2,
  },
  {
    id: "meeting-assistant",
    href: "/modules/meeting-assistant",
    label: "AI Meeting Assistant",
    badge: "S7",
    category: "Specialist Ecosystem",
    keywords: "meeting transcript summary action items",
    icon: CalendarClock,
  },
  {
    id: "business-intelligence",
    href: "/modules/business-intelligence",
    label: "AI Business Intel",
    badge: "S7",
    category: "Specialist Ecosystem",
    keywords: "bi kpi forecast executive metrics",
    icon: TrendingUp,
  },
  {
    id: "customer-support",
    href: "/modules/customer-support",
    label: "AI Customer Support",
    badge: "S7",
    category: "Specialist Ecosystem",
    keywords: "support ticket triage helpdesk",
    icon: Headphones,
  },
];

export function filterOmniFeatures(rawQuery: string): OmniFeatureItem[] {
  const q = rawQuery.replace(/^\/\//, "").trim().toLowerCase();
  if (!q) return OMNIAI_FEATURES;
  return OMNIAI_FEATURES.filter(
    (item) =>
      item.label.toLowerCase().includes(q) ||
      item.badge.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.keywords.includes(q)
  );
}
