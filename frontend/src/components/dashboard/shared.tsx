import type React from "react";
import {
  BookOpenTextIcon,
  ChartBarIcon,
  ChatCircleDotsIcon,
  CurrencyDollarIcon,
  GearSixIcon,
  MagnifyingGlassIcon,
  PaperPlaneTiltIcon,
  PencilSimpleIcon,
  SquaresFourIcon,
  ThumbsDownIcon,
} from "@phosphor-icons/react";

export type Tab =
  | "overview"
  | "questions"
  | "gaps"
  | "weak"
  | "docs"
  | "manage-docs"
  | "handoffs"
  | "health"
  | "settings";

export type ModalType = "doc" | "site" | "embed" | "confirm" | "gap" | "conversation";

export const TAB_META: Record<Tab, { title: string; subtitle: string }> = {
  overview: { title: "Overview", subtitle: "Support health at a glance" },
  questions: { title: "What people ask", subtitle: "Real questions grouped by wording" },
  gaps: { title: "Knowledge gaps", subtitle: "What your docs are missing" },
  weak: { title: "Weak answers", subtitle: "Answers that need another look" },
  docs: { title: "Docs performance", subtitle: "Which sections get cited and which don't" },
  "manage-docs": { title: "Manage docs", subtitle: "Write, sync and index your documentation" },
  handoffs: { title: "Handoffs", subtitle: "Where conversations reach a human" },
  health: { title: "Health & cost", subtitle: "Spend, models and system events" },
  settings: { title: "Apps & settings", subtitle: "Linked products, origins and embed code" },
};

export const NAV_GROUPS: { label: string; items: [Tab, string, any][] }[] = [
  {
    label: "Analytics",
    items: [
      ["overview", "Overview", SquaresFourIcon],
      ["questions", "Questions", ChatCircleDotsIcon],
      ["gaps", "Knowledge gaps", BookOpenTextIcon],
      ["weak", "Weak answers", ThumbsDownIcon],
      ["docs", "Docs performance", ChartBarIcon],
    ],
  },
  {
    label: "Operations",
    items: [
      ["manage-docs", "Manage docs", PencilSimpleIcon],
      ["handoffs", "Handoffs", PaperPlaneTiltIcon],
      ["health", "Health & cost", CurrencyDollarIcon],
      ["settings", "Apps & settings", GearSixIcon],
    ],
  },
];

export const ALL_TABS: Tab[] = [
  "overview",
  "questions",
  "gaps",
  "weak",
  "docs",
  "manage-docs",
  "handoffs",
  "health",
  "settings",
];

export function pct(value: any) {
  return value === null || value === undefined ? "n/a" : `${(Number(value) * 100).toFixed(1)}%`;
}

export function money(value: any) {
  const n = Number(value || 0);
  return `$${n.toFixed(n < 0.01 && n > 0 ? 5 : 2)}`;
}

export function when(ms: any) {
  if (!ms) return "-";
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString();
  }
}

export function day(ms: any) {
  if (!ms) return "-";
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

export function scoreWidth(value: number, max: number) {
  return `${Math.min(100, Math.max(4, Math.round((value / Math.max(1, max)) * 100)))}%`;
}

export function ReasonBadge({ reason }: { reason?: string | null }) {
  if (!reason) {
    return <span className="badge badge-soft badge-success badge-sm whitespace-nowrap text-[10.5px]">answered</span>;
  }
  const tone: Record<string, string> = {
    low_retrieval: "badge-error",
    model_fallback: "badge-warning",
    thumbs_down: "badge-error",
    rephrased: "badge-warning",
    handoff_requested: "badge-info",
    no_citation: "badge-warning",
  };
  return (
    <span className={`badge badge-soft badge-sm whitespace-nowrap text-[10.5px] ${tone[reason] || "badge-ghost"}`}>
      {reason.replace(/_/g, " ")}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const tone =
    status === "open"
      ? "badge-warning"
      : status === "drafted" || status === "fixed"
        ? "badge-info"
        : status === "verified"
          ? "badge-success"
          : "badge-ghost";
  return <span className={`badge badge-soft badge-sm text-[10.5px] ${tone}`}>{status}</span>;
}

export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: any;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-5 py-12 text-center">
      <span className="grid h-10 w-10 place-items-center rounded-field border border-base-300 bg-base-200 text-base-content/50">
        <Icon size={19} weight="regular" aria-hidden="true" />
      </span>
      <p className="mt-3 text-sm font-medium text-base-content">{title}</p>
      {children && <p className="mt-1 max-w-[42ch] text-xs leading-relaxed text-base-content/60">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  tone = "text-primary",
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon: any;
  tone?: string;
}) {
  return (
    <div className="rounded-box border border-base-300 bg-base-100 p-4">
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-medium text-base-content/60">{label}</span>
        <span className={`grid h-7 w-7 place-items-center rounded-field bg-base-200 ${tone}`} aria-hidden="true">
          <Icon size={15} weight="bold" />
        </span>
      </div>
      <div className="mt-2 text-2xl font-semibold tracking-tight text-base-content tabular-nums">{value}</div>
      {sub && <div className="mt-1 text-[11px] leading-relaxed text-base-content/55">{sub}</div>}
    </div>
  );
}

export function Panel({
  title,
  detail,
  action,
  children,
  className = "",
}: {
  title: string;
  detail?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-box border border-base-300 bg-base-100 p-5 ${className}`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-base-content">{title}</h2>
          {detail && <p className="mt-0.5 text-xs text-base-content/55">{detail}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children}
    </section>
  );
}

export function Controls({
  search,
  onSearch,
  filter,
  right,
}: {
  search: string;
  onSearch: (value: string) => void;
  filter?: { value: string; onChange: (value: string) => void; options: [string, string][] };
  right?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <label className="input input-sm w-full max-w-[240px] border-base-300 bg-base-200 text-xs">
        <MagnifyingGlassIcon size={14} className="text-base-content/45" aria-hidden="true" />
        <input
          type="search"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="Search questions..."
          aria-label="Search questions"
        />
      </label>
      {filter && (
        <div className="join border border-base-300 bg-base-200 p-0.5">
          {filter.options.map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => filter.onChange(value)}
              className={`btn btn-xs join-item ${filter.value === value ? "btn-primary" : "btn-ghost text-base-content/65"}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {right && <div className="ml-auto flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}
