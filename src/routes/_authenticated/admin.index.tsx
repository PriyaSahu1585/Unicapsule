import { checked } from "@/lib/query-result";
import { QueryError } from "@/components/QueryError";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import { useMinAttendance } from "@/lib/threshold";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Activity,
  ArrowRight,
  CalendarDays,
  Filter,
  GripVertical,
  Lightbulb,
  Percent,
  Settings2,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { StatCard } from "@/components/StatCard";
import { useReorderableIds } from "@/lib/use-reorder";
import { attendancePercent, teachingSuggestions, type AttendanceStatus } from "@/lib/insights";

export const Route = createFileRoute("/_authenticated/admin/")({
  head: () => ({
    meta: [
      { title: "Dashboard — UniCapsule" },
      { name: "description", content: "Dashboard and university attendance breakdown in UniCapsule." },
      { property: "og:title", content: "Dashboard — UniCapsule" },
      { property: "og:description", content: "Dashboard and university attendance breakdown in UniCapsule." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminDashboard,
});

async function fetchDashboard() {
  const [{ data: sessions }, { data: att }, { data: roles }] = await Promise.all([
    checked(supabase.from("class_sessions").select("id,title,session_date").order("session_date")),
    checked(supabase.from("attendance").select("session_id,student_id,status,engagement")),
    checked(supabase.from("user_roles").select("user_id").eq("role", "student")),
  ]);
  const ids = (roles ?? []).map((r) => r.user_id);
  const { data: profiles } = ids.length
    ? await checked(supabase.from("profiles").select("id,department,study_year").in("id", ids))
    : { data: [] };
  return { sessions: sessions ?? [], att: att ?? [], students: profiles ?? [] };
}

const STAT_KEYS = ["students", "sessions", "attendance", "engagement"];

function AdminDashboard() {
  const { role } = useAuth();
  const { threshold } = useMinAttendance();
  const [deptFilter, setDeptFilter] = useState("all");
  const [yearFilter, setYearFilter] = useState("all");
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["dashboard"], queryFn: fetchDashboard });
  const { orderedIds: statOrder, draggedId, overId, getDragProps } = useReorderableIds("unicapsule-admin-stats", STAT_KEYS);

  const derived = useMemo(() => {
    if (!data) return null;

    const departments = Array.from(
      new Set(data.students.map((s) => s.department.trim()).filter(Boolean)),
    ).sort();
    const years = Array.from(
      new Set(data.students.map((s) => s.study_year.trim()).filter(Boolean)),
    ).sort();

    const matchingStudents = data.students.filter((s) => {
      const dOk = deptFilter === "all" || (s.department.trim() || "Unspecified") === deptFilter;
      const yOk = yearFilter === "all" || (s.study_year.trim() || "Unspecified") === yearFilter;
      return dOk && yOk;
    });
    const studentIds = new Set(matchingStudents.map((s) => s.id));
    const filteredAtt =
      deptFilter === "all" && yearFilter === "all"
        ? data.att
        : data.att.filter((a) => studentIds.has(a.student_id));

    const perSession = data.sessions.map((s) => {
      const rows = filteredAtt.filter((a) => a.session_id === s.id);
      const eng = rows.filter((r) => r.engagement !== null);
      return {
        name: `${s.title.slice(0, 12)} (${s.session_date.slice(5)})`,
        attendance: attendancePercent(rows.map((r) => r.status as AttendanceStatus)),
        engagement: eng.length ? Math.round(eng.reduce((a, r) => a + (r.engagement ?? 0), 0) / eng.length) : null,
        present: rows.filter((r) => r.status !== "absent").length,
      };
    });

    const overall = attendancePercent(filteredAtt.map((a) => a.status as AttendanceStatus));
    const engRows = filteredAtt.filter((a) => a.engagement !== null);
    const avgEng = engRows.length
      ? Math.round(engRows.reduce((a, r) => a + (r.engagement ?? 0), 0) / engRows.length)
      : null;

    const byGroup = (getter: (s: NonNullable<typeof data>["students"][number]) => string) => {
      const buckets = new Map<string, { students: Set<string>; statuses: AttendanceStatus[] }>();
      const studentMap = new Map(data.students.map((s) => [s.id, getter(s).trim() || "Unspecified"]));
      for (const s of data.students) {
        const key = getter(s).trim() || "Unspecified";
        if (!buckets.has(key)) buckets.set(key, { students: new Set(), statuses: [] });
        buckets.get(key)!.students.add(s.id);
      }
      for (const a of data.att) {
        const key = studentMap.get(a.student_id);
        if (!key) continue;
        buckets.get(key)?.statuses.push(a.status as AttendanceStatus);
      }
      return Array.from(buckets.entries())
        .map(([label, val]) => ({
          label,
          students: val.students.size,
          attendance: attendancePercent(val.statuses),
          records: val.statuses.length,
        }))
        .sort((a, b) => a.label.localeCompare(b.label));
    };

    const deptBreakdown = byGroup((s) => s.department);
    const yearBreakdown = byGroup((s) => s.study_year);

    const last = perSession.at(-1);
    const tips = teachingSuggestions({
      attendance: last?.attendance ?? overall,
      engagement: last ? last.engagement : avgEng,
    });

    return { departments, years, studentCount: matchingStudents.length, perSession, overall, avgEng, deptBreakdown, yearBreakdown, tips };
  }, [data, deptFilter, yearFilter]);

  if (error) return <QueryError error={error} retry={refetch} />;

  if (isLoading || !data || !derived) {
    return (
      <div className="space-y-6">
        <div className="h-10 w-48 animate-shimmer rounded-xl" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-28 animate-shimmer rounded-2xl" />)}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {[0, 1].map((i) => <div key={i} className="h-72 animate-shimmer rounded-2xl" />)}
        </div>
      </div>
    );
  }

  const attendanceColor = derived.overall >= threshold ? "success" : derived.overall >= threshold - 10 ? "warning" : "destructive";

  return (
    <div className="space-y-6 animate-slide-up">
      {/* Page header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-primary">
            <TrendingUp className="size-3.5" />
            {role === "admin" ? "Admin dashboard" : "Teacher dashboard"}
          </div>
          <h1 className="text-3xl font-bold">Overview</h1>
          <p className="mt-1 text-muted-foreground">
            {role === "admin"
              ? "University-wide attendance breakdown by department and year."
              : "Overview of your classes and live attendance sessions."}
          </p>
        </div>
        {role === "teacher" ? (
          <Button asChild className="bg-gradient-primary text-primary-foreground shadow-glow hover:opacity-90">
            <Link to="/admin/sessions">
              Open Live Classroom <ArrowRight className="ml-1.5 size-4" />
            </Link>
          </Button>
        ) : (
          <Button asChild variant="outline">
            <Link to="/admin/approvals">Review Access Requests</Link>
          </Button>
        )}
      </div>

      <ThresholdSetting />

      {/* Filters */}
      {(derived.departments.length > 0 || derived.years.length > 0) && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4 shadow-card">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Filter className="size-4" /> Filter by:
          </div>
          {derived.departments.length > 0 && (
            <select
              aria-label="Filter by department"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="h-9 rounded-xl border border-input bg-background px-3 text-sm transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            >
              <option value="all">All departments</option>
              {derived.departments.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          )}
          {derived.years.length > 0 && (
            <select
              aria-label="Filter by study year"
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="h-9 rounded-xl border border-input bg-background px-3 text-sm transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            >
              <option value="all">All years</option>
              {derived.years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          )}
        </div>
      )}

      {/* Stat cards (drag to reorder) */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {statOrder.map((key) => {
          const drag = getDragProps(key);
          const isOver = overId === key && draggedId !== key;
          const isDragging = draggedId === key;
          const card =
            key === "students" ? (
              <StatCard label="Students" value={derived.studentCount} icon={Users} />
            ) : key === "sessions" ? (
              <StatCard label="Sessions" value={data.sessions.length} icon={CalendarDays} />
            ) : key === "attendance" ? (
              <StatCard
                label="Overall attendance"
                value={`${derived.overall}%`}
                icon={Percent}
                hint={`Target ${threshold}%`}
                color={attendanceColor}
              />
            ) : (
              <StatCard
                label="Avg engagement"
                value={derived.avgEng === null ? "—" : `${derived.avgEng}%`}
                icon={Activity}
                hint="Teacher-rated, approximate"
              />
            );
          return (
            <div
              key={key}
              {...drag}
              title="Drag to reorder card"
              className={`group/drag relative cursor-grab rounded-2xl transition-all active:cursor-grabbing ${
                isDragging ? "scale-95 opacity-50" : ""
              } ${isOver ? "ring-2 ring-primary ring-offset-2" : ""}`}
            >
              <span className="pointer-events-none absolute left-2 top-2 z-10 rounded-md bg-background/80 p-0.5 text-muted-foreground opacity-0 transition-opacity group-hover/drag:opacity-100">
                <GripVertical className="size-3.5" />
              </span>
              {card}
            </div>
          );
        })}
      </div>

      {/* Charts */}
      {derived.perSession.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-muted-foreground/30 bg-muted/20 p-14 text-center">
          <CalendarDays className="mx-auto mb-3 size-10 text-muted-foreground/40" />
          <p className="text-muted-foreground">
            {role === "teacher"
              ? `No sessions yet. Create one under "Sessions & Attendance" to see charts here.`
              : "No sessions have been recorded by subject teachers yet."}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <ChartCard title="Attendance % per session" icon={<Percent className="size-4 text-chart-1" />}>
            <BarChart data={derived.perSession}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="name" stroke="var(--muted-foreground)" fontSize={11} />
              <YAxis domain={[0, 100]} stroke="var(--muted-foreground)" fontSize={11} />
              <Tooltip
                contentStyle={{
                  background: "var(--popover)",
                  border: "1px solid var(--border)",
                  borderRadius: 16,
                  boxShadow: "var(--shadow-card)",
                }}
              />
              <Bar dataKey="attendance" fill="var(--chart-1)" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ChartCard>
          <ChartCard title="Engagement trend" icon={<Activity className="size-4 text-chart-2" />}>
            <LineChart data={derived.perSession}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="name" stroke="var(--muted-foreground)" fontSize={11} />
              <YAxis domain={[0, 100]} stroke="var(--muted-foreground)" fontSize={11} />
              <Tooltip
                contentStyle={{
                  background: "var(--popover)",
                  border: "1px solid var(--border)",
                  borderRadius: 16,
                  boxShadow: "var(--shadow-card)",
                }}
              />
              <Line dataKey="engagement" stroke="var(--chart-2)" strokeWidth={3} dot={{ r: 5, fill: "var(--chart-2)", strokeWidth: 2, stroke: "var(--card)" }} />
            </LineChart>
          </ChartCard>
        </div>
      )}

      {/* Breakdown by dept & year */}
      {data.students.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <ChartCard title="Attendance % by department" icon={<Users className="size-4 text-chart-3" />}>
            <BarChart data={derived.deptBreakdown}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="label" stroke="var(--muted-foreground)" fontSize={11} />
              <YAxis domain={[0, 100]} stroke="var(--muted-foreground)" fontSize={11} />
              <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 16 }} />
              <Bar dataKey="attendance" fill="var(--chart-3)" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ChartCard>
          <ChartCard title="Attendance % by study year" icon={<CalendarDays className="size-4 text-chart-4" />}>
            <BarChart data={derived.yearBreakdown}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="label" stroke="var(--muted-foreground)" fontSize={11} />
              <YAxis domain={[0, 100]} stroke="var(--muted-foreground)" fontSize={11} />
              <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 16 }} />
              <Bar dataKey="attendance" fill="var(--chart-4)" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ChartCard>
        </div>
      )}

      {/* Teaching assistant tips */}
      <div className="rounded-2xl border bg-card p-5 shadow-card">
        <div className="mb-4 flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-xl bg-warning/15 text-warning">
            <Lightbulb className="size-5" />
          </span>
          <div>
            <h2 className="font-semibold">Teaching assistant</h2>
            <p className="text-xs text-muted-foreground">Rule-based suggestions from your latest session. Runs entirely in-app, no external AI.</p>
          </div>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {derived.tips.map((t) => (
            <div
              key={t.title}
              className={`flex gap-3 rounded-xl border-l-4 bg-muted/50 p-4 ${
                t.tone === "good"
                  ? "border-success"
                  : t.tone === "warn"
                    ? "border-warning"
                    : "border-destructive"
              }`}
            >
              <span className="mt-0.5 text-lg">
                {t.tone === "good" ? "✅" : t.tone === "warn" ? "⚠️" : "🚨"}
              </span>
              <div>
                <div className="font-medium">{t.title}</div>
                <div className="mt-0.5 text-sm text-muted-foreground">{t.detail}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ThresholdSetting() {
  const { role } = useAuth();
  const { threshold, key } = useMinAttendance();
  const qc = useQueryClient();
  if (role !== "admin") return null;
  return (
    <form
      className="flex flex-wrap items-end gap-4 rounded-2xl border bg-card p-5 shadow-card"
      onSubmit={async (e) => {
        e.preventDefault();
        const min_attendance = Number(new FormData(e.currentTarget).get("min"));
        try {
          await checked(
            supabase
              .from("university_settings")
              .upsert({ college_key: key, min_attendance, updated_at: new Date().toISOString() }),
          );
          toast.success("Minimum attendance saved ✓");
          await qc.invalidateQueries({ queryKey: ["min-attendance"] });
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Could not save. Please try again.");
        }
      }}
    >
      <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary">
        <Settings2 className="size-5" />
      </span>
      <div className="space-y-1.5">
        <Label htmlFor="min" className="text-sm font-medium">Minimum attendance for your university (%)</Label>
        <Input
          key={threshold}
          id="min"
          name="min"
          type="number"
          min={1}
          max={100}
          required
          defaultValue={threshold}
          className="w-32 rounded-xl"
        />
      </div>
      <Button className="bg-gradient-primary text-primary-foreground hover:opacity-90">Save threshold</Button>
    </form>
  );
}

function ChartCard({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactElement }) {
  return (
    <div className="rounded-2xl border bg-card p-5 shadow-card">
      <h2 className="mb-4 flex items-center gap-2 font-semibold">
        {icon}
        {title}
      </h2>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer>
      </div>
    </div>
  );
}
