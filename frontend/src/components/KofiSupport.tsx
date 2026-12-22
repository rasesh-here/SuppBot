import { useEffect, useRef, useState } from "react";
import { ArrowUpRightIcon, CoffeeIcon, XIcon } from "@phosphor-icons/react";
import { siteConfig } from "../config/site";

interface Props {
  variant?: "accent" | "card" | "sidebar" | "link";
  label?: string;
  className?: string;
}

/**
 * Fast, theme-native Ko-fi support trigger. Zero third-party scripts at page
 * load; lazily mounts Ko-fi's embed iframe inside a native <dialog> only
 * when clicked.
 */
export default function KofiSupport({ variant = "accent", label = "Support on Ko-fi", className = "" }: Props) {
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const kofiUrl = siteConfig.brand.kofiUrl;
  const kofiEmbedUrl = kofiUrl
    ? `${kofiUrl.replace(/\/$/, "")}/?hidefeed=true&widget=true&embed=true`
    : "";

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [open]);

  return (
    <>
      {variant === "card" ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`group w-full cursor-pointer rounded-box border border-neutral-content/10 bg-base-100/95 p-5 text-left text-base-content transition-colors hover:border-accent/60 ${className}`}
        >
          <div className="flex items-start justify-between gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-field bg-accent/15 text-accent" aria-hidden="true">
              <CoffeeIcon size={19} weight="bold" />
            </span>
            <ArrowUpRightIcon
              size={15}
              weight="bold"
              className="text-base-content/35 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
              aria-hidden="true"
            />
          </div>
          <h3 className="mt-3 text-sm font-semibold">{label}</h3>
          <p className="mt-1 text-xs leading-relaxed text-base-content/65">
            SuppBot is free to self-host. A Ko-fi supports documentation, releases and the next feature.
          </p>
          <span className="mt-3 inline-block text-xs font-medium text-accent">Support the project</span>
        </button>
      ) : variant === "sidebar" ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`inline-flex w-full cursor-pointer items-center gap-2 rounded-field px-1.5 py-1 text-left text-xs font-medium text-base-content/75 hover:bg-base-100 hover:text-base-content ${className}`}
        >
          <CoffeeIcon size={14} weight="bold" className="text-accent" aria-hidden="true" />
          <span>{label}</span>
          <ArrowUpRightIcon size={11} weight="bold" className="ml-auto text-base-content/35" aria-hidden="true" />
        </button>
      ) : variant === "link" ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`inline-flex cursor-pointer items-center gap-1.5 hover:text-accent ${className}`}
        >
          <CoffeeIcon size={14} weight="bold" className="text-accent" aria-hidden="true" />
          <span>{label}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`btn btn-accent gap-2 font-semibold ${className}`}
        >
          <CoffeeIcon size={17} weight="bold" aria-hidden="true" />
          <span>{label}</span>
        </button>
      )}

      <dialog
        ref={dialogRef}
        aria-labelledby="kofi-modal-title"
        onCancel={(e) => {
          e.preventDefault();
          setOpen(false);
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) setOpen(false);
        }}
        className="modal"
      >
        {open && (
          <div className="modal-box max-w-[440px] border border-base-300 bg-base-100 p-4 text-base-content">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 id="kofi-modal-title" className="inline-flex items-center gap-2 text-sm font-bold">
                <CoffeeIcon size={16} weight="bold" className="text-accent" aria-hidden="true" />
                <span>Support on Ko-fi</span>
              </h3>
              <div className="flex items-center gap-1.5">
                <a
                  href={kofiUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-xs btn-ghost gap-1 text-base-content/70 hover:text-base-content"
                >
                  <span>Open page</span>
                  <ArrowUpRightIcon size={12} weight="bold" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close Ko-fi dialog"
                  className="btn btn-xs btn-square btn-ghost text-base-content/70"
                >
                  <XIcon size={14} weight="bold" />
                </button>
              </div>
            </div>

            <div className="overflow-hidden rounded-box border border-base-300 bg-base-200">
              {kofiEmbedUrl && (
                <iframe
                  id="kofiframe"
                  src={kofiEmbedUrl}
                  title="Support Rasesh on Ko-fi"
                  className="h-[640px] w-full border-0"
                />
              )}
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
