import { checked } from "@/lib/query-result";
import { QueryError } from "@/components/QueryError";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Download, Search, Trash2, UsersRound } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  buildAttendanceRegisterRows,
  downloadCsv,
  groupStudentsByStudyYear,
  matchStudentsByRollNo,
} from "@/lib/insights";

export const Route = createFileRoute("/_authenticated/admin/subjects")({
  head: () => ({
    meta: [
      { title: "Subjects — UniCapsule" },
      { name: "description", content: "Set up your subjects, batch-enroll by roll number or year, and export attendance registers." },
      { property: "og:title", content: "Subjects — UniCapsule" },
      { property: "og:description", content: "Set up your subjects, batch-enroll by roll number, and export attendance registers." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Subjects,
});

function Subjects() {
  const qc = useQueryClient();
  const { user, role } = useAuth();
  const uid = user?.id ?? "";
  const isTeacher = role === "teacher";
  const [studentQuery, setStudentQuery] = useState("");
  const [yearFilter, setYearFilter] = useState("all");
  const [batchOpenFor, setBatchOpenFor] = useState<string | null>(null);
  const [batchTextBySubject, setBatchTextBySubject] = useState<Record<string, string>>({});

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["subjects", uid],
    enabled: !!uid && isTeacher,
    queryFn: async () => {
      const [{ data: subjects }, { data: roles }, { data: sessions }] = await Promise.all([
        checked(supabase.from("subjects").select("id,name,total_sessions,subject_students(student_id)").eq("teacher_id", uid).order("name")),
        checked(supabase.from("user_roles").select("user_id").eq("role", "student")),
        checked(supabase.from("class_sessions").select("id,title,subject_id,session_date").eq("created_by", uid)),
      ]);
      const ids = (roles ?? []).map((r) => r.user_id);
      const sessionIds = (sessions ?? []).map((s) => s.id);
      const [{ data: students }, { data: att }] = await Promise.all([
        ids.length
          ? checked(supabase.from("profiles").select("id,full_name,email,roll_no,department,study_year").in("id", ids).order("full_name"))
          : Promise.resolve({ data: [] }),
        sessionIds.length
          ? checked(supabase.from("attendance").select("session_id,student_id,status").in("session_id", sessionIds))
          : Promise.resolve({ data: [] }),
      ]);
      return {
        subjects: subjects ?? [],
        students: students ?? [],
        sessions: sessions ?? [],
        att: att ?? [],
      };
    },
  });

  const run = useMutation({
    mutationFn: async (work: () => PromiseLike<{ data: unknown; error: { message: string } | null }>) => {
      await checked(work());
    },
    onSuccess: () => qc.invalidateQueries(),
    onError: (e: Error) => toast.error(e.message),
  });

  const studyYears = useMemo(
    () => Array.from(new Set((data?.students ?? []).map((s) => s.study_year.trim()).filter(Boolean))).sort(),
    [data?.students],
  );

  if (!isTeacher) {
    return (
      <div className="max-w-xl space-y-4 rounded-2xl border bg-card p-6">
        <h1 className="text-2xl font-semibold">Subject teachers only</h1>
        <p className="text-sm text-muted-foreground">
          Administrators manage university settings, teacher access approvals, and student oversight. Subjects and student enrollments are created and managed by each subject&apos;s teacher.
        </p>
        <Button asChild variant="outline">
          <Link to="/admin">Back to Dashboard</Link>
        </Button>
      </div>
    );
  }

  if (error) return <QueryError error={error} retry={refetch} />;

  const filteredStudents = (data?.students ?? []).filter((p) => {
    const textMatch = `${p.full_name} ${p.email} ${p.roll_no} ${p.study_year}`.toLowerCase().includes(studentQuery.toLowerCase());
    const yearMatch = yearFilter === "all" || (p.study_year.trim() || "Unspecified Year") === yearFilter;
    return textMatch && yearMatch;
  });

  const yearGroups = groupStudentsByStudyYear(filteredStudents);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold">Subjects</h1>
        <p className="text-muted-foreground">
          Create subjects, enroll students by year of study or batch roll numbers, and export formatted registers.
        </p>
      </div>
      <form
        className="grid gap-4 rounded-2xl border bg-card p-5 md:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          run.mutate(
            () =>
              supabase
                .from("subjects")
                .insert({ name: String(f.get("name")).trim(), total_sessions: Number(f.get("total")), teacher_id: uid }),
            {
              onSuccess: () => {
                toast.success("Subject added");
                form.reset();
              },
            },
          );
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="name">Subject name</Label>
          <Input id="name" name="name" maxLength={160} required placeholder="Operating Systems" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="total">Total sessions</Label>
          <Input id="total" name="total" type="number" min={1} max={500} required placeholder="40" />
        </div>
        <div className="flex items-end">
          <Button className="w-full" disabled={run.isPending}>
            Add subject
          </Button>
        </div>
      </form>

      {(data?.students.length ?? 0) > 0 && (
        <div className="flex flex-wrap gap-3">
          <div className="relative max-w-sm flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
            <Input
              className="pl-9"
              aria-label="Filter students"
              placeholder="Filter students by name, email or roll no"
              value={studentQuery}
              onChange={(e) => setStudentQuery(e.target.value)}
            />
          </div>
          {studyYears.length > 0 && (
            <select
              aria-label="Filter students by year of study"
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="all">All study years</option>
              {studyYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {isLoading || !data ? (
        <div className="text-muted-foreground">Loading subjects…</div>
      ) : !data.subjects.length ? (
        <div className="rounded-2xl border border-dashed p-10 text-center text-muted-foreground">
          No subjects yet. Add your first subject above.
        </div>
      ) : (
        data.subjects.map((s) => {
          const enrolled = new Set(s.subject_students.map((x) => x.student_id));
          const enrolledStudents = data.students.filter((st) => enrolled.has(st.id));
          const subjSessions = data.sessions.filter((cs) => cs.subject_id === s.id);
          const batchRaw = batchTextBySubject[s.id] ?? "";
          const batchPreview = batchRaw.trim() ? matchStudentsByRollNo(data.students, batchRaw) : null;
          const pendingToAdd = batchPreview ? batchPreview.matched.filter((m) => !enrolled.has(m.id)) : [];

          return (
            <section key={s.id} className="rounded-2xl border bg-card">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
                <div className="min-w-0">
                  <h2 className="truncate font-semibold">{s.name}</h2>
                  <p className="text-sm text-muted-foreground">
                    {s.total_sessions} sessions · {enrolled.size} enrolled
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setBatchOpenFor((cur) => (cur === s.id ? null : s.id))}
                  >
                    <UsersRound className="size-4" /> Batch add by roll no
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!enrolledStudents.length}
                    onClick={() => {
                      const rows = buildAttendanceRegisterRows(enrolledStudents, subjSessions, data.att);
                      downloadCsv(`${s.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-register.csv`, rows);
                      toast.success(`Exported ${s.name} attendance register`);
                    }}
                  >
                    <Download className="size-4" /> Register CSV
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${s.name}`}
                    onClick={() =>
                      confirm("Delete this subject and its student list?") &&
                      run.mutate(() => supabase.from("subjects").delete().eq("id", s.id))
                    }
                  >
                    <Trash2 className="size-4 text-destructive" />
                  </Button>
                </div>
              </div>

              {batchOpenFor === s.id && (
                <div className="border-b bg-muted/40 p-4 space-y-3">
                  <Label htmlFor={`batch-${s.id}`}>Paste roll numbers (comma, space, or newline separated)</Label>
                  <textarea
                    id={`batch-${s.id}`}
                    rows={3}
                    value={batchRaw}
                    onChange={(e) => setBatchTextBySubject((prev) => ({ ...prev, [s.id]: e.target.value }))}
                    placeholder="e.g. CS101, CS102, CS103"
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  />
                  {batchPreview && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="space-x-3">
                        <span className="font-medium text-success">
                          {pendingToAdd.length} ready to enroll
                        </span>
                        {batchPreview.matched.length > pendingToAdd.length && (
                          <span className="text-muted-foreground">
                            ({batchPreview.matched.length - pendingToAdd.length} already enrolled)
                          </span>
                        )}
                        {batchPreview.unmatched.length > 0 && (
                          <span className="text-destructive">
                            Unmatched: {batchPreview.unmatched.join(", ")}
                          </span>
                        )}
                      </div>
                      <Button
                        size="sm"
                        disabled={run.isPending || !pendingToAdd.length}
                        onClick={() =>
                          run.mutate(
                            () =>
                              supabase
                                .from("subject_students")
                                .insert(pendingToAdd.map((m) => ({ subject_id: s.id, student_id: m.id }))),
                            {
                              onSuccess: () => {
                                toast.success(`Enrolled ${pendingToAdd.length} student(s) into ${s.name}`);
                                setBatchTextBySubject((prev) => ({ ...prev, [s.id]: "" }));
                                setBatchOpenFor(null);
                              },
                            },
                          )
                        }
                      >
                        Enroll {pendingToAdd.length} student(s)
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {!data.students.length ? (
                <p className="p-4 text-sm text-muted-foreground">No students from your university have registered yet.</p>
              ) : !filteredStudents.length ? (
                <p className="p-4 text-sm text-muted-foreground">No matching students found.</p>
              ) : (
                <div className="divide-y">
                  {yearGroups.map((yg) => {
                    const notEnrolled = yg.students.filter((st) => !enrolled.has(st.id));
                    return (
                      <div key={yg.year}>
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/40 px-4 py-2 text-xs">
                          <div className="flex items-center gap-2 font-medium">
                            <span>{yg.year}</span>
                            <Badge variant="outline">
                              {yg.students.length - notEnrolled.length}/{yg.students.length} enrolled
                            </Badge>
                          </div>
                          {notEnrolled.length > 0 && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 text-xs"
                              disabled={run.isPending}
                              onClick={() =>
                                run.mutate(
                                  () =>
                                    supabase
                                      .from("subject_students")
                                      .insert(notEnrolled.map((st) => ({ subject_id: s.id, student_id: st.id }))),
                                  {
                                    onSuccess: () =>
                                      toast.success(`Enrolled ${notEnrolled.length} ${yg.year} student(s)`),
                                  },
                                )
                              }
                            >
                              Enroll all in {yg.year}
                            </Button>
                          )}
                        </div>
                        <div className="divide-y">
                          {yg.students.map((p) => (
                            <div key={p.id} className="flex items-center justify-between gap-3 p-4">
                              <div className="min-w-0">
                                <div className="truncate font-medium">{p.full_name || p.email}</div>
                                <div className="truncate text-xs text-muted-foreground">
                                  {p.roll_no ? `Roll ${p.roll_no}` : p.email}
                                  {p.department ? ` · ${p.department}` : ""}
                                </div>
                              </div>
                              {enrolled.has(p.id) ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={run.isPending}
                                  onClick={() =>
                                    run.mutate(() =>
                                      supabase.from("subject_students").delete().eq("subject_id", s.id).eq("student_id", p.id),
                                    )
                                  }
                                >
                                  Remove
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  disabled={run.isPending}
                                  onClick={() =>
                                    run.mutate(() =>
                                      supabase.from("subject_students").insert({ subject_id: s.id, student_id: p.id }),
                                    )
                                  }
                                >
                                  Add
                                </Button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}
