import { addTopicLabel, webUrl } from "./topicMetadata.ts";
import type { MindNode, TextStyle } from "./types.ts";

export function unescapeMarkdown(text: string): string {
  return text
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/\\([\\`*_{}\[\]()#!+\-.|~<>])/g, "$1")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

function extractTrailingTags(text: string): { text: string; tags: string[] } {
  const tags: string[] = [];
  let rest = text.trimEnd();
  // Walk backward over contiguous trailing inline-code tags (`Tag` or ``a ` b``).
  while (rest.endsWith("`")) {
    let end = rest.length;
    let fenceLen = 0;
    while (end > 0 && rest[end - 1] === "`") {
      end--;
      fenceLen++;
    }
    const fence = "`".repeat(fenceLen);
    let open = -1;
    let i = end - 1;
    while (i >= 0) {
      if (rest[i] === "`") {
        let runStart = i;
        while (runStart > 0 && rest[runStart - 1] === "`") runStart--;
        const runLen = i - runStart + 1;
        if (runLen === fenceLen) {
          const prev = runStart > 0 ? rest[runStart - 1] : "";
          if (runStart === 0 || prev === " " || prev === "\t") open = runStart;
          break;
        }
        i = runStart - 1;
      } else {
        i--;
      }
    }
    if (open < 0) break;
    const body = rest.slice(open + fenceLen, end);
    if (!body.trim() || body.includes("\n") || body.includes(fence)) break;
    const before = rest.slice(0, open).trimEnd();
    if (!before) {
      // Do not empty the whole topic if it consists solely of a code span.
      if (!tags.length) return { text: body.trim(), tags: [] };
      break;
    }
    tags.unshift(body.trim());
    rest = before;
  }
  return { text: rest, tags };
}

function* topicLinks(text: string) {
  // Consume complete code spans before looking for links in the remaining text.
  const codeOrLink =
    /(?<![\\`])(`+)(?!`).+?(?<!`)\1(?!`)|(?<!!)\[((?:\\.|[^\\\]])+)\]\((?:<([^>\s]+)>|([^)\s]+))\)/g;
  for (const match of text.matchAll(codeOrLink)) {
    if (match[1]) continue;
    const url = webUrl(match[3] || match[4]);
    if (!url) continue;
    const caption = unescapeMarkdown(match[2]).trim();
    yield {
      start: match.index,
      end: match.index + match[0].length,
      raw: match[2],
      caption,
      url,
    };
  }
}

export function parseTopicInline(raw: string): Omit<MindNode, "key" | "children"> {
  let working = raw.trim();
  let labels: string[] | undefined;
  let link: { url: string; label?: string } | undefined;
  let codeOnly = false;
  const style: TextStyle = {};

  function takeTrailingTags() {
    const extracted = extractTrailingTags(working);
    if (extracted.tags.length) {
      working = extracted.text;
      for (const tag of extracted.tags) labels = addTopicLabel(labels, tag);
    } else if (extracted.text !== working) {
      codeOnly = true;
      working = extracted.text;
    }
  }

  // Labels sit at the end of a topic (preserving mid-sentence inline code like `useEffect`).
  takeTrailingTags();

  // Formatting can surround a title link or precede a separate metadata link.
  while (!codeOnly) {
    const underline = /^<u>([\s\S]+)<\/u>$/i.exec(working);
    if (underline) {
      style.underline = true;
      working = underline[1].trim();
      continue;
    }
    const bold = /^\*\*([^\s][\s\S]*?[^\s]|[^\s*])\*\*$/.exec(working);
    if (bold && !bold[1].includes("**")) {
      style.bold = true;
      working = bold[1].trim();
      continue;
    }
    const italic = /^\*([^\s*][\s\S]*?[^\s*]|[^\s*])\*$/.exec(working);
    if (italic && !italic[1].includes("*")) {
      style.italic = true;
      working = italic[1].trim();
      continue;
    }
    if (link) break;
    const [first, second] = topicLinks(working);
    if (!first) break;
    // The exporter makes URL titles clickable even when a separate topic link follows.
    const urlTitle =
      second && second.end === working.length && second.url !== first.url &&
      webUrl(first.caption) === first.url &&
      /^(?:<u>)?\*{0,3}$/i.test(working.slice(0, first.start)) &&
      /^\*{0,3}(?:<\/u>)?\s+$/i.test(working.slice(first.end, second.start));
    const match = urlTitle ? second : first;
    const { caption, url } = match;
    link = caption && caption !== url ? { url, label: caption } : { url };
    const before = urlTitle
      ? working.slice(0, first.start) + first.raw + working.slice(first.end, second.start).trimEnd()
      : working.slice(0, match.start).trimEnd();
    const after = working.slice(match.end).trimStart();
    working = (before && after ? `${before} ${after}` : before || after) || match.raw;
    // Also pick up trailing tags if the author placed a link after the tags.
    takeTrailingTags();
  }

  // Strip stray inline emphasis markers like "**核心**：说明" while keeping escaped asterisks.
  working = working.replace(/(?<!\\)\*\*([^*\n]+?)(?<!\\)\*\*/g, "$1");
  const text = unescapeMarkdown(working).trim();
  const hasStyle = Object.keys(style).length > 0;

  return {
    text,
    ...(labels?.length ? { labels } : {}),
    ...(link ? { link } : {}),
    ...(hasStyle ? { textStyle: style } : {}),
  };
}
