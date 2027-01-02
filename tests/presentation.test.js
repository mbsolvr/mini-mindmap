import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildPresentationModel,
  canStepNext,
  canStepPrev,
  clampPresentationZoom,
  filterPresentationItems,
  MAX_PRESENTATION_ZOOM,
  MIN_PRESENTATION_ZOOM,
  orderedChildren,
  stepFirstChild,
  stepLast,
  stepNext,
  stepParent,
  stepSibling,
  stepPrev,
  zoomCameraAt,
} from "../src/presentation.ts";

function node(key, extra = {}) {
  return { key, text: key, children: [], ...extra };
}

test("mindmap layout orders right-side branches before left-side branches to avoid horizontal zigzagging", () => {
  const root = node("root", {
    children: [
      node("r1", { side: "right" }),
      node("l1", { side: "left" }),
      node("r2"),
      node("l2", { side: "left" }),
      node("sum"),
    ],
  });
  const summaries = new Set(["sum"]);
  assert.deepEqual(
    orderedChildren(root, 0, "mindmap", summaries).map((item) => item.key),
    ["r1", "r2", "l1", "l2"],
  );
  assert.deepEqual(
    orderedChildren(root, 0, "logic-right", summaries).map((item) => item.key),
    ["r1", "l1", "r2", "l2"],
  );
  assert.deepEqual(
    orderedChildren(root, 1, "mindmap", summaries).map((item) => item.key),
    ["r1", "l1", "r2", "l2"],
  );
});

test("presentation model builds visual DFS order with summaries, floating objects, metadata and collapsed filtering", () => {
  const safeImage = "data:image/png;base64,AAAA";
  const doc = {
    tree: node("root", {
      text: "Central",
      children: [
        node("r1", {
          text: "First",
          children: [
            node("d1", {
              text: "Detail 1",
              notes: "Speaker cue",
              link: { url: "https://example.com", label: "Docs" },
              image: { src: safeImage },
            }),
            node("d2", {
              text: "Detail 2",
              link: { url: "javascript:alert(1)" },
              image: { src: "https://untrusted.example/img.png" },
            }),
          ],
        }),
        node("l1", {
          text: "Left Branch",
          side: "left",
          collapsed: true,
          children: [node("hidden")],
        }),
        node("r2", { text: "Second Right" }),
        node("sum1", {
          text: "Group Summary",
          children: [node("sumChild", { text: "Summary Child" })],
        }),
        node("hiddenSum", { text: "Hidden Summary" }),
      ],
      summaries: [
        { key: "sum1", topics: ["d1", "d2"] },
        { key: "hiddenSum", topics: ["hidden"] },
      ],
      relations: [{ relKey: "rel1", from: "d1", to: "r2", label: "depends" }],
    }),
    floatingTopics: [
      {
        x: 10,
        y: 20,
        tree: node("ft1", {
          text: "Independent",
          children: [node("ftChild", { text: "Sub Independent" })],
        }),
      },
    ],
    floatingNotes: [{ key: "fn1", text: "Sticky Note", x: 30, y: 40 }],
  };

  const model = buildPresentationModel(doc, "mindmap");
  assert.deepEqual(
    model.items.map((item) => item.key),
    ["r1", "d1", "d2", "sum1", "sumChild", "r2", "l1", "ft1", "ftChild", "fn1"],
  );
  assert.deepEqual(model.topBranchKeys, ["r1", "r2", "l1"]);
  assert.equal(model.byKey.has("hidden"), false);
  assert.equal(model.byKey.has("hiddenSum"), false);

  const d1 = model.byKey.get("d1");
  assert.equal(d1.notes, "Speaker cue");
  assert.deepEqual(d1.link, { url: "https://example.com", label: "Docs" });
  assert.deepEqual(d1.image, { src: safeImage });
  assert.deepEqual(
    d1.path.map((crumb) => crumb.key),
    ["r1", "d1"],
  );

  const d2 = model.byKey.get("d2");
  assert.equal(d2.link, undefined);
  assert.equal(d2.image, undefined);

  const sum1 = model.byKey.get("sum1");
  assert.equal(sum1.kind, "summary");
  assert.deepEqual(sum1.summaryTopics, ["d1", "d2"]);
  assert.deepEqual(sum1.childKeys, ["sumChild"]);

  const fn1 = model.byKey.get("fn1");
  assert.equal(fn1.kind, "floating-note");
  assert.deepEqual(fn1.siblingKeys, ["ft1", "fn1"]);
});

