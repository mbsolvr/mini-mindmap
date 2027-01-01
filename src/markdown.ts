import type { FloatingNote, FloatingTopic, MindNode } from "./types.ts";
import { summaryTopicNames } from "./summaries.ts";
import { webUrl } from "./topicMetadata.ts";

function escapeText(value: string) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/([\\`*_{}\[\]()#!+\-.|~])/g, "\\$1")
    .replace(/\r\n?|\n/g, "<br>");
}

function labelCode(raw: string) {
  const label = raw.trim().replace(/[\r\n]+/g, " ");
  let length = 1;
  for (const run of label.matchAll(/`+/g))
    length = Math.max(length, run[0].length + 1);
  const fence = "`".repeat(length);
  const padding = label.startsWith("`") || label.endsWith("`") ? " " : "";
  return fence + padding + label + padding + fence;
}

function markdownUrl(url: string) {
  return `<${url}>`;
}

function nodeContent(node: MindNode) {
  const parts = [];
  if (node.image?.src) {
    const source = node.image.src;
    if (
      !/^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(source) &&
      !webUrl(source)
    ) {
      throw new Error("This image format cannot be exported to Markdown");
    }
    parts.push(
      `![${escapeText(node.image.caption || node.text || "Image")}](${markdownUrl(source)})`,
    );
  }
  const url = webUrl(node.text);
  if (node.text) {
    let text = escapeText(node.text);
    if (url) text = `[${text}](${markdownUrl(url)})`;
    if (node.textStyle?.bold) text = `**${text}**`;
    if (node.textStyle?.italic) text = `*${text}*`;
    if (node.textStyle?.underline) text = `<u>${text}</u>`;
    parts.push(text);
  }
  const link = webUrl(node.link?.url);
  if (link && link !== url)
    parts.push(
      `[${escapeText(node.link?.label || link)}](${markdownUrl(link)})`,
    );
  if (node.labels?.length)
    parts.push(
      node.labels
        .filter((label) => label.trim())
        .map(labelCode)
        .join(" "),
    );
  return parts.join(" ") || "Untitled topic";
}

function appendNoteLines(lines: string[], note: string | undefined, indent: string) {
  if (!note?.trim()) return;
  for (const line of note.replace(/\r\n?/g, "\n").split("\n"))
    lines.push(`${indent}> ${escapeText(line)}`);
}

export function toMarkdown(
  tree: MindNode,
  floatingTopics: FloatingTopic[] = [],
  floatingNotes: FloatingNote[] = [],
  t: (text: string) => string = (value) => value,
) {
  const lines = [`# ${nodeContent(tree)}`, ""];
  if (tree.notes?.trim()) {
    appendNoteLines(lines, tree.notes, "");
    lines.push("");
  }
  function walk(node: MindNode, depth: number) {
    const indent = "  ".repeat(depth);
    lines.push(`${indent}- ${nodeContent(node)}`);
    appendNoteLines(lines, node.notes, `${indent}  `);
    node.children.forEach((child) => walk(child, depth + 1));
  }
  tree.children.forEach((child) => walk(child, 0));
  if (floatingTopics.length) {
    lines.push("", `## ${t("Independent topics")}`, "");
    floatingTopics.forEach((topic) => {
      lines.push(`### ${nodeContent(topic.tree)}`, "");
      if (topic.tree.notes?.trim()) {
        appendNoteLines(lines, topic.tree.notes, "");
        lines.push("");
      }
      topic.tree.children.forEach((child) => walk(child, 0));
      lines.push("");
    });
  }
  if (floatingNotes.length) {
    lines.push("", `## ${t("Floating notes")}`, "");
    floatingNotes.forEach((note) =>
      lines.push(
        `- ${nodeContent({ key: note.key, text: note.text, children: [], textStyle: note.textStyle })}`,
      ),
    );
  }
  if (tree.summaries?.length) {
    const names = summaryTopicNames(tree, floatingTopics);
    lines.push("", `## ${t("Summaries")}`, "");
    tree.summaries.forEach((summary) =>
      lines.push(
        `- ${escapeText(names.get(summary.key) || t("Untitled topic"))}: ${summary.topics.map((key) => escapeText(names.get(key) || t("Untitled topic"))).join(", ")}`,
      ),
    );
  }
  return lines.join("\n") + "\n";
}
