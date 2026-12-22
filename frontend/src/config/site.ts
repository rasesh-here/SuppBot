/**
 * Central personalization, copy, sample previews, widget attributes, and SEO
 * configuration for SuppBot. Keep reusable data and links here rather than
 * hardcoding them across pages or components.
 */

export const siteConfig = {
  brand: {
    name: "SuppBot",
    tagline: "AI support Bot that cites your docs",
    version: "v2.0.0",
    logoDefault: "/suppbot-logo.webp",
    icons: {
      png96: "/favicon-96x96.png",
      svg: "/favicon.svg",
      ico: "/favicon.ico",
      appleTouch: "/apple-touch-icon.png",
      manifest: "/site.webmanifest",
      appTitle: "SuppBot",
    },
    githubRepo: "rasesh-here/suppbot",
    kofiUrl: "https://ko-fi.com/rasesh",
    creatorName: "Rasesh Radadiya",
    creatorUrl: "https://www.raseshradadiya.com",
  },

  seo: {
    title: "SuppBot - AI support Bot that cites your docs",
    description:
      "A lightweight, open-source AI support chatbot you can embed on any website. Answers customer questions directly from your docs.",
    siteUrl: import.meta.env.PUBLIC_SITE_URL,
    ogImage: "/SuppBot.webp",
    keywords: [
      "AI support chatbot",
      "embeddable AI chatbot",
      "open source chatbot",
      "self-hosted support bot",
      "docs chatbot",
      "website customer support widget",
    ],
  },

  hero: {
    titleLine1: "Smart Support ChatBot",
    titleLine2: "Live in minutes",
    subheadline:
      "A lightweight, open source AI chatbot you can embed on any website. Answers customer questions directly from your docs.",
    primaryCta: "Try live demo",
    secondaryCta: "Get the snippet",
  },

  heroChatPreview: {
    title: "SuppBot Support",
    subtitle: "AI assistant · replies in seconds",
    greeting: "Hi! Ask me anything about SuppBot, or pick a topic below.",
    options: ["Getting Started", "Embed Widget", "In-app & Git Docs"],
    sampleQuestion: "How do I add SuppBot to my website?",
    sampleAnswer:
      "Paste one <script> tag with your widget token before </body>. It runs cleanly on top of your site without affecting your styles.",
    sampleSource: "Embedding the Widget",
    sampleLatency: "0.42s",
    starterQuestion: "How do I add SuppBot to my site?",
  },

  impactStats: [
    {
      value: "1 snippet",
      label: "Drop into any site",
      detail: "Works with HTML, React, Next.js, Astro, SvelteKit, and more.",
    },
    {
      value: "Backed",
      label: "Replies you can trust",
      detail: "Every answer points straight to the doc section it came from.",
    },
    {
      value: "Honest",
      label: "Never guesses",
      detail: "If your docs do not cover a question, it says so and offers help.",
    },
    {
      value: "Clear",
      label: "Spot missing docs",
      detail: "See what people keep asking so you know what to write next.",
    },
  ],

  useCases: [
    {
      id: "saas",
      title: "SaaS & web apps",
      summary: "Answer plan limits, billing and setup questions before visitors bounce.",
      sampleQuestion: "Can I cancel my Pro plan anytime and keep my data?",
      sampleAnswer:
        "Yes. Open Settings → Billing and choose Cancel plan. Your workspace stays active until the end of the cycle, and you can export every note before you go.",
      source: "Billing & cancellation",
      outcome: "Less pre-signup hesitation and fewer repetitive billing tickets.",
    },
    {
      id: "docs",
      title: "Help centers & docs",
      summary: "Turn long knowledge bases into a conversational assistant.",
      sampleQuestion: "How do I invite teammates to a shared workspace?",
      sampleAnswer:
        "Open Workspace settings → Members, add their email and choose Editor or Viewer. Invitations arrive immediately and can be revoked at any time.",
      source: "Collaboration (Team)",
      outcome: "Users find the right answer in seconds instead of digging through pages.",
    },
    {
      id: "ecommerce",
      title: "Storefronts & services",
      summary: "Handle shipping policies, returns and account questions automatically.",
      sampleQuestion: "What is your refund policy if the Team plan isn't a good fit?",
      sampleAnswer:
        "All paid plans include a 14-day refund window. Reach out from your account email or tap Talk to a human in this chat and the team will follow up.",
      source: "Billing & cancellation",
      outcome: "Your inbox stays focused on high-value customer conversations.",
    },
    {
      id: "teams",
      title: "Lean support teams",
      summary: "Route tricky issues to Slack or Discord with full conversation context.",
      sampleQuestion: "Can I talk to someone about a custom rollout?",
      sampleAnswer:
        "Of course. Leave your email and I'll pass your question and this chat to the team so you don't have to repeat yourself.",
      source: "Handoff",
      outcome: "Your team steps in with full context and zero back-and-forth.",
    },
  ],

  workflow: [
    {
      title: "Point SuppBot at your docs",
      description:
        "Add Markdown docs in the dashboard or connect a Git repository. Sections keep headings and links for clear answers.",
    },
    {
      title: "Paste one script tag",
      description:
        "Copy the snippet for HTML or your framework, set your brand colours and token, and the widget is live with handoff.",
    },
    {
      title: "Read the gaps and improve",
      description:
        "See the questions your docs missed, fix the source page, and let SuppBot verify the gap is gone after seven days.",
    },
  ],

  analyticsPreview: {
    heading: "See what your docs are missing.",
    description:
      "Self-host the built-in dashboard to inspect live metrics, cluster unanswered questions into gaps, manage Markdown docs, and route handoffs without giving up data ownership.",
    stats: [
      ["Answer rate", "84%"],
      ["Missed", "16%"],
      ["p95 latency", "0.89s"],
    ] as [string, string][],
    activity: [34, 48, 41, 62, 55, 78, 64, 71, 86, 69, 92, 74],
    topQuestions: [
      { question: "How do I embed SuppBot on my website?", count: 24, answered: 24, missed: 0 },
      { question: "Can SuppBot sync from a private Git repo?", count: 18, answered: 12, missed: 6 },
      { question: "Which AI providers are supported?", count: 14, answered: 14, missed: 0 },
      { question: "Do you offer a Salesforce integration?", count: 9, answered: 0, missed: 9 },
    ],
    gaps: [
      { topic: "Private Git repo deploy keys", count: 14, status: "Open", tone: "badge-warning" },
      { topic: "Custom CSS variables in widget", count: 9, status: "Open", tone: "badge-warning" },
      { topic: "Self-hosting on Docker volumes", count: 6, status: "Fixed · verifying", tone: "badge-info" },
      { topic: "Slack webhook setup steps", count: 4, status: "Verified 7d", tone: "badge-success" },
    ],
    docsHealth: [
      { section: "Getting Started", cites: 142, status: "Healthy", tone: "badge-success" },
      { section: "Embedding the Widget", cites: 98, status: "Healthy", tone: "badge-success" },
      { section: "Human Handoff", cites: 31, status: "Healthy", tone: "badge-success" },
      { section: "Troubleshooting · 403", cites: 0, status: "Never cited", tone: "badge-ghost" },
    ],
    docsManagement: {
      sites: ["suppbot", "acme-docs", "help-app"],
      inAppFiles: [
        { name: "suppbot.md", chunks: 12, status: "Indexed" },
        { name: "billing-faq.mdx", chunks: 8, status: "Indexed" },
        { name: "quickstart.txt", chunks: 5, status: "Indexed" },
      ],
      gitRepo: "org/help-docs",
      gitBranch: "main · /docs",
      gitLastSync: "2m ago via webhook",
    },
    privacyCard: {
      rawInput: "My email alice@acme.com and key sk-proj-8f2a… failed",
      storedInput: "My email [REDACTED_EMAIL] and key [REDACTED_KEY] failed",
      blockedOrigin: "https://unknown.example → 403 origin_not_allowed",
    },
    pipelineCard: {
      steps: [
        { label: "Your docs", detail: "Markdown & text" },
        { label: "Fast matching", detail: "Finds relevant sections" },
        { label: "Clear reply", detail: "0.89s avg response" },
      ],
    },
  },

  handoffPreview: {
    heading: "Escalate cleanly when a human is needed.",
    description:
      "When a visitor asks for personal help or docs don't cover their question, SuppBot collects contact details with consent and alerts your team right in Slack or Discord.",
    points: [
      "Visitor email or contact captured with explicit consent.",
      "Conversation summary and recent questions sent in one message.",
      "Works natively with Slack and Discord webhooks.",
    ],
    channel: "#customer-support",
    visitor: "maya@acme.co",
    topic: "Enterprise invoice and custom seat rollout",
    summary: "Asked about multi-region billing for 45 seats and requested a follow-up from the team.",
  },

  scriptOptions: [
    ["data-widget-token", "-", "Public site key generated for your website."],
    ["data-title", "Support Chat", "Header title shown in the chat window."],
    ["data-welcome", "Hi! How can I help you today?", "First greeting message visitors see."],
    ["data-options", "Getting Started, Embed Widget…", "Comma-separated quick-reply buttons."],
    ["data-primary-color", "#2563eb", "Accent colour matching your brand."],
    ["data-secondary-color", "#f4f4f6", "Soft tint for the user message bubble."],
    ["data-logo", "/suppbot-logo.webp", "Brand logo URL in the header and assistant avatar."],
    ["data-position", "bottom-right", "Placement (bottom-right, bottom-left, top-right, top-left)."],
    ["data-offset-x", "24px", "Horizontal distance from the viewport edge."],
    ["data-offset-y", "24px", "Vertical distance from the viewport edge."],
    ["data-theme", "auto", "Appearance mode: auto, light, or dark."],
    ["data-language", "Browser", "UI and answer language hint (e.g. en, es)."],
    ["data-page-context", "false", "Include the current page URL for relevant replies."],
    ["data-api-url", "Script origin", "Base URL of your hosted SuppBot instance."],
  ] as [string, string, string][],

  supportSection: {
    heading: "If SuppBot saves you time, keep it growing.",
    description:
      "Star the repository so other teams can find it, or support on Ko-fi to fund the next release. Both help more than you think.",
  },

  faqs: [
    {
      q: "Will the assistant make up answers outside my documentation?",
      a: "No. SuppBot checks your documentation first. If a question falls outside your docs, it replies honestly and offers a human handoff instead.",
    },
    {
      q: "Do I need extra database infrastructure to run this?",
      a: "No. Everything is self-contained on your server. You only connect the AI provider key you prefer.",
    },
    {
      q: "Can visitors reach a real person when they need one?",
      a: "Yes. Visitors can choose Talk to a human at any time. SuppBot collects contact details with consent and forwards the summary straight to Slack or Discord.",
    },
    {
      q: "Does it work with my existing frontend stack?",
      a: "Yes. One lightweight script tag works on static HTML, React, Vite, SvelteKit, Next.js, Nuxt, Astro, WordPress or Webflow without affecting page styles.",
    },
    {
      q: "Who owns the conversations and documentation?",
      a: "You do. SuppBot is open source and self-hosted on your server, with automatic redaction before storage and configurable retention.",
    },
  ],

  quickstart: {
    apiOriginExample: "https://your-suppbot-server.com",
    demoTokenExample: "pub_suppbot_secretkey",
    demoTitleExample: "SuppBot Support",
  },

  demoWidget: {
    enabled: true,
    apiUrl: import.meta.env.PUBLIC_SUPPBOT_API_URL,
    widgetToken: import.meta.env.PUBLIC_SUPPBOT_WIDGET_TOKEN ,
    title: "SuppBot Support",
    welcome: "Hi! Ask anything about SuppBot or try the live widget.",
    options: "Getting Started,Embed Widget,Pricing,Human Handoff",
  },

  analytics: {
    umamiWebsiteId: import.meta.env.PUBLIC_UMAMI_WEBSITE_ID || "",
    umamiScriptUrl: "https://cloud.umami.is/script.js",
  },
};
