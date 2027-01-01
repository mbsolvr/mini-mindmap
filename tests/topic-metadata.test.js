import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LABEL_TONE_COUNT,
  MAX_LABEL_LENGTH,
  MAX_LABELS_PER_TOPIC,
  addTopicLabel,
  collectMapLabels,
  labelTone,
  normalizeTopicLink,
  normalizeTopicNote,
  removeTopicLabel,
  topicLinkUrl,
} from "../src/topicMetadata.ts";
import { parseDocument } from "../src/document.ts";
import { createArchive, readArchive } from "../src/archive.ts";
import { createXmind, readXmind } from "../src/xmind.ts";

test("topic note normalization preserves multi-line content and clears blank notes", () => {
  assert.equal(normalizeTopicNote(""), undefined);
  assert.equal(normalizeTopicNote("   \n\t  "), undefined);
  assert.equal(normalizeTopicNote("Line 1\nLine 2"), "Line 1\nLine 2");
});

test("topic labels deduplicate, trim, cap and clear cleanly", () => {
  let labels = addTopicLabel(undefined, "  P0\n紧急  ");
  assert.deepEqual(labels, ["P0 紧急"]);
  assert.equal(addTopicLabel(labels, "P0 紧急"), labels);
  assert.equal(addTopicLabel(labels, "   "), labels);
  labels = addTopicLabel(labels, "后端");
  assert.deepEqual(labels, ["P0 紧急", "后端"]);
  const long = "a".repeat(MAX_LABEL_LENGTH + 15);
  labels = addTopicLabel(labels, long);
  assert.equal(labels[2].length, MAX_LABEL_LENGTH);
  let full = [];
  for (let i = 0; i < MAX_LABELS_PER_TOPIC + 5; i++)
    full = addTopicLabel(full, `tag-${i}`);
  assert.equal(full.length, MAX_LABELS_PER_TOPIC);
  assert.equal(addTopicLabel(full, "extra"), full);
  const emoji = "a".repeat(MAX_LABEL_LENGTH - 1) + "😀";
  assert.deepEqual(addTopicLabel([], emoji + "x"), [emoji]);
  assert.deepEqual(removeTopicLabel(["a", "b"], "a"), ["b"]);
  assert.equal(removeTopicLabel(["a"], "a"), undefined);
  for (const text of ["P0", "后端", "前端", "待确认", "设计", "Bug"]) {
    const tone = labelTone(text);
    assert.ok(Number.isInteger(tone) && tone >= 0 && tone < LABEL_TONE_COUNT);
    assert.equal(labelTone(`  ${text.toLowerCase()}  `), tone);
  }
});

test("collectMapLabels gathers unique labels from main and floating trees", () => {
  const map = {
    tree: {
      key: "r",
      text: "Root",
      labels: ["全局", "P0"],
      children: [{ key: "c", text: "Child", labels: ["P0", "后端"], children: [] }],
    },
    floatingTopics: [
      {
        x: 10,
        y: 20,
        tree: { key: "f", text: "Float", labels: ["设计", "后端"], children: [] },
      },
    ],
  };
  assert.deepEqual(collectMapLabels(map), ["全局", "P0", "后端", "设计"]);
});

