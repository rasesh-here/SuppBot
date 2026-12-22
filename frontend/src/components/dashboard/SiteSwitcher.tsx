import { useEffect, useRef, useState } from "react";
import { CaretUpDownIcon, CheckIcon } from "@phosphor-icons/react";

interface SiteItem {
  id: string;
  name: string;
}

export default function SiteSwitcher({
  sites,
  value,
  onChange,
}: {
  sites: SiteItem[];
  value: string;
  onChange: (siteId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const active = sites.find((s) => s.id === value) || sites[0];

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!sites.length) return null;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label="Active site"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-8 max-w-[180px] cursor-pointer items-center gap-2 rounded-field border border-base-300 bg-base-100 px-2.5 text-xs font-medium text-base-content transition-colors hover:bg-base-200/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
        <span className="truncate">{active?.name || "Select site"}</span>
        <CaretUpDownIcon size={13} weight="bold" className="shrink-0 text-base-content/45" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Select active site"
          className="absolute right-0 z-30 mt-1.5 min-w-[200px] rounded-box border border-base-300 bg-base-100 p-1 shadow-lg"
        >
          {sites.map((s) => {
            const selected = s.id === value;
            return (
              <button
                key={s.id}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  onChange(s.id);
                  setOpen(false);
                }}
                className={`flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-field px-2.5 py-2 text-left text-xs transition-colors ${
                  selected
                    ? "bg-base-200 font-medium text-base-content"
                    : "text-base-content/75 hover:bg-base-200/60 hover:text-base-content"
                }`}
              >
                <span className="min-w-0">
                  <span className="block truncate">{s.name}</span>
                  <span className="block truncate font-mono text-[10px] text-base-content/45">{s.id}</span>
                </span>
                {selected && <CheckIcon size={14} weight="bold" className="shrink-0 text-primary" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
