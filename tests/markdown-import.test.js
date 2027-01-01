import { test } from "node:test";
import assert from "node:assert/strict";
import { toMarkdown } from "../src/markdown.ts";
import {
  isBlankMap,
  isOutlinePaste,
  outlineToMap,
  parseMarkdownOutline,
  parseOutlinePaste,
} from "../src/markdownImport.ts";
import { aiMindmapPrompt } from "../src/aiPrompt.ts";
import { parseDocument } from "../src/document.ts";

test("round-trips exported Markdown with labels, multi-line notes, links and styles", () => {
  const original = {
    key: "root",
    text: "项目 #1",
    labels: ["草案"],
    notes: "整体说明\n第二行",
    children: [
      {
        key: "c1",
        text: "核心模块",
        labels: ["P0", "后端"],
        notes: "需要关注 *性能*",
        link: { url: "https://example.com/spec", label: "规格书" },
        children: [
          {
            key: "c1a",
            text: "a * b",
            textStyle: { bold: true },
            children: [],
          },
        ],
      },
    ],
  };

  const md = toMarkdown(original);
  const roots = parseMarkdownOutline(md);
  assert.equal(roots.length, 1);
  const root = roots[0];
  assert.equal(root.text, "项目 #1");
  assert.deepEqual(root.labels, ["草案"]);
  assert.equal(root.notes, "整体说明\n第二行");
  assert.equal(root.children.length, 1);
  const child = root.children[0];
  assert.equal(child.text, "核心模块");
  assert.deepEqual(child.labels, ["P0", "后端"]);
  assert.equal(child.notes, "需要关注 *性能*");
  assert.deepEqual(child.link, { url: "https://example.com/spec", label: "规格书" });
  assert.equal(child.children[0].text, "a * b");
  assert.deepEqual(child.children[0].textStyle, { bold: true });

  // Ensure produced document passes native schema validation.
  const map = outlineToMap(roots, "Fallback", "slate");
  const validated = parseDocument(
    JSON.stringify({ format: "mini-mindmap", version: 4, type: "map", ...map }),
  );
  assert.equal(validated.type, "map");
  assert.equal(validated.tree.template, "slate");
});

test("keeps text, code-span labels and escaped link captions across Markdown export and import", () => {
  const original = {
    key: "r", children: [],
    text: "A & B < C > D, &amp; <br>",
    notes: "1 > 0 & 1 < 2\n&lt;br&gt;",
    labels: ["a`[click](https://example.org)", "``edge``", "yes"],
    link: { url: "https://example.com", label: "A [B] & C" },
    textStyle: { bold: true },
  };
  const [root] = parseMarkdownOutline(toMarkdown(original));
  assert.deepEqual({ ...root, key: original.key }, original);
});

test("links in inline code stay literal and cannot replace a real topic link", () => {
  const example = "[sample](https://example.org/demo)";
  const docs = { url: "https://example.org/docs", label: "Docs" };
  for (const code of ["`" + example + "`", "``a`b " + example + "``"]) {
    const title = "Use " + code + " here";
    const [root] = parseMarkdownOutline("# " + title + " [Docs](https://example.org/docs) `js`");
    assert.equal(root.text, title);
    assert.deepEqual(root.link, docs);
    assert.deepEqual(root.labels, ["js"]);
    assert.equal(parseOutlinePaste("- " + title)[0].link, undefined);
  }
  const [literal] = parseMarkdownOutline("# `" + example + "`");
  assert.equal(literal.text, example);
  assert.equal(literal.link, undefined);
});

test("a URL title and its distinct topic link survive Markdown round trips", () => {
  for (const extra of [
    { link: { url: "https://example.org/spec" } },
    { link: { url: "https://example.org/docs", label: "A [B] & C" },
      textStyle: { bold: true, italic: true, underline: true }, labels: ["P1"] },
  ]) {
    const original = {
      key: "r", children: [], text: "https://example.org/a_(b)?x=1&y=2", ...extra,
    };
    const md = toMarkdown(original);
    assert.ok(md.includes("](<" + original.text + ">)"));
    const [root] = parseMarkdownOutline(md);
    assert.deepEqual({ ...root, key: original.key }, original);
  }
  const [other] = parseMarkdownOutline("# [One](https://one.org) and [Two](https://two.org)");
  assert.deepEqual(other.link, { label: "One", url: "https://one.org" });
});

test("a formatted URL remains the title when it has labels", () => {
  const original = { key: "r", children: [], text: "https://example.org/path?a=1&b=2",
    textStyle: { underline: true, bold: true }, labels: ["P0"] };
  const [root] = parseMarkdownOutline(toMarkdown(original));
  assert.equal(root.text, original.text);
  assert.deepEqual(root.textStyle, original.textStyle);
  assert.deepEqual(root.labels, original.labels);
  assert.equal(root.link.url, original.text);
});

