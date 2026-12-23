import { ChartBarIcon, ChatCircleDotsIcon, CheckCircleIcon } from "@phosphor-icons/react";
import { EmptyState, Panel, StatCard, when } from "./shared";

export default function HealthTab({
  health,
  status,
  days,
  onPurge,
}: {
  health: any;
  status: any;
  days: number;
  onPurge: () => void;
}) {
  const usage = health.usageToday || { questions: 0 };
  const providers = status?.providers || {};

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <StatCard
          label="Questions today"
          value={usage.questions}
          sub="across all site conversations"
          icon={ChatCircleDotsIcon}
        />
        <StatCard
          label="Model"
          value={<span className="text-sm leading-snug">{status?.model?.name || "-"}</span>}
          sub={
            status?.startupCheck
              ? status.startupCheck.ok
                ? "Startup check passed"
                : "Startup check failed"
              : "Startup check not run"
          }
          icon={CheckCircleIcon}
          tone={status?.startupCheck?.ok === false ? "text-error" : "text-success"}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Panel title="Model usage" detail={`Token usage over the last ${days} days`}>
          {(health.usageByModel || []).length ? (
            <div className="overflow-x-auto">
              <table className="table table-sm w-full text-left text-xs">
                <thead>
                  <tr className="text-[11px] text-base-content/50">
                    <th className="bg-transparent">Model</th>
                    <th className="bg-transparent text-right">Questions</th>
                    <th className="bg-transparent text-right">Tokens in / out</th>
                  </tr>
                </thead>
                <tbody>
                  {health.usageByModel.map((m: any) => (
                    <tr key={m.model || "none"}>
                      <td className="font-mono text-[11px] text-base-content/75">{m.model || "none"}</td>
                      <td className="text-right tabular-nums">{m.questions}</td>
                      <td className="text-right tabular-nums text-base-content/60">
                        {m.tokens_in} / {m.tokens_out}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon={ChartBarIcon} title="No model usage recorded yet">
              Usage will appear after your first answered questions.
            </EmptyState>
          )}
        </Panel>

        <Panel title="Providers" detail="Configured LLM providers in priority order">
          <div className="flex flex-wrap gap-2">
            {Object.keys(providers).length ? (
              Object.keys(providers).map((name) => (
                <span
                  key={name}
                  className={`badge badge-soft badge-sm gap-1.5 text-[11px] ${
                    providers[name].configured ? "badge-success" : "badge-ghost text-base-content/50"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${providers[name].configured ? "bg-success" : "bg-base-content/25"}`}
                    aria-hidden="true"
                  />
                  {name}
                </span>
              ))
            ) : (
              <span className="text-xs text-base-content/55">No provider configuration returned.</span>
            )}
          </div>
          <div className="mt-5 border-t border-base-300 pt-4">
            <h3 className="text-xs font-medium text-base-content">System events</h3>
            {(health.events || []).length ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {health.events.map((ev: any) => (
                  <span key={ev.type} className="badge badge-soft badge-ghost badge-sm gap-1 text-[11px]">
                    {ev.type} <strong className="font-semibold">{ev.count}</strong>
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-1.5 text-xs text-base-content/55">No system errors or events recorded.</p>
            )}
          </div>
        </Panel>
      </div>

      <Panel title="Recent errors" detail="Model and webhook problems">
        {(health.errors || []).length ? (
          <div className="overflow-x-auto">
            <table className="table table-sm w-full text-left text-xs">
              <thead>
                <tr className="text-[11px] text-base-content/50">
                  <th className="bg-transparent">When</th>
                  <th className="bg-transparent">Type</th>
                  <th className="bg-transparent">Detail</th>
                </tr>
              </thead>
              <tbody>
                {(health.errors || []).slice(0, 20).map((err: any, index: number) => (
                  <tr key={index}>
                    <td className="whitespace-nowrap text-[11px] text-base-content/55">{when(err.at)}</td>
                    <td>
                      <span className="badge badge-soft badge-error badge-sm text-[10.5px]">{err.type}</span>
                    </td>
                    <td className="max-w-[520px] font-mono text-[10.5px] break-all text-base-content/65">
                      {typeof err.payload === "string" ? err.payload : JSON.stringify(err.payload)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon={CheckCircleIcon} title="No errors recorded">
            Model and webhook errors will appear here.
          </EmptyState>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-base-300 pt-4">
          <div>
            <div className="text-xs font-medium text-base-content">Data retention</div>
            <p className="mt-0.5 text-[11px] text-base-content/55">
              Raw questions are deleted after {status?.retentionDays ?? "-"} days.
            </p>
          </div>
          <button
            type="button"
            onClick={onPurge}
            className="btn btn-sm btn-ghost border border-error/25 text-error hover:bg-error/10"
          >
            Run retention purge
          </button>
        </div>
      </Panel>
    </div>
  );
}
