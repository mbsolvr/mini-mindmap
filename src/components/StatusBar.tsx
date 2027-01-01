import type React from "react";
import { useT } from "../i18n.ts";

interface Props {
  status: string;
  urgentStatus?: boolean;
  path: string;
  dirty: boolean;
  paused: boolean;
  zoom: number;
  onFit: () => void;
  onZoom: (step: number) => void;
  onEmptyDoubleClick?: () => void;
  children?: React.ReactNode;
}
export default function StatusBar({
  status,
  urgentStatus = false,
  path,
  dirty,
  paused,
  zoom,
  onFit,
  onZoom,
  onEmptyDoubleClick,
  children,
}: Props) {
  const t = useT();
  return (
    <footer
      className="bottom-bar"
      onDoubleClick={(event) => {
        if (event.target === event.currentTarget) onEmptyDoubleClick?.();
      }}
    >
      <div
        className="bottom-tabs"
        onDoubleClick={(event) => {
          if (event.target === event.currentTarget) onEmptyDoubleClick?.();
        }}
      >
        {children}
      </div>
      <div className="bottom-meta">
        <div
          className={
            "save-status" +
            (dirty || paused ? " unsaved" : path ? " saved" : "") +
            (urgentStatus ? " urgent" : "")
          }
          title={path ? `${t(status)} · ${path}` : t(status)}
        >
          <span className="status-dot" aria-hidden="true" />
          <span className="status-text" role="status">
            {t(status)}
          </span>
        </div>
        <span className="bottom-divider" aria-hidden="true" />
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
      </div>
    </footer>
  );
}
