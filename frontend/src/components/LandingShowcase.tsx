import { useState, type KeyboardEvent } from "react";
import {
  ArrowRightIcon,
  BookOpenTextIcon,
  ChartBarIcon,
  CopyIcon,
  DatabaseIcon,
  FileTextIcon,
  GitBranchIcon,
  LockKeyIcon,
  PaperPlaneTiltIcon,
  PlayIcon,
  ShieldCheckIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
  TrendUpIcon,
} from "@phosphor-icons/react";
import { siteConfig } from "../config/site";
import BrandLogo from "./BrandLogo";

function openLiveWidget() {
  const sb = (window as any).SuppBot;
  if (sb && typeof sb.open === "function") sb.open();
}

function handleTabKeys(e: KeyboardEvent<HTMLDivElement>, ids: string[], current: string, onChange: (id: any) => void) {
  const idx = ids.indexOf(current);
  if (idx === -1) return;
  let nextIdx = -1;
  if (e.key === "ArrowRight" || e.key === "ArrowDown") nextIdx = (idx + 1) % ids.length;
  else if (e.key === "ArrowLeft" || e.key === "ArrowUp") nextIdx = (idx - 1 + ids.length) % ids.length;
  else if (e.key === "Home") nextIdx = 0;
  else if (e.key === "End") nextIdx = ids.length - 1;
  if (nextIdx === -1) return;
  e.preventDefault();
  onChange(ids[nextIdx]);
  const buttons = e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
  buttons[nextIdx]?.focus();
}

