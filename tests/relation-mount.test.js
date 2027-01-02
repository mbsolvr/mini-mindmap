import { test } from "node:test";
import assert from "node:assert/strict";
import { loadHook } from "./helpers/hooks.mjs";
import { relationCurve } from "../src/relations.ts";

function loadLayer(hooks) {
  return loadHook(new URL("../src/components/RelationLayer.tsx", import.meta.url), hooks, {
    "../i18n.ts": { useT: () => text => text },
    "../hooks/useRelationDrag.ts": { useRelationDrag: () => ({ preview: null, start() {} }) },
  });
}

test("relation overlay mounts before the parent ref is attached", async () => {
  const effects = [];
  let paths;
  const previous = { observer: globalThis.ResizeObserver, cancel: globalThis.cancelAnimationFrame };
  const hooks = {
    createElement: () => null,
    useState: () => [[], value => { paths = value; }],
    useEffect: callback => effects.push(callback),
    useLayoutEffect: callback => callback()
  };
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  globalThis.cancelAnimationFrame = () => {};
  try {
    const { default: RelationLayer } = await loadLayer(hooks);
    const ref = { current: null };
    assert.doesNotThrow(() => RelationLayer({ mapRef: ref, tree: { relations: [] }, zoom: 1 }));
    ref.current = { dataset: { zoom: "1" }, getBoundingClientRect: () => ({ left: 0, top: 0 }), querySelectorAll: () => [], addEventListener() {}, removeEventListener() {} };
    assert.equal(effects.length, 1);
    const cleanup = effects[0]();
    assert.deepEqual(paths, []);
    cleanup();
  } finally {
    globalThis.ResizeObserver = previous.observer;
    globalThis.cancelAnimationFrame = previous.cancel;
  }
});

test("relation hit area exposes double-click editing and context menu", async () => {
  const calls = [];
  const hooks = { createElement: (type, props, ...children) => ({ type, props: props || {}, children }), useState: () => [[{ key: "r", index: 0, from: { x: 0, y: 0, width: 20, height: 20 }, to: { x: 100, y: 0, width: 20, height: 20 }, label: "" }], () => {}], useEffect() {} };
  const { default: RelationLayer } = await loadLayer(hooks);
  const root = RelationLayer({ mapRef: {}, tree: { relations: [{ relKey: "r" }] }, zoom: 1, selected: null, onSelect() {}, onEdit: (...args) => calls.push(["edit", ...args]), onContext: (...args) => calls.push(["context", ...args]) });
  const hit = root.children[1][0].children[1];
  const event = { clientX: 30, clientY: 40, stopPropagation() {}, preventDefault() {} };
  hit.props.onDoubleClick(event); hit.props.onContextMenu(event);
  assert.deepEqual(calls, [["edit", 0], ["context", 0, 30, 40]]);
});

test("relation paths follow moving endpoints until the animation ends", async () => {
  const previous = { observer: globalThis.ResizeObserver, raf: globalThis.requestAnimationFrame, cancel: globalThis.cancelAnimationFrame };
  const effects = []; let paths, callback, x = 100, running = true;
  const card = (key, left) => ({ dataset: { dropKey: key }, getBoundingClientRect: () => ({ left: typeof left === "function" ? left() : left, top: 0, width: 20, height: 20 }), getAnimations: () => key === "b" && running ? [{ id: "node-move", playState: "running" }] : [] });
  const cards = [card("a", 0), card("b", () => x)];
  const hooks = { createElement: () => null, useState: () => [[], value => { paths = value; }], useEffect: fn => effects.push(fn) };
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  globalThis.requestAnimationFrame = fn => { callback = fn; return 1; };
  globalThis.cancelAnimationFrame = () => {};
  try {
    const { default: RelationLayer } = await loadLayer(hooks);
    const map = { dataset: { zoom: "1" }, getBoundingClientRect: () => ({ left: 0, top: 0 }), querySelectorAll: () => cards, addEventListener() {}, removeEventListener() {} };
    RelationLayer({ mapRef: { current: map }, tree: { relations: [{ from: "a", to: "b" }] }, zoom: 1 });
    const cleanup = effects[0]();
    assert.match(relationCurve(paths[0].from, paths[0].to).d, /100,10$/);
    x = 150; running = false; map.dataset.zoom = "2"; callback();
    assert.match(relationCurve(paths[0].from, paths[0].to).d, /75,5$/);
    cleanup();
  } finally { globalThis.ResizeObserver = previous.observer; globalThis.requestAnimationFrame = previous.raf; globalThis.cancelAnimationFrame = previous.cancel; }
});
