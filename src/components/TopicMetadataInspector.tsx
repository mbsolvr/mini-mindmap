import { useEffect, useImperativeHandle, useRef, useState } from "react";
import type { MindNode } from "../types.ts";
import { useT } from "../i18n.ts";
import { isComposingKey } from "../keyboard.ts";
import {
  addTopicLabel,
  labelTone,
  MAX_LABELS_PER_TOPIC,
  normalizeTopicLink,
  normalizeTopicNote,
  removeTopicLabel,
  webUrl,
} from "../topicMetadata.ts";
import { MenuIcon, ToolButton } from "./AppMenu.tsx";

export type MetadataTab = "note" | "labels" | "link";

interface Props {
  panelRef: React.RefObject<HTMLElement | null>;
  commitLinkRef: React.Ref<() => boolean>;
  onLinkDraft: (pending: boolean) => void;
  node: MindNode;
  tab: MetadataTab;
  existingLabels: string[];
  onTabChange: (tab: MetadataTab) => void;
  onSaveNote: (notes: string | undefined, record: boolean) => boolean | undefined;
  onChangeLabels: (labels: string[] | undefined) => void;
  onSaveLink: (link: MindNode["link"]) => boolean | undefined;
  onOpenLink: (url: string) => void;
  onComposition: (active: boolean) => void;
  onClose: () => void;
}

