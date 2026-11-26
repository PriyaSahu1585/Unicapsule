import { Link } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import { GripVertical, RotateCcw, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export type DockItem = {
  to: string;
  label: string;
  icon: LucideIcon;
};

type Pos = { x: number; y: number };

const STORAGE_KEY = "unicapsule-dock-pos";

export function MovableDock({ items }: { items: DockItem[] }) {
  const dockRef = useRef<HTMLDivElement>(null);
  const dragState = useRef<{ startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null);
  const [pos, setPos] = useState<Pos | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Pos;
        if (typeof parsed.x === "number" && typeof parsed.y === "number") {
          setPos(parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const savePos = (next: Pos | null) => {
    try {
      if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    const el = dockRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragState.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.left,
      origY: rect.top,
      moved: false,
    };
    setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const ds = dragState.current;
    const el = dockRef.current;
    if (!ds || !el) return;
    const dx = e.clientX - ds.startX;
    const dy = e.clientY - ds.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) ds.moved = true;

    const maxX = Math.max(12, window.innerWidth - el.offsetWidth - 12);
    const maxY = Math.max(12, window.innerHeight - el.offsetHeight - 12);
    const next = {
      x: Math.min(maxX, Math.max(12, ds.origX + dx)),
      y: Math.min(maxY, Math.max(12, ds.origY + dy)),
    };
    setPos(next);
  };

  const handlePointerUp = () => {
    if (!dragState.current) return;
    if (dragState.current.moved && pos) {
      savePos(pos);
    }
    dragState.current = null;
    setDragging(false);
  };

  const resetPosition = () => {
    setPos(null);
    savePos(null);
  };

  if (items.length === 0) return null;

  return (
    <div
      ref={dockRef}
      style={pos ? { left: `${pos.x}px`, top: `${pos.y}px`, right: "auto", bottom: "auto" } : undefined}
      className={`fixed bottom-5 right-5 z-40 hidden items-center gap-1 rounded-2xl border border-border/80 bg-card/90 p-1.5 shadow-glow backdrop-blur-xl transition-shadow print:hidden md:flex ${
        dragging ? "cursor-grabbing ring-2 ring-primary/40" : ""
      }`}
      aria-label="Movable quick navigation dock"
    >
      <button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="grid size-8 cursor-grab place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:cursor-grabbing"
        title="Drag to move dock anywhere"
        aria-label="Drag quick dock"
      >
        <GripVertical className="size-4" />
      </button>

      <div className="mx-0.5 h-5 w-px bg-border" />

      {items.map((item) => (
        <Link
          key={item.to}
          to={item.to}
          title={item.label}
          className="group flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-all hover:bg-primary/10 hover:text-primary"
          activeProps={{ className: "bg-gradient-primary text-primary-foreground shadow-sm hover:bg-gradient-primary hover:text-primary-foreground" }}
        >
          <item.icon className="size-3.5 transition-transform group-hover:scale-110" />
          <span className="hidden lg:inline">{item.label}</span>
        </Link>
      ))}

      {pos ? (
        <button
          type="button"
          onClick={resetPosition}
          className="grid size-7 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          title="Snap dock back to corner"
          aria-label="Reset dock position"
        >
          <RotateCcw className="size-3.5" />
        </button>
      ) : (
        <span className="hidden items-center gap-1 px-1.5 text-[10px] font-medium text-muted-foreground xl:flex">
          <Sparkles className="size-3 text-primary" /> Drag
        </span>
      )}
    </div>
  );
}
