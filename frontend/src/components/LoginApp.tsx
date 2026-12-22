import { useState } from "react";
import {
  ArrowLeftIcon,
  ArrowUpRightIcon,
  BookOpenTextIcon,
  ChartLineUpIcon,
  GithubLogoIcon,
  LockKeyIcon,
  MoonIcon,
  ShieldCheckIcon,
  SignInIcon,
  SunIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import BrandLogo from "./BrandLogo";
import KofiSupport from "./KofiSupport";
import { siteConfig } from "../config/site";
import { toggleTheme } from "../lib/theme";

interface Props {
  apiBase?: string;
}

export default function LoginApp({ apiBase = "" }: Props) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`${apiBase}/api/admin/login`, {
        method: "POST",
        credentials: apiBase ? "include" : "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || "Invalid credentials");
      }
      if (window.location.pathname.startsWith("/login")) {
        const nextParam = new URLSearchParams(window.location.search).get("next") || "";
        const safeNext = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/dashboard";
        window.location.href = safeNext;
      } else {
        window.location.reload();
      }
    } catch (err: any) {
      setError(err?.message || "Sign in failed");
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-screen bg-base-200 text-base-content md:grid-cols-[1.02fr_0.98fr]">
      {/* Brand / product side */}
      <aside className="hidden flex-col justify-between bg-neutral p-10 text-neutral-content md:flex xl:p-14">
        <a href="/" className="inline-flex items-center gap-2.5 self-start">
          <BrandLogo size="lg" />
          <span className="text-base font-semibold tracking-tight">{siteConfig.brand.name}</span>
        </a>

        <div className="max-w-md">
          <p className="text-xs font-semibold tracking-wide text-accent">Self-hosted support analytics</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight xl:text-4xl">
           {siteConfig.hero.titleLine1} {siteConfig.hero.titleLine2}
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-neutral-content/70">
            Sign in to manage sites, edit docs, read the gap report and see where answers need work.
          </p>

          <ul className="mt-8 space-y-4 text-sm text-neutral-content/80">
            <li className="flex items-start gap-3">
              <BookOpenTextIcon size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
              <span>Manage Markdown docs or sync from Git in one place.</span>
            </li>
            <li className="flex items-start gap-3">
              <ChartLineUpIcon size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
              <span>See missed questions, weak answers and docs that need attention.</span>
            </li>
            <li className="flex items-start gap-3">
              <ShieldCheckIcon size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
              <span>Your conversations stay on your server. Redacted before storage.</span>
            </li>
          </ul>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-neutral-content/60">
          <a
            href={siteConfig.brand.creatorUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-neutral-content/85 hover:text-neutral-content"
          >
            Created by {siteConfig.brand.creatorName}
          </a>
          <a
            href={`https://github.com/${siteConfig.brand.githubRepo}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 hover:text-neutral-content"
          >
            <GithubLogoIcon size={13} weight="fill" aria-hidden="true" />
            Star on GitHub
          </a>
          <KofiSupport variant="link" label="Support on Ko-fi" className="hover:text-neutral-content" />
        </div>
      </aside>

      {/* Form side */}
      <main className="relative flex min-h-screen items-center justify-center px-5 py-12">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle color theme"
          title="Toggle color theme"
          className="btn btn-sm btn-square btn-ghost absolute top-4 right-4 border border-base-300 bg-base-100 text-base-content hover:bg-base-200"
        >
          <MoonIcon size={16} weight="bold" className="dark:hidden" aria-hidden="true" />
          <SunIcon size={16} weight="bold" className="hidden dark:block" aria-hidden="true" />
        </button>

        <div className="w-full max-w-[380px]">
          <div className="mb-7 flex items-center gap-3 md:hidden">
            <BrandLogo size="lg" />
            <span className="text-base font-semibold tracking-tight">{siteConfig.brand.name}</span>
          </div>

          <h2 className="text-2xl font-semibold tracking-tight text-base-content">Sign in to the dashboard</h2>
          <p className="mt-1.5 text-sm text-base-content/60">
            Use your SuppBot dashboard credentials. Session lasts seven days.
          </p>

          <form onSubmit={onSubmit} className="mt-7 space-y-4">
            {error && (
              <div role="alert" className="alert alert-error alert-soft py-2.5 text-xs">
                <WarningCircleIcon size={16} weight="bold" className="shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-base-content/70">Username</span>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                required
                className="input w-full border-base-300 bg-base-100 text-sm text-base-content"
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-base-content/70">Password</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                autoFocus
                required
                className="input w-full border-base-300 bg-base-100 text-sm text-base-content"
              />
            </label>

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary mt-2 w-full gap-2 font-semibold"
            >
              {loading ? (
                <span className="loading loading-spinner loading-xs" aria-hidden="true" />
              ) : (
                <SignInIcon size={16} weight="bold" aria-hidden="true" />
              )}
              <span>{loading ? "Signing in..." : "Sign in"}</span>
            </button>
          </form>

          <div className="mt-6 flex items-center justify-between gap-3 text-xs text-base-content/55">
            <a href="/" className="inline-flex items-center gap-1.5 hover:text-base-content">
              <ArrowLeftIcon size={13} weight="bold" aria-hidden="true" />
              Back to home
            </a>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-base-300 pt-5 text-xs text-base-content/55 md:hidden">
            <a
              href={siteConfig.brand.creatorUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-base-content/75 hover:text-primary"
            >
              {siteConfig.brand.creatorName}
              <ArrowUpRightIcon size={11} weight="bold" aria-hidden="true" />
            </a>
            <a
              href={`https://github.com/${siteConfig.brand.githubRepo}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 hover:text-base-content"
            >
              <GithubLogoIcon size={13} weight="fill" aria-hidden="true" />
              GitHub
            </a>
            <KofiSupport variant="link" label="Ko-fi" />
          </div>
        </div>
      </main>
    </div>
  );
}
