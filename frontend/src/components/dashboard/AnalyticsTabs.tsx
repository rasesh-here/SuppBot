import {
  ArrowsClockwiseIcon,
  BookOpenTextIcon,
  ChartBarIcon,
  ChatCircleDotsIcon,
  CodeIcon,
  PaperPlaneTiltIcon,
  PencilSimpleIcon,
  PlusIcon, 
  ThumbsUpIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { Controls, EmptyState, Panel, ReasonBadge, day, scoreWidth, when } from "./shared";

export function QuestionsTab({
  days,
  totalRows,
  groupedQuestions,
  search,
  onSearch,
  questionFilter,
  onFilter,
}: {
  days: number;
  totalRows: number;
  groupedQuestions: { text: string; count: number; answered: number; missed: number; lastSeen: number }[];
  search: string;
  onSearch: (v: string) => void;
  questionFilter: "all" | "answered" | "missed";
  onFilter: (v: "all" | "answered" | "missed") => void;
}) {
  return (
    <Panel
      title="What people ask"
      detail={`Grouped by question text over the last ${days} days. Showing ${groupedQuestions.length} unique of ${totalRows} total.`}
    >
      <Controls
        search={search}
        onSearch={onSearch}
        filter={{
          value: questionFilter,
          onChange: (value) => onFilter(value as "all" | "answered" | "missed"),
          options: [
            ["all", "All"],
            ["answered", "Answered"],
            ["missed", "Missed"],
          ],
        }}
      />
      {groupedQuestions.length ? (
        <div className="overflow-x-auto">
          <table className="table table-sm w-full text-left text-xs">
            <thead>
              <tr className="text-[11px] text-base-content/50">
                <th className="bg-transparent">Question</th>
                <th className="bg-transparent text-right">Asked</th>
                <th className="bg-transparent">Split</th>
                <th className="bg-transparent text-right">Last asked</th>
              </tr>
            </thead>
            <tbody>
              {groupedQuestions.map((q) => (
                <tr key={q.text}>
                  <td className="max-w-[460px] font-medium whitespace-normal text-base-content">{q.text}</td>
                  <td className="text-right font-semibold tabular-nums text-base-content">{q.count}x</td>
                  <td>
                    <div className="flex min-w-[150px] items-center gap-2">
                      <div className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-base-200">
                        <span
                          className="h-full bg-success"
                          style={{ width: `${Math.round((q.answered / Math.max(1, q.count)) * 100)}%` }}
                        />
                        <span
                          className="h-full bg-warning"
                          style={{ width: `${Math.round((q.missed / Math.max(1, q.count)) * 100)}%` }}
                        />
                      </div>
                      <span className="w-16 text-right text-[11px] text-base-content/55 tabular-nums">
                        {q.answered} / {q.missed}
                      </span>
                    </div>
                  </td>
                  <td className="text-right whitespace-nowrap text-[11px] text-base-content/55">{day(q.lastSeen)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState icon={ChatCircleDotsIcon} title="No matching questions">
          {search || questionFilter !== "all"
            ? "Try clearing the search or switching the filter."
            : "Questions will appear here once visitors start chatting."}
        </EmptyState>
      )}
    </Panel>
  );
}

export function GapsTab({
  allRows,
  filteredGaps,
  gapFilter,
  onGapFilter,
  gapCounts,
  onChangeStatus,
  onOpenDetails,
}: {
  allRows: any[];
  filteredGaps: any[];
  gapFilter: string;
  onGapFilter: (v: string) => void;
  gapCounts: Record<string, number>;
  onChangeStatus: (id: string, status: string) => void;
  onOpenDetails: (id: string) => void;
}) {
  const maxGap = Math.max(...filteredGaps.map((g: any) => g.count || 0), 1);
  return (
    <Panel
      title="Knowledge gaps"
      detail={
        allRows.length < 5
          ? "Not enough data yet. Treat this as a hint, not a report."
          : "Grouped from missed questions and ranked by frequency x recency."
      }
      action={
        <select
          aria-label="Filter gaps by status"
          value={gapFilter}
          onChange={(e) => onGapFilter(e.target.value)}
          className="select select-sm border-base-300 bg-base-200 text-xs"
        >
          {[
            ["all", "All"],
            ["open", "Open"],
            ["drafted", "Drafted"],
            ["fixed", "Fixed"],
            ["verified", "Verified"],
          ].map(([value, label]) => (
            <option key={value} value={value}>
              {label} ({gapCounts[value] || 0})
            </option>
          ))}
        </select>
      }
    >
      {filteredGaps.length ? (
        <div className="overflow-x-auto">
          <table className="table table-sm w-full text-left text-xs">
            <thead>
              <tr className="text-[11px] text-base-content/50">
                <th className="bg-transparent">Topic</th>
                <th className="bg-transparent text-right">Misses</th>
                <th className="bg-transparent">Status</th>
                <th className="bg-transparent">Suggested location</th>
                <th className="bg-transparent">Last seen</th>
                <th className="bg-transparent text-right">Samples</th>
              </tr>
            </thead>
            <tbody>
              {filteredGaps.map((gap: any) => (
                <tr key={gap.id}>
                  <td className="max-w-[230px] font-medium whitespace-normal text-base-content">
                    <div>{gap.topic}</div>
                    <div className="mt-0.5 text-[11px] font-normal text-base-content/50">
                      First seen {day(gap.first_seen)}
                    </div>
                  </td>
                  <td className="text-right">
                    <div className="font-semibold tabular-nums text-base-content">{gap.count}x</div>
                    <div className="mt-1 ml-auto h-1.5 w-16 overflow-hidden rounded-full bg-base-200">
                      <span className="block h-full rounded-full bg-primary" style={{ width: scoreWidth(gap.count, maxGap) }} />
                    </div>
                  </td>
                  <td>
                    <select
                      aria-label={`Status for ${gap.topic}`}
                      value={gap.status}
                      onChange={(e) => onChangeStatus(gap.id, e.target.value)}
                      className="select select-xs min-h-8 border-base-300 bg-base-200 text-[11px]"
                    >
                      {["open", "drafted", "fixed", "verified"].map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="max-w-[220px] text-[11px] whitespace-normal text-base-content/60">
                    {gap.suggested_location || "-"}
                  </td>
                  <td className="whitespace-nowrap text-[11px] text-base-content/55">{day(gap.last_seen)}</td>
                  <td className="text-right">
                    <button
                      type="button"
                      onClick={() => onOpenDetails(gap.id)}
                      className="btn btn-xs btn-ghost border border-base-300 gap-1"
                    >
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          icon={BookOpenTextIcon}
          title={allRows.length ? "No gaps with this status" : "No gaps yet"}
          action={
            allRows.length ? (
              <button type="button" onClick={() => onGapFilter("all")} className="btn btn-xs btn-ghost border border-base-300">
                Show all gaps
              </button>
            ) : undefined
          }
        >
          Gaps appear when questions are missed or rated down. Rebuild after adding new questions.
        </EmptyState>
      )}
    </Panel>
  );
}

export function WeakTab({ rows, onOpenConversation }: { rows: any[]; onOpenConversation: (id: string) => void }) {
  return (
    <Panel title="Where answers are weak" detail="Thumbs-down, rephrased questions, handoffs after an answer and answers without a citation.">
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="table table-sm w-full text-left text-xs">
            <thead>
              <tr className="text-[11px] text-base-content/50">
                <th className="bg-transparent">Question</th>
                <th className="bg-transparent">Reason</th>
                <th className="bg-transparent text-right">Confidence</th>
                <th className="bg-transparent">Page</th>
                <th className="bg-transparent text-right">Chat</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((q: any) => (
                <tr key={q.id}>
                  <td className="max-w-[360px]">
                    <div className="font-medium whitespace-normal text-base-content">{q.text_redacted}</div>
                    <div className="mt-0.5 text-[11px] text-base-content/50">
                      {when(q.asked_at)}
                      {q.feedback === 1 ? " · Helpful" : q.feedback === -1 ? " · Not helpful" : ""}
                    </div>
                  </td>
                  <td><ReasonBadge reason={q.miss_reason} /></td>
                  <td className="text-right tabular-nums text-base-content/70">
                    {q.confidence === null ? "-" : Number(q.confidence).toFixed(2)}
                  </td>
                  <td className="max-w-[170px] truncate text-[11px] text-base-content/55">{q.page_url || "-"}</td>
                  <td className="text-right">
                    <button
                      type="button"
                      onClick={() => onOpenConversation(q.conversation_id)}
                      disabled={!q.conversation_id}
                      className="btn btn-xs btn-ghost border border-base-300"
                    >
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState icon={ThumbsUpIcon} title="No weak answers in this range">
          Nice. Ratings and handoffs will show up here when answers need attention.
        </EmptyState>
      )}
    </Panel>
  );
}

export function DocsTab({
  rows,
  neverCited,
  onNeverCited,
}: {
  rows: any[];
  neverCited: boolean;
  onNeverCited: (v: boolean) => void;
}) {
  const maxCites = Math.max(...rows.map((r: any) => r.citations || 0), 1);
  return (
    <Panel
      title="Docs performance"
      detail="Which sections get cited, which never do, and which get rated down."
      action={
        <label className="flex cursor-pointer items-center gap-2 text-xs text-base-content/65">
          <input
            type="checkbox"
            checked={neverCited}
            onChange={(e) => onNeverCited(e.target.checked)}
            className="toggle toggle-sm border-base-300"
          />
          Never cited only
        </label>
      }
    >
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="table table-sm w-full text-left text-xs">
            <thead>
              <tr className="text-[11px] text-base-content/50">
                <th className="bg-transparent">Heading</th>
                <th className="bg-transparent">Source</th>
                <th className="bg-transparent text-right">Citations</th>
                <th className="bg-transparent text-right">Down</th>
                <th className="bg-transparent">Signal</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row: any) => {
                const signal = !row.citations ? (
                  <span className="badge badge-soft badge-ghost badge-sm whitespace-nowrap text-[10.5px] text-base-content/60">
                    never cited
                  </span>
                ) : row.thumbs_down > 0 ? (
                  <span className="badge badge-soft badge-error badge-sm whitespace-nowrap text-[10.5px]">rated down</span>
                ) : (
                  <span className="badge badge-soft badge-success badge-sm whitespace-nowrap text-[10.5px]">healthy</span>
                );
                return (
                  <tr key={row.id}>
                    <td className="max-w-[360px] font-medium whitespace-normal text-base-content">
                      {row.heading_path || "(no heading)"}
                    </td>
                    <td className="max-w-[200px] truncate text-[11px] text-base-content/55">{row.source_url || row.source}</td>
                    <td className="text-right">
                      <div className="font-semibold tabular-nums text-base-content">{row.citations}</div>
                      <div className="mt-1 ml-auto h-1.5 w-16 overflow-hidden rounded-full bg-base-200">
                        <span className="block h-full rounded-full bg-primary" style={{ width: scoreWidth(row.citations, maxCites) }} />
                      </div>
                    </td>
                    <td className="text-right tabular-nums text-base-content/65">{row.thumbs_down}</td>
                    <td>{signal}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState icon={ChartBarIcon} title={neverCited ? "Every indexed section has been cited" : "No indexed docs yet"}>
          {neverCited ? "Turn the filter off to see all sections." : "Add docs in Manage docs to see performance here."}
        </EmptyState>
      )}
    </Panel>
  );
}

export function ManageDocsTab({
  data,
  onSync,
  onEdit,
  onReprocess,
  onDelete,
}: {
  data: any;
  onSync: () => void;
  onEdit: (row?: any) => void;
  onReprocess: (slug: string) => void;
  onDelete: (row: any) => void;
}) {
  const rows = data.rows || [];
  return (
    <Panel
      title="Manage docs"
      detail={
        data.git
          ? `Synced from ${data.git.repo} (${data.git.branch}${data.git.dir ? `/${data.git.dir}` : ""}).`
          : "Edit Markdown docs directly. Saving updates the search index immediately."
      }
      action={
        data.git ? (
          <button type="button" onClick={onSync} className="btn btn-sm btn-primary gap-1.5 font-semibold">
            <ArrowsClockwiseIcon size={14} weight="bold" aria-hidden="true" />
            Sync Git now
          </button>
        ) : (
          <button type="button" onClick={() => onEdit()} className="btn btn-sm btn-primary gap-1.5 font-semibold">
            <PlusIcon size={14} weight="bold" aria-hidden="true" />
            New doc
          </button>
        )
      }
    >
      <div className="mb-4 flex flex-wrap items-center gap-2 text-[11px] text-base-content/55">
        <span className="badge badge-soft badge-ghost badge-sm text-[10.5px]">{data.docsMode || "in-app"}</span>
        <span>Supported files: .md, .mdx, .txt</span>
      </div>
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="table table-sm w-full text-left text-xs">
            <thead>
              <tr className="text-[11px] text-base-content/50">
                <th className="bg-transparent">Document</th>
                <th className="bg-transparent">Source</th>
                <th className="bg-transparent">Index</th>
                <th className="bg-transparent">Updated</th>
                <th className="bg-transparent text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r: any) => (
                <tr key={r.slug}>
                  <td className="max-w-[280px]">
                    <div className="font-medium text-base-content">{r.title}</div>
                    <div className="mt-0.5 font-mono text-[10.5px] text-base-content/45">{r.slug}</div>
                  </td>
                  <td>
                    <span className="badge badge-soft badge-ghost badge-sm text-[10.5px]">{r.source_mode || "in-app"}</span>
                  </td>
                  <td>
                    {r.chunks > 0 ? (
                      <span className="badge badge-soft badge-success badge-sm whitespace-nowrap text-[10.5px]">{r.chunks} chunks</span>
                    ) : (
                      <span className="badge badge-soft badge-warning badge-sm whitespace-nowrap text-[10.5px]">unindexed</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap text-[11px] text-base-content/55">{when(r.updated_at)}</td>
                  <td className="text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button type="button" onClick={() => onEdit(r)} className="btn btn-xs btn-ghost border border-base-300 gap-1">
                        <PencilSimpleIcon size={12} weight="bold" aria-hidden="true" />
                        {r.source_mode === "git" ? "View" : "Edit"}
                      </button>
                      <button type="button" onClick={() => onReprocess(r.slug)} className="btn btn-xs btn-ghost border border-base-300 gap-1">
                        <ArrowsClockwiseIcon size={12} weight="bold" aria-hidden="true" />
                        Reprocess
                      </button>
                      {r.source_mode !== "git" && (
                        <button
                          type="button"
                          onClick={() => onDelete(r)}
                          className="btn btn-xs btn-ghost border border-error/25 text-error hover:bg-error/10 gap-1"
                        >
                          <TrashIcon size={12} weight="bold" aria-hidden="true" />
                          Delete
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          icon={BookOpenTextIcon}
          title="No documents yet"
          action={
            !data.git ? (
              <button type="button" onClick={() => onEdit()} className="btn btn-sm btn-primary gap-1.5">
                <PlusIcon size={14} weight="bold" aria-hidden="true" />
                Add your first doc
              </button>
            ) : undefined
          }
        >
          Add a Markdown file or paste text. Chunks keep headings and anchors for citations.
        </EmptyState>
      )}
    </Panel>
  );
}

export function HandoffsTab({ rows, onOpenConversation }: { rows: any[]; onOpenConversation: (id: string) => void }) {
  return (
    <Panel title="Handoffs" detail="Every request for a human, with the summary that was delivered.">
      {rows.length ? (
        <div className="divide-y divide-base-300">
          {rows.map((row: any) => (
            <div key={row.id} className="py-4 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-base-content">{row.contact || "No contact"}</span>
                    <span className="badge badge-soft badge-ghost badge-sm text-[10.5px]">{row.channel}</span>
                    <span className="badge badge-soft badge-info badge-sm text-[10.5px]">{row.reason}</span>
                  </div>
                  <div className="mt-1 text-[11px] text-base-content/50">
                    {when(row.at)} · {row.status}
                  </div>
                </div>
                {row.conversation_id && (
                  <button
                    type="button"
                    onClick={() => onOpenConversation(row.conversation_id)}
                    className="btn btn-xs btn-ghost border border-base-300 gap-1"
                  >
                    <ChatCircleDotsIcon size={13} aria-hidden="true" />
                    View chat
                  </button>
                )}
              </div>
              <p className="mt-2.5 max-w-[85ch] text-xs leading-relaxed whitespace-pre-wrap text-base-content/70">
                {row.summary}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState icon={PaperPlaneTiltIcon} title="No handoffs yet">
          When a visitor asks for a human, the request and summary will appear here. Set SLACK_WEBHOOK_URL or DISCORD_WEBHOOK_URL in root .env.
        </EmptyState>
      )}
    </Panel>
  );
}

export function SettingsTab({
  sites,
  onNewSite,
  onEmbed,
  onEdit,
  onDelete,
}: {
  sites: any[];
  onNewSite: () => void;
  onEmbed: (s: any) => void;
  onEdit: (s: any) => void;
  onDelete: (s: any) => void;
}) {
  return (
    <Panel
      title="Linked apps & settings"
      detail="Manage connected products, origins, widget tokens and docs modes. Stored in SQLite (suppbot.db)."
      action={
        <button type="button" onClick={onNewSite} className="btn btn-sm btn-primary gap-1.5 font-semibold">
          <PlusIcon size={14} weight="bold" aria-hidden="true" />
          Add app
        </button>
      }
    >
      <div className="overflow-x-auto">
        <table className="table table-sm w-full text-left text-xs">
          <thead>
            <tr className="text-[11px] text-base-content/50">
              <th className="bg-transparent">App</th>
              <th className="bg-transparent">Status</th>
              <th className="bg-transparent">Mode &amp; origins</th>
              <th className="bg-transparent text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {sites.map((s) => (
              <tr key={s.id}>
                <td>
                  <div className="font-medium text-base-content">{s.name}</div>
                  <div className="mt-0.5 font-mono text-[10.5px] text-base-content/45">{s.id}</div>
                </td>
                <td>
                  {s.chunkCount > 0 ? (
                    <span className="badge badge-soft badge-success badge-sm whitespace-nowrap text-[10.5px]">
                      {s.docCount} docs · {s.chunkCount} chunks
                    </span>
                  ) : (
                    <span className="badge badge-soft badge-warning badge-sm whitespace-nowrap text-[10.5px]">
                      no docs indexed
                    </span>
                  )}
                </td>
                <td>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="badge badge-soft badge-ghost badge-sm text-[10.5px]">{s.docsMode || "in-app"}</span>
                    <span className="max-w-[260px] truncate text-[11px] text-base-content/55">
                      {(s.origins || []).join(", ")}
                    </span>
                  </div>
                </td>
                <td className="text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-1">
                    <button type="button" onClick={() => onEmbed(s)} className="btn btn-xs btn-ghost border border-base-300 gap-1">
                      <CodeIcon size={12} weight="bold" aria-hidden="true" />
                      Embed
                    </button>
                    <button type="button" onClick={() => onEdit(s)} className="btn btn-xs btn-ghost border border-base-300 gap-1">
                      <PencilSimpleIcon size={12} weight="bold" aria-hidden="true" />
                      Edit
                    </button>
                    {sites.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDelete(s)}
                        className="btn btn-xs btn-ghost border border-error/25 text-error hover:bg-error/10 gap-1"
                      >
                        <TrashIcon size={12} weight="bold" aria-hidden="true" />
                        Delete
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