test("topic link normalization enforces HTTP/HTTPS and supports shorthand domains", () => {
  assert.deepEqual(normalizeTopicLink(""), { link: undefined });
  assert.deepEqual(normalizeTopicLink("   "), { link: undefined });
  assert.deepEqual(normalizeTopicLink("https://example.com/docs", "文档"), {
    link: { url: "https://example.com/docs", label: "文档" },
  });
  assert.deepEqual(normalizeTopicLink("http://localhost:3000/test"), {
    link: { url: "http://localhost:3000/test" },
  });
  assert.deepEqual(normalizeTopicLink("github.com/org/repo", "  "), {
    link: { url: "https://github.com/org/repo" },
  });
  assert.deepEqual(normalizeTopicLink("//example.com/a"), {
    link: { url: "https://example.com/a" },
  });
  for (const [raw, url] of [
    ["HTTPS://Example.com/A", "https://example.com/A"],
    ["localhost:5000/path", "https://localhost:5000/path"],
    ["example.org:8080/path", "https://example.org:8080/path"],
  ]) {
    assert.deepEqual(normalizeTopicLink(raw), { link: { url } });
    assert.equal(topicLinkUrl({ text: "", link: { url } }), url);
  }
  for (const bad of [
    "javascript:alert(1)",
    "file:///etc/passwd",
    "data:text/html,hi",
    "not a url",
    "https://example.com/has space",
    "https://example.com/a<b>",
    "https://example.com/a\u0000b",
    "localhost:65536",
    "https:///example.org",
  ]) {
    assert.deepEqual(normalizeTopicLink(bad), {
      error: "Only HTTP or HTTPS links are supported",
    });
    assert.equal(topicLinkUrl({ text: bad, link: { url: bad } }), undefined);
  }
  assert.equal(
    topicLinkUrl({
      key: "1",
      text: "https://fallback.example",
      link: { url: "https://explicit.example" },
      children: [],
    }),
    "https://explicit.example",
  );
  assert.equal(
    topicLinkUrl({
      key: "2",
      text: "https://fallback.example",
      children: [],
    }),
    "https://fallback.example",
  );
  assert.equal(
    topicLinkUrl({
      key: "3",
      text: "普通主题",
      link: { url: "javascript:void(0)" },
      children: [],
    }),
    undefined,
  );
});

test("notes, labels and links round-trip cleanly through minimap archives and XMind workbooks", async () => {
  const workspace = {
    format: "mini-mindmap",
    version: 2,
    type: "workspace",
    active: 0,
    tabs: [
      {
        tree: {
          key: "root",
          text: "产品规划",
          notes: "第一行说明\n第二行补充",
          labels: ["Q1", "重点"],
          link: { url: "https://example.com/spec", label: "PRD" },
          children: [
            {
              key: "child",
              text: "技术评审",
              notes: "确认接口兼容",
              labels: ["后端"],
              link: { url: "https://example.com/api" },
              children: [],
            },
          ],
        },
        floatingTopics: [
          {
            x: 120,
            y: 80,
            tree: {
              key: "float",
              text: "参考资料",
              notes: "外部调研摘录",
              labels: ["调研"],
              link: { url: "https://example.com/research", label: "报告" },
              children: [],
            },
          },
        ],
      },
    ],
  };

  // Native .minimap JSON + archive round-trip
  const parsed = parseDocument(JSON.stringify(workspace));
  assert.equal(parsed.type, "workspace");
  assert.equal(parsed.tabs[0].tree.notes, "第一行说明\n第二行补充");
  assert.deepEqual(parsed.tabs[0].tree.labels, ["Q1", "重点"]);
  assert.deepEqual(parsed.tabs[0].tree.link, {
    url: "https://example.com/spec",
    label: "PRD",
  });

  const archive = await createArchive(JSON.stringify(workspace));
  const restored = parseDocument(await readArchive(archive));
  assert.equal(restored.tabs[0].tree.children[0].notes, "确认接口兼容");
  assert.deepEqual(restored.tabs[0].tree.children[0].labels, ["后端"]);
  assert.deepEqual(restored.tabs[0].floatingTopics[0].tree.link, {
    url: "https://example.com/research",
    label: "报告",
  });

  // XMind round-trip
  const { contents, limited } = await createXmind(workspace);
  assert.equal(limited, false);
  const { workspace: imported } = await readXmind(contents);
  assert.equal(imported.tabs[0].tree.notes, "第一行说明\n第二行补充");
  assert.deepEqual(imported.tabs[0].tree.labels, ["Q1", "重点"]);
  assert.deepEqual(imported.tabs[0].tree.link, {
    url: "https://example.com/spec",
    label: "PRD",
  });
  assert.equal(imported.tabs[0].tree.children[0].notes, "确认接口兼容");
  assert.deepEqual(imported.tabs[0].tree.children[0].labels, ["后端"]);
  assert.equal(imported.tabs[0].floatingTopics[0].tree.notes, "外部调研摘录");
  assert.deepEqual(imported.tabs[0].floatingTopics[0].tree.labels, ["调研"]);
  assert.deepEqual(imported.tabs[0].floatingTopics[0].tree.link, {
    url: "https://example.com/research",
    label: "报告",
  });
});
