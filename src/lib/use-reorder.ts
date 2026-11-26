import { useCallback, useEffect, useMemo, useState } from "react";

export function useReorderableIds(storageKey: string, ids: string[]) {
  const [order, setOrder] = useState<string[]>(ids);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const saved = JSON.parse(raw) as string[];
      if (Array.isArray(saved)) {
        const known = saved.filter((id) => ids.includes(id));
        const missing = ids.filter((id) => !known.includes(id));
        setOrder([...known, ...missing]);
      }
    } catch {
      // ignore storage errors
    }
  }, [storageKey, ids.join("|")]);

  const orderedIds = useMemo(() => {
    const known = order.filter((id) => ids.includes(id));
    const missing = ids.filter((id) => !known.includes(id));
    return [...known, ...missing];
  }, [order, ids]);

  const moveItem = useCallback(
    (sourceId: string, targetId: string) => {
      if (sourceId === targetId) return;
      setOrder((prev) => {
        const base = prev.filter((id) => ids.includes(id));
        for (const id of ids) {
          if (!base.includes(id)) base.push(id);
        }
        const from = base.indexOf(sourceId);
        const to = base.indexOf(targetId);
        if (from === -1 || to === -1) return base;
        const next = [...base];
        const [moved] = next.splice(from, 1);
        if (moved !== undefined) next.splice(to, 0, moved);
        try {
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // ignore storage errors
        }
        return next;
      });
    },
    [ids, storageKey],
  );

  const resetOrder = useCallback(() => {
    setOrder(ids);
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // ignore storage errors
    }
  }, [ids, storageKey]);

  const getDragProps = useCallback(
    (id: string) => ({
      draggable: true,
      onDragStart: (e: React.DragEvent) => {
        setDraggedId(id);
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", id);
      },
      onDragOver: (e: React.DragEvent) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (overId !== id) setOverId(id);
      },
      onDragLeave: () => {
        if (overId === id) setOverId(null);
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        const source = e.dataTransfer.getData("text/plain") || draggedId;
        if (source) moveItem(source, id);
        setDraggedId(null);
        setOverId(null);
      },
      onDragEnd: () => {
        setDraggedId(null);
        setOverId(null);
      },
    }),
    [draggedId, overId, moveItem],
  );

  return { orderedIds, draggedId, overId, getDragProps, resetOrder };
}
