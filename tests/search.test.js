import { test } from "node:test";
import assert from "node:assert/strict";
import { findMatches, revealTopic } from "../src/search.ts";

const node = (key, text, children = []) => ({ key, text, children });
const hidden = { ...node("b", "Beta", [node("c", "春日 TARGET")]), collapsed: true };
const map = {
  tree: node("a", "Target", [hidden]),
  floatingTopics: [{ x: 30, y: 40, tree: node("f", "Target 2") }],
  floatingNotes: [{ key: "n", x: 0, y: 0, text: "target 春日" }],
};

test("find covers collapsed topics, floating trees and notes in document order", () => {
  assert.deepEqual(findMatches(map, "  tArget "), ["a", "c", "f", "n"]);
  assert.deepEqual(findMatches(map, "春日"), ["c", "n"]);
  assert.deepEqual(findMatches(map, "   "), []);
  assert.deepEqual(findMatches(map, ".*"), []);
  assert.deepEqual(revealTopic(map, "a", new Set(["a"])), {});
  assert.deepEqual(revealTopic(map, "n", new Set()), {});
  const patch = revealTopic(map, "c", new Set(["a", "b", "f"]));
  assert.equal(patch.tree.children[0].collapsed, false);
  assert.equal(patch.tree.children[0].children[0], hidden.children[0]);
  assert.equal(patch.floatingTopics, undefined);
  assert.equal(hidden.collapsed, true);
});

test("locating a hidden summary child reveals one member and preserves other branches", () => {
  const summary = { ...node("s", "Group", [node("child", "Result")]), collapsed: true };
  const doc = {
    tree: { ...map.tree, summaries: [{ key: "s", topics: ["b", "f"] }] },
    floatingTopics: [
      { x: 30, y: 40, tree: { ...node("f", "Other"), collapsed: true } },
      { x: 50, y: 60, tree: summary },
    ],
  };
  const patch = revealTopic(doc, "child", new Set(["a", "b", "f"]));
  assert.equal(patch.tree.children[0].collapsed, false);
  assert.equal(patch.floatingTopics[0], doc.floatingTopics[0]);
  assert.equal(patch.floatingTopics[1].tree.collapsed, false);
  assert.equal(summary.collapsed, true);
  const alreadyVisible = revealTopic(doc, "child", new Set(["s"]));
  assert.equal(alreadyVisible.tree, doc.tree);
});

test("find matches topic notes, labels and links without duplicate keys", () => {
  const doc = {
    tree: {
      key: "root",
      text: "Roadmap",
      notes: "Architecture details",
      labels: ["P0", "Architecture"],
      children: [
        {
          key: "a",
          text: "Task A",
          collapsed: true,
          children: [
            {
              key: "b",
              text: "Deep item",
              labels: ["后端"],
              link: { url: "https://docs.example.com/spec", label: "Design Doc" },
              children: [],
            },
          ],
        },
      ],
    },
  };
  assert.deepEqual(findMatches(doc, "architecture"), ["root"]);
  assert.deepEqual(findMatches(doc, "p0"), ["root"]);
  assert.deepEqual(findMatches(doc, "后端"), ["b"]);
  assert.deepEqual(findMatches(doc, "design doc"), ["b"]);
  assert.deepEqual(findMatches(doc, "docs.example.com"), ["b"]);
});
