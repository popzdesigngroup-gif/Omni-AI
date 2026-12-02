"""Registry of all 12 specialized OmniAI modules across the 8-stage roadmap."""

from app.db.models import ModuleSpec

DEFAULT_MODULES: list[ModuleSpec] = [
    ModuleSpec(
        slug="chat",
        name="AI Chat Assistant",
        stage=1,
        status="live",
        category="Core Intelligence",
        tagline="Multi-turn reasoning, synthesis, and prompt engineering",
        description=(
            "Unified conversational workspace backed by local Ollama LLMs and "
            "LangGraph orchestration with persistent thread history."
        ),
        technologies=["Ollama LLMs", "NLP", "Prompt Engineering", "FastAPI"],
        sample_prompts=[
            "Explain Retrieval-Augmented Generation with an analogy and architecture diagram.",
            "Draft a 30-60-90 day AI adoption roadmap for a 25-person software team.",
        ],
        default_model="llama3.2",
    ),
    ModuleSpec(
        slug="documents",
        name="Document Intelligence",
        stage=2,
        status="live",
        category="Knowledge & RAG",
        tagline="Upload PDFs & docs for cited Q&A, study notes, and quizzes",
        description=(
            "Ingests PDF, Markdown, TXT, and CSV files, splits them into semantic chunks, "
            "stores vector embeddings in pgvector, and answers with exact chunk citations."
        ),
        technologies=["RAG", "pgvector", "Ollama Embeddings", "pypdf"],
        sample_prompts=[
            "Summarize the key takeaways and open risks from my uploaded document.",
            "Generate structured study notes and a 5-question quiz from this PDF.",
        ],
        default_model="llama3.2",
    ),
    ModuleSpec(
        slug="research",
        name="AI Research Agent",
        stage=3,
        status="live",
        category="Autonomous Agents",
        tagline="Live web discovery, source synthesis, and structured reports",
        description=(
            "Plans multi-angle search queries, gathers and extracts live web sources, "
            "compares findings, and compiles citation-backed Markdown research reports."
        ),
        technologies=["LangGraph", "Web Search", "Tool Calling", "Synthesis"],
        sample_prompts=[
            "Research electric vehicle charging trends in Tamil Nadu and compare key drivers.",
            "Compare pgvector HNSW vs IVFFlat indexing trade-offs for multi-tenant RAG.",
        ],
        default_model="llama3.2",
    ),
    ModuleSpec(
        slug="orchestrator",
        name="Multi-Agent Orchestrator",
        stage=4,
        status="live",
        category="Autonomous Agents",
        tagline="Central planner delegating to specialist agents with validation",
        description=(
            "LangGraph state machine that decomposes complex goals into specialist "
            "subtasks (Research, RAG, Analytics, Presentation) and validates final output."
        ),
        technologies=["LangGraph", "Multi-Agent AI", "Task Planning", "Validation"],
        sample_prompts=[
            "Research EV charging trends in Tamil Nadu, analyze market drivers, and draft a slide deck outline.",
        ],
        default_model="llama3.2",
    ),
    ModuleSpec(
        slug="image-studio",
        name="AI Image Studio",
        stage=5,
        status="preview",
        category="Multimodal Creative",
        tagline="Text-to-image prompts, posters, and visual campaign concepts",
        description=(
            "Generates structured diffusion prompts, aspect-ratio presets, and SVG/layout "
            "concepts ready for Stable Diffusion / ComfyUI / Flux local endpoints."
        ),
        technologies=["Diffusion Models", "Latent Diffusion", "ComfyUI / Flux"],
        sample_prompts=[
            "Create a high-contrast launch poster concept for an AI developer workstation.",
        ],
        default_model="llama3.2",
    ),
    ModuleSpec(
        slug="video-studio",
        name="AI Video Studio",
        stage=5,
        status="preview",
        category="Multimodal Creative",
        tagline="Script-to-storyboard, shot lists, and video generation pipelines",
        description=(
            "Transforms product ideas into scene-by-scene storyboards, narration scripts, "
            "and prompts compatible with open-source video diffusion models."
        ),
        technologies=["Video Diffusion", "Temporal Models", "Storyboarding"],
        sample_prompts=[
            "Turn our OmniAI launch announcement into a 45-second 5-scene product trailer script.",
        ],
        default_model="llama3.2",
    ),
    ModuleSpec(
        slug="voice-assistant",
        name="AI Voice Assistant",
        stage=5,
        status="preview",
        category="Multimodal Creative",
        tagline="Speech-to-text, conversational voice flows, and audio summaries",
        description=(
            "Blueprint and interactive workspace for Whisper ASR transcription, "
            "conversational voice turns, and local TTS synthesis (Piper / Kokoro)."
        ),
        technologies=["Whisper ASR", "TTS", "Speech Processing"],
        sample_prompts=[
            "Create a concise spoken briefing script for this morning's engineering standup.",
        ],
        default_model="llama3.2",
    ),
    ModuleSpec(
        slug="coding-agent",
        name="AI Coding Agent",
        stage=6,
        status="preview",
        category="Engineering & Data",
        tagline="Code generation, bug triage, unit tests, and architecture review",
        description=(
            "Specialized developer assistant for generating TypeScript/Python modules, "
            "writing pytest/vitest suites, and diagnosing stack traces."
        ),
        technologies=["Code LLMs", "Function Calling", "Test Generation"],
        sample_prompts=[
            "Write a FastAPI rate-limiter middleware using token buckets with pytest unit tests.",
        ],
        default_model="llama3.2",
    ),
    ModuleSpec(
        slug="data-analyst",
        name="AI Data Analyst",
        stage=6,
        status="preview",
        category="Engineering & Data",
        tagline="Dataset profiling, SQL synthesis, trend discovery, and charts",
        description=(
            "Analyzes tabular data descriptions or CSV snippets, proposes SQL queries, "
            "surfaces anomalies, and recommends chart specifications."
        ),
        technologies=["Python", "SQL", "Statistical Analysis", "Visualization"],
        sample_prompts=[
            "Design a cohort retention SQL query for PostgreSQL and suggest the best chart type.",
        ],
        default_model="llama3.2",
    ),
    ModuleSpec(
        slug="social-media",
        name="AI Social Media Manager",
        stage=7,
        status="preview",
        category="Business Automation",
        tagline="Content calendars, multi-channel posts, and campaign hooks",
        description=(
            "Builds weekly multi-platform publishing calendars, LinkedIn/X threads, and "
            "engagement experiments ready for n8n scheduling workflows."
        ),
        technologies=["AI Agents", "n8n Automation", "Analytics"],
        sample_prompts=[
            "Create a 5-day launch campaign calendar across LinkedIn, X, and YouTube Shorts.",
        ],
        default_model="llama3.2",
    ),
    ModuleSpec(
        slug="meeting-assistant",
        name="AI Meeting Assistant",
        stage=7,
        status="preview",
        category="Business Automation",
        tagline="Transcript distillation, decisions, owners, and action items",
        description=(
            "Converts raw meeting transcripts into executive summaries, decision logs, "
            "and structured owner/deadline action tables."
        ),
        technologies=["Speech Processing", "NLP Summarization", "RAG"],
        sample_prompts=[
            "Extract decisions, risks, and owner action items from a sprint planning transcript.",
        ],
        default_model="llama3.2",
    ),
    ModuleSpec(
        slug="business-intelligence",
        name="AI Business Intelligence",
        stage=7,
        status="preview",
        category="Business Automation",
        tagline="KPI diagnostics, forecasting frameworks, and executive briefs",
        description=(
            "Synthesizes revenue, churn, and operational metrics into executive narratives "
            "and prioritized strategic recommendations."
        ),
        technologies=["Predictive Analytics", "ML", "Recommendation Systems"],
        sample_prompts=[
            "Analyze a SaaS funnel where trial signups rose 18% but activation fell 6%.",
        ],
        default_model="llama3.2",
    ),
    ModuleSpec(
        slug="customer-support",
        name="AI Customer Support Agent",
        stage=7,
        status="preview",
        category="Business Automation",
        tagline="Knowledge-base resolution, ticket triage, and escalation routing",
        description=(
            "Categorizes support inquiries, drafts grounded responses from workspace docs, "
            "and flags P1/billing issues for human escalation."
        ),
        technologies=["RAG", "Agent Workflows", "Knowledge Bases"],
        sample_prompts=[
            "Triage an enterprise SSO login failure ticket and draft a grounded customer reply.",
        ],
        default_model="llama3.2",
    ),
]


def get_default_modules_map() -> dict[str, ModuleSpec]:
    return {m.slug: m for m in DEFAULT_MODULES}