export default function TopicMetadataInspector({
  panelRef,
  commitLinkRef,
  onLinkDraft,
  node,
  tab,
  existingLabels,
  onTabChange,
  onSaveNote,
  onChangeLabels,
  onSaveLink,
  onOpenLink,
  onComposition,
  onClose,
}: Props) {
  const t = useT();
  const [noteDraft, setNoteDraft] = useState(node.notes ?? "");
  const [labelDraft, setLabelDraft] = useState("");
  const [linkUrl, setLinkUrl] = useState(node.link?.url ?? "");
  const [linkLabel, setLinkLabel] = useState(node.link?.label ?? "");
  const [linkError, setLinkError] = useState("");
  const noteInputRef = useRef<HTMLTextAreaElement>(null);
  const editingNote = useRef(false);
  const labelInputRef = useRef<HTMLInputElement>(null);
  const linkInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setNoteDraft(node.notes ?? "");
  }, [node.key, node.notes]);

  useEffect(() => {
    setLinkUrl(node.link?.url ?? "");
    setLinkLabel(node.link?.label ?? "");
    setLinkError("");
  }, [node.key, node.link?.url, node.link?.label]);

  useEffect(() => {
    editingNote.current = false;
    if (tab === "note") noteInputRef.current?.focus();
    else if (tab === "labels") labelInputRef.current?.focus();
    else linkInputRef.current?.focus();
  }, [tab, node.key]);

  const labels = node.labels?.filter((item) => item.trim()) || [];
  const atLabelLimit = labels.length >= MAX_LABELS_PER_TOPIC;
  const suggestions =
    tab === "labels" && !atLabelLimit
      ? existingLabels.filter((item) => !labels.includes(item))
      : [];
  const hasNote = !!node.notes?.trim();
  const hasLink = !!node.link?.url?.trim();
  const savedUrl = webUrl(node.link?.url);
  const linkChanged =
    tab === "link" &&
    (linkUrl !== (node.link?.url ?? "") || linkLabel !== (node.link?.label ?? ""));
  useEffect(() => {
    if (!linkChanged) return;
    onLinkDraft(true);
    return () => onLinkDraft(false);
  }, [linkChanged, onLinkDraft]);

  function updateNote(raw: string) {
    setNoteDraft(raw);
    const next = normalizeTopicNote(raw);
    // Persist every change for recovery, but keep one undo step per focus.
    if (next !== node.notes && onSaveNote(next, !editingNote.current))
      editingNote.current = true;
  }

  function submitLabel() {
    if (atLabelLimit) return;
    const next = addTopicLabel(node.labels, labelDraft);
    if (next !== node.labels) onChangeLabels(next);
    setLabelDraft("");
    labelInputRef.current?.focus();
  }

  function submitLink() {
    if (!linkChanged) return true;
    const result = normalizeTopicLink(linkUrl, linkLabel);
    if ("error" in result) {
      setLinkError(result.error);
      linkInputRef.current?.focus();
      return false;
    }
    if (onSaveLink(result.link) === false) return false;
    setLinkError("");
    setLinkUrl(result.link?.url ?? "");
    setLinkLabel(result.link?.label ?? "");
    return true;
  }
  useImperativeHandle(commitLinkRef, () => submitLink);

  return (
    <aside
      ref={panelRef}
      className="workspace-panel topic-inspector"
      aria-label={t("Topic details")}
    >
      <div className="panel-heading inspector-heading">
        <MenuIcon
          name={
            tab === "note"
              ? "Topic note"
              : tab === "labels"
                ? "Topic labels"
                : "Topic link"
          }
        />
        <strong title={node.text || t("Untitled topic")}>
          {node.text || t("Untitled topic")}
        </strong>
        <ToolButton name="Close" shortcut="Esc" onClick={onClose} />
      </div>

      <div className="inspector-tabs" role="tablist" aria-label={t("Topic details")}>
        {(
          [
            ["note", "Topic note", hasNote ? "•" : ""],
            ["labels", "Topic labels", labels.length ? String(labels.length) : ""],
            ["link", "Topic link", hasLink ? "•" : ""],
          ] as const
        ).map(([id, label, badge]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => {
              if (submitLink()) onTabChange(id);
            }}
          >
            <MenuIcon name={label} />
            <span>{t(label)}</span>
            {badge && <small className="inspector-badge">{badge}</small>}
          </button>
        ))}
      </div>

      {tab === "note" && (
        <div className="inspector-body" role="tabpanel">
          <textarea
            ref={noteInputRef}
            className="inspector-textarea"
            rows={6}
            aria-label={t("Topic note")}
            placeholder={t("Write a topic note")}
            value={noteDraft}
            onChange={(event) => updateNote(event.target.value)}
            onBlur={() => {
              editingNote.current = false;
            }}
            onCompositionStart={() => onComposition(true)}
            onCompositionEnd={(event) => {
              updateNote(event.currentTarget.value);
              onComposition(false);
            }}
            onKeyDown={(event) => {
              if (isComposingKey(event)) return;
              if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                event.preventDefault();
                onClose();
              }
            }}
          />
          <div className="inspector-footer">
            {hasNote && (
              <button
                type="button"
                className="inspector-secondary"
                onClick={() => {
                  editingNote.current = false;
                  setNoteDraft("");
                  onSaveNote(undefined, true);
                }}
              >
                {t("Remove note")}
              </button>
            )}
            <button
              type="button"
              className="inspector-primary"
              onClick={onClose}
            >
              {t("Done")}
            </button>
          </div>
        </div>
      )}

      {tab === "labels" && (
        <div className="inspector-body" role="tabpanel">
          <form
            className="inspector-inline-form"
            onSubmit={(event) => {
              event.preventDefault();
              submitLabel();
            }}
          >
            <input
              ref={labelInputRef}
              type="text"
              aria-label={t("Add label")}
              placeholder={t("Add label")}
              disabled={atLabelLimit}
              value={labelDraft}
              onChange={(event) => setLabelDraft(event.target.value)}
              onCompositionStart={() => onComposition(true)}
              onCompositionEnd={(event) => {
                setLabelDraft(event.currentTarget.value);
                onComposition(false);
              }}
            />
            <button
              type="submit"
              className="inspector-primary"
              disabled={atLabelLimit || !labelDraft.trim()}
            >
              {t("Add")}
            </button>
          </form>
          {atLabelLimit && (
            <div role="status" className="panel-empty">
              {t("Label limit reached")} ({MAX_LABELS_PER_TOPIC})
            </div>
          )}

          {labels.length ? (
            <div className="inspector-chips">
              {labels.map((label, index) => (
                <span
                  className="inspector-chip"
                  data-tone={labelTone(label)}
                  key={`${index}-${label}`}
                >
                  <span className="node-label-dot" aria-hidden="true" />
                  <span>{label}</span>
                  <button
                    type="button"
                    aria-label={`${t("Remove label")} ${label}`}
                    onClick={() =>
                      onChangeLabels(removeTopicLabel(node.labels, label))
                    }
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <div className="panel-empty">{t("No labels yet")}</div>
          )}

          {!!suggestions.length && (
            <div className="inspector-suggestions">
              <h4>{t("Existing labels")}</h4>
              <div className="inspector-chips">
                {suggestions.map((label) => (
                  <button
                    type="button"
                    className="inspector-suggestion"
                    data-tone={labelTone(label)}
                    key={label}
                    onClick={() =>
                      onChangeLabels(addTopicLabel(node.labels, label))
                    }
                  >
                    <span className="node-label-dot" aria-hidden="true" />
                    <span>＋ {label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "link" && (
        <form
          className="inspector-body"
          role="tabpanel"
          onSubmit={(event) => {
            event.preventDefault();
            submitLink();
          }}
        >
          <label className="inspector-field">
            <span>{t("Link URL")}</span>
            <input
              ref={linkInputRef}
              type="text"
              inputMode="url"
              spellCheck={false}
              aria-label={t("Link URL")}
              placeholder="https://example.com"
              value={linkUrl}
              onChange={(event) => {
                setLinkUrl(event.target.value);
                if (linkError) setLinkError("");
              }}
              onCompositionStart={() => onComposition(true)}
              onCompositionEnd={(event) => {
                setLinkUrl(event.currentTarget.value);
                onComposition(false);
              }}
            />
          </label>
          <label className="inspector-field">
            <span>{t("Link label")}</span>
            <input
              type="text"
              aria-label={t("Link label")}
              placeholder={t("Optional display name")}
              value={linkLabel}
              onChange={(event) => setLinkLabel(event.target.value)}
              onCompositionStart={() => onComposition(true)}
              onCompositionEnd={(event) => {
                setLinkLabel(event.currentTarget.value);
                onComposition(false);
              }}
            />
          </label>
          {linkError && (
            <p className="inspector-error" role="alert">
              {t(linkError)}
            </p>
          )}
          <div className="inspector-footer">
            {hasLink && (
              <>
                <button
                  type="button"
                  className="inspector-secondary"
                  disabled={!savedUrl}
                  onClick={() => savedUrl && onOpenLink(savedUrl)}
                >
                  {t("Open link")}
                </button>
                <button
                  type="button"
                  className="inspector-secondary"
                  onClick={() => {
                    setLinkUrl("");
                    setLinkLabel("");
                    setLinkError("");
                    onSaveLink(undefined);
                  }}
                >
                  {t("Remove link")}
                </button>
              </>
            )}
            <button type="submit" className="inspector-primary">
              {t("Save")}
            </button>
          </div>
        </form>
      )}
    </aside>
  );
}
