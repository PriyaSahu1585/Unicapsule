import { useMemo, useState } from "react";
import type { AttendanceStatus } from "@/lib/insights";

export type HeatmapEntry = {
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  title: string;
  subject: string;
};

type DayBucket = {
  date: string;
  items: HeatmapEntry[];
  tone: "empty" | "present" | "late" | "absent" | "mixed";
};

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function resolveDayTone(items: HeatmapEntry[]): DayBucket["tone"] {
  if (!items.length) return "empty";
  const unique = new Set(items.map((i) => i.status));
  if (unique.size === 1) return items[0]!.status;
  if (!unique.has("absent")) return "late";
  return "mixed";
}

const TONE_CLASS: Record<DayBucket["tone"], string> = {
  empty: "bg-muted/70 border-border/50",
  present: "bg-success border-success/80",
  late: "bg-warning border-warning/80",
  absent: "bg-destructive border-destructive/80",
  mixed: "bg-chart-2 border-chart-2/80",
};

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function AttendanceHeatmap({ entries }: { entries: HeatmapEntry[] }) {
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const { weeks, monthHeaders, dayMap } = useMemo(() => {
    const map = new Map<string, HeatmapEntry[]>();
    let latestMs = Date.now();
    for (const e of entries) {
      if (!e.date) continue;
      const list = map.get(e.date) ?? [];
      list.push(e);
      map.set(e.date, list);
      const ms = new Date(`${e.date}T12:00:00`).getTime();
      if (!Number.isNaN(ms) && ms > latestMs) latestMs = ms;
    }

    // Build a 14-week GitHub-style calendar ending on the Sunday of the latest recorded week
    const end = new Date(latestMs);
    const endDow = (end.getDay() + 6) % 7; // Mon=0..Sun=6
    end.setDate(end.getDate() + (6 - endDow));

    const totalWeeks = 14;
    const start = new Date(end);
    start.setDate(end.getDate() - totalWeeks * 7 + 1);

    const cols: DayBucket[][] = [];
    const headers: Array<{ col: number; label: string }> = [];
    let lastMonth = -1;

    const cursor = new Date(start);
    for (let w = 0; w < totalWeeks; w++) {
      const col: DayBucket[] = [];
      for (let d = 0; d < 7; d++) {
        const iso = toIsoDate(cursor);
        if (d === 0 && cursor.getMonth() !== lastMonth) {
          lastMonth = cursor.getMonth();
          headers.push({
            col: w,
            label: cursor.toLocaleDateString(undefined, { month: "short" }),
          });
        }
        const items = map.get(iso) ?? [];
        col.push({ date: iso, items, tone: resolveDayTone(items) });
        cursor.setDate(cursor.getDate() + 1);
      }
      cols.push(col);
    }

    return { weeks: cols, monthHeaders: headers, dayMap: map };
  }, [entries]);

  const activeItems = selectedDay ? (dayMap.get(selectedDay) ?? []) : [];

  return (
    <div className="rounded-2xl border bg-card p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold">Attendance Calendar Heatmap</h2>
          <p className="text-xs text-muted-foreground">
            14-week daily overview — hover or click any square to inspect classes on that date.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-3 rounded-xs bg-success" /> Present
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-3 rounded-xs bg-warning" /> Late
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-3 rounded-xs bg-destructive" /> Absent
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-3 rounded-xs bg-muted/70 border" /> No class
          </span>
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="inline-flex flex-col gap-1">
          <div className="ml-8 grid grid-flow-col auto-cols-[18px] gap-1.5 text-[10px] text-muted-foreground">
            {weeks.map((_, idx) => {
              const hdr = monthHeaders.find((h) => h.col === idx);
              return (
                <span key={idx} className="truncate">
                  {hdr?.label ?? ""}
                </span>
              );
            })}
          </div>
          <div className="flex gap-2">
            <div className="grid grid-rows-7 gap-1.5 text-[10px] text-muted-foreground">
              {DAY_LABELS.map((d, i) => (
                <span key={d} className="flex h-4 items-center">
                  {i % 2 === 0 ? d : ""}
                </span>
              ))}
            </div>
            <div className="grid grid-flow-col auto-cols-[18px] gap-1.5">
              {weeks.map((week, wIdx) => (
                <div key={wIdx} className="grid grid-rows-7 gap-1.5">
                  {week.map((day) => {
                    const summary = day.items.length
                      ? day.items.map((x) => `${x.subject}: ${x.status}`).join(", ")
                      : "No recorded classes";
                    return (
                      <button
                        key={day.date}
                        type="button"
                        onClick={() => setSelectedDay(day.items.length ? day.date : null)}
                        title={`${day.date} — ${summary}`}
                        aria-label={`${day.date} — ${summary}`}
                        className={`size-4 rounded-[4px] border transition hover:scale-110 ${TONE_CLASS[day.tone]} ${
                          selectedDay === day.date ? "ring-2 ring-primary ring-offset-1" : ""
                        }`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {selectedDay && activeItems.length > 0 && (
        <div className="rounded-xl bg-muted/60 px-4 py-2.5 text-xs">
          <span className="font-semibold">{selectedDay}:</span>{" "}
          {activeItems.map((it, i) => (
            <span key={i}>
              {i > 0 ? " · " : ""}
              {it.subject} ({it.title} — <span className="capitalize font-medium">{it.status}</span>)
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
