import { MAX_MAP_OBJECTS, MAX_OUTLINE_NOTE_CHARS } from "./limits.ts";
import { isDefaultRootTitle, makeKey } from "./model.ts";
import { normalizeTopicNote } from "./topicMetadata.ts";
import type { MapContent, MindNode } from "./types.ts";
import { parseTopicInline, unescapeMarkdown } from "./markdownInline.ts";

export { parseTopicInline };

const OPEN_FENCE_RE = /^[ \t]*(`{3,})([^`]*)$/;
const CLOSE_FENCE_RE = /^[ \t]*(`{3,})[ \t]*$/;

function hasBalancedInnerFences(lines: string[], start: number, end: number): boolean {
  let openLen = 0;
  for (let i = start; i < end; i++) {
    if (openLen === 0) {
      const open = OPEN_FENCE_RE.exec(lines[i]);
      if (open) openLen = open[1].length;
    } else {
      const close = CLOSE_FENCE_RE.exec(lines[i]);
      if (close && close[1].length >= openLen) openLen = 0;
    }
  }
  return openLen === 0;
}

function stripOuterFence(normalized: string): string {
  const lines = normalized.split("\n");
  let firstIdx = -1;
  let openLen = 0;
  let openLang = "";
  for (let i = 0; i < lines.length; i++) {
    const match = OPEN_FENCE_RE.exec(lines[i]);
    if (match) {
      firstIdx = i;
      openLen = match[1].length;
      openLang = match[2].trim().split(/\s+/, 1)[0];
      break;
    }
  }
  if (firstIdx < 0) return normalized;
  let lastIdx = -1;
  for (let i = lines.length - 1; i > firstIdx; i--) {
    const match = CLOSE_FENCE_RE.exec(lines[i]);
    if (match && match[1].length >= openLen) {
      lastIdx = i;
      break;
    }
  }
  if (lastIdx < 0) return normalized;

  const surrounding = [
    ...lines.slice(0, firstIdx),
    ...lines.slice(lastIdx + 1),
  ].filter((line) => line.trim());

  if (surrounding.length > 0) {
    // Allow a short AI preamble and postscript, but keep the surrounding outline.
    if (
      !/^(markdown|md)?$/i.test(openLang) ||
      surrounding.length > 4 ||
      surrounding.some(
        (line) =>
          HEADING_RE.test(line.trim()) || LIST_RE.test(line) || FENCE_RE.test(line),
      )
    )
      return normalized;
  }

  let firstInnerIdx = -1;
  let innerFenceCount = 0;
  for (let i = firstIdx + 1; i < lastIdx; i++) {
    if (OPEN_FENCE_RE.test(lines[i])) {
      if (firstInnerIdx < 0) firstInnerIdx = i;
      innerFenceCount++;
    }
  }
  if (innerFenceCount > 0) {
    const firstInnerLang = OPEN_FENCE_RE.exec(lines[firstInnerIdx])?.[2].trim() ?? "";
    const canContainFences =
      openLen >= 4 ||
      /^(markdown|md)$/i.test(openLang) ||
      (openLang === "" && firstInnerLang !== "");
    if (!canContainFences || !hasBalancedInnerFences(lines, firstIdx + 1, lastIdx))
      return normalized;
  }

  return lines.slice(firstIdx + 1, lastIdx).join("\n");
}

function measureIndent(prefix: string): number {
  let width = 0;
  for (const ch of prefix) width += ch === "\t" ? 2 : 1;
  return width;
}

const HEADING_RE = /^(#{1,6})[ \t]+(.+?)(?:[ \t]+#+)?$/;
const LIST_RE = /^([ \t]*)(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?(.+)$/;
const QUOTE_RE = /^[ \t]*>[ \t]?(.*)$/;
const HR_RE = /^[ \t]*(?:---+|\*\*\*+|___+)[ \t]*$/;
const FENCE_RE = /^[ \t]*```/;
// Stop just above the node limit so giant pastes fail fast with the standard budget error.
const MAX_PARSED_TOPICS = MAX_MAP_OBJECTS + 1;

function parseNormalizedOutline(normalized: string): MindNode[] {
  const cleaned = stripOuterFence(normalized);
  if (!cleaned) return [];
  const lines = cleaned.split("\n");
  const hasMarkdownStructure = lines.some(
    (line) => HEADING_RE.test(line.trim()) || LIST_RE.test(line),
  );

  const roots: MindNode[] = [];
  let lastNode: MindNode | null = null;
  let pendingNotes: string[] = [];
  let totalNoteChars = 0;
  let openFenceLen = 0;
  let parsedTopics = 0;

  function flushNotes() {
    if (lastNode && pendingNotes.length) {
      const normalizedNote = normalizeTopicNote(pendingNotes.join("\n"));
      if (normalizedNote !== undefined) lastNode.notes = normalizedNote;
    }
    pendingNotes = [];
  }

  function pushNoteLine(rawLine: string) {
    if (!lastNode) return;
    const piece = unescapeMarkdown(rawLine);
    if (!pendingNotes.length && !piece.trim()) return;
    totalNoteChars += piece.length + (pendingNotes.length ? 1 : 0);
    if (totalNoteChars > MAX_OUTLINE_NOTE_CHARS)
      throw new Error("Outline notes exceed 1,000,000 characters");
    pendingNotes.push(piece);
  }

  function toggleFence(line: string): boolean {
    if (openFenceLen === 0) {
      const open = OPEN_FENCE_RE.exec(line);
      if (!open) return false;
      openFenceLen = open[1].length;
      return true;
    }
    const close = CLOSE_FENCE_RE.exec(line);
    if (close && close[1].length >= openFenceLen) openFenceLen = 0;
    return true;
  }

  if (!hasMarkdownStructure) {
    // Plain indented outline fallback (e.g. Tab or space-indented text).
    const stack: { indent: number; node: MindNode }[] = [];
    for (const line of lines) {
      if (parsedTopics >= MAX_PARSED_TOPICS) break;
      if (toggleFence(line)) continue;
      if (!line.trim() || HR_RE.test(line)) continue;
      const quote = QUOTE_RE.exec(line);
      if (quote && lastNode) {
        pushNoteLine(quote[1]);
        continue;
      }
      const match = /^([ \t]*)(.+)$/.exec(line);
      if (!match) continue;
      const indent = measureIndent(match[1]);
      const data = parseTopicInline(match[2]);
      if (!data.text && !data.link) continue;
      flushNotes();
      const node: MindNode = { key: makeKey(), ...data, children: [] };
      parsedTopics += 1;
      while (stack.length && stack[stack.length - 1].indent >= indent)
        stack.pop();
      const parent = stack.at(-1)?.node;
      if (parent) parent.children.push(node);
      else roots.push(node);
      stack.push({ indent, node });
      lastNode = node;
    }
    flushNotes();
    return roots;
  }

  const headingStack: { level: number; node: MindNode }[] = [];
  let listStack: { indent: number; node: MindNode }[] = [];

  for (const line of lines) {
    if (parsedTopics >= MAX_PARSED_TOPICS) break;
    if (toggleFence(line)) continue;
    const trimmed = line.trim();
    if (!trimmed || HR_RE.test(trimmed)) continue;

    const quote = QUOTE_RE.exec(line);
    if (quote && lastNode) {
      pushNoteLine(quote[1]);
      continue;
    }

    const heading = HEADING_RE.exec(trimmed);
    if (heading) {
      const level = heading[1].length;
      const data = parseTopicInline(heading[2]);
      if (!data.text && !data.link) continue;
      flushNotes();
      const node: MindNode = { key: makeKey(), ...data, children: [] };
      parsedTopics += 1;
      while (
        headingStack.length &&
        headingStack[headingStack.length - 1].level >= level
      )
        headingStack.pop();
      const parent = headingStack.at(-1)?.node;
      if (parent) parent.children.push(node);
      else roots.push(node);
      headingStack.push({ level, node });
      listStack = [];
      lastNode = node;
      continue;
    }

    const list = LIST_RE.exec(line);
    if (list) {
      const indent = measureIndent(list[1]);
      const data = parseTopicInline(list[2]);
      if (!data.text && !data.link) continue;
      flushNotes();
      const node: MindNode = { key: makeKey(), ...data, children: [] };
      parsedTopics += 1;
      while (listStack.length && listStack[listStack.length - 1].indent >= indent)
        listStack.pop();
      const parent = listStack.at(-1)?.node ?? headingStack.at(-1)?.node;
      if (parent) parent.children.push(node);
      else roots.push(node);
      listStack.push({ indent, node });
      lastNode = node;
      continue;
    }

    // Plain paragraph line right below a heading/item becomes part of its topic note.
    if (lastNode) pushNoteLine(trimmed);
  }

  flushNotes();
  return roots;
}

export function parseMarkdownOutline(raw: string): MindNode[] {
  const normalized = raw.replace(/\r\n?/g, "\n").trim();
  if (!normalized) return [];
  return parseNormalizedOutline(normalized);
}

export function parseOutlinePaste(raw: string): MindNode[] {
  const trimmed = raw.replace(/\r\n?/g, "\n").trim();
  if (!trimmed) return [];
  const looksStructured =
    trimmed.includes("\n") ||
    HEADING_RE.test(trimmed) ||
    LIST_RE.test(trimmed) ||
    FENCE_RE.test(trimmed);
  if (!looksStructured) return [];
  return parseNormalizedOutline(trimmed);
}

export function isOutlinePaste(raw: string): boolean {
  return parseOutlinePaste(raw).length > 0;
}

export function isBlankMap(map: MapContent): boolean {
  const { tree } = map;
  return (
    !tree.children.length &&
    !tree.tabTitle &&
    !tree.textStyle &&
    (!tree.layout || tree.layout === "mindmap") &&
    !map.floatingTopics?.length &&
    !map.floatingNotes?.length &&
    !tree.image &&
    !tree.notes &&
    !tree.labels?.length &&
    !tree.link &&
    isDefaultRootTitle(tree.text)
  );
}

export function outlineToMap(
  roots: MindNode[],
  fallbackTitle: string,
  template?: string,
): MapContent {
  if (roots.length === 1) {
    const root = roots[0];
    return {
      tree: {
        ...root,
        layout: "mindmap",
        ...(template ? { template } : {}),
      },
    };
  }
  return {
    tree: {
      key: makeKey(),
      text: fallbackTitle,
      layout: "mindmap",
      ...(template ? { template } : {}),
      children: roots,
    },
  };
}
