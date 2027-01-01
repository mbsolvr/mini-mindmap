import type { MapContent, MindNode } from "./types.ts";

export const MAX_LABELS_PER_TOPIC = 30;
export const MAX_LABEL_LENGTH = 60;
export const LABEL_TONE_COUNT = 6;

export function labelTone(label: string): number {
  const text = label.trim().toLowerCase();
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % LABEL_TONE_COUNT;
}

export function normalizeTopicNote(value: string): string | undefined {
  return value.trim() ? value : undefined;
}

export function normalizeLabel(value: string): string {
  const clean = value.replace(/[\r\n\t]+/g, " ").trim();
  return Array.from(clean).slice(0, MAX_LABEL_LENGTH).join("").trimEnd();
}

export function addTopicLabel(
  labels: string[] | undefined,
  raw: string,
): string[] | undefined {
  const clean = normalizeLabel(raw);
  const current = labels?.filter((label) => label.trim()) || [];
  if (!clean || current.includes(clean) || current.length >= MAX_LABELS_PER_TOPIC)
    return labels?.length ? labels : undefined;
  return [...current, clean];
}

export function removeTopicLabel(
  labels: string[] | undefined,
  target: string,
): string[] | undefined {
  if (!labels?.length) return undefined;
  const next = labels.filter((item) => item !== target);
  return next.length ? next : undefined;
}

export function collectMapLabels(map: MapContent): string[] {
  const found = new Set<string>();
  function visit(node: MindNode) {
    node.labels?.forEach((label) => {
      if (label.trim()) found.add(label);
    });
    node.children.forEach(visit);
  }
  visit(map.tree);
  map.floatingTopics?.forEach(({ tree }) => visit(tree));
  return Array.from(found);
}

export function webUrl(raw?: string): string | undefined {
  const value = raw?.trim();
  if (
    !value ||
    !/^https?:\/\/[^/]/i.test(value) ||
    /[\\\s<>\u0000-\u001f\u007f]/.test(value)
  ) return;
  try {
    const parsed = new URL(value);
    // Keep bare host names free of the slash URL adds for an empty path.
    return /^https?:\/\/[^/?#]+$/i.test(value)
      ? parsed.href.slice(0, -1)
      : parsed.href;
  } catch {
    return;
  }
}

export function normalizeTopicLink(
  rawUrl: string,
  rawLabel?: string,
): { link: { url: string; label?: string } | undefined } | { error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { link: undefined };
  let candidate = trimmed;
  if (trimmed.startsWith("//")) {
    candidate = `https:${trimmed}`;
  } else if (/^(?:localhost|(?:[a-z0-9-]+\.)+[a-z]{2,})(?::\d+)?(?:[/?#]|$)/i.test(trimmed)) {
    candidate = `https://${trimmed}`;
  }
  const url = webUrl(candidate);
  if (!url) return { error: "Only HTTP or HTTPS links are supported" };
  const label = rawLabel?.trim();
  return { link: label ? { url, label } : { url } };
}

export function topicLinkUrl(node: MindNode): string | undefined {
  return webUrl(node.link?.url) ?? webUrl(node.text);
}
