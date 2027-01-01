import { useT } from "../i18n.ts";

interface Props {
  status: string;
  path: string;
  dirty: boolean;
  paused: boolean;
  zoom: number;
  onFit: () => void;
  onZoom: (step: number) => void;
}
export default function StatusBar({
  status,
  path,
  dirty,
  paused,
  zoom,
  onFit,
  onZoom,
}: Props) {
  const t = useT();
  return (
    <footer className="bottom-bar">
      <div
        className={
          "save-status" + (dirty || paused ? " unsaved" : path ? " saved" : "")
        }
        title={path ? `${t(status)} · ${path}` : t(status)}
      >
        <span className="status-text" role="status">
          {t(status)}
        </span>
      </div>
      <div className="zoom-controls" aria-label={t("Canvas zoom")}>
        <button
          type="button"
          aria-label={t("Fit Canvas")}
          title={t("Fit canvas (F)")}
          onClick={onFit}
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5" />
          </svg>
        </button>
        <button
          type="button"
          aria-label={t("Zoom Out")}
          title={t("Zoom Out") + " (Ctrl+−)"}
          disabled={zoom <= 0.2}
          onClick={() => onZoom(-0.1)}
        >
          −
        </button>
        <button
          type="button"
          className="zoom-reset"
          aria-label={t("Reset Zoom")}
          title={t("Reset Zoom") + " (100%)"}
          onClick={() => onZoom(1 - zoom)}
        >
          <output aria-label={t("Current zoom")}>
            {Math.round(zoom * 100)}%
          </output>
        </button>
        <button
          type="button"
          aria-label={t("Zoom In")}
          title={t("Zoom In") + " (Ctrl++)"}
          disabled={zoom >= 2}
          onClick={() => onZoom(0.1)}
        >
          ＋
        </button>
      </div>
    </footer>
  );
}
