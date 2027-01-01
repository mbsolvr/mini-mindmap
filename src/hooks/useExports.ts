import { commitEditor } from "../editor.ts";
import { useEffect, useState } from "react";
import type { Dispatch, RefObject, SetStateAction } from "react";
import { flushSync } from "react-dom";
import type { MapContent, Workspace } from "../types.ts";
import { makeSvg, pngBase64 } from "../export.ts";
import { toMarkdown } from "../markdown.ts";
import { invoke } from "../tauri.ts";
import { createXmind } from "../xmind.ts";
import { createArchive } from "../archive.ts";
import { serializeWorkspace } from "../model.ts";

interface Options {
  commitLink?: () => boolean;
  workspaceRef: RefObject<Workspace>;
  mapRef: RefObject<HTMLDivElement | null>;
  canvasRef: RefObject<HTMLElement | null>;
  zoom: number;
  busyRef: RefObject<boolean>;
  composingRef: RefObject<boolean>;
  finishMotion: () => void;
  working: (value: boolean) => void;
  setEpoch: Dispatch<SetStateAction<number>>;
  setError: Dispatch<SetStateAction<string>>;
  setStatus: Dispatch<SetStateAction<string>>;
  t: (text: string) => string;
}
export function useExports({
  commitLink,
  workspaceRef,
  mapRef,
  canvasRef,
  zoom,
  busyRef,
  composingRef,
  finishMotion,
  working,
  setEpoch,
  setError,
  setStatus,
  t,
}: Options) {
  const [printDocument, setPrintDocument] = useState<
    (MapContent & { date: string }) | null
  >(null);
  async function runExport(
    task: () => Promise<void>,
    onError: (cause: unknown) => void,
    releaseFocus?: Element | null,
  ) {
    if (busyRef.current || composingRef.current || !commitEditor(commitLink, releaseFocus))
      return;
    working(true);
    setError("");
    try {
      await task();
    } catch (cause) {
      onError(cause);
    } finally {
      working(false);
      setEpoch((value) => value + 1);
    }
  }

  function exportImage(format: "png" | "svg", clipboard = false) {
    return runExport(
      async () => {
        finishMotion();
        if (!mapRef.current || !canvasRef.current)
          throw new Error("Canvas is not ready");
        const { svg, width, height } = makeSvg(
          mapRef.current,
          canvasRef.current,
          zoom,
        );
        const data = format === "svg" ? svg : await pngBase64(svg, width, height);
        if (clipboard) {
          await invoke("copy_png", { data });
          setStatus("PNG copied to clipboard");
        } else if (await invoke("export_file", { format, data }))
          setStatus(`${format.toUpperCase()} image exported`);
      },
      (cause) => {
        setError(
          `${clipboard ? "Copy image failed: " : "Image export failed: "}${String(cause)}`,
        );
      },
    );
  }

  function exportMarkdown() {
    return runExport(
      async () => {
        const map = workspaceRef.current.tabs[workspaceRef.current.active];
        const data = toMarkdown(
          map.tree,
          map.floatingTopics,
          map.floatingNotes,
          t,
        );
        if (await invoke("export_file", { format: "md", data }))
          setStatus("Markdown exported");
      },
      (cause) => {
        setError(`Markdown export failed: ${String(cause)}`);
      },
    );
  }

  function exportPdf() {
    return runExport(
      async () => {
        const now = new Date(),
          date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
        flushSync(() =>
          setPrintDocument({
            ...workspaceRef.current.tabs[workspaceRef.current.active],
            date,
          }),
        );
        await Promise.all(
          Array.from(
            document.querySelectorAll<HTMLImageElement>(".print-document img"),
            (image) => image.decode(),
          ),
        );
        if (document.fonts) await document.fonts.ready;
        await window.print();
        setStatus("Choose Save to File in the print dialog to export a PDF");
      },
      (cause) => {
        setPrintDocument(null);
        setError(`PDF export failed: ${String(cause)}`);
      },
    );
  }

  function exportArchive(index?: number) {
    return runExport(
      async () => {
        const ws = workspaceRef.current;
        if (index !== undefined) {
          if (!ws.tabs[index]) return;
          const data = await createArchive(
            serializeWorkspace({ ...ws, tabs: [ws.tabs[index]], active: 0 }),
          );
          if (await invoke("export_file", { format: "minimap", data }))
            setStatus("Tab exported");
          return;
        }
        const { contents, limited } = await createXmind(ws);
        if (await invoke("export_file", { format: "xmind", data: contents })) {
          setStatus("XMind exported");
          if (limited)
            setError(
              "Some summaries or connection curves use Mini Mindmap extensions and may look different in XMind.",
            );
        }
      },
      (cause) => {
        setError(
          index === undefined
            ? `XMind export failed: ${String(cause)}`
            : String(cause),
        );
      },
      globalThis.document?.activeElement,
    );
  }

  useEffect(() => {
    const clear = () => setPrintDocument(null);
    window.addEventListener("afterprint", clear);
    return () => window.removeEventListener("afterprint", clear);
  }, []);
  return {
    printDocument,
    exportImage,
    exportMarkdown,
    exportPdf,
    exportXmind: () => exportArchive(),
    exportTab: (index: number) => exportArchive(index),
  };
}