export function HeroProductCanvas() {
  const preview = siteConfig.heroChatPreview;
  const [draft, setDraft] = useState(preview.starterQuestion);

  function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const message = draft.trim();
    const sb = (window as any).SuppBot;
    if (message && sb && typeof sb.ask === "function") {
      sb.ask(message);
    } else {
      openLiveWidget();
    }
  }

  return (
    <div className="surface overflow-hidden rounded-box shadow-sm">
        <div className="flex items-center gap-2.5 border-b border-base-300 px-4 py-3">
          <div className="relative">
            <BrandLogo size="lg" />
            <span className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-base-100 bg-success" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-base-content" translate="no">
              {preview.title}
            </div>
            <div className="text-[11px] text-base-content/60">{preview.subtitle}</div>
          </div>
        </div>

        <div className="space-y-4 px-4 py-4">
          <div className="flex items-start gap-2.5">
            <BrandLogo size="sm" shape="circle" />
            <div className="space-y-2.5">
              <div className="max-w-[88%] rounded-box rounded-tl-sm bg-base-200 px-3.5 py-2.5 text-[13px] leading-relaxed text-base-content">
                {preview.greeting}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {preview.options.map((chip) => (
                  <span
                    key={chip}
                    className="rounded-full border border-base-300 bg-base-100 px-2.5 py-1 text-[11px] font-medium text-base-content/75"
                  >
                    {chip}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <div className="max-w-[80%] rounded-box rounded-br-sm bg-secondary px-3.5 py-2 text-[13px] font-medium leading-relaxed text-secondary-content">
              {preview.sampleQuestion}
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <BrandLogo size="sm" shape="circle" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="rounded-box rounded-tl-sm bg-base-200 px-3.5 py-2.5 text-[13px] leading-relaxed text-base-content">
                {preview.sampleAnswer}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-base-content/55">
                <div className="inline-flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-field border border-base-300 bg-base-100 px-2 py-0.5 font-medium text-base-content/75">
                    <BookOpenTextIcon size={12} aria-hidden="true" />
                    <span>{preview.sampleSource}</span>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{preview.sampleLatency}</span>
                </div>
                <span className="inline-flex items-center gap-2">
                  <CopyIcon size={13} aria-hidden="true" />
                  <ThumbsUpIcon size={13} aria-hidden="true" />
                  <ThumbsDownIcon size={13} aria-hidden="true" />
                </span>
              </div>
            </div>
          </div>
        </div>

        <form
          onSubmit={handleSend}
          className="flex items-center justify-between gap-2 border-t border-base-300 bg-base-200/45 px-3 py-2"
        >
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Write a message..."
            aria-label="Ask SuppBot a question"
            className="min-w-0 flex-1 bg-transparent px-1.5 py-1 text-xs text-base-content placeholder:text-base-content/45 focus:outline-none"
          />
          <button
            type="submit"
            className="btn btn-primary btn-xs rounded-field font-medium shrink-0"
          >
            <span>Send</span>
            <PaperPlaneTiltIcon size={12} weight="fill" aria-hidden="true" />
          </button>
        </form>
    </div>
  );
}

export function DashboardBento() {
  const [dashTab, setDashTab] = useState<"overview" | "gaps" | "docs">("overview");
  const [docsMode, setDocsMode] = useState<"in-app" | "git">("in-app");

  const data = siteConfig.analyticsPreview;
  const handoff = siteConfig.handoffPreview;
  const dashTabs = ["overview", "gaps", "docs"] as const;
  const docsTabs = ["in-app", "git"] as const;

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-semibold tracking-tight text-base-content sm:text-3xl">
            {data.heading}
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-base-content/70">
            {data.description}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 self-start rounded-field border border-base-300 bg-base-100 px-3 py-1.5 text-xs font-medium text-base-content/70 lg:self-auto">
          <ChartBarIcon size={14} weight="bold" className="text-primary" aria-hidden="true" />
          Self-hosted dashboard insights
        </span>
      </div>

      {/* 12-column Bento grid: Row 1 (7 + 5), Row 2 (4 + 4 + 4) */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Card 1: Interactive Dashboard Overview / Gaps / Docs Health */}
        <article className="surface min-w-0 flex flex-col justify-between rounded-box p-5 shadow-xs lg:col-span-7">
          <div>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-3">
              <div className="flex items-center gap-2">
                <BrandLogo size="xs" />
                <span className="text-xs font-semibold text-base-content" translate="no">
                  SuppBot Dashboard
                </span>
                <span className="rounded-field border border-base-300 bg-base-200 px-2 py-0.5 font-mono text-[10.5px] text-base-content/65" translate="no">
                  suppbot
                </span>
                <span className="rounded-field border border-base-300 bg-base-200 px-2 py-0.5 text-[10.5px] font-medium text-base-content/65">
                  Sample data
                </span>
              </div>

              <div
                className="inline-flex items-center gap-0.5 rounded-field border border-base-300 bg-base-200/75 p-0.5"
                role="tablist"
                aria-label="Dashboard preview view"
                onKeyDown={(e) => handleTabKeys(e, [...dashTabs], dashTab, setDashTab)}
              >
                {[
                  ["overview", "Overview"],
                  ["gaps", "Knowledge gaps"],
                  ["docs", "Docs health"],
                ].map(([id, label]) => {
                  const selected = dashTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      tabIndex={selected ? 0 : -1}
                      aria-selected={selected}
                      onClick={() => setDashTab(id as typeof dashTab)}
                      className={`cursor-pointer rounded-[7px] px-2.5 py-1 text-xs font-medium transition-colors ${
                        selected
                          ? "bg-base-100 text-base-content shadow-xs"
                          : "text-base-content/60 hover:text-base-content"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {dashTab === "overview" && (
              <div role="tabpanel" aria-label="Overview">
                <div className="grid grid-cols-3 gap-3">
                  {data.stats.map(([label, val]) => (
                    <div key={label} className="rounded-field border border-base-300 bg-base-200/50 p-3">
                      <div className="text-[11px] text-base-content/55">{label}</div>
                      <div className="mt-1 text-lg font-semibold tracking-tight tabular-nums text-base-content">
                        {val}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-4">
                  <div className="mb-2 flex items-center justify-between text-[11px] text-base-content/55">
                    <span>Daily visitor questions</span>
                    <span className="tabular-nums">1,420 questions · last 30d</span>
                  </div>
                  <div className="flex h-14 items-end gap-1.5" aria-hidden="true">
                    {data.activity.map((val, idx) => (
                      <div
                        key={idx}
                        className="flex-1 rounded-t-xs bg-primary/80 transition-opacity hover:bg-primary"
                        style={{ height: `${Math.max(18, val)}%` }}
                      />
                    ))}
                  </div>
                </div>

                <div className="mt-4 space-y-2 border-t border-base-300 pt-3.5">
                  {data.topQuestions.map((row) => {
                    const okPct = Math.round((row.answered / Math.max(1, row.count)) * 100);
                    return (
                      <div key={row.question} className="flex items-center justify-between gap-3 text-xs">
                        <span className="min-w-0 truncate text-base-content/85">{row.question}</span>
                        <div className="flex shrink-0 items-center gap-2.5">
                          <div className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-base-200 sm:flex" aria-hidden="true">
                            <span className="h-full bg-success" style={{ width: `${okPct}%` }} />
                            <span className="h-full bg-warning" style={{ width: `${100 - okPct}%` }} />
                          </div>
                          <span className="w-8 text-right text-[11px] tabular-nums text-base-content/60">
                            {row.count}×
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {dashTab === "gaps" && (
              <div role="tabpanel" aria-label="Knowledge gaps" className="space-y-2.5">
                {data.gaps.map((gap) => (
                  <div
                    key={gap.topic}
                    className="flex items-center justify-between gap-3 rounded-field border border-base-300 bg-base-200/45 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-base-content">{gap.topic}</div>
                      <div className="text-[11px] tabular-nums text-base-content/55">
                        {gap.count} repeated questions
                      </div>
                    </div>
                    <span className={`badge badge-xs shrink-0 ${gap.tone}`}>{gap.status}</span>
                  </div>
                ))}
              </div>
            )}

            {dashTab === "docs" && (
              <div role="tabpanel" aria-label="Docs health" className="space-y-2.5">
                {data.docsHealth.map((row) => (
                  <div
                    key={row.section}
                    className="flex items-center justify-between gap-3 rounded-field border border-base-300 bg-base-200/45 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-base-content">{row.section}</div>
                      <div className="text-[11px] tabular-nums text-base-content/55">
                        {row.cites} citations in answers
                      </div>
                    </div>
                    <span className={`badge badge-xs shrink-0 ${row.tone}`}>{row.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <p className="mt-4 border-t border-base-300 pt-3 text-[11px] text-base-content/55">
            Sample preview data. Track answer rate, knowledge gaps, 7-day fix verification, and token usage per site.
          </p>
        </article>

        {/* Card 2: Multi-site & Manage Docs */}
        <article className="surface min-w-0 flex flex-col justify-between rounded-box p-5 shadow-xs lg:col-span-5">
          <div>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-base-300 pb-3">
              <div className="flex items-center gap-2">
                <FileTextIcon size={16} weight="bold" className="text-primary" aria-hidden="true" />
                <span className="text-xs font-semibold text-base-content">Manage docs &amp; multi-site</span>
              </div>

              <div
                className="inline-flex items-center gap-0.5 rounded-field border border-base-300 bg-base-200/75 p-0.5"
                role="tablist"
                aria-label="Documentation source mode"
                onKeyDown={(e) => handleTabKeys(e, [...docsTabs], docsMode, setDocsMode)}
              >
                {[
                  ["in-app", "In-app docs"],
                  ["git", "Git sync"],
                ].map(([id, label]) => {
                  const selected = docsMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      tabIndex={selected ? 0 : -1}
                      aria-selected={selected}
                      onClick={() => setDocsMode(id as typeof docsMode)}
                      className={`cursor-pointer rounded-[7px] px-2.5 py-1 text-xs font-medium transition-colors ${
                        selected
                          ? "bg-base-100 text-base-content shadow-xs"
                          : "text-base-content/60 hover:text-base-content"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mb-3 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-base-content/55">Isolated sites:</span>
              {data.docsManagement.sites.map((siteId, idx) => (
                <span
                  key={siteId}
                  translate="no"
                  className={`rounded-field border px-2 py-0.5 font-mono text-[10.5px] ${
                    idx === 0
                      ? "border-primary/40 bg-primary/10 font-medium text-primary"
                      : "border-base-300 bg-base-200/60 text-base-content/65"
                  }`}
                >
                  {siteId}
                </span>
              ))}
            </div>

            {docsMode === "in-app" ? (
              <div role="tabpanel" aria-label="In-app docs" className="space-y-2">
                {data.docsManagement.inAppFiles.map((file) => (
                  <div
                    key={file.name}
                    className="flex items-center justify-between gap-2 rounded-field border border-base-300 bg-base-200/45 px-3 py-2 text-xs"
                  >
                    <span className="font-mono text-[11px] font-medium text-base-content" translate="no">
                      {file.name}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] tabular-nums text-base-content/55">{file.chunks} chunks</span>
                      <span className="badge badge-success badge-soft badge-xs">{file.status}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div role="tabpanel" aria-label="Git sync" className="space-y-2.5 rounded-field border border-base-300 bg-base-200/45 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-base-content" translate="no">
                    <GitBranchIcon size={14} weight="bold" className="text-primary" aria-hidden="true" />
                    {data.docsManagement.gitRepo}
                  </span>
                  <span className="badge badge-info badge-soft badge-xs">Webhook</span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-base-content/60">
                  <span className="font-mono" translate="no">
                    {data.docsManagement.gitBranch}
                  </span>
                  <span>{data.docsManagement.gitLastSync}</span>
                </div>
                <p className="border-t border-base-300 pt-2 text-[11px] leading-relaxed text-base-content/65">
                  Push updates on GitHub or GitLab to re-index <span translate="no">.md</span>,{" "}
                  <span translate="no">.mdx</span>, and <span translate="no">.txt</span> files automatically.
                </p>
              </div>
            )}
          </div>

          <p className="mt-4 border-t border-base-300 pt-3 text-[11px] text-base-content/55">
            Run multiple products on one server, each with isolated keys, origins, docs, and rate limits.
          </p>
        </article>

        {/* Card 3: Human Handoff (Slack & Discord) */}
        <article className="surface min-w-0 flex flex-col justify-between rounded-box p-5 shadow-xs lg:col-span-4">
          <div>
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-info" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-base-content">Slack &amp; Discord handoff</h3>
              </div>
              <span className="font-mono text-[11px] text-base-content/55" translate="no">
                {handoff.channel}
              </span>
            </div>

            <div className="space-y-2.5 rounded-field border border-base-300 bg-base-200/45 p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold text-base-content">{handoff.topic}</span>
              </div>
              <p className="leading-relaxed text-base-content/70">{handoff.summary}</p>
              <div className="flex items-center justify-between border-t border-base-300 pt-2 text-[11px] text-base-content/55">
                <span className="truncate">{handoff.visitor}</span>
                <span className="shrink-0 font-medium text-success">Consent recorded</span>
              </div>
            </div>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-base-content/65">
            Visitors click “Talk to a human” to share consent and escalate straight to Slack or Discord.
          </p>
        </article>

        {/* Card 4: Security & PII Redaction */}
        <article className="surface min-w-0 flex flex-col justify-between rounded-box p-5 shadow-xs lg:col-span-4">
          <div>
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheckIcon size={16} weight="bold" className="text-success" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-base-content">Privacy &amp; origin guard</h3>
              </div>
              <LockKeyIcon size={14} weight="bold" className="text-base-content/45" aria-hidden="true" />
            </div>

            <div className="space-y-2 rounded-field border border-base-300 bg-base-200/45 p-3 font-mono text-[10.5px] leading-relaxed" translate="no">
              <div className="text-base-content/55 line-through">{data.privacyCard.rawInput}</div>
              <div className="font-medium text-success">{data.privacyCard.storedInput}</div>
              <div className="border-t border-base-300 pt-2 text-warning">{data.privacyCard.blockedOrigin}</div>
            </div>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-base-content/65">
            Redacts emails, phones, cards, and keys before storage, enforces domain allowlists, and blocks injection attempts.
          </p>
        </article>

        {/* Card 5: Zero-DB Search Pipeline */}
        <article className="surface min-w-0 flex flex-col justify-between rounded-box p-5 shadow-xs lg:col-span-4">
          <div>
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <DatabaseIcon size={16} weight="bold" className="text-primary" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-base-content">Zero external vector DB</h3>
              </div>
              <span className="text-[11px] font-semibold tabular-nums text-primary">3 stages</span>
            </div>

            <ol className="space-y-2">
              {data.pipelineCard.steps.map((step, index) => (
                <li
                  key={step.label}
                  className="flex items-center justify-between gap-2 rounded-field border border-base-300 bg-base-200/45 px-3 py-2 text-xs"
                >
                  <span className="flex items-center gap-2 font-medium text-base-content">
                    <span className="grid h-5 w-5 place-items-center rounded-full bg-base-100 text-[10px] font-semibold tabular-nums text-primary border border-base-300">
                      {index + 1}
                    </span>
                    {step.label}
                  </span>
                  <span className="text-[11px] tabular-nums text-base-content/55">{step.detail}</span>
                </li>
              ))}
            </ol>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-base-content/65">
            Built-in SQLite FTS5 BM25 retrieval indexes Markdown headings cleanly without separate vector infrastructure.
          </p>
        </article>
      </div>
    </div>
  );
}

export function UseCaseExplorer() {
  const [activeId, setActiveId] = useState(siteConfig.useCases[0].id);
  const current = siteConfig.useCases.find((item) => item.id === activeId) || siteConfig.useCases[0];
  const ids = siteConfig.useCases.map((u) => u.id);

  return (
    <div className="grid gap-6 lg:grid-cols-[0.82fr_1.18fr] lg:items-start">
      <div
        className="flex flex-col gap-2"
        role="tablist"
        aria-label="Use cases"
        aria-orientation="vertical"
        onKeyDown={(e) => handleTabKeys(e, ids, current.id, setActiveId)}
      >
        {siteConfig.useCases.map((useCase) => {
          const selected = useCase.id === current.id;
          return (
            <button
              key={useCase.id}
              type="button"
              role="tab"
              tabIndex={selected ? 0 : -1}
              aria-selected={selected}
              onClick={() => setActiveId(useCase.id)}
              className={`group w-full cursor-pointer rounded-box border p-4 text-left transition-colors ${
                selected
                  ? "border-primary bg-base-100"
                  : "border-base-300 bg-base-100/50 hover:border-base-content/20 hover:bg-base-100"
              }`}
            >
              <span className="flex items-center justify-between gap-2">
                <strong className="text-sm font-semibold text-base-content">{useCase.title}</strong>
                <ArrowRightIcon
                  size={14}
                  weight="bold"
                  className={`transition-transform ${selected ? "translate-x-0 text-primary" : "-translate-x-1 text-base-content/35 opacity-0 group-hover:translate-x-0 group-hover:opacity-100"}`}
                  aria-hidden="true"
                />
              </span>
              <span className="mt-1 block text-xs leading-relaxed text-base-content/65">{useCase.summary}</span>
            </button>
          );
        })}
      </div>

      <div className="surface min-w-0 overflow-hidden rounded-box" role="tabpanel" aria-label={current.title}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 px-5 py-3">
          <span className="text-xs font-medium text-base-content/65">{current.title} · example</span>
          {current.source && (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-base-content/55">
              <BookOpenTextIcon size={13} aria-hidden="true" />
              Source: {current.source}
            </span>
          )}
        </div>

        <div className="space-y-4 p-5">
          <div className="flex justify-end">
            <div className="max-w-[85%] rounded-box rounded-br-sm bg-secondary px-4 py-2.5 text-[13px] font-medium leading-relaxed text-secondary-content">
              {current.sampleQuestion}
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <BrandLogo size="sm" shape="circle" />
            <div className="max-w-[88%] rounded-box rounded-tl-sm bg-base-200 px-4 py-3 text-[13px] leading-relaxed text-base-content">
              {current.sampleAnswer}
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-field border border-base-300 bg-base-100 px-3.5 py-3 text-xs leading-relaxed text-base-content/75">
            <TrendUpIcon size={15} weight="bold" className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
            <span>
              <strong className="font-semibold text-base-content">Outcome:</strong> {current.outcome}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
