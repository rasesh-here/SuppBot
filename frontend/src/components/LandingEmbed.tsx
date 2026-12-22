import { useState, type KeyboardEvent } from "react";
import { CheckIcon, CopyIcon } from "@phosphor-icons/react";

interface Props {
  apiOrigin: string;
  token: string;
  title: string;
}

type FrameworkKey = "html" | "vite" | "sveltekit" | "nextjs" | "nuxt" | "astro";

export default function LandingEmbed({ apiOrigin, token, title }: Props) {
  const [active, setActive] = useState<FrameworkKey>("html");
  const [copied, setCopied] = useState<"env" | "code" | null>(null);

  const frameworks: Record<FrameworkKey, { label: string; env: string | null; hint: string; code: string }> = {
    html: {
      label: "HTML",
      env: null,
      hint: "Paste before </body> in index.html",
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
      hint: "Add to app.vue",
      code: `useHead({\n  script: [{\n    src: "${apiOrigin}/widget.js?v=2.0.0",\n    tagPosition: "bodyClose",\n    "data-widget-token": useRuntimeConfig().public.suppbotToken,\n    "data-title": "${title}",\n  }],\n});`,
    },
    astro: {
      label: "Astro",
      env: `PUBLIC_SUPPBOT_TOKEN=${token}`,
      hint: "Paste before </body> in src/layouts/Layout.astro",
      code: `<script\n  is:inline\n  src="${apiOrigin}/widget.js?v=2.0.0"\n  data-widget-token={import.meta.env.PUBLIC_SUPPBOT_TOKEN}\n  data-title="${title}"\n></script>`,
    },
  };

  const current = frameworks[active];
  const keys = Object.keys(frameworks) as FrameworkKey[];

  function onTabKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const idx = keys.indexOf(active);
    let nextIdx = -1;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % keys.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + keys.length) % keys.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = keys.length - 1;
    if (nextIdx === -1) return;
    e.preventDefault();
    setActive(keys[nextIdx]);
    setCopied(null);
    e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIdx]?.focus();
  }

  function copyText(kind: "env" | "code", value: string) {
    navigator.clipboard?.writeText(value).then(() => {
      setCopied(kind);
      setTimeout(() => setCopied(null), 1500);
    });
  }

  return (
    <div className="space-y-3">
      <div
        className="flex flex-wrap gap-1.5"
        role="tablist"
        aria-label="Framework embed options"
        onKeyDown={onTabKeyDown}
      >
        {keys.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            tabIndex={active === key ? 0 : -1}
            aria-selected={active === key}
            onClick={() => {
              setActive(key);
              setCopied(null);
            }}
            className={`btn btn-xs ${active === key ? "btn-primary" : "btn-ghost border border-base-300 bg-base-100 text-base-content/70"}`}
          >
            {frameworks[key].label}
          </button>
        ))}
      </div>

      {current.env && (
        <div className="overflow-hidden rounded-field border border-base-300 bg-neutral text-neutral-content">
          <div className="flex items-center justify-between border-b border-neutral-content/10 px-3.5 py-1.5 text-[11px]">
            <span className="text-neutral-content/65">Client .env</span>
            <button
              type="button"
              onClick={() => copyText("env", current.env!)}
              className="btn btn-ghost btn-xs h-6 min-h-0 gap-1 px-2 text-[11px] text-neutral-content hover:bg-neutral-content/10"
            >
              {copied === "env" ? <CheckIcon size={12} weight="bold" /> : <CopyIcon size={12} />}
              <span className="w-[38px] text-left">{copied === "env" ? "Copied" : "Copy"}</span>
            </button>
          </div>
          <pre className="overflow-x-auto px-3.5 py-2.5 text-xs leading-relaxed" translate="no"><code>{current.env}</code></pre>
        </div>
      )}

      <div className="overflow-hidden rounded-field border border-base-300 bg-neutral text-neutral-content">
        <div className="flex items-center justify-between gap-2 border-b border-neutral-content/10 px-3.5 py-1.5 text-[11px]">
          <span className="text-neutral-content/65">{current.hint}</span>
          <button
            type="button"
            onClick={() => copyText("code", current.code)}
            className="btn btn-ghost btn-xs h-6 min-h-0 gap-1 px-2 text-[11px] text-neutral-content hover:bg-neutral-content/10"
          >
            {copied === "code" ? <CheckIcon size={12} weight="bold" /> : <CopyIcon size={12} />}
            <span className="w-[38px] text-left">{copied === "code" ? "Copied" : "Copy"}</span>
          </button>
        </div>
        <pre className="overflow-x-auto p-3.5 text-xs leading-relaxed" translate="no"><code>{current.code}</code></pre>
      </div>
    </div>
  );
}
