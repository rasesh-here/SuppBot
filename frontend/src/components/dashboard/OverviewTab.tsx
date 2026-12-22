import {
  ArrowUpRightIcon,
  BookOpenTextIcon,
  ChartBarIcon,
  ChatCircleDotsIcon,
  CheckCircleIcon,
  CurrencyDollarIcon,
  PaperPlaneTiltIcon,
  ThumbsUpIcon,
} from "@phosphor-icons/react";
import { EmptyState, Panel, StatCard, StatusBadge, money, pct, scoreWidth, when, type Tab } from "./shared";

export default function OverviewTab({
  data,
  onOpenGap,
  onOpenHandoffs,
  onOpenQuestions,
}: {
  data: any;
  onOpenGap: (tab: Tab) => void;
  onOpenHandoffs: () => void;
  onOpenQuestions: () => void;
}) {
  const overview = data.overview;
  const series = data.series || [];
  const maxSeries = Math.max(1, ...series.map((point: any) => Number(point.questions || 0)));
  const maxGap = Math.max(1, ...(data.gaps || []).map((gap: any) => Number(gap.count || 0)));

  const resolution = [
    {
      label: "Answered",
      value: `${overview.answered} (${pct(overview.answerRate)})`,
      width: (overview.answered / Math.max(1, overview.questions)) * 100,
      bar: "bg-primary",
    },
    {
      label: "Likely resolved",
      value: `${overview.likelyResolved} (${pct(overview.likelyResolvedRate)})`,
      width: (overview.likelyResolved / Math.max(1, overview.conversations)) * 100,
      bar: "bg-success",
    },
    {
      label: "Missed",
      value: `${overview.missed} (${pct(overview.missedRate)})`,
      width: (overview.missed / Math.max(1, overview.questions)) * 100,
      bar: "bg-warning",
    },
    {
      label: "Human handoffs",
      value: `${overview.handoffs} / ${overview.conversations}`,
      width: (overview.handoffs / Math.max(1, overview.conversations)) * 100,
      bar: "bg-info",
    },
    {
      label: "Silent exits",
      value: `${overview.silentExits} chats`,
      width: (overview.silentExits / Math.max(1, overview.conversations)) * 100,
      bar: "bg-base-content/25",
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Questions"
          value={overview.questions}
          sub={`${overview.answered} answered · ${overview.missed} missed`}
          icon={ChatCircleDotsIcon}
        />
        <StatCard
          label="Answer rate"
          value={pct(overview.answerRate)}
          sub="answered with at least one citation"
          icon={CheckCircleIcon}
          tone="text-success"
        />
        <StatCard
          label="Helpful rate"
          value={overview.rated ? pct(overview.helpfulRate) : "n/a"}
          sub={overview.rated ? `n=${overview.rated} rated` : "no ratings yet"}
          icon={ThumbsUpIcon}
          tone="text-info"
        />
        <StatCard
          label="Estimated cost"
          value={money(overview.costUsd)}
          sub={`${overview.tokensIn + overview.tokensOut} tokens · p95 ${overview.p95LatencyMs} ms`}
          icon={CurrencyDollarIcon}
          tone="text-accent"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.35fr_0.85fr]">
        <Panel title="Daily activity" detail="Answered vs missed questions">
          {series.length ? (
            <>
              <div className="flex h-44 items-end gap-1.5" role="img" aria-label="Daily question volume">
                {series.map((point: any) => {
                  const total = Number(point.questions || 0);
                  const missed = Number(point.missed || 0);
                  const height = Math.max(3, Math.round((total / maxSeries) * 72));
                  const missedHeight = total ? Math.round((missed / total) * 100) : 0;
                  return (
                    <div
                      key={point.day}
                      title={`${point.day}: ${total} questions, ${missed} missed`}
                      className="group flex h-full max-w-[56px] flex-1 items-end"
                    >
                      <div
                        style={{ height: `${height}%` }}
                        className="relative w-full rounded-t bg-primary/85 transition-opacity group-hover:opacity-75"
                      >
                        <span
                          style={{ height: `${missedHeight}%` }}
                          className="absolute inset-x-0 bottom-0 rounded-t bg-warning/85"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-base-content/50">
                <span>{series[0].day}</span>
                <span className="inline-flex items-center gap-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-primary" aria-hidden="true" /> answered
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-warning" aria-hidden="true" /> missed
                  </span>
                </span>
                <span>{series[series.length - 1].day}</span>
              </div>
            </>
          ) : (
            <EmptyState
              icon={ChartBarIcon}
              title="Not enough data yet"
              action={
                <a
                  href="/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-xs btn-ghost border border-base-300 gap-1"
                >
                  Open the live widget
                  <ArrowUpRightIcon size={12} weight="bold" aria-hidden="true" />
                </a>
              }
            >
              Ask a few questions on your site and the daily activity will appear here.
            </EmptyState>
          )}
        </Panel>

        <Panel title="Resolution breakdown" detail={`${overview.conversations} conversations`}>
          <div className="space-y-3.5">
            {resolution.map((item) => (
              <div key={item.label}>
                <div className="mb-1.5 flex items-baseline justify-between gap-2 text-xs">
                  <span className="text-base-content/70">{item.label}</span>
                  <strong className="font-semibold text-base-content tabular-nums">{item.value}</strong>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-base-200">
                  <span
                    className={`block h-full rounded-full ${item.bar}`}
                    style={{ width: `${Math.min(100, Math.max(0, item.width))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Panel
          title="Needs attention"
          detail="Top knowledge gaps in this range"
          action={
            <button
              type="button"
              onClick={() => onOpenGap("gaps")}
              className="btn btn-xs btn-ghost gap-1 text-base-content/60 hover:text-base-content"
            >
              View all gaps
              <ArrowUpRightIcon size={12} weight="bold" aria-hidden="true" />
            </button>
          }
        >
          {(data.gaps || []).length ? (
            <div className="divide-y divide-base-300">
              {data.gaps.map((gap: any) => (
                <div key={gap.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-base-content">{gap.topic}</div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-base-200">
                      <span
                        className="block h-full rounded-full bg-primary"
                        style={{ width: scoreWidth(gap.count, maxGap) }}
                      />
                    </div>
                  </div>
                  <span className="w-7 text-right text-xs font-semibold tabular-nums text-base-content/70">
                    {gap.count}x
                  </span>
                  <StatusBadge status={gap.status} />
                </div>
              ))}
            </div>
          ) : (
            <EmptyState icon={BookOpenTextIcon} title="No open gaps">
              Missed questions will be grouped here so you can fix the docs.
            </EmptyState>
          )}
        </Panel>

        <Panel
          title="Recent handoffs"
          detail="Last conversations handed to a human"
          action={
            <button
              type="button"
              onClick={onOpenHandoffs}
              className="btn btn-xs btn-ghost gap-1 text-base-content/60 hover:text-base-content"
            >
              View all
              <ArrowUpRightIcon size={12} weight="bold" aria-hidden="true" />
            </button>
          }
        >
          {(data.handoffs || []).length ? (
            <div className="divide-y divide-base-300">
              {data.handoffs.map((row: any) => (
                <div key={row.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-base-content">{row.contact || "No contact"}</span>
                    <span className="shrink-0 text-[11px] text-base-content/50">{when(row.at)}</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-base-content/60">{row.summary}</p>
                  <div className="mt-1.5 flex items-center gap-1.5 text-[10.5px] text-base-content/50">
                    <span className="badge badge-soft badge-ghost badge-xs">{row.channel}</span>
                    <span>{row.reason}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={PaperPlaneTiltIcon}
              title="No handoffs yet"
              action={
                <button type="button" onClick={onOpenQuestions} className="btn btn-xs btn-ghost border border-base-300">
                  See what people ask
                </button>
              }
            >
              Handoff summaries will appear here when a visitor asks for a human.
            </EmptyState>
          )}
        </Panel>
      </div>
    </div>
  );
}