test("floating summaries appear once and stay out of navigation when hidden", () => {
  const doc = {
    tree: node("root", { summaries: [{ key: "s", topics: ["a", "b"] }] }),
    floatingTopics: ["a", "b", "s"].map((key, i) => ({
      tree: node(key, { children: [node(key + "1")] }),
      x: i * 200, y: 0,
    })),
  };
  const model = buildPresentationModel(doc, "mindmap");
  assert.deepEqual(model.items.map(item => item.key), ["a", "a1", "b", "b1", "s", "s1"]);
  assert.deepEqual(model.byKey.get("b").siblingKeys, ["a", "b"]);
  assert.equal(stepPrev(model, { key: "s", revealed: 0 }, false).key, "b1");

  doc.floatingTopics[0].tree.collapsed = doc.floatingTopics[1].tree.collapsed = true;
  const hidden = buildPresentationModel(doc, "mindmap");
  assert.deepEqual(hidden.items.map(item => item.key), ["a", "b"]);
  assert.equal(hidden.byKey.has("s"), false);
});

test("linear stepping, progressive reveal and hierarchy navigation stay consistent", () => {
  const doc = {
    tree: node("root", {
      children: [
        node("a", { children: [node("a1"), node("a2")] }),
        node("b"),
      ],
    }),
  };
  const model = buildPresentationModel(doc, "mindmap");

  // Standard linear DFS traversal
  let pos = { key: null, revealed: 0 };
  assert.equal(canStepPrev(model, pos, false), false);
  assert.equal(canStepNext(model, pos, false), true);
  const visited = [];
  while (canStepNext(model, pos, false)) {
    pos = stepNext(model, pos, false);
    visited.push(pos.key);
  }
  assert.deepEqual(visited, ["a", "a1", "a2", "b"]);
  assert.equal(canStepNext(model, pos, false), false);
  assert.deepEqual(stepNext(model, pos, false), pos);

  // Reverse back to overview
  const back = [];
  while (canStepPrev(model, pos, false)) {
    pos = stepPrev(model, pos, false);
    back.push(pos.key);
  }
  assert.deepEqual(back, ["a2", "a1", "a", null]);

  // Progressive reveal illuminates direct children one by one before advancing
  pos = { key: null, revealed: 0 };
  const revealTrace = [];
  while (canStepNext(model, pos, true)) {
    pos = stepNext(model, pos, true);
    revealTrace.push(`${pos.key}:${pos.revealed}`);
  }
  assert.deepEqual(revealTrace, ["a:0", "a:1", "a:2", "a1:0", "a2:0", "b:0"]);
  pos = stepPrev(model, pos, true); // b:0 -> a2:0
  assert.deepEqual(pos, { key: "a2", revealed: 0 });
  pos = stepPrev(model, pos, true); // a2:0 -> a1:0
  pos = stepPrev(model, pos, true); // a1:0 -> a:2 (fully revealed)
  assert.deepEqual(pos, { key: "a", revealed: 2 });
  pos = stepPrev(model, pos, true); // a:2 -> a:1
  assert.deepEqual(pos, { key: "a", revealed: 1 });

  // Sibling, parent, child and end navigation
  assert.deepEqual(stepSibling(model, { key: "a", revealed: 0 }, 1), { key: "b", revealed: 0 });
  assert.deepEqual(stepSibling(model, { key: "a", revealed: 0 }, -1), { key: null, revealed: 0 });
  assert.deepEqual(stepFirstChild(model, { key: "a", revealed: 0 }), { key: "a1", revealed: 0 });
  assert.deepEqual(stepSibling(model, { key: "a1", revealed: 0 }, 1), { key: "a2", revealed: 0 });
  assert.deepEqual(stepParent(model, { key: "a2", revealed: 0 }), { key: "a", revealed: 0 });
  assert.deepEqual(stepParent(model, { key: "a", revealed: 0 }), { key: null, revealed: 0 });
  assert.deepEqual(stepLast(model, true), { key: "b", revealed: 0 });
});

