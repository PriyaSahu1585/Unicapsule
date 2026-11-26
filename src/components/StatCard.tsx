import type { LucideIcon } from "lucide-react";

export function StatCard({
  label,
  value,
  icon: Icon,
  hint,
  trend,
  color = "primary",
}: {
  label: string;
  value: string | number;
  icon: LucideIcon;
  hint?: string;
  trend?: { direction: "up" | "down" | "neutral"; label: string };
  color?: "primary" | "success" | "warning" | "destructive";
}) {
  const colorMap = {
    primary: "bg-gradient-primary text-primary-foreground shadow-glow",
    success: "bg-success/15 text-success",
    warning: "bg-warning/15 text-warning",
    destructive: "bg-destructive/15 text-destructive",
  };
  const trendColors = {
    up: "text-success",
    down: "text-destructive",
    neutral: "text-muted-foreground",
  };
  const trendArrows = { up: "↑", down: "↓", neutral: "→" };

  return (
    <div className="group relative overflow-hidden rounded-2xl border bg-card p-5 shadow-card transition-all duration-300 hover:-translate-y-0.5 hover:shadow-glow">
      {/* Background decoration */}
      <div className="pointer-events-none absolute -right-4 -top-4 size-24 rounded-full bg-gradient-primary opacity-5 blur-2xl transition-opacity duration-300 group-hover:opacity-10" />

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">{label}</p>
          <p className="mt-2 font-display text-3xl font-bold tabular-nums text-foreground">{value}</p>
          {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
          {trend && (
            <p className={`mt-1.5 flex items-center gap-1 text-xs font-medium ${trendColors[trend.direction]}`}>
              <span>{trendArrows[trend.direction]}</span>
              {trend.label}
            </p>
          )}
        </div>
        <span className={`grid size-11 shrink-0 place-items-center rounded-2xl ${colorMap[color]}`}>
          <Icon className="size-5" />
        </span>
      </div>
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const cls =
    status === "present"
      ? "bg-success/15 text-success ring-1 ring-success/30"
      : status === "late"
        ? "bg-warning/15 text-warning ring-1 ring-warning/30"
        : "bg-destructive/15 text-destructive ring-1 ring-destructive/30";
  const dot =
    status === "present" ? "bg-success" : status === "late" ? "bg-warning" : "bg-destructive";
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${cls}`}>
      <span className={`size-1.5 rounded-full ${dot}`} />
      {status}
    </span>
  );
}
