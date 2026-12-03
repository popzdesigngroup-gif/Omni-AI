import type {
  ConversationSummary,
  DocumentRecord,
  ModuleSpec,
  ResearchReportRecord,
} from "./types";

export type NodeCategory =
  | "Router"
  | "Suites"
  | "Concepts"
  | "Skills"
  | "Tools"
  | "Notes"
  | "Files";

export interface CategoryMeta {
  color: string;
  glow: string;
}

export const CATEGORY_META: Record<NodeCategory, CategoryMeta> = {
  Router: { color: "#34d399", glow: "rgb(52 211 153 / 0.7)" },
  Concepts: { color: "#facc15", glow: "rgb(250 204 21 / 0.65)" },
  Suites: { color: "#a855f7", glow: "rgb(168 85 247 / 0.65)" },
  Skills: { color: "#3b82f6", glow: "rgb(59 130 246 / 0.65)" },
  Tools: { color: "#ec4899", glow: "rgb(236 72 153 / 0.65)" },
  Notes: { color: "#2dd4bf", glow: "rgb(45 212 191 / 0.65)" },
  Files: { color: "#64748b", glow: "rgb(148 163 184 / 0.55)" },
};

export interface GraphNode {
  id: string;
  label: string;
  category: NodeCategory;
  radius: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  href?: string;
  subtitle?: string;
  pinned?: boolean;
}

export interface GraphEdge {
  source: string;
  target: string;
}

