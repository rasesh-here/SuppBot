import { useEffect } from "react";
import { Agentation } from "agentation";

export default function DevAgentation() {
  useEffect(() => {
    function alignBottomLeft() {
      const host = document.querySelector("agentation-toolbar");
      const sr = host?.shadowRoot;
      if (!sr || sr.getElementById("sb-agentation-pos")) return false;
      const style = document.createElement("style");
      style.id = "sb-agentation-pos";
      style.textContent =
        ":host { left: 1.25rem !important; right: auto !important; bottom: 1.25rem !important; }\n" +
        "[data-feedback-toolbar] > div:first-child { margin-left: 0 !important; margin-right: auto !important; }\n";
      sr.appendChild(style);
      return true;
    }

    if (alignBottomLeft()) return;
    const obs = new MutationObserver(() => {
      if (alignBottomLeft()) obs.disconnect();
    });
    obs.observe(document.body, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, []);

  if (import.meta.env.PROD) return null;

  return <Agentation className="sb-agentation" />;
}
