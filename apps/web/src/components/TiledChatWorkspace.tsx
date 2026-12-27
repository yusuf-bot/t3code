/* oxlint-disable t3code/no-untranslated-copy, t3code/no-native-title-tooltip, t3code/no-manual-memo, t3code/no-unreasoned-state-sync -- Custom tiling workspace keeps imperative drag listeners and English-only labels. */
import { Columns2, Rows2, X } from "lucide-react";
import { memo, useCallback, useEffect, useRef, useState } from "react";

import type { ThreadRouteTarget } from "../threadRoutes";
import { ThreadRouteView } from "./ThreadRouteView";
import { SidebarInset } from "./ui/sidebar";

type DropZone = "left" | "right" | "top" | "bottom" | "center";

interface DragPreview {
  leafId: string;
  zone: DropZone;
  rect: { left: number; top: number; width: number; height: number };
}

type SplitNode =
  | {
      kind: "leaf";
      id: string;
      target: ThreadRouteTarget | null;
    }
  | {
      kind: "split";
      id: string;
      dir: "row" | "col";
      ratio: number;
      a: SplitNode;
      b: SplitNode;
    };

const STORAGE_KEY = "t3:tiled-chats:v1";

let idCounter = 1;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`;
}

function targetKey(target: ThreadRouteTarget | null): string {
  if (!target) return "none";
  if (target.kind === "server") {
    return `s:${target.threadRef.environmentId}:${target.threadRef.threadId}`;
  }
  return `d:${target.draftId}`;
}

function targetShortLabel(target: ThreadRouteTarget | null): string {
  if (!target) return "Empty pane. Drag a thread here.";
  if (target.kind === "server") {
    return `Thread ${target.threadRef.threadId.slice(0, 8)}`;
  }
  return `Draft ${target.draftId.slice(0, 8)}`;
}

function parseThreadItemAttr(raw: string): ThreadRouteTarget | null {
  const idx = raw.indexOf(":");
  if (idx <= 0 || idx >= raw.length - 1) return null;
  const environmentId = raw.slice(0, idx);
  const threadId = raw.slice(idx + 1);
  if (!environmentId || !threadId) return null;
  return {
    kind: "server",
    threadRef: { environmentId, threadId } as ThreadRouteTarget extends {
      kind: "server";
      threadRef: infer R;
    }
      ? R
      : never,
  };
}

function computeDropZone(rect: DOMRect, clientX: number, clientY: number): DropZone {
  const rx = (clientX - rect.left) / Math.max(1, rect.width);
  const ry = (clientY - rect.top) / Math.max(1, rect.height);
  if (rx < 0.28) return "left";
  if (rx > 0.72) return "right";
  if (ry < 0.28) return "top";
  if (ry > 0.72) return "bottom";
  return "center";
}

function previewBoxForZone(rect: DOMRect, zone: DropZone) {
  if (zone === "left")
    return { left: rect.left, top: rect.top, width: rect.width / 2, height: rect.height };
  if (zone === "right")
    return {
      left: rect.left + rect.width / 2,
      top: rect.top,
      width: rect.width / 2,
      height: rect.height,
    };
  if (zone === "top")
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height / 2 };
  if (zone === "bottom")
    return {
      left: rect.left,
      top: rect.top + rect.height / 2,
      width: rect.width,
      height: rect.height / 2,
    };
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
}

function zoneLabel(zone: DropZone): string {
  if (zone === "left") return "Split Left";
  if (zone === "right") return "Split Right";
  if (zone === "top") return "Split Top";
  if (zone === "bottom") return "Split Bottom";
  return "Replace Pane";
}

function countLeaves(node: SplitNode): number {
  if (node.kind === "leaf") return 1;
  return countLeaves(node.a) + countLeaves(node.b);
}

function firstLeafId(node: SplitNode): string {
  if (node.kind === "leaf") return node.id;
  return firstLeafId(node.a);
}

function updateLeafTarget(node: SplitNode, leafId: string, target: ThreadRouteTarget): SplitNode {
  if (node.kind === "leaf") {
    return node.id === leafId ? { ...node, target } : node;
  }
  return {
    ...node,
    a: updateLeafTarget(node.a, leafId, target),
    b: updateLeafTarget(node.b, leafId, target),
  };
}

function splitLeaf(
  node: SplitNode,
  leafId: string,
  dir: "row" | "col",
  newLeafId: string,
  newTarget?: ThreadRouteTarget | null,
  insertBefore = false,
): SplitNode {
  if (node.kind === "leaf") {
    if (node.id !== leafId) return node;
    const newLeaf: SplitNode = {
      kind: "leaf",
      id: newLeafId,
      target: newTarget !== undefined ? newTarget : node.target,
    };
    return {
      kind: "split",
      id: nextId("split"),
      dir,
      ratio: 0.5,
      a: insertBefore ? newLeaf : node,
      b: insertBefore ? node : newLeaf,
    };
  }
  return {
    ...node,
    a: splitLeaf(node.a, leafId, dir, newLeafId, newTarget, insertBefore),
    b: splitLeaf(node.b, leafId, dir, newLeafId, newTarget, insertBefore),
  };
}

function closeLeaf(node: SplitNode, leafId: string): SplitNode | null {
  if (node.kind === "leaf") {
    return node.id === leafId ? null : node;
  }
  const a = closeLeaf(node.a, leafId);
  const b = closeLeaf(node.b, leafId);
  if (!a) return b;
  if (!b) return a;
  return { ...node, a, b };
}

function updateSplitRatio(node: SplitNode, splitId: string, ratio: number): SplitNode {
  if (node.kind === "leaf") return node;
  if (node.id === splitId) {
    return { ...node, ratio: Math.min(0.85, Math.max(0.15, ratio)) };
  }
  return {
    ...node,
    a: updateSplitRatio(node.a, splitId, ratio),
    b: updateSplitRatio(node.b, splitId, ratio),
  };
}

function loadInitialTree(initialTarget: ThreadRouteTarget): SplitNode {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SplitNode;
      if (parsed && (parsed.kind === "leaf" || parsed.kind === "split")) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage errors.
  }
  return { kind: "leaf", id: "leaf-root", target: initialTarget };
}

interface SplitRendererProps {
  node: SplitNode;
  activeLeafId: string;
  background: boolean;
  onFocus: (leafId: string) => void;
  onSplit: (leafId: string, dir: "row" | "col") => void;
  onClose: (leafId: string) => void;
  onResize: (splitId: string, ratio: number) => void;
}

function SplitRenderer({
  node,
  activeLeafId,
  background,
  onFocus,
  onSplit,
  onClose,
  onResize,
}: SplitRendererProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const startResize = (splitId: string, dir: "row" | "col") => (e: React.PointerEvent) => {
    e.preventDefault();
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const onMove = (ev: PointerEvent) => {
      const ratio =
        dir === "row"
          ? (ev.clientX - rect.left) / Math.max(1, rect.width)
          : (ev.clientY - rect.top) / Math.max(1, rect.height);
      onResize(splitId, ratio);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  if (node.kind === "leaf") {
    const isActive = node.id === activeLeafId;
    return (
      <div
        data-tile-leaf-id={node.id}
        onMouseDown={() => onFocus(node.id)}
        className={`flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background ${
          isActive ? "ring-1 ring-inset ring-primary/50" : "ring-1 ring-inset ring-border/40"
        }`}
      >
        <div className="flex h-7 shrink-0 items-center justify-between gap-2 border-b border-border/60 bg-muted/30 px-2 text-2xs">
          <span
            className={`flex min-w-0 items-center gap-1.5 truncate font-medium ${
              isActive ? "text-foreground" : "text-muted-foreground"
            }`}
          >
            <span
              className={`size-1.5 shrink-0 rounded-full ${
                isActive ? "bg-primary" : "bg-muted-foreground/40"
              }`}
            />
            {targetShortLabel(node.target)}
          </span>
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSplit(node.id, "row");
              }}
              className="cursor-pointer rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
              title="Split Right (Ctrl+Shift+D)"
            >
              <Columns2 className="size-3" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSplit(node.id, "col");
              }}
              className="cursor-pointer rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
              title="Split Down (Ctrl+Shift+E)"
            >
              <Rows2 className="size-3" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClose(node.id);
              }}
              className="cursor-pointer rounded p-1 text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
              title="Close Pane (Ctrl+Shift+W)"
            >
              <X className="size-3" />
            </button>
          </div>
        </div>
        <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
          {node.target ? (
            <ThreadRouteView
              key={targetKey(node.target)}
              target={node.target}
              background={background}
              embedded
            />
          ) : (
            <div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">
              Drag any thread from the sidebar here to open it.
            </div>
          )}
        </div>
      </div>
    );
  }

  const isRow = node.dir === "row";
  return (
    <div
      ref={containerRef}
      className={`flex h-full min-h-0 min-w-0 flex-1 overflow-hidden ${isRow ? "flex-row" : "flex-col"}`}
    >
      <div
        className="flex min-h-0 min-w-0 overflow-hidden"
        style={{ flexGrow: node.ratio, flexShrink: 1, flexBasis: 0 }}
      >
        <SplitRenderer
          node={node.a}
          activeLeafId={activeLeafId}
          background={background}
          onFocus={onFocus}
          onSplit={onSplit}
          onClose={onClose}
          onResize={onResize}
        />
      </div>
      <div
        onPointerDown={startResize(node.id, node.dir)}
        className={`shrink-0 bg-border/60 transition-colors hover:bg-primary/60 ${
          isRow ? "w-1 cursor-col-resize" : "h-1 cursor-row-resize"
        }`}
        title="Drag to resize"
      />
      <div
        className="flex min-h-0 min-w-0 overflow-hidden"
        style={{ flexGrow: 1 - node.ratio, flexShrink: 1, flexBasis: 0 }}
      >
        <SplitRenderer
          node={node.b}
          activeLeafId={activeLeafId}
          background={background}
          onFocus={onFocus}
          onSplit={onSplit}
          onClose={onClose}
          onResize={onResize}
        />
      </div>
    </div>
  );
}

export const TiledChatWorkspace = memo(function TiledChatWorkspace({
  target,
  background,
}: {
  target: ThreadRouteTarget;
  background: boolean;
}) {
  const [tree, setTree] = useState<SplitNode>(() => loadInitialTree(target));
  const [activeLeafId, setActiveLeafId] = useState<string>(() => firstLeafId(tree));
  const [dragPreview, setDragPreview] = useState<DragPreview | null>(null);
  const lastRouteKeyRef = useRef<string>(targetKey(target));
  const dragRef = useRef<{
    target: ThreadRouteTarget;
    startX: number;
    startY: number;
    preview: DragPreview | null;
  } | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tree));
    } catch {
      // Ignore storage errors.
    }
  }, [tree]);

  useEffect(() => {
    const key = targetKey(target);
    if (key === lastRouteKeyRef.current) return;
    lastRouteKeyRef.current = key;
    setTree((prev) => updateLeafTarget(prev, activeLeafId, target));
  }, [target, activeLeafId]);

  const handleSplit = useCallback(
    (
      leafId: string,
      dir: "row" | "col",
      newTarget?: ThreadRouteTarget | null,
      insertBefore = false,
    ) => {
      const newId = nextId("leaf");
      setTree((prev) => splitLeaf(prev, leafId, dir, newId, newTarget, insertBefore));
      setActiveLeafId(newId);
    },
    [],
  );

  const handleClose = useCallback(
    (leafId: string) => {
      setTree((prev) => {
        const next = closeLeaf(prev, leafId);
        if (!next) return prev;
        if (leafId === activeLeafId) {
          setActiveLeafId(firstLeafId(next));
        }
        return next;
      });
    },
    [activeLeafId],
  );

  const handleResize = useCallback((splitId: string, ratio: number) => {
    setTree((prev) => updateSplitRatio(prev, splitId, ratio));
  }, []);

  // Drag any sidebar thread (`[data-thread-item]`) onto the main panel to tile/split it automatically!
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const el = (e.target as HTMLElement | null)?.closest?.(
        "[data-thread-item]",
      ) as HTMLElement | null;
      const raw = el?.getAttribute("data-thread-item");
      if (!raw) return;
      const parsed = parseThreadItemAttr(raw);
      if (!parsed) return;
      dragRef.current = {
        target: parsed,
        startX: e.clientX,
        startY: e.clientY,
        preview: null,
      };
    };

    const onPointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const dist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
      if (dist < 14) return;

      // Find which tile pane is under the cursor
      const tiles = Array.from(document.querySelectorAll<HTMLElement>("[data-tile-leaf-id]"));
      let matched: DragPreview | null = null;
      for (const tile of tiles) {
        const rect = tile.getBoundingClientRect();
        if (
          e.clientX >= rect.left &&
          e.clientX <= rect.right &&
          e.clientY >= rect.top &&
          e.clientY <= rect.bottom
        ) {
          const leafId = tile.getAttribute("data-tile-leaf-id");
          if (leafId) {
            const zone = computeDropZone(rect, e.clientX, e.clientY);
            matched = { leafId, zone, rect: previewBoxForZone(rect, zone) };
            break;
          }
        }
      }
      drag.preview = matched;
      setDragPreview(matched);
    };

    const onPointerUp = () => {
      const drag = dragRef.current;
      dragRef.current = null;
      setDragPreview(null);
      if (!drag?.preview) return;
      const { leafId, zone } = drag.preview;
      if (zone === "center") {
        setTree((prev) => updateLeafTarget(prev, leafId, drag.target));
        setActiveLeafId(leafId);
      } else if (zone === "left") {
        handleSplit(leafId, "row", drag.target, true);
      } else if (zone === "right") {
        handleSplit(leafId, "row", drag.target, false);
      } else if (zone === "top") {
        handleSplit(leafId, "col", drag.target, true);
      } else if (zone === "bottom") {
        handleSplit(leafId, "col", drag.target, false);
      }
    };

    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointermove", onPointerMove, true);
    window.addEventListener("pointerup", onPointerUp, true);
    window.addEventListener("pointercancel", onPointerUp, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointermove", onPointerMove, true);
      window.removeEventListener("pointerup", onPointerUp, true);
      window.removeEventListener("pointercancel", onPointerUp, true);
    };
  }, [handleSplit]);

  // Keyboard shortcuts: Ctrl+Shift+D (split right), Ctrl+Shift+E (split down), Ctrl+Shift+W (close pane)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.ctrlKey || !e.shiftKey) return;
      const k = e.key.toLowerCase();
      if (k === "d") {
        e.preventDefault();
        handleSplit(activeLeafId, "row");
      } else if (k === "e") {
        e.preventDefault();
        handleSplit(activeLeafId, "col");
      } else if (k === "w" && countLeaves(tree) > 1) {
        e.preventDefault();
        handleClose(activeLeafId);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeLeafId, handleClose, handleSplit, tree]);

  const previewOverlay = dragPreview ? (
    <div
      className="pointer-events-none fixed z-[90] flex items-center justify-center rounded-lg border-2 border-primary bg-primary/15 backdrop-blur-xs transition-all duration-75"
      style={{
        left: `${dragPreview.rect.left}px`,
        top: `${dragPreview.rect.top}px`,
        width: `${dragPreview.rect.width}px`,
        height: `${dragPreview.rect.height}px`,
      }}
    >
      <span className="rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground shadow">
        {zoneLabel(dragPreview.zone)}
      </span>
    </div>
  ) : null;

  // Single pane mode: 100% clean native UI (no conflicting top-right floating buttons!)
  if (countLeaves(tree) === 1) {
    return (
      <div
        data-tile-leaf-id={firstLeafId(tree)}
        className="relative flex h-svh min-h-0 min-w-0 flex-1 overflow-hidden md:h-dvh"
      >
        <ThreadRouteView target={target} background={background} />
        {previewOverlay}
      </div>
    );
  }

  return (
    <SidebarInset
      className="flex h-svh min-h-0 min-w-0 flex-1 overflow-hidden md:h-dvh"
      inert={background}
    >
      <SplitRenderer
        node={tree}
        activeLeafId={activeLeafId}
        background={background}
        onFocus={setActiveLeafId}
        onSplit={handleSplit}
        onClose={handleClose}
        onResize={handleResize}
      />
      {previewOverlay}
    </SidebarInset>
  );
});
