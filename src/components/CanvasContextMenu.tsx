import { fitContextMenu } from "../contextMenu.ts";
import type { CanvasMenuContext } from "../hooks/useContextMenus.ts";
import { MenuLabel } from "./AppMenu.tsx";

interface Props {
  context: CanvasMenuContext;
  onAdd: (kind: "topic" | "note", position: { x: number; y: number }) => void;
  onCopy: () => void;
  onOutline: () => void;
}

export default function CanvasContextMenu({ context, onAdd, onCopy, onOutline }: Props) {
  const position = { x: context.mapX, y: context.mapY };
  return (
    <div
      ref={(menu) => fitContextMenu(menu)}
      className="context canvas-context"
      style={{ left: context.x, top: context.y }}
    >
      <div className="context-actions">
        <button type="button" onClick={() => onAdd("topic", position)}>
          <MenuLabel label="Add independent topic" />
        </button>
        <button type="button" onClick={() => onAdd("note", position)}>
          <MenuLabel label="Add floating note" />
        </button>
        <button type="button" onClick={onCopy}>
          <MenuLabel label="Copy PNG to clipboard" />
        </button>
        <button type="button" onClick={onOutline}>
          <MenuLabel label="View outline" />
        </button>
      </div>
    </div>
  );
}
