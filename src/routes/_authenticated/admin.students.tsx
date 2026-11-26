import { checked } from "@/lib/query-result";
import { QueryError } from "@/components/QueryError";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Download, Printer, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  attendanceBand,
  attendancePercent,
  bandClass,
  downloadCsv,
  groupStudentsByStudyYear,
  type AttendanceStatus,
} from "@/lib/insights";
import { useMinAttendance } from "@/lib/threshold";

export const Route = createFileRoute("/_authenticated/admin/students")({
  head: () => ({
    meta: [
      { title: "Students — UniCapsule" },
      { name: "description", content: "Students categorized by year of study and department in UniCapsule." },
      { property: "og:title", content: "Students — UniCapsule" },
      { property: "og:description", content: "Students categorized by year of study and department in UniCapsule." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Students,
});

function Students() {
  const [q, setQ] = useState("");
  const [deptFilter, setDeptFilter] = useState("all");
  const [yearFilter, setYearFilter] = useState("all");
  const [viewMode, setViewMode] = useState<"grouped" | "flat">("grouped");
  const { threshold } = useMinAttendance();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["students"],
    queryFn: async () => {
      const { data: roles } = await checked(supabase.from("user_roles").select("user_id").eq("role", "student"));
      const ids = (roles ?? []).map((r) => r.user_id);
      if (!ids.length) return [];
      const [{ data: profiles }, { data: att }] = await Promise.all([
        checked(supabase.from("profiles").select("id,full_name,email,roll_no,department,study_year").in("id", ids).order("full_name")),
        checked(supabase.from("attendance").select("student_id,status,engagement")),
      ]);
      return (profiles ?? []).map((p) => {
        const mine = (att ?? []).filter((a) => a.student_id === p.id);
        const eng = mine.filter((m) => m.engagement !== null);
        return {
          ...p,
          sessions: mine.length,
          percent: attendancePercent(mine.map((m) => m.status as AttendanceStatus)),
          engagement: eng.length ? Math.round(eng.reduce((a, m) => a + (m.engagement ?? 0), 0) / eng.length) : null,
        };
      });
    },
  });

  const departments = useMemo(
    () => Array.from(new Set((data ?? []).map((s) => s.department.trim()).filter(Boolean))).sort(),
    [data],
  );
  const years = useMemo(
    () => Array.from(new Set((data ?? []).map((s) => s.study_year.trim()).filter(Boolean))).sort(),
    [data],
  );

  const list = (data ?? []).filter((s) => {
    const textMatch = `${s.full_name} ${s.email} ${s.roll_no} ${s.department} ${s.study_year}`
      .toLowerCase()
      .includes(q.toLowerCase());
    const deptMatch = deptFilter === "all" || s.department.trim() === deptFilter;
    const yearMatch = yearFilter === "all" || s.study_year.trim() === yearFilter;
    return textMatch && deptMatch && yearMatch;
  });

  const yearGroups = useMemo(() => groupStudentsByStudyYear(list), [list]);

  if (error) return <QueryError error={error} retry={refetch} />;
  return (
    <div className="space-y-6">
      <div className="hidden border-b pb-4 print:block">
        <h1 className="text-2xl font-bold">UniCapsule — Student Attendance Summary</h1>
        <p className="text-sm text-muted-foreground">
          Minimum Threshold: {threshold}% · Generated {new Date().toLocaleDateString()}
        </p>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-3xl font-semibold">Students</h1>
          <p className="text-muted-foreground">Categorized by year of study, with department and attendance filters.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" disabled={!list.length} onClick={() => window.print()}>
            <Printer className="size-4" /> Print / PDF
          </Button>
          <Button
            variant="outline"
            disabled={!list.length}
            onClick={() =>
              downloadCsv(
                "students-report.csv",
                list.map((s) => ({
                  name: s.full_name,
                  roll_no: s.roll_no,
                  department: s.department,
                  study_year: s.study_year,
                  email: s.email,
                  sessions: s.sessions,
                  attendance_percent: s.percent,
                  avg_engagement: s.engagement,
                })),
              )
            }
          >
            <Download className="size-4" /> Export CSV
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <div className="relative max-w-sm flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search name, email or roll no" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {departments.length > 0 && (
          <select
            aria-label="Filter by department"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="all">All departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        )}
        {years.length > 0 && (
          <select
            aria-label="Filter by study year"
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="all">All years</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        )}
        <div className="flex gap-1 rounded-lg bg-muted p-1">
          <Button
            type="button"
            size="sm"
            variant={viewMode === "grouped" ? "default" : "ghost"}
            onClick={() => setViewMode("grouped")}
          >
            By Year
          </Button>
          <Button
            type="button"
            size="sm"
            variant={viewMode === "flat" ? "default" : "ghost"}
            onClick={() => setViewMode("flat")}
          >
            All Students
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="text-muted-foreground">Loading students…</div>
      ) : !list.length ? (
        <div className="rounded-2xl border border-dashed p-10 text-center text-muted-foreground">
          No students found. Students appear here once they create an account.
        </div>
      ) : viewMode === "grouped" ? (
        <div className="space-y-6">
          {yearGroups.map((group) => {
            const withSessions = group.students.filter((s) => s.sessions > 0);
            const avgCohort = withSessions.length
              ? Math.round(withSessions.reduce((acc, s) => acc + s.percent, 0) / withSessions.length)
              : null;
            return (
              <section key={group.year} className="overflow-hidden rounded-2xl border bg-card">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <h2 className="font-semibold">{group.year}</h2>
                    <Badge variant="secondary">{group.students.length} students</Badge>
                  </div>
                  {avgCohort !== null && (
                    <span className="text-xs text-muted-foreground">Cohort average: {avgCohort}%</span>
                  )}
                </div>
                <StudentRowsTable rows={group.students} threshold={threshold} />
              </section>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <StudentRowsTable rows={list} threshold={threshold} />
        </div>
      )}
    </div>
  );
}

function StudentRowsTable({
  rows,
  threshold,
}: {
  rows: Array<{
    id: string;
    full_name: string;
    email: string | null;
    roll_no: string | null;
    department: string;
    study_year: string;
    sessions: number;
    percent: number;
    engagement: number | null;
  }>;
  threshold: number;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-muted-foreground">
          <tr className="border-b">
            <th className="p-4 font-medium">Student</th>
            <th className="p-4 font-medium">Roll</th>
            <th className="p-4 font-medium">Dept / Year</th>
            <th className="p-4 font-medium">Sessions</th>
            <th className="p-4 font-medium">Attendance</th>
            <th className="p-4 font-medium">Engagement</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.id} className="border-b last:border-0">
              <td className="p-4">
                <div className="font-medium">{s.full_name || "—"}</div>
                <div className="text-xs text-muted-foreground">{s.email}</div>
              </td>
              <td className="p-4">{s.roll_no || "—"}</td>
              <td className="p-4 text-xs text-muted-foreground">
                {[s.department, s.study_year].filter(Boolean).join(" · ") || "—"}
              </td>
              <td className="p-4">{s.sessions}</td>
              <td className="p-4">
                <span className={`font-semibold ${s.sessions ? bandClass[attendanceBand(s.percent, threshold)] : ""}`}>
                  {s.sessions ? `${s.percent}%` : "—"}
                </span>
                {s.sessions > 0 && s.percent < threshold && (
                  <span className="ml-2 text-xs text-muted-foreground">below {threshold}%</span>
                )}
              </td>
              <td className="p-4">{s.engagement === null ? "—" : `${s.engagement}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