test("note budget accepts the exact limit and rejects the entire outline on overflow", () => {
  const first = "x".repeat(999_998);
  const md = "# A\n> " + first + "\n> y";
  const [root] = parseMarkdownOutline(md);
  assert.equal(root.notes.length, 1_000_000);
  assert.ok(root.notes.endsWith("\ny"));
  for (const parse of [parseMarkdownOutline, parseOutlinePaste]) {
    assert.throws(() => parse(md + "\n- B\n  > important"), /1,000,000/);
    assert.throws(() => parse("Plain\n> " + "x".repeat(1_000_001)), /1,000,000/);
    const [a, b] = parse("A\n> " + first + "\nB\n> ok");
    assert.equal(a.notes.length, first.length);
    assert.equal(b.notes, "ok");
  }
});

test("code fence info strings never hide the rest of the outline", () => {
  for (const info of ["c++", "c#", "js title=src", " python linenums=1"]) {
    const [root] = parseMarkdownOutline([
      "# Plan", "- A", "```" + info, "int value;", "- inside code",
      "```", "- B", "## Next", "- C",
    ].join("\n"));
    assert.deepEqual(root.children.map((n) => n.text), ["A", "B", "Next"], info);
    assert.equal(root.children[0].notes, undefined);
    assert.equal(root.children[2].children[0].text, "C");
  }
});

test("a short outline with an embedded code example retains its surrounding topics", () => {
  const [root] = parseMarkdownOutline("# Plan\n- First\n```\ncommand\n```\n- Last");
  assert.equal(root.text, "Plan");
  assert.deepEqual(root.children.map(({ text }) => text), ["First", "Last"]);
});

test("parses realistic ChatGPT / Gemini fenced Markdown with mixed headings, lists and metadata", () => {
  const aiOutput = [
    "好的，这是整理好的大纲：",
    "```markdown",
    "# AI Agent 架构演进 `深度长文` `2027`",
    "> 梳理从单轮对话到自主规划的核心变化",
    "",
    "## 核心能力",
    "- **记忆系统**：短期上下文与长期向量库 `重点`",
    "  > 结合本地索引减少 Token 消耗",
    "  - 语义检索 [论文原文](https://example.com/rag)",
    "  - [工具调用规范](https://example.com/tools)",
    "- 危险链接测试 [忽略](javascript:alert(1))",
    "",
    "## 落地建议",
    "1. 先做轻量闭环",
    "2. [x] 保持本地优先 `已验证`",
    "```",
    "希望对你有帮助！",
  ].join("\n");

  assert.equal(isOutlinePaste(aiOutput), true);
  const roots = parseMarkdownOutline(aiOutput);
  assert.equal(roots.length, 1);
  const root = roots[0];
  assert.equal(root.text, "AI Agent 架构演进");
  assert.deepEqual(root.labels, ["深度长文", "2027"]);
  assert.equal(root.notes, "梳理从单轮对话到自主规划的核心变化");
  assert.equal(root.children.length, 2);

  const cap = root.children[0];
  assert.equal(cap.text, "核心能力");
  assert.equal(cap.children[0].text, "记忆系统：短期上下文与长期向量库");
  assert.deepEqual(cap.children[0].labels, ["重点"]);
  assert.equal(cap.children[0].notes, "结合本地索引减少 Token 消耗");
  assert.equal(cap.children[0].children[0].text, "语义检索");
  assert.deepEqual(cap.children[0].children[0].link, {
    url: "https://example.com/rag",
    label: "论文原文",
  });
  assert.equal(cap.children[0].children[1].text, "工具调用规范");
  assert.deepEqual(cap.children[0].children[1].link, {
    url: "https://example.com/tools",
    label: "工具调用规范",
  });
  assert.equal(cap.children[1].link, undefined);

  const advice = root.children[1];
  assert.equal(advice.children.length, 2);
  assert.equal(advice.children[0].text, "先做轻量闭环");
  assert.equal(advice.children[1].text, "保持本地优先");
  assert.deepEqual(advice.children[1].labels, ["已验证"]);
});

test("long single-line pastes skip outline parsing without blocking the editor", () => {
  const text = "x".repeat(64 * 1024);
  const start = performance.now();
  assert.deepEqual(parseOutlinePaste(text), []);
  const elapsed = performance.now() - start;
  assert.ok(elapsed < 500, "Single-line detection took " + elapsed + " ms");
  assert.deepEqual(parseOutlinePaste("  \r\n" + text + "\n "), []);
  assert.equal(parseOutlinePaste("A\r\n  \r\nB").length, 2);
  assert.equal(parseOutlinePaste("# Title")[0].text, "Title");
});

test("parses plain indented outlines and guards single-line plain text", () => {
  assert.equal(isOutlinePaste("hello world"), false);
  assert.equal(isOutlinePaste("   "), false);
  assert.equal(isOutlinePaste("- 单行列表 `P0`"), true);

  const plain = "产品规划\n  需求调研\n    用户访谈\n  交互设计";
  assert.equal(isOutlinePaste(plain), true);
  const roots = parseMarkdownOutline(plain);
  assert.equal(roots.length, 1);
  assert.equal(roots[0].text, "产品规划");
  assert.equal(roots[0].children[0].text, "需求调研");
  assert.equal(roots[0].children[0].children[0].text, "用户访谈");
  assert.equal(roots[0].children[1].text, "交互设计");
});

