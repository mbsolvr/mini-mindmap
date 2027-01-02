import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { compileFunction } from "node:vm";
import { readFile } from "node:fs/promises";
import { transform } from "esbuild";

// Unit tests control render/effect boundaries; the browser suite exercises React itself.
export function hookRuntime() {
  const slots = [];
  let cursor = 0,
    pending = [];
  const hooks = {
    useRef(value) {
      const index = cursor++;
      return (slots[index] ||= { current: value });
    },
    useState(initial) {
      const index = cursor++;
      slots[index] ||= {
        value: typeof initial === "function" ? initial() : initial,
      };
      return [
        slots[index].value,
        (value) => {
          slots[index].value =
            typeof value === "function" ? value(slots[index].value) : value;
        },
      ];
    },
    useEffect(effect, deps) {
      const index = cursor++,
        previous = slots[index];
      if (
        !previous ||
        !deps ||
        deps.some((value, i) => !Object.is(value, previous.deps[i]))
      ) {
        pending.push(() => {
          previous?.cleanup?.();
          slots[index] = { deps, cleanup: effect() };
        });
      }
    },
  };
  hooks.useLayoutEffect = hooks.useEffect;
  return {
    hooks,
    render(callback, effects = true) {
      cursor = 0;
      const result = callback();
      if (effects) this.flushEffects();
      return result;
    },
    flushEffects() {
      const effects = pending;
      pending = [];
      effects.forEach((effect) => effect());
    },
    unmount() {
      slots.forEach((slot) => slot.cleanup?.());
      pending = [];
    },
  };
}

// Override direct dependencies by module name without rewriting source or sharing globals.
export async function loadHook(file, react, mocks = {}) {
  const require = createRequire(file);
  const { code } = await transform(await readFile(file, "utf8"), {
    loader: file.pathname.endsWith(".tsx") ? "tsx" : "ts",
    format: "cjs",
  });
  const dependencies = { react, ...mocks };
  const resolve = (name) =>
    Object.hasOwn(dependencies, name) ? dependencies[name] : require(name);
  const module = { exports: {} };
  compileFunction(code, ["module", "require", "React"], {
    filename: fileURLToPath(file),
  })(module, resolve, react);
  return module.exports;
}

export function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

export const settle = () => new Promise((resolve) => setImmediate(resolve));
