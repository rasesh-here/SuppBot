import { useEffect, useState } from "react";
import { GithubLogoIcon, StarIcon } from "@phosphor-icons/react";

interface Props {
  repo: string;
  url: string;
  initialStars?: number | null;
  label?: string;
  compact?: boolean;
  className?: string;
}

function formatStars(count: number | null) {
  if (count === null) return "--";
  return new Intl.NumberFormat("en", {
    notation: count >= 1000 ? "compact" : "standard",
    maximumFractionDigits: 1,
  })
    .format(count)
    .toLowerCase();
}

/**
 * Live GitHub star pill ([Label] [count] [Star]). Fetches from api.github.com
 * first with ungh.cc fallback and 5m sessionStorage cache; uses `initialStars`
 * for SSR.
 */
export default function GithubStarsBadge({
  repo,
  url,
  initialStars = null,
  label,
  compact = false,
  className = "",
}: Props) {
  const [stars, setStars] = useState<number | null>(initialStars);

  useEffect(() => {
    let cancelled = false;
    const cacheKey = `suppbot:gh-stars:v2:${repo}`;

    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (typeof parsed.stars === "number" && Date.now() - parsed.at < 300_000) {
          setStars(parsed.stars);
          return;
        }
      }
    } catch { }

    async function readStars() {
      const remember = (value: number) => {
        if (cancelled) return;
        setStars(value);
        try {
          sessionStorage.setItem(cacheKey, JSON.stringify({ stars: value, at: Date.now() }));
        } catch { }
      };

      try {
        const res = await fetch(`https://api.github.com/repos/${repo}`, {
          cache: "no-store",
          headers: { Accept: "application/vnd.github+json" },
        });
        if (res.ok) {
          const data = await res.json();
          if (typeof data?.stargazers_count === "number") {
            remember(data.stargazers_count);
            return;
          }
        }
      } catch { }

      try {
        const res = await fetch(`https://ungh.cc/repos/${repo}`);
        if (res.ok) {
          const data = await res.json();
          if (typeof data?.repo?.stars === "number" && (initialStars === null || data.repo.stars >= initialStars)) {
            remember(data.repo.stars);
          }
        }
      } catch { }
    }

    readStars();
    return () => {
      cancelled = true;
    };
  }, [repo, initialStars]);

  const countText = formatStars(stars);

  if (compact) {
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${label || "Star on GitHub"}${stars !== null ? ` (${stars} stars)` : ""}`}
        className={`btn btn-sm rounded-field border-base-300 bg-base-100 px-3 gap-2 text-base-content hover:border-primary hover:bg-base-200 ${className}`}
      >
        <span className="text-xs font-medium">{label || "Star on GitHub"}</span>
        <span className="text-xs font-semibold tabular-nums text-primary">{countText}</span>
        <StarIcon size={14} weight="regular" className="text-base-content/75" aria-hidden="true" />
      </a>
    );
  }

  const text = label || "Star on GitHub";
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${text}${stars !== null ? ` - ${stars} stars` : ""}`}
      className={`btn gap-2 border-base-300 bg-base-100 text-base-content hover:border-primary hover:bg-base-200 ${className}`}
    >
      <GithubLogoIcon size={17} weight="regular" aria-hidden="true" />
      <span className="font-medium">{text}</span>
    </a>
  );
}