test("wraps multi-root outlines cleanly and detects blank maps", () => {
  const roots = parseMarkdownOutline("- 分支 A\n- 分支 B");
  assert.equal(roots.length, 2);
  const map = outlineToMap(roots, "导入的导图");
  assert.equal(map.tree.text, "导入的导图");
  assert.equal(map.tree.children.length, 2);

  assert.equal(
    isBlankMap({ tree: { key: "r", text: "中心主题", children: [] } }),
    true,
  );
  assert.equal(
    isBlankMap({ tree: { key: "r", text: "Central Topic", children: [] } }),
    true,
  );
  for (const custom of [{ tabTitle: "Plan" }, { layout: "org" }, { textStyle: { bold: true } }]) {
    assert.equal(isBlankMap({ tree: { key: "r", text: "Central Topic", children: [], ...custom } }), false);
  }
  assert.equal(
    isBlankMap({
      tree: { key: "r", text: "中心主题", notes: "已有备注", children: [] },
    }),
    false,
  );
  assert.equal(
    isBlankMap({ tree: { key: "r", text: "自定义标题", children: [] } }),
    false,
  );
});

test("provides localized universal AI prompts covering headings, bullets, notes, tags and links", () => {
  for (const lang of ["en", "zh", "ja", "ko"]) {
    const prompt = aiMindmapPrompt(lang);
    assert.ok(prompt.length > 80);
    assert.match(prompt, /#/);
    assert.match(prompt, />/);
    assert.match(prompt, /`/);
    assert.match(prompt, /https:\/\//);
  }
});

test("preserves mid-sentence inline code, skips invalid links before valid ones, and caps oversized pastes", () => {
  const roots = parseMarkdownOutline([
    "# 技术笔记 `架构`",
    "- 调用 `useEffect` 监听变化 `前端` `P0`",
    "- 查看 [配置](config.json) 或 [无效](javascript:alert(1)) 与 [官方文档](https://example.com/docs) `参考`",
    "- 带链接在后 `重点` [详情](https://example.com/detail)",
  ].join("\n"));
  assert.equal(roots.length, 1);
  assert.equal(roots[0].children[0].text, "调用 `useEffect` 监听变化");
  assert.deepEqual(roots[0].children[0].labels, ["前端", "P0"]);
  assert.deepEqual(roots[0].children[1].link, {
    url: "https://example.com/docs",
    label: "官方文档",
  });
  assert.deepEqual(roots[0].children[1].labels, ["参考"]);
  assert.equal(roots[0].children[2].text, "带链接在后");
  assert.deepEqual(roots[0].children[2].labels, ["重点"]);
  assert.deepEqual(roots[0].children[2].link, {
    url: "https://example.com/detail",
    label: "详情",
  });

  const huge = Array.from({ length: 6500 }, (_, i) => `- item ${i}`).join("\n");
  const parsedHuge = parseMarkdownOutline(huge);
  assert.equal(parsedHuge.length, 5001);
});

test("unwraps fenced AI outlines containing inner code blocks and normalizes inline link spacing", () => {
  const withInnerFence = [
    "以下是整理好的导图：",
    "```markdown",
    "# React Hooks",
    "- useEffect",
    "```js",
    "useEffect(() => {}, []);",
    "```",
    "- 详见 [官方文档](https://react.dev) 说明",
    "```",
    "希望能帮到你！",
  ].join("\n");
  const [root] = parseMarkdownOutline(withInnerFence);
  assert.equal(root.text, "React Hooks");
  assert.deepEqual(
    root.children.map((node) => node.text),
    ["useEffect", "详见 说明"],
  );
  assert.deepEqual(root.children[1].link, {
    url: "https://react.dev",
    label: "官方文档",
  });

  const fourTicks = [
    "````markdown",
    "# 外层四反引号",
    "```",
    "ignored code",
    "```",
    "- 保留子节点",
    "````",
  ].join("\n");
  const [fourRoot] = parseMarkdownOutline(fourTicks);
  assert.equal(fourRoot.text, "外层四反引号");
  assert.deepEqual(
    fourRoot.children.map((node) => node.text),
    ["保留子节点"],
  );

  // Two separate code blocks with prose between them must not be unwrapped as one outline.
  const separateBlocks = [
    "```js",
    "foo()",
    "```",
    "plain note",
    "```js",
    "bar()",
    "```",
  ].join("\n");
  const [plainRoot] = parseMarkdownOutline(separateBlocks);
  assert.equal(plainRoot.text, "plain note");

  // Large note block stays linear and fast.
  const longNote = ["# 标题", ...Array.from({ length: 4000 }, (_, i) => `> 行 ${i}`)].join("\n");
  const [noted] = parseMarkdownOutline(longNote);
  assert.equal(noted.notes.split("\n").length, 4000);
});
