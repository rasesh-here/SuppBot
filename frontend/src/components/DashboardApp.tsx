import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRightIcon,
  ArrowsClockwiseIcon,
  CheckCircleIcon,
  GithubLogoIcon,
  ListIcon,
  MoonIcon,
  SignOutIcon,
  SunIcon,
  WarningCircleIcon,
  XIcon,
} from "@phosphor-icons/react";
import BrandLogo from "./BrandLogo";
import KofiSupport from "./KofiSupport";
import { siteConfig } from "../config/site";
import { toggleTheme } from "../lib/theme";
import { ALL_TABS, NAV_GROUPS, TAB_META, type ModalType, type Tab } from "./dashboard/shared";
import OverviewTab from "./dashboard/OverviewTab";
import HealthTab from "./dashboard/HealthTab";
import {
  DocsTab,
  GapsTab,
  HandoffsTab,
  ManageDocsTab,
  QuestionsTab,
  SettingsTab,
  WeakTab,
} from "./dashboard/AnalyticsTabs";
import DashboardModal from "./dashboard/Modals";
import SiteSwitcher from "./dashboard/SiteSwitcher";

export default function DashboardApp() {
  const [site, setSite] = useState("");
  const [sites, setSites] = useState<any[]>([]);
  const [days, setDays] = useState(30);
  const [tab, setTab] = useState<Tab>("overview");
  const [loading, setLoading] = useState(true);
  const [authChecked, setAuthChecked] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [data, setData] = useState<any>(null);
  const [search, setSearch] = useState("");
  const [questionFilter, setQuestionFilter] = useState<"all" | "answered" | "missed">("all");
  const [gapFilter, setGapFilter] = useState("all");
  const [neverCited, setNeverCited] = useState(false);
  const [navOpen, setNavOpen] = useState(false);

  const [modal, setModal] = useState<{ title: string; type: ModalType; payload: any } | null>(null);
  const [docForm, setDocForm] = useState({ title: "", slug: "", sourceUrl: "", content: "", readOnly: false });
  const [siteForm, setSiteForm] = useState({
    name: "",
    origins: "",
    docsMode: "in-app",
    repo: "",
    branch: "main",
    dir: "docs",
    docTitle: "",
    docContent: "",
    docFilename: "",
    modelProvider: "groq",
    modelName: "openai/gpt-oss-20b",
    dailyBudgetUsd: "5",
    perIpPerHour: "30",
    widgetTitle: "",
    widgetWelcome: "",
    primaryColor: "#2563eb",
    position: "bottom-right",
    handoffEnabled: true,
    contactConsentRequired: true,
  });
  const [modalError, setModalError] = useState("");
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [embedTab, setEmbedTab] = useState<"html" | "vite" | "sveltekit" | "nextjs" | "nuxt" | "astro">("html");
  const [bgDocStatus, setBgDocStatus] = useState<{ state: "processing" | "ready" | "error"; message: string } | null>(
    null
  );

  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (modal) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [modal]);

  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setNavOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [navOpen]);

  function closeModal() {
    setModalError("");
    setModal(null);
  }

  async function api(path: string, options: RequestInit = {}) {
    const res = await fetch(path, { credentials: "same-origin", ...options });
    if (res.status === 401 && typeof window !== "undefined") {
      const next = `${window.location.pathname}${window.location.search}`;
      window.location.replace(`/login?next=${encodeURIComponent(next)}`);
      throw new Error("Redirecting to sign in...");
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.message || json.error || `HTTP ${res.status}`);
    return json;
  }

  function qs(extra: Record<string, string> = {}) {
    return new URLSearchParams({ site, days: String(days), ...extra }).toString();
  }

  async function refreshSites(preferredSiteId?: string) {
    const res = await api("/api/admin/sites");
    const list = res.sites || [];
    setSites(list);
    if (preferredSiteId && list.some((s: any) => s.id === preferredSiteId)) {
      setSite(preferredSiteId);
    } else if (!site || !list.some((s: any) => s.id === site)) {
      setSite(list[0]?.id || "");
    }
    return list;
  }

  async function boot() {
    try {
      const params = new URLSearchParams(window.location.search);
      const res = await api("/api/admin/sites");
      const list = res.sites || [];
      setSites(list);
      const initialSite = params.get("site");
      const chosen = list.some((s: any) => s.id === initialSite) ? initialSite! : list[0]?.id || "";
      if (params.get("days")) setDays(Number(params.get("days")));
      const tabParam = params.get("tab") as Tab | null;
      if (tabParam && ALL_TABS.includes(tabParam)) setTab(tabParam);
      setSite(chosen);
      setAuthChecked(true);
    } catch (err: any) {
      if (err?.message === "Redirecting to sign in...") return;
      setAuthChecked(true);
      setError(err.message);
      setLoading(false);
    }
  }

  async function loadTab() {
    if (!site) return;
    setLoading(true);
    setError("");
    try {
      if (tab === "overview") {
        const [overview, series, status, gaps, handoffs] = await Promise.all([
          api(`/api/admin/overview?${qs()}`),
          api(`/api/admin/series?${qs()}`),
          api(`/api/admin/status?${qs()}`),
          api(`/api/admin/gaps?${qs({ limit: "5" })}`),
          api(`/api/admin/handoffs?${qs({ limit: "5" })}`),
        ]);
        setData({ overview, series: series.series || [], status, gaps: gaps.rows || [], handoffs: handoffs.rows || [] });
      } else if (tab === "questions") {
        setData(await api(`/api/admin/questions?${qs({ limit: "500" })}`));
      } else if (tab === "gaps") {
        setData(await api(`/api/admin/gaps?${qs({ limit: "200" })}`));
      } else if (tab === "weak") {
        setData(await api(`/api/admin/weak?${qs({ limit: "200" })}`));
      } else if (tab === "docs") {
        setData(await api(`/api/admin/docs?${qs({ limit: "300" })}${neverCited ? "&neverCited=1" : ""}`));
      } else if (tab === "manage-docs") {
        setData(await api(`/api/admin/inapp-docs?site=${encodeURIComponent(site)}`));
      } else if (tab === "handoffs") {
        setData(await api(`/api/admin/handoffs?${qs({ limit: "200" })}`));
      } else if (tab === "settings") {
        const res = await api("/api/admin/sites");
        setSites(res.sites || []);
        setData({ settings: true });
      } else if (tab === "health") {
        const [health, status] = await Promise.all([
          api(`/api/admin/health?${qs()}`),
          api(`/api/admin/status?${qs()}`),
        ]);
        setData({ health, status });
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    boot();
  }, []);

  useEffect(() => {
    if (!site) return;
    const p = new URLSearchParams({ site, days: String(days), tab });
    window.history.replaceState(null, "", `?${p.toString()}`);
    loadTab();
  }, [site, days, tab, neverCited]);

  function selectTab(next: Tab) {
    setTab(next);
    setNavOpen(false);
    setError("");
    setNotice("");
    setSearch("");
  }

  async function signOut() {
    try {
      await api("/api/admin/logout", { method: "POST" });
    } catch {}
    window.location.href = "/login";
  }

  async function openGapDetails(id: string) {
    try {
      const res = await api(`/api/admin/gaps/${encodeURIComponent(id)}?site=${encodeURIComponent(site)}`);
      setModalError("");
      setModal({ title: `Gap: ${res.gap.topic}`, type: "gap", payload: res });
    } catch (err: any) {
      setError(err.message || "Could not load gap samples.");
    }
  }

  async function openConversation(id: string) {
    if (!id) return;
    try {
      const res = await api(`/api/admin/conversation/${encodeURIComponent(id)}?site=${encodeURIComponent(site)}`);
      setModalError("");
      setModal({ title: "Conversation", type: "conversation", payload: res });
    } catch (err: any) {
      setError(err.message || "Could not load conversation.");
    }
  }

  async function openDocEditor(row?: any) {
    setModalError("");
    if (row) {
      try {
        const res = await api(`/api/admin/inapp-docs/${encodeURIComponent(row.slug)}?site=${encodeURIComponent(site)}`);
        const d = res.doc;
        setDocForm({
          title: d.title,
          slug: d.slug,
          sourceUrl: d.source_url || "",
          content: d.content,
          readOnly: d.source_mode === "git",
        });
        setModal({ title: d.source_mode === "git" ? `View: ${d.title}` : `Edit: ${d.title}`, type: "doc", payload: d });
      } catch (err: any) {
        setError(err.message || "Could not load document.");
      }
      return;
    }
    setDocForm({ title: "", slug: "", sourceUrl: "", content: "", readOnly: false });
    setModal({ title: "New document", type: "doc", payload: {} });
  }

  function openNewSite() {
    setModalError("");
    setBgDocStatus(null);
    setSiteForm({
      name: "", origins: "", docsMode: "in-app", repo: "", branch: "main", dir: "docs",
      docTitle: "", docContent: "", docFilename: "",
      modelProvider: "groq", modelName: "openai/gpt-oss-20b", dailyBudgetUsd: "5", perIpPerHour: "30",
      widgetTitle: "", widgetWelcome: "", primaryColor: "#2563eb", position: "bottom-right",
      handoffEnabled: true, contactConsentRequired: true,
    });
    setModal({ title: "Add product / site", type: "site", payload: {} });
  }

  function openEditSite(s: any) {
    setModalError("");
    setBgDocStatus(null);
    setSiteForm({
      name: s.name || "",
      origins: (s.origins || []).join(", "),
      docsMode: s.docsMode || "in-app",
      repo: s.git?.repo || "",
      branch: s.git?.branch || "main",
      dir: s.git?.dir || "docs",
      docTitle: "",
      docContent: "",
      docFilename: "",
      modelProvider: s.model?.provider || "groq",
      modelName: s.model?.name || "openai/gpt-oss-20b",
      dailyBudgetUsd: String(s.limits?.dailyBudgetUsd ?? 5),
      perIpPerHour: String(s.limits?.perIpPerHour ?? 30),
      widgetTitle: s.branding?.title || `${s.name || ""} Support`,
      widgetWelcome: s.branding?.welcome || "",
      primaryColor: s.branding?.primaryColor || "#2563eb",
      position: s.branding?.position || "bottom-right",
      handoffEnabled: s.handoff?.enabled !== false,
      contactConsentRequired: s.handoff?.contactConsentRequired !== false,
    });
    setModal({ title: `Edit: ${s.name}`, type: "site", payload: s });
  }

  async function saveDoc(e: React.FormEvent) {
    e.preventDefault();
    setModalError("");
    setSaving(true);
    try {
      await api(`/api/admin/inapp-docs?site=${encodeURIComponent(site)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(docForm),
      });
      setModal(null);
      await loadTab();
    } catch (err: any) {
      setModalError(err?.message || "Failed to save document.");
    } finally {
      setSaving(false);
    }
  }

  async function saveSite(e: React.FormEvent) {
    e.preventDefault();
    setModalError("");
    setSaving(true);
    const editingId = modal?.payload?.id;
    const payload = {
      name: siteForm.name,
      origins: siteForm.origins,
      docsMode: siteForm.docsMode,
      git: siteForm.docsMode === "git" ? { repo: siteForm.repo, branch: siteForm.branch, dir: siteForm.dir } : null,
      ...(editingId
        ? {
            model: { provider: siteForm.modelProvider, name: siteForm.modelName },
            limits: {
              dailyBudgetUsd: Number(siteForm.dailyBudgetUsd || 0),
              perIpPerHour: Math.max(1, Number(siteForm.perIpPerHour || 30)),
            },
            branding: {
              title: siteForm.widgetTitle,
              welcome: siteForm.widgetWelcome,
              primaryColor: siteForm.primaryColor,
              position: siteForm.position,
            },
            handoff: {
              enabled: siteForm.handoffEnabled,
              contactConsentRequired: siteForm.contactConsentRequired,
            },
          }
        : {}),
    };
    try {
      if (editingId) {
        await api(`/api/admin/sites/${encodeURIComponent(editingId)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        await refreshSites(site);
        setModal(null);
        return;
      }
      const res = await api("/api/admin/sites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const created = res.site;
      if (!created?.id) throw new Error("Server did not return the created site.");
      await refreshSites(created.id);
      setCopied(false);

      if (siteForm.docsMode === "in-app" && siteForm.docContent.trim()) {
        setBgDocStatus({ state: "processing", message: "Processing your doc in the background..." });
        void api(`/api/admin/inapp-docs?site=${encodeURIComponent(created.id)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: siteForm.docTitle.trim() || `${created.name} Docs`,
            content: siteForm.docContent,
            filename: siteForm.docFilename || undefined,
          }),
        })
          .then(async (docRes) => {
            const chunks = docRes.indexed ?? docRes.chunksIndexed ?? docRes.chunks ?? 0;
            setBgDocStatus({ state: "ready", message: `Docs ready (${chunks} chunks indexed)` });
            await refreshSites(created.id);
          })
          .catch((err: any) => setBgDocStatus({ state: "error", message: err?.message || "Background doc indexing failed." }));
      } else if (siteForm.docsMode === "git" && siteForm.repo.trim()) {
        setBgDocStatus({ state: "processing", message: "Syncing Git docs in the background..." });
        void api(`/api/admin/docs/sync?site=${encodeURIComponent(created.id)}`, { method: "POST" })
          .then(async (syncRes) => {
            setBgDocStatus({
              state: "ready",
              message: `Git docs synced (${syncRes.updated || 0} updated, ${syncRes.unchanged || 0} unchanged)`,
            });
            await refreshSites(created.id);
          })
          .catch((err: any) => setBgDocStatus({ state: "error", message: err?.message || "Background Git sync failed." }));
      } else {
        setBgDocStatus(null);
      }

      setModal({ title: `Embed: ${created.name}`, type: "embed", payload: created });
    } catch (err: any) {
      setModalError(err?.message || "Failed to save app.");
    } finally {
      setSaving(false);
    }
  }

  const groupedQuestions = useMemo(() => {
    const rows = data?.rows || [];
    const query = search.trim().toLowerCase();
    const grouped = new Map<string, { text: string; count: number; answered: number; missed: number; lastSeen: number }>();
    for (const r of rows) {
      const raw = String(r.text_redacted || "").trim();
      if (!raw) continue;
      if (query && !raw.toLowerCase().includes(query)) continue;
      if (questionFilter === "missed" && !r.miss_reason) continue;
      if (questionFilter === "answered" && !r.answered) continue;
      const key = raw.toLowerCase();
      const entry = grouped.get(key) || { text: raw, count: 0, answered: 0, missed: 0, lastSeen: 0 };
      entry.count += 1;
      if (r.answered) entry.answered += 1;
      else entry.missed += 1;
      entry.lastSeen = Math.max(entry.lastSeen, Number(r.asked_at || 0));
      grouped.set(key, entry);
    }
    return [...grouped.values()].sort((a, b) => b.count - a.count || b.lastSeen - a.lastSeen);
  }, [data, search, questionFilter]);

  const filteredGaps = useMemo(() => {
    const rows = data?.rows || [];
    return gapFilter === "all" ? rows : rows.filter((r: any) => r.status === gapFilter);
  }, [data, gapFilter]);

  const gapCounts = useMemo(() => {
    const counts: Record<string, number> = { all: 0, open: 0, drafted: 0, fixed: 0, verified: 0 };
    for (const row of data?.rows || []) {
      counts.all += 1;
      counts[row.status] = (counts[row.status] || 0) + 1;
    }
    return counts;
  }, [data]);

  const showDateRange = tab !== "gaps" && tab !== "manage-docs" && tab !== "settings";

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-base-200 text-base-content" aria-busy="true" aria-label="Checking session">
        <span className="loading loading-spinner loading-md text-primary" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-base-200 text-base-content">
      <div className="mx-auto flex min-h-screen w-full max-w-[1480px]">
        {navOpen && (
          <button
            type="button"
            aria-label="Close navigation"
            className="fixed inset-0 z-30 bg-neutral/45 backdrop-blur-[2px] lg:hidden"
            onClick={() => setNavOpen(false)}
          />
        )}

        <aside
          id="dashboard-sidebar"
          className={`fixed inset-y-0 left-0 z-40 flex w-[264px] shrink-0 flex-col border-r border-base-300 bg-base-100 transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
            navOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="flex h-16 items-center justify-between border-b border-base-300 px-4">
            <div className="flex items-center gap-2.5 text-base-content select-none">
              <BrandLogo size="lg" />
              <span className="text-sm font-semibold tracking-tight">{siteConfig.brand.name}</span>
              <span className="text-[10px] font-medium text-base-content/40">{siteConfig.brand.version}</span>
            </div>
            <button
              type="button"
              onClick={() => setNavOpen(false)}
              aria-label="Close navigation"
              className="btn btn-ghost btn-xs btn-square text-base-content/60 lg:hidden"
            >
              <XIcon size={16} weight="bold" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-4">
            {NAV_GROUPS.map((group, groupIndex) => (
              <div key={group.label} className={groupIndex === 0 ? "" : "mt-6"}>
                <div className="px-2 pb-1.5 text-[11px] font-medium text-base-content/45">{group.label}</div>
                <nav className="space-y-0.5" aria-label={group.label}>
                  {group.items.map(([id, label, Icon]) => {
                    const active = tab === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => selectTab(id)}
                        aria-current={active ? "page" : undefined}
                        className={`flex w-full items-center gap-2.5 rounded-field px-2.5 py-2 text-left text-[13px] transition-colors ${
                          active
                            ? "bg-base-200 font-medium text-base-content"
                            : "text-base-content/65 hover:bg-base-200/70 hover:text-base-content"
                        }`}
                      >
                        <Icon
                          size={16}
                          weight={active ? "fill" : "regular"}
                          className={active ? "text-primary" : "text-base-content/45"}
                          aria-hidden="true"
                        />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>
            ))}
          </div>

          <div className="border-t border-base-300 p-3">
            <div className="rounded-box border border-base-300 bg-base-200/60 p-3">
              <p className="text-xs font-medium text-base-content">SuppBot is free and open source.</p>
              <div className="mt-3 flex flex-col gap-1">
                <a
                  href={`https://github.com/${siteConfig.brand.githubRepo}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-field px-1.5 py-1 text-xs font-medium text-base-content/75 hover:bg-base-100 hover:text-base-content"
                >
                  <GithubLogoIcon size={14} weight="fill" aria-hidden="true" />
                  Star on GitHub
                  <ArrowUpRightIcon size={11} weight="bold" className="ml-auto text-base-content/35" aria-hidden="true" />
                </a>
                <KofiSupport variant="sidebar" label="Support on Ko-fi" />
              </div>
              <div className="mt-3 border-t border-base-300 pt-2.5 text-[11px] leading-relaxed text-base-content/55">
                Created by{" "}
                <a
                  href={siteConfig.brand.creatorUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-base-content/80 underline decoration-base-300 underline-offset-4 hover:text-primary"
                >
                  {siteConfig.brand.creatorName}
                </a>
              </div>
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-base-300 bg-base-100 px-4 sm:gap-3 sm:px-6">
            <button
              type="button"
              onClick={() => setNavOpen(true)}
              aria-label="Open navigation"
              aria-expanded={navOpen}
              aria-controls="dashboard-sidebar"
              className="btn btn-sm btn-square btn-ghost border border-base-300 bg-base-100 text-base-content lg:hidden"
            >
              <ListIcon size={17} weight="bold" aria-hidden="true" />
            </button>

            <div className="min-w-0 flex-1">
              <h1 className="truncate text-sm font-semibold text-base-content">{TAB_META[tab].title}</h1>
              <p className="hidden truncate text-[11px] text-base-content/55 sm:block">{TAB_META[tab].subtitle}</p>
            </div>

            <SiteSwitcher sites={sites} value={site} onChange={setSite} />

            {tab === "gaps" && (
              <button
                type="button"
                onClick={() =>
                  api(`/api/admin/gaps/rebuild?site=${encodeURIComponent(site)}&days=${days}`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ site, days }),
                  })
                    .then(() => loadTab())
                    .catch((err) => setError(err.message || "Could not rebuild gaps."))
                }
                className="btn btn-sm btn-primary gap-1.5 font-semibold"
              >
                <ArrowsClockwiseIcon size={14} weight="bold" aria-hidden="true" />
                <span>Rebuild gaps</span>
              </button>
            )}

            {showDateRange && (
              <div
                className="hidden h-8 items-center gap-0.5 rounded-field border border-base-300 bg-base-200/75 p-0.5 sm:inline-flex"
                role="group"
                aria-label="Date range"
              >
                {[7, 30, 90].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDays(d)}
                    aria-pressed={days === d}
                    className={`h-full cursor-pointer rounded-[7px] px-2.5 text-xs font-medium transition-colors ${
                      days === d ? "bg-base-100 text-base-content shadow-xs" : "text-base-content/60 hover:text-base-content"
                    }`}
                  >
                    {d}d
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={loadTab}
              title="Refresh data"
              aria-label="Refresh data"
              className="btn btn-sm btn-square btn-ghost border border-base-300 bg-base-100 text-base-content"
            >
              <ArrowsClockwiseIcon size={16} weight="bold" className={loading ? "animate-spin" : ""} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              title="Toggle color theme"
              aria-label="Toggle color theme"
              className="btn btn-sm btn-square btn-ghost border border-base-300 bg-base-100 text-base-content"
            >
              <MoonIcon size={16} weight="bold" className="dark:hidden" aria-hidden="true" />
              <SunIcon size={16} weight="bold" className="hidden dark:block" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={signOut}
              title="Sign out"
              aria-label="Sign out"
              className="btn btn-sm btn-square btn-ghost border border-base-300 bg-base-100 text-base-content hover:border-error/40 hover:text-error"
            >
              <SignOutIcon size={16} weight="bold" aria-hidden="true" />
            </button>
          </header>

          <main className="min-w-0 flex-1 px-4 py-5 sm:px-6 sm:py-6">
            {showDateRange && (
              <div className="mb-4 flex justify-end sm:hidden">
                <div
                  className="inline-flex h-8 items-center gap-0.5 rounded-field border border-base-300 bg-base-200/75 p-0.5"
                  role="group"
                  aria-label="Date range"
                >
                  {[7, 30, 90].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDays(d)}
                      aria-pressed={days === d}
                      className={`h-full cursor-pointer rounded-[7px] px-2.5 text-xs font-medium transition-colors ${
                        days === d ? "bg-base-100 text-base-content shadow-xs" : "text-base-content/60 hover:text-base-content"
                      }`}
                    >
                      {d}d
                    </button>
                  ))}
                </div>
              </div>
            )}

            {error && (
              <div role="alert" className="alert alert-error alert-soft mb-4 py-2.5 text-xs">
                <WarningCircleIcon size={16} weight="bold" className="shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
            {notice && (
              <div role="status" className="alert alert-success alert-soft mb-4 py-2.5 text-xs">
                <CheckCircleIcon size={16} weight="bold" className="shrink-0" aria-hidden="true" />
                <span>{notice}</span>
              </div>
            )}

            {loading ? (
              <div
                className="flex min-h-[260px] items-center justify-center"
                aria-busy="true"
                aria-label="Loading"
              >
                <span className="loading loading-spinner loading-md text-primary" aria-hidden="true" />
              </div>
            ) : !data ? null : (
              <>
                {tab === "overview" && data.overview && (
                  <OverviewTab
                    data={data}
                    onOpenGap={selectTab}
                    onOpenHandoffs={() => selectTab("handoffs")}
                    onOpenQuestions={() => selectTab("questions")}
                  />
                )}
                {tab === "questions" && (
                  <QuestionsTab
                    days={days}
                    totalRows={(data.rows || []).length}
                    groupedQuestions={groupedQuestions}
                    search={search}
                    onSearch={setSearch}
                    questionFilter={questionFilter}
                    onFilter={setQuestionFilter}
                  />
                )}
                {tab === "gaps" && (
                  <GapsTab
                    allRows={data.rows || []}
                    filteredGaps={filteredGaps}
                    gapFilter={gapFilter}
                    onGapFilter={setGapFilter}
                    gapCounts={gapCounts}
                    onChangeStatus={(id, status) =>
                      api(`/api/admin/gaps/${encodeURIComponent(id)}/status?site=${encodeURIComponent(site)}`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ site, status }),
                      })
                        .then(() => loadTab())
                        .catch((err) => setError(err.message || "Could not update gap status."))
                    }
                    onOpenDetails={openGapDetails}
                  />
                )}
                {tab === "weak" && <WeakTab rows={data.rows || []} onOpenConversation={openConversation} />}
                {tab === "docs" && <DocsTab rows={data.rows || []} neverCited={neverCited} onNeverCited={setNeverCited} />}
                {tab === "manage-docs" && (
                  <ManageDocsTab
                    data={data}
                    onSync={() =>
                      api(`/api/admin/docs/sync?site=${encodeURIComponent(site)}`, { method: "POST" })
                        .then(() => loadTab())
                        .catch((err) => setError(err.message || "Sync failed."))
                    }
                    onEdit={openDocEditor}
                    onReprocess={(slug) =>
                      api(`/api/admin/inapp-docs/${encodeURIComponent(slug)}/reprocess?site=${encodeURIComponent(site)}`, {
                        method: "POST",
                      })
                        .then(() => loadTab())
                        .catch((err) => setError(err.message || "Reprocess failed."))
                    }
                    onDelete={(r) => {
                      setModalError("");
                      setModal({
                        title: "Delete document",
                        type: "confirm",
                        payload: {
                          message: `Delete "${r.slug}"? This removes the document and its indexed chunks.`,
                          confirmLabel: "Delete",
                          onConfirm: async () => {
                            await api(`/api/admin/inapp-docs/${encodeURIComponent(r.slug)}?site=${encodeURIComponent(site)}`, {
                              method: "DELETE",
                            });
                            await loadTab();
                          },
                        },
                      });
                    }}
                  />
                )}
                {tab === "handoffs" && <HandoffsTab rows={data.rows || []} onOpenConversation={openConversation} />}
                {tab === "health" && data.health && (
                  <HealthTab
                    health={data.health}
                    status={data.status}
                    days={days}
                    onPurge={() => {
                      setModalError("");
                      setModal({
                        title: "Run retention purge",
                        type: "confirm",
                        payload: {
                          message: `Delete questions and conversations older than the retention window for ${site}? Aggregate usage is kept for budget tracking.`,
                          confirmLabel: "Purge old data",
                          onConfirm: async () => {
                            const res = await api(`/api/admin/retention/purge?site=${encodeURIComponent(site)}`, {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ site }),
                            });
                            setNotice(
                              `Deleted ${res.questions || 0} questions, ${res.conversations || 0} conversations and ${
                                res.handoffs || 0
                              } handoffs older than ${res.retentionDays} days.`
                            );
                            await loadTab();
                          },
                        },
                      });
                    }}
                  />
                )}
                {tab === "settings" && (
                  <SettingsTab
                    sites={sites}
                    onNewSite={openNewSite}
                    onEmbed={(s) => {
                      setModalError("");
                      setBgDocStatus(null);
                      setCopied(false);
                      setModal({ title: `Embed: ${s.name}`, type: "embed", payload: s });
                    }}
                    onEdit={openEditSite}
                    onDelete={(s) => {
                      setModalError("");
                      setModal({
                        title: "Delete app",
                        type: "confirm",
                        payload: {
                          message: `Delete "${s.name}" from SuppBot's database?`,
                          confirmLabel: "Delete",
                          onConfirm: async () => {
                            await api(`/api/admin/sites/${encodeURIComponent(s.id)}`, { method: "DELETE" });
                            await refreshSites(site === s.id ? sites.find((x) => x.id !== s.id)?.id : site);
                            await loadTab();
                          },
                        },
                      });
                    }}
                  />
                )}
              </>
            )}
          </main>
        </div>
      </div>

      <DashboardModal
        dialogRef={dialogRef}
        modal={modal}
        modalError={modalError}
        setModalError={setModalError}
        saving={saving}
        closeModal={closeModal}
        onConfirm={async () => {
          setModalError("");
          setSaving(true);
          try {
            await modal?.payload?.onConfirm?.();
            setModal(null);
          } catch (err: any) {
            setModalError(err?.message || "Action failed.");
          } finally {
            setSaving(false);
          }
        }}
        docForm={docForm}
        setDocForm={setDocForm}
        onSaveDoc={saveDoc}
        siteForm={siteForm}
        setSiteForm={setSiteForm}
        onSaveSite={saveSite}
        embedTab={embedTab}
        setEmbedTab={setEmbedTab}
        copied={copied}
        setCopied={setCopied}
        bgDocStatus={bgDocStatus}
      />
    </div>
  );
}
