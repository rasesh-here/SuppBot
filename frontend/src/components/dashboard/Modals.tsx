import type { RefObject } from "react";
import { CheckIcon, CopyIcon, WarningCircleIcon, XIcon } from "@phosphor-icons/react";
import { StatusBadge, when, type ModalType } from "./shared";

function GapDetails({ payload }: { payload: any }) {
  const gap = payload.gap || {};
  const samples = payload.samples || [];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-base-content/60">
        <StatusBadge status={gap.status} />
        <span className="tabular-nums font-medium text-base-content/75">{gap.count} misses</span>
        {gap.suggested_location && <span className="text-base-content/55">· Suggested: {gap.suggested_location}</span>}
      </div>
      {samples.length ? (
        <div className="space-y-2">
          {samples.map((sample: any) => (
            <div key={sample.id} className="rounded-field border border-base-300 bg-base-200 px-3.5 py-2.5 text-xs leading-relaxed text-base-content/75">
              <div>{sample.text_redacted}</div>
              <div className="mt-1 text-[10.5px] text-base-content/50">
                {when(sample.asked_at)} · {sample.miss_reason}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-base-content/55">No sample questions available.</p>
      )}
    </div>
  );
}

function ConversationDetails({ payload }: { payload: any }) {
  const conversation = payload.conversation || {};
  const questions = payload.questions || [];
  return (
    <div className="space-y-4">
      <p className="text-xs text-base-content/55">
        {conversation.page_url || "Unknown page"} · {conversation.lang || "unknown language"} ·{" "}
        {conversation.handoff ? "handoff requested" : "no handoff"}
      </p>
      {questions.length ? (
        <div className="space-y-3">
          {questions.map((question: any) => (
            <div key={question.id} className="space-y-1.5">
              <div className="ml-auto w-fit max-w-[88%] rounded-box rounded-br-sm bg-secondary px-3.5 py-2 text-xs leading-relaxed text-secondary-content">
                {question.text_redacted}
              </div>
              {question.answer_redacted && (
                <div className="max-w-[90%] rounded-box rounded-bl-sm bg-base-200 px-3.5 py-2.5 text-xs leading-relaxed text-base-content">
                  {question.answer_redacted}
                  <div className="mt-1.5 text-[10.5px] text-base-content/50">
                    {question.miss_reason || "answered"} · confidence {Number(question.confidence || 0).toFixed(2)} ·{" "}
                    {when(question.asked_at)}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-base-content/55">No questions in this conversation.</p>
      )}
    </div>
  );
}

function EmbedModal({
  site,
  tab,
  onTab,
  copied,
  onCopy,
  bgDocStatus,
}: {
  site: any;
  tab: "html" | "vite" | "sveltekit" | "nextjs" | "nuxt" | "astro";
  onTab: (tab: "html" | "vite" | "sveltekit" | "nextjs" | "nuxt" | "astro") => void;
  copied: boolean;
  onCopy: (value: string) => void;
  bgDocStatus: { state: "processing" | "ready" | "error"; message: string } | null;
}) {
  const rawOrigin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3001";
  const apiOrigin = rawOrigin.includes(":4321") ? "http://localhost:3001" : rawOrigin;
  const token = site.token || "";
  const title = site.name || "Support";
  const frameworks = {
    html: {
      label: "HTML",
      env: null as string | null,
      hint: "Paste before </body> in index.html (works anywhere)",
      code: `<script\n  src="${apiOrigin}/widget.js?v=2.0.0"\n  data-widget-token="${token}"\n  data-title="${title}"\n></script>`,
    },
    vite: {
      label: "Vite",
      env: `VITE_SUPPBOT_TOKEN=${token}`,
      hint: "Paste before </body> in index.html",
      code: `<script\n  src="${apiOrigin}/widget.js?v=2.0.0"\n  data-widget-token="%VITE_SUPPBOT_TOKEN%"\n  data-title="${title}"\n></script>`,
    },
    sveltekit: {
      label: "SvelteKit",
      env: `PUBLIC_SUPPBOT_TOKEN=${token}`,
      hint: "Add to src/routes/+layout.svelte",
      code: `<script>\n  import { PUBLIC_SUPPBOT_TOKEN } from "$env/static/public";\n</script>\n\n<svelte:head>\n  <script\n    defer\n    src="${apiOrigin}/widget.js?v=2.0.0"\n    data-widget-token={PUBLIC_SUPPBOT_TOKEN}\n    data-title="${title}"\n  ></script>\n</svelte:head>`,
    },
    nextjs: {
      label: "Next.js",
      env: `NEXT_PUBLIC_SUPPBOT_TOKEN=${token}`,
      hint: "Add to app/layout.tsx",
      code: `import Script from "next/script";\n\n<Script\n  src="${apiOrigin}/widget.js?v=2.0.0"\n  strategy="afterInteractive"\n  data-widget-token={process.env.NEXT_PUBLIC_SUPPBOT_TOKEN}\n  data-title="${title}"\n/>`,
    },
    nuxt: {
      label: "Nuxt",
      env: `NUXT_PUBLIC_SUPPBOT_TOKEN=${token}`,
      hint: "Add to app.vue (with runtimeConfig.public.suppbotToken)",
      code: `useHead({\n  script: [{\n    src: "${apiOrigin}/widget.js?v=2.0.0",\n    tagPosition: "bodyClose",\n    "data-widget-token": useRuntimeConfig().public.suppbotToken,\n    "data-title": "${title}",\n  }],\n});`,
    },
    astro: {
      label: "Astro",
      env: `PUBLIC_SUPPBOT_TOKEN=${token}`,
      hint: "Paste before </body> in src/layouts/Layout.astro",
      code: `<script\n  is:inline\n  src="${apiOrigin}/widget.js?v=2.0.0"\n  data-widget-token={import.meta.env.PUBLIC_SUPPBOT_TOKEN}\n  data-title="${title}"\n></script>`,
    },
  } as const;
  const current = frameworks[tab];

  return (
    <div className="space-y-3 text-xs">
      {bgDocStatus && (
        <div
          role="status"
          className={`alert alert-soft py-2.5 text-xs ${
            bgDocStatus.state === "ready"
              ? "alert-success"
              : bgDocStatus.state === "error"
                ? "alert-error"
                : "alert-info"
          }`}
        >
          {bgDocStatus.state === "processing" && <span className="loading loading-spinner loading-xs" aria-hidden="true" />}
          <span>{bgDocStatus.message}</span>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Framework tabs">
        {(Object.keys(frameworks) as Array<keyof typeof frameworks>).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => onTab(key)}
            className={`btn btn-xs ${tab === key ? "btn-primary" : "btn-ghost border border-base-300 bg-base-100 text-base-content/70"}`}
          >
            {frameworks[key].label}
          </button>
        ))}
      </div>

      {current.env && (
        <div>
          <div className="mb-1 text-[11px] text-base-content/55">Client .env</div>
          <pre className="overflow-x-auto rounded-field border border-base-300 bg-neutral p-3 text-[11.5px] leading-relaxed text-neutral-content">
            <code>{current.env}</code>
          </pre>
        </div>
      )}

      <div>
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="text-[11px] text-base-content/55">{current.hint}</span>
          <button type="button" onClick={() => onCopy(current.code)} className="btn btn-xs btn-ghost border border-base-300 gap-1">
            {copied ? <CheckIcon size={12} weight="bold" aria-hidden="true" /> : <CopyIcon size={12} aria-hidden="true" />}
            <span className="w-[38px] text-left">{copied ? "Copied" : "Copy"}</span>
          </button>
        </div>
        <pre className="overflow-x-auto rounded-field border border-base-300 bg-neutral p-3.5 text-[11.5px] leading-relaxed text-neutral-content">
          <code>{current.code}</code>
        </pre>
      </div>
    </div>
  );
}

export default function DashboardModal({
  dialogRef,
  modal,
  modalError,
  setModalError,
  saving,
  closeModal,
  onConfirm,
  docForm,
  setDocForm,
  onSaveDoc,
  siteForm,
  setSiteForm,
  onSaveSite,
  embedTab,
  setEmbedTab,
  copied,
  setCopied,
  bgDocStatus,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  modal: { title: string; type: ModalType; payload: any } | null;
  modalError: string;
  setModalError: (v: string) => void;
  saving: boolean;
  closeModal: () => void;
  onConfirm: () => Promise<void>;
  docForm: any;
  setDocForm: (v: any) => void;
  onSaveDoc: (e: React.FormEvent) => Promise<void>;
  siteForm: any;
  setSiteForm: (v: any) => void;
  onSaveSite: (e: React.FormEvent) => Promise<void>;
  embedTab: "html" | "vite" | "sveltekit" | "nextjs" | "nuxt" | "astro";
  setEmbedTab: (t: "html" | "vite" | "sveltekit" | "nextjs" | "nuxt" | "astro") => void;
  copied: boolean;
  setCopied: (v: boolean) => void;
  bgDocStatus: { state: "processing" | "ready" | "error"; message: string } | null;
}) {
  const maxW =
    modal?.type === "confirm"
      ? "max-w-[440px]"
      : modal?.type === "gap" || modal?.type === "conversation"
        ? "max-w-[680px]"
        : "max-w-[740px]";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="modal-heading"
      onCancel={(e) => {
        if (e.target !== dialogRef.current) return;
        e.preventDefault();
        closeModal();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) closeModal();
      }}
      className="modal"
    >
      {modal && (
        <div className={`modal-box p-0 ${maxW} border border-base-300 bg-base-100 text-base-content shadow-xl`}>
          <div className="flex items-center justify-between gap-3 border-b border-base-300 px-5 py-4">
            <h3 id="modal-heading" className="text-sm font-semibold text-base-content">
              {modal.title}
            </h3>
            <button type="button" onClick={closeModal} aria-label="Close dialog" className="btn btn-xs btn-square btn-ghost text-base-content/60">
              <XIcon size={15} weight="bold" aria-hidden="true" />
            </button>
          </div>

          <div className="px-5 py-4">
            {modalError && (
              <div role="alert" className="alert alert-error alert-soft mb-4 py-2.5 text-xs">
                <WarningCircleIcon size={15} weight="bold" className="shrink-0" aria-hidden="true" />
                <span>{modalError}</span>
              </div>
            )}

            {modal.type === "confirm" && (
              <div className="space-y-4">
                <p className="text-xs leading-relaxed text-base-content/75">{modal.payload?.message}</p>
                <div className="flex justify-end gap-2">
                  <button type="button" disabled={saving} onClick={closeModal} className="btn btn-sm btn-ghost border border-base-300">
                    Cancel
                  </button>
                  <button type="button" disabled={saving} onClick={onConfirm} className="btn btn-sm btn-error gap-1.5 font-semibold">
                    {saving && <span className="loading loading-spinner loading-xs" aria-hidden="true" />}
                    {saving ? "Working..." : modal.payload?.confirmLabel || "Confirm"}
                  </button>
                </div>
              </div>
            )}

            {modal.type === "gap" && <GapDetails payload={modal.payload} />}
            {modal.type === "conversation" && <ConversationDetails payload={modal.payload} />}

            {modal.type === "doc" && (
              <form onSubmit={onSaveDoc} className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-base-content/65">Title</span>
                    <input
                      value={docForm.title}
                      onChange={(e) => setDocForm({ ...docForm, title: e.target.value })}
                      readOnly={docForm.readOnly}
                      required
                      className="input input-sm w-full border-base-300 bg-base-200 text-sm"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-base-content/65">Slug</span>
                    <input
                      value={docForm.slug}
                      onChange={(e) => setDocForm({ ...docForm, slug: e.target.value })}
                      readOnly={docForm.readOnly || Boolean(modal.payload?.slug)}
                      className="input input-sm w-full border-base-300 bg-base-200 font-mono text-xs"
                    />
                  </label>
                </div>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-base-content/65">Source URL (optional)</span>
                  <input
                    value={docForm.sourceUrl}
                    onChange={(e) => setDocForm({ ...docForm, sourceUrl: e.target.value })}
                    readOnly={docForm.readOnly}
                    placeholder="https://docs.example.com/guide"
                    className="input input-sm w-full border-base-300 bg-base-200 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-base-content/65">Markdown content</span>
                  <textarea
                    value={docForm.content}
                    onChange={(e) => setDocForm({ ...docForm, content: e.target.value })}
                    readOnly={docForm.readOnly}
                    required
                    rows={12}
                    className="textarea w-full border-base-300 bg-base-200 font-mono text-xs leading-relaxed"
                  />
                </label>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={closeModal} className="btn btn-sm btn-ghost border border-base-300">
                    Cancel
                  </button>
                  {!docForm.readOnly && (
                    <button type="submit" disabled={saving} className="btn btn-sm btn-primary gap-1.5 font-semibold">
                      {saving && <span className="loading loading-spinner loading-xs" aria-hidden="true" />}
                      {saving ? "Saving..." : "Save & index"}
                    </button>
                  )}
                </div>
              </form>
            )}

            {modal.type === "site" && (
              <form onSubmit={onSaveSite} className="space-y-4">
                <p className="rounded-field border border-base-300 bg-base-200 px-3.5 py-2.5 text-xs leading-relaxed text-base-content/65">
                  No .env edit needed. SuppBot generates a widget token and saves this site to SQLite.
                </p>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-base-content/65">Product / site name</span>
                  <input
                    value={siteForm.name}
                    onChange={(e) => setSiteForm({ ...siteForm, name: e.target.value })}
                    placeholder="Acme Docs"
                    required
                    className="input input-sm w-full border-base-300 bg-base-200 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-base-content/65">
                    Allowed origin(s) <span className="font-normal text-base-content/45">(comma-separated)</span>
                  </span>
                  <input
                    value={siteForm.origins}
                    onChange={(e) => setSiteForm({ ...siteForm, origins: e.target.value })}
                    placeholder="https://docs.acme.com, http://localhost:5173"
                    required
                    className="input input-sm w-full border-base-300 bg-base-200 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-base-content/65">Docs mode</span>
                  <select
                    value={siteForm.docsMode}
                    onChange={(e) => setSiteForm({ ...siteForm, docsMode: e.target.value })}
                    className="select select-sm w-full border-base-300 bg-base-200 text-sm"
                  >
                    <option value="in-app">In-app (manage Markdown in dashboard)</option>
                    <option value="git">Git repository (sync via webhook)</option>
                  </select>
                </label>

                {!modal.payload?.id && siteForm.docsMode === "in-app" && (
                  <div className="space-y-2.5 rounded-box border border-base-300 bg-base-200/60 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-base-content">Add initial doc (processed in background)</span>
                      <span className="text-[11px] text-base-content/50">.md, .mdx, .txt</span>
                    </div>
                    <input
                      type="file"
                      accept=".md,.mdx,.txt"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        if (!/\.(md|mdx|txt)$/i.test(file.name)) {
                          setModalError("Unsupported file format. Only .md, .mdx and .txt files are supported.");
                          e.target.value = "";
                          return;
                        }
                        const text = await file.text();
                        if (!text.trim()) {
                          setModalError("The selected file is empty.");
                          return;
                        }
                        setModalError("");
                        setSiteForm((prev: any) => ({
                          ...prev,
                          docFilename: file.name,
                          docTitle: prev.docTitle || file.name.replace(/\.(md|mdx|txt)$/i, ""),
                          docContent: text,
                        }));
                      }}
                      className="file-input file-input-sm w-full border-base-300 bg-base-100 text-xs"
                    />
                    <input
                      value={siteForm.docTitle}
                      onChange={(e) => setSiteForm({ ...siteForm, docTitle: e.target.value })}
                      placeholder="Doc title (e.g. Getting Started)"
                      className="input input-sm h-8 w-full border-base-300 bg-base-100 text-xs"
                    />
                    <textarea
                      value={siteForm.docContent}
                      onChange={(e) => setSiteForm({ ...siteForm, docContent: e.target.value, docFilename: "" })}
                      placeholder="Or paste Markdown / text here..."
                      rows={4}
                      className="textarea w-full border-base-300 bg-base-100 font-mono text-xs"
                    />
                  </div>
                )}

                {siteForm.docsMode === "git" && (
                  <div className="space-y-2.5">
                    <p className="text-[11px] leading-relaxed text-base-content/55">
                      SuppBot syncs .md, .mdx and .txt files from this repository in the background.
                    </p>
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-medium text-base-content/65">Git repo URL</span>
                      <input
                        value={siteForm.repo}
                        onChange={(e) => setSiteForm({ ...siteForm, repo: e.target.value })}
                        placeholder="https://github.com/org/docs.git"
                        required
                        className="input input-sm w-full border-base-300 bg-base-200 text-xs"
                      />
                    </label>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <label className="block">
                        <span className="mb-1.5 block text-xs font-medium text-base-content/65">Branch</span>
                        <input
                          value={siteForm.branch}
                          onChange={(e) => setSiteForm({ ...siteForm, branch: e.target.value })}
                          placeholder="main"
                          className="input input-sm w-full border-base-300 bg-base-200 text-xs"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1.5 block text-xs font-medium text-base-content/65">Docs directory</span>
                        <input
                          value={siteForm.dir}
                          onChange={(e) => setSiteForm({ ...siteForm, dir: e.target.value })}
                          placeholder="docs"
                          className="input input-sm w-full border-base-300 bg-base-200 text-xs"
                        />
                      </label>
                    </div>
                  </div>
                )}

                {Boolean(modal.payload?.id) && (
                  <div className="space-y-3 rounded-box border border-base-300 bg-base-200/60 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-base-content">Model, limits &amp; widget</span>
                      <span className="text-[11px] text-base-content/50">API keys &amp; webhooks stay in root .env</span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <label className="block">
                        <span className="mb-1 block text-[11px] font-medium text-base-content/65">AI provider</span>
                        <select
                          value={siteForm.modelProvider}
                          onChange={(e) => setSiteForm({ ...siteForm, modelProvider: e.target.value })}
                          className="select select-xs h-8 w-full border-base-300 bg-base-100 text-xs"
                        >
                          {["groq", "openai", "anthropic", "openrouter", "mistral", "gemini"].map((p) => (
                            <option key={p} value={p}>{p}</option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[11px] font-medium text-base-content/65">Model name</span>
                        <input
                          value={siteForm.modelName}
                          onChange={(e) => setSiteForm({ ...siteForm, modelName: e.target.value })}
                          className="input input-xs h-8 w-full border-base-300 bg-base-100 font-mono text-xs"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[11px] font-medium text-base-content/65">Daily budget (USD)</span>
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={siteForm.dailyBudgetUsd}
                          onChange={(e) => setSiteForm({ ...siteForm, dailyBudgetUsd: e.target.value })}
                          className="input input-xs h-8 w-full border-base-300 bg-base-100 text-xs"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[11px] font-medium text-base-content/65">Messages / IP / hour</span>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={siteForm.perIpPerHour}
                          onChange={(e) => setSiteForm({ ...siteForm, perIpPerHour: e.target.value })}
                          className="input input-xs h-8 w-full border-base-300 bg-base-100 text-xs"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[11px] font-medium text-base-content/65">Widget title</span>
                        <input
                          value={siteForm.widgetTitle}
                          onChange={(e) => setSiteForm({ ...siteForm, widgetTitle: e.target.value })}
                          className="input input-xs h-8 w-full border-base-300 bg-base-100 text-xs"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[11px] font-medium text-base-content/65">Position</span>
                        <select
                          value={siteForm.position}
                          onChange={(e) => setSiteForm({ ...siteForm, position: e.target.value })}
                          className="select select-xs h-8 w-full border-base-300 bg-base-100 text-xs"
                        >
                          {["bottom-right", "bottom-left", "top-right", "top-left"].map((pos) => (
                            <option key={pos} value={pos}>{pos}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <label className="block">
                      <span className="mb-1 block text-[11px] font-medium text-base-content/65">Welcome message</span>
                      <input
                        value={siteForm.widgetWelcome}
                        onChange={(e) => setSiteForm({ ...siteForm, widgetWelcome: e.target.value })}
                        className="input input-xs h-8 w-full border-base-300 bg-base-100 text-xs"
                      />
                    </label>
                    <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                      <label className="flex cursor-pointer items-center gap-2 text-base-content/75">
                        <input
                          type="checkbox"
                          checked={siteForm.handoffEnabled}
                          onChange={(e) => setSiteForm({ ...siteForm, handoffEnabled: e.target.checked })}
                          className="checkbox checkbox-xs border-base-300"
                        />
                        Enable human handoff
                      </label>
                      <label className="flex cursor-pointer items-center gap-2 text-base-content/75">
                        <input
                          type="checkbox"
                          checked={siteForm.contactConsentRequired}
                          onChange={(e) => setSiteForm({ ...siteForm, contactConsentRequired: e.target.checked })}
                          className="checkbox checkbox-xs border-base-300"
                        />
                        Require contact consent
                      </label>
                    </div>
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <button type="button" onClick={closeModal} className="btn btn-sm btn-ghost border border-base-300">
                    Cancel
                  </button>
                  <button type="submit" disabled={saving} className="btn btn-sm btn-primary gap-1.5 font-semibold">
                    {saving && <span className="loading loading-spinner loading-xs" aria-hidden="true" />}
                    {saving ? "Saving..." : modal.payload?.id ? "Save changes" : "Create app"}
                  </button>
                </div>
              </form>
            )}

            {modal.type === "embed" && (
              <EmbedModal
                site={modal.payload || {}}
                tab={embedTab}
                onTab={(next) => {
                  setEmbedTab(next);
                  setCopied(false);
                }}
                copied={copied}
                onCopy={(value) => {
                  navigator.clipboard?.writeText(value);
                  setCopied(true);
                }}
                bgDocStatus={bgDocStatus}
              />
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
