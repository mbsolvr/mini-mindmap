import { useLayoutEffect, useRef, type RefObject } from "react";

const svgNS = "http://www.w3.org/2000/svg";

export default function PresentationLaser({
  stage,
  paused,
}: {
  stage: RefObject<HTMLDivElement | null>;
  paused: boolean;
}) {
  const inkRef = useRef<SVGGElement>(null);
  const tipRef = useRef<SVGGElement>(null);
  const trailRef = useRef<SVGPolylineElement>(null);

  useLayoutEffect(() => {
    if (paused) return;
    const map = stage.current!;
    const root = map.parentElement!;
    const ink = inkRef.current!, tip = tipRef.current!, trail = trailRef.current!;
    const layer = ink.ownerSVGElement!;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const samples: { x: number; y: number; t: number }[] = [];
    let frame = 0;
    let cameraFrame = 0;
    let pen: {
      id: number;
      x: number;
      y: number;
      d: string;
      path?: SVGPathElement;
    } | null = null;

    function syncInk() {
      cancelAnimationFrame(cameraFrame);
      ink.style.transform = getComputedStyle(map).transform;
      if (map.getAnimations().length) cameraFrame = requestAnimationFrame(syncInk);
    }

    function drawTrail() {
      const cutoff = performance.now() - 180;
      while (samples.length && samples[0].t < cutoff) samples.shift();
      trail.setAttribute("points", samples.map(({ x, y }) => `${x},${y}`).join(" "));
      frame = samples.length ? requestAnimationFrame(drawTrail) : 0;
    }

    function point(event: PointerEvent) {
      if (!event.isPrimary) return;
      const target = event.target as Node;
      if (target !== root && !map.contains(target)) {
        hideTip();
        return;
      }
      const { clientX: x, clientY: y } = event;
      tip.setAttribute("transform", `translate(${x} ${y})`);
      tip.style.opacity = "1";
      if (!pen) {
        if (reduced.matches) return;
        samples.push({ x, y, t: performance.now() });
        if (samples.length > 18) samples.shift();
        if (!frame) frame = requestAnimationFrame(drawTrail);
        return;
      }
      if (pen.id !== event.pointerId) return;
      const distance = Math.hypot(x - pen.x, y - pen.y);
      if (distance < (pen.path ? 1 : 5)) return;
      if (!pen.path) {
        pen.path = document.createElementNS(svgNS, "path");
        layer.insertBefore(pen.path, trail);
      }
      // Join midpoints with quadratic curves, keeping the tip under the pointer.
      pen.d += `Q${pen.x} ${pen.y} ${(pen.x + x) / 2} ${(pen.y + y) / 2}`;
      pen.path.setAttribute("d", `${pen.d}L${x} ${y}`);
      pen.x = x;
      pen.y = y;
    }

    function down(event: PointerEvent) {
      if (event.button !== 0 || !event.isPrimary || pen) return;
      if (event.target !== root && !map.contains(event.target as Node)) return;
      event.preventDefault();
      root.setPointerCapture(event.pointerId);
      const { clientX: x, clientY: y } = event;
      pen = { id: event.pointerId, x, y, d: `M${x} ${y}` };
      point(event);
    }

    function up(event: PointerEvent) {
      if (pen?.id !== event.pointerId) return;
      point(event);
      if (pen.path) {
        // Draw under the pointer, then anchor the finished stroke to the map.
        pen.path.style.transform = new DOMMatrix(ink.style.transform)
          .inverse()
          .toString();
        ink.append(pen.path);
      } else if (!reduced.matches) {
        const pulse = document.createElementNS(svgNS, "circle");
        pulse.classList.add("presentation-pulse");
        pulse.setAttribute("cx", String(event.clientX));
        pulse.setAttribute("cy", String(event.clientY));
        pulse.setAttribute("r", "9");
        pulse.addEventListener("animationend", () => pulse.remove());
        layer.append(pulse);
      }
      pen = null;
    }

    function hideTip() {
      tip.style.opacity = "0";
      samples.length = 0;
    }

    function clear() {
      if (pen && root.hasPointerCapture(pen.id))
        root.releasePointerCapture(pen.id);
      pen?.path?.remove();
      pen = null;
      trail.removeAttribute("points");
      layer.querySelectorAll(".presentation-pulse").forEach((pulse) => pulse.remove());
      hideTip();
    }

    const events = new AbortController();
    const { signal } = events;
    root.addEventListener("pointerdown", down, { signal });
    root.addEventListener("pointermove", point, { signal });
    root.addEventListener("pointerup", up, { signal });
    root.addEventListener("pointerleave", hideTip, { signal });
    root.addEventListener("pointercancel", clear, { signal });
    root.addEventListener("lostpointercapture", (event) => {
      if (event.pointerId === pen?.id) clear();
    }, { signal });
    window.addEventListener("blur", clear, { signal });
    const camera = new MutationObserver(syncInk);
    camera.observe(map, { attributeFilter: ["style"] });
    syncInk();
    return () => {
      events.abort();
      camera.disconnect();
      cancelAnimationFrame(cameraFrame);
      cancelAnimationFrame(frame);
      clear();
    };
  }, [stage, paused]);

  return (
    <svg
      className="presentation-laser"
      aria-hidden="true"
      visibility={paused ? "hidden" : "visible"}
    >
      <g className="presentation-ink" ref={inkRef} />
      <polyline ref={trailRef} className="presentation-laser-trail" />
      <g ref={tipRef} style={{ opacity: 0 }}>
        <circle className="presentation-laser-halo" r="14" opacity=".38" />
        <circle className="presentation-laser-dot" r="5" />
      </g>
    </svg>
  );
}