export function buildOmniGraph(params: {
  modules: ModuleSpec[];
  documents: DocumentRecord[];
  conversations: ConversationSummary[];
  reports: ResearchReportRecord[];
}): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const seen = new Set<string>();

  const addNode = (
    id: string,
    label: string,
    category: NodeCategory,
    radius: number,
    angle: number,
    dist: number,
    href?: string,
    subtitle?: string
  ) => {
    if (seen.has(id)) return;
    seen.add(id);
    nodes.push({
      id,
      label,
      category,
      radius,
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist,
      vx: 0,
      vy: 0,
      href,
      subtitle,
    });
  };

  const addEdge = (a: string, b: string) => {
    if (seen.has(a) && seen.has(b) && a !== b) {
      edges.push({ source: a, target: b });
    }
  };

  // Central Router
  addNode(
    "router:jarvis",
    "J.A.R.V.I.S. Router",
    "Router",
    13,
    0,
    0,
    "/",
    "Central LangGraph Multi-Agent Orchestrator"
  );

  // Core Concept Hubs (ring 1)
  const concepts: Array<{ id: string; label: string; angle: number; href?: string }> = [
    { id: "concept:core", label: "Core Intelligence", angle: -2.4, href: "/chat" },
    { id: "concept:rag", label: "Vector RAG Engine", angle: -0.9, href: "/documents" },
    { id: "concept:agents", label: "Autonomous Agents", angle: 0.3, href: "/research" },
    { id: "concept:creative", label: "Multimodal Studio", angle: 1.5, href: "/modules/image-studio" },
    { id: "concept:eng", label: "Engineering & Data", angle: 2.5, href: "/modules/coding-agent" },
    { id: "concept:biz", label: "Business Ops", angle: -3.0, href: "/modules/business-intelligence" },
  ];

  concepts.forEach((c) => {
    addNode(c.id, c.label, "Concepts", 9.5, c.angle, 130, c.href, "Domain Hub");
    addEdge("router:jarvis", c.id);
  });

  // Cross-links between concept clusters
  addEdge("concept:core", "concept:rag");
  addEdge("concept:rag", "concept:agents");
  addEdge("concept:agents", "concept:eng");
  addEdge("concept:creative", "concept:biz");
  addEdge("concept:core", "concept:biz");

  // Module Suites (all 13 OmniAI capabilities)
  const categoryToConcept: Record<string, string> = {
    "Core Intelligence": "concept:core",
    "Knowledge & RAG": "concept:rag",
    "Autonomous Agents": "concept:agents",
    "Multimodal Creative": "concept:creative",
    "Engineering & Data": "concept:eng",
    "Business Automation": "concept:biz",
  };

  params.modules.forEach((mod, i) => {
    const angle = (i / Math.max(params.modules.length, 1)) * Math.PI * 2 - 1.2;
    const href =
      mod.slug === "chat"
        ? "/chat"
        : mod.slug === "documents"
          ? "/documents"
          : mod.slug === "research"
            ? "/research"
            : `/modules/${mod.slug}`;
    const suiteId = `suite:${mod.slug}`;
    addNode(suiteId, mod.name, "Suites", 8, angle, 225, href, `Stage ${mod.stage} • ${mod.tagline}`);
    const parentConcept = categoryToConcept[mod.category] ?? "concept:core";
    addEdge(parentConcept, suiteId);

    // Attach technologies as Skills around each Suite
    mod.technologies.forEach((tech, ti) => {
      const skillId = `skill:${mod.slug}:${ti}`;
      const subAngle = angle + (ti - 1.5) * 0.19;
      const subDist = 290 + (ti % 2) * 34;
      addNode(skillId, tech, "Skills", 4.6, subAngle, subDist, href, `${mod.name} capability`);
      addEdge(suiteId, skillId);
    });
  });

  // Tools cluster (left-lower constellation)
  const tools = [
    { id: "tool:ollama", label: "Ollama (llama3.2)", href: "/chat" },
    { id: "tool:nomic", label: "nomic-embed-text", href: "/documents" },
    { id: "tool:pgvector", label: "pgvector HNSW", href: "/documents" },
    { id: "tool:supabase-auth", label: "Supabase JWKS", href: "/admin" },
    { id: "tool:supabase-storage", label: "Supabase Storage", href: "/documents" },
    { id: "tool:langgraph", label: "LangGraph State", href: "/modules/orchestrator" },
    { id: "tool:duckduckgo", label: "Web Search", href: "/research" },
    { id: "tool:pypdf", label: "PyPDF Parser", href: "/documents" },
    { id: "tool:github-ci", label: "GitHub CI/CD", href: "/admin" },
    { id: "tool:fastapi", label: "FastAPI Engine", href: "/admin" },
  ];
  tools.forEach((t, idx) => {
    const angle = 2.1 + (idx / tools.length) * 1.9;
    const dist = 190 + (idx % 3) * 42;
    addNode(t.id, t.label, "Tools", 5.8, angle, dist, t.href, "Platform Tool");
    addEdge("router:jarvis", t.id);
    if (idx > 0) addEdge(tools[idx - 1].id, t.id);
  });
  addEdge("tool:ollama", "concept:core");
  addEdge("tool:nomic", "concept:rag");
  addEdge("tool:pgvector", "concept:rag");
  addEdge("tool:duckduckgo", "concept:agents");
  addEdge("tool:langgraph", "concept:agents");

  // Live Documents -> Files nodes
  params.documents.forEach((doc, idx) => {
    const angle = -1.2 + idx * 0.35;
    const id = `file:${doc.id}`;
    addNode(id, doc.filename, "Files", 5.5, angle, 315, "/documents", `${doc.chunk_count} RAG chunks`);
    addEdge("concept:rag", id);
    addEdge("tool:pgvector", id);
  });

  // Live Conversations & Research Reports -> Notes nodes
  params.conversations.slice(0, 10).forEach((conv, idx) => {
    const angle = -2.6 + idx * 0.28;
    const id = `note:conv:${conv.id}`;
    addNode(id, conv.title.slice(0, 26), "Notes", 5.2, angle, 275, "/chat", `Thread • ${conv.model_name}`);
    addEdge("concept:core", id);
  });

  params.reports.slice(0, 8).forEach((rep, idx) => {
    const angle = 0.05 + idx * 0.25;
    const id = `note:rep:${rep.id}`;
    addNode(id, rep.topic.slice(0, 26), "Notes", 5.4, angle, 285, "/research", `${rep.sources.length} sources`);
    addEdge("concept:agents", id);
  });

  // Additional satellite memory/file constellation nodes for authentic dense neural topology
  const satellites: Array<{ label: string; cat: NodeCategory; parent: string; angle: number; dist: number }> = [
    { label: "001_initial_schema.sql", cat: "Files", parent: "tool:pgvector", angle: -1.45, dist: 350 },
    { label: "orchestrator.py", cat: "Files", parent: "tool:langgraph", angle: 0.55, dist: 355 },
    { label: "rag.py", cat: "Files", parent: "tool:nomic", angle: -0.75, dist: 365 },
    { label: "research.py", cat: "Files", parent: "tool:duckduckgo", angle: 0.15, dist: 360 },
    { label: "ci.yml", cat: "Files", parent: "tool:github-ci", angle: 2.85, dist: 340 },
    { label: "cd.yml", cat: "Files", parent: "tool:github-ci", angle: 3.05, dist: 355 },
    { label: "Prompt Memory", cat: "Notes", parent: "concept:core", angle: -2.25, dist: 330 },
    { label: "Citation Index", cat: "Notes", parent: "concept:rag", angle: -1.05, dist: 335 },
    { label: "Agent Trace Log", cat: "Notes", parent: "concept:agents", angle: 0.42, dist: 335 },
    { label: "Audit Trail", cat: "Notes", parent: "tool:supabase-auth", angle: -2.9, dist: 330 },
    { label: "Voice Pipeline", cat: "Skills", parent: "concept:creative", angle: 1.65, dist: 335 },
    { label: "SQL Diagnostics", cat: "Skills", parent: "concept:eng", angle: 2.35, dist: 345 },
  ];

  satellites.forEach((s, idx) => {
    const id = `sat:${idx}`;
    addNode(id, s.label, s.cat, 4.2, s.angle, s.dist, undefined, "Workspace Node");
    addEdge(s.parent, id);
  });

  return { nodes, edges };
}