test("outline search matches topic titles and notes case-insensitively", () => {
  const doc = {
    tree: node("root", {
      children: [
        node("alpha", { text: "Architecture", notes: "Storage Engine" }),
        node("beta", { text: "Roadmap", notes: "Q3 Milestone" }),
      ],
    }),
  };
  const model = buildPresentationModel(doc, "mindmap");
  assert.equal(filterPresentationItems(model, "").length, 2);
  assert.deepEqual(
    filterPresentationItems(model, "engine").map((item) => item.key),
    ["alpha"],
  );
  assert.deepEqual(
    filterPresentationItems(model, "ROAD").map((item) => item.key),
    ["beta"],
  );
  assert.deepEqual(filterPresentationItems(model, "missing"), []);
});

test("manual presentation zoom preserves the pointer anchor and enforces zoom bounds", () => {
  assert.equal(clampPresentationZoom(0.01), MIN_PRESENTATION_ZOOM);
  assert.equal(clampPresentationZoom(99), MAX_PRESENTATION_ZOOM);

  const camera = { x: 100, y: 50, scale: 1 };
  const viewport = { cx: 640, cy: 400 };
  const pointer = { x: 840, y: 500 }; // map point = (300, 150)
  const zoomed = zoomCameraAt(camera, viewport, pointer, 2);
  assert.equal(zoomed.scale, 2);
  const mapXAfter = zoomed.x + (pointer.x - viewport.cx) / zoomed.scale;
  const mapYAfter = zoomed.y + (pointer.y - viewport.cy) / zoomed.scale;
  assert.ok(Math.abs(mapXAfter - 300) < 1e-6);
  assert.ok(Math.abs(mapYAfter - 150) < 1e-6);
});

test("zooming out on large maps starts below the fitted scale and stays bounded", () => {
  const camera = { x: 12, y: 5, scale: 0.1 };
  const viewport = { cx: 640, cy: 400 };
  const center = { x: 640, y: 400 };
  const out = zoomCameraAt(camera, viewport, center, 0.8, camera.scale);
  assert.ok(out.scale < camera.scale);
  const floor = zoomCameraAt(out, viewport, center, 0.001, camera.scale);
  assert.ok(floor.scale > 0 && floor.scale < out.scale);
  assert.equal(zoomCameraAt(floor, viewport, center, 0.5, camera.scale), floor);
  assert.equal(zoomCameraAt(out, viewport, center, 1.25, camera.scale).scale.toFixed(2), "0.10");
});

test("every presentation toolbar action has a defined decorative icon", async () => {
  const React = (await import("react")).default;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { loadHook } = await import("./helpers/hooks.mjs");
  const { MenuIcon } = await loadHook(
    new URL("../src/components/AppMenu.tsx", import.meta.url),
    React,
    { "../i18n.ts": { useT: () => (text) => text } },
  );
  const actions = [
    "Previous step",
    "Next step",
    "Show overview",
    "Reveal step by step",
    "Topic note",
    "Outline",
    "Laser pointer",
    "Blank screen",
    "Reset view",
    "Fullscreen",
    "Keyboard shortcuts",
    "Exit presentation",
  ];
  for (const name of actions) {
    const html = renderToStaticMarkup(React.createElement(MenuIcon, { name }));
    const path = /<path d="([^"]+)"/.exec(html)?.[1];
    assert.ok(path && path.length > 5, `missing icon for ${name}`);
  }
});
