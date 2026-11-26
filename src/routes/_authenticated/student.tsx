import { checked } from "@/lib/query-result";
import { QueryError } from "@/components/QueryError";
import { AccountUnavailable } from "@/components/AccountUnavailable";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Activity,
  BookOpen,
  CalendarCheck,
  ChevronDown,
  ChevronRight,
  Download,
  Flame,
  GripVertical,
  LayoutDashboard,
  MapPin,
  Percent,
  Printer,
  QrCode,
  Target,
  UserRound,
  XCircle,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { AppShell, FullPageLoader } from "@/components/AppShell";
import { StatCard, StatusBadge } from "@/components/StatCard";
import { AttendanceHeatmap } from "@/components/AttendanceHeatmap";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  attendanceBand,
  attendancePercent,
  attendancePlanner,
  bandClass,
  classesStillNeeded,
  currentStreak,
  downloadCsv,
  type AttendanceStatus,
} from "@/lib/insights";
import { parseSessionMeta } from "@/lib/checkin";
import { submitStudentCheckIn } from "@/lib/classroom.functions";
import { useMinAttendance } from "@/lib/threshold";
import { useReorderableIds } from "@/lib/use-reorder";

export const Route = createFileRoute("/_authenticated/student")({
  validateSearch: (search: Record<string, unknown>): { checkin?: string; code?: string } => {
    const res: { checkin?: string; code?: string } = {};
    if (typeof search["checkin"] === "string") res.checkin = search["checkin"];
    if (typeof search["code"] === "string") res.code = search["code"];
    return res;
  },
  beforeLoad: async ({ context }) => {
    const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", context.user.id);
    if (error) throw error;
    if (data?.some((r) => r.role === "admin" || r.role === "teacher")) throw redirect({ to: "/admin" });
    if (!data?.some((r) => r.role === "student")) throw redirect({ to: "/auth" });
  },
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "My attendance — UniCapsule" },
      { name: "description", content: "Check your consolidated subject-wise attendance and visual calendar." },
      { property: "og:title", content: "My attendance — UniCapsule" },
      { property: "og:description", content: "Check your consolidated subject-wise attendance and visual calendar." },
    ],
  }),
  component: StudentPage,
});

function StudentPage() {
  const search = Route.useSearch();
  const qc = useQueryClient();
  const { user, role, loading, profile, error: accountError } = useAuth();
  const { threshold } = useMinAttendance();

  const [sessionIdInput, setSessionIdInput] = useState(search.checkin ?? "");
  const [codeInput, setCodeInput] = useState(search.code ?? "");
  const [includeLocation, setIncludeLocation] = useState(false);
  const [subjectFilter, setSubjectFilter] = useState<string>("all");
  const [expandedSubjects, setExpandedSubjects] = useState<Record<string, boolean>>({});

  const { data: records = [], isLoading, error, refetch } = useQuery({
    queryKey: ["my-attendance", user?.id],
    enabled: !!user && role === "student",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("attendance")
        .select("session_id,status,engagement,class_sessions(title,subject,subject_id,session_date,notes)")
        .eq("student_id", user?.id ?? "");
      if (error) throw error;
      return (data ?? []).sort((a, b) =>
        (b.class_sessions?.session_date ?? "").localeCompare(a.class_sessions?.session_date ?? ""),
      );
    },
  });

  const { data: subjects = [] } = useQuery({
    queryKey: ["my-subjects", user?.id],
    enabled: !!user && role === "student",
    queryFn: async () =>
      (
        (
          await checked(
            supabase.from("subject_students").select("subjects(id,name,total_sessions)").eq("student_id", user?.id ?? ""),
          )
        ).data ?? []
      ).flatMap((r) => (r.subjects ? [r.subjects] : [])),
  });

  const checkInMutation = useMutation({
    mutationFn: async () => {
      let coords: { lat?: number; lng?: number } = {};
      if (includeLocation && typeof navigator !== "undefined" && navigator.geolocation) {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 7000 }),
        );
        coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      }
      return await submitStudentCheckIn({
        data: { sessionId: sessionIdInput.trim(), code: codeInput.trim(), ...coords },
      });
    },
    onSuccess: (res) => {
      if (res.ok) {
        toast.success(res.message);
        setCodeInput("");
        void qc.invalidateQueries({ queryKey: ["my-attendance", user?.id] });
      } else {
        toast.info(res.message);
      }
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const grouped = useMemo(() => {
    const subjectGroups = subjects
      .map((subj) => {
        const subRecs = records.filter((r) => r.class_sessions?.subject_id === subj.id);
        const subAttended = subRecs.filter((r) => r.status !== "absent").length;
        const percent = attendancePercent(subRecs.map((r) => r.status as AttendanceStatus));
        const engVals = subRecs.map((r) => r.engagement).filter((e): e is number => e !== null);
        const avgEngagement = engVals.length
          ? Math.round(engVals.reduce((a, b) => a + b, 0) / engVals.length)
          : null;
        const plan = classesStillNeeded(subAttended, subRecs.length, subj.total_sessions, threshold);
        return {
          id: subj.id,
          name: subj.name,
          totalSessions: subj.total_sessions,
          records: subRecs,
          attended: subAttended,
          held: subRecs.length,
          percent,
          avgEngagement,
          plan,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    const enrolledIds = new Set(subjects.map((s) => s.id));
    const orphanRecords = records.filter(
      (r) => !r.class_sessions?.subject_id || !enrolledIds.has(r.class_sessions.subject_id),
    );
    if (orphanRecords.length > 0) {
      const subAttended = orphanRecords.filter((r) => r.status !== "absent").length;
      const percent = attendancePercent(orphanRecords.map((r) => r.status as AttendanceStatus));
      const engVals = orphanRecords.map((r) => r.engagement).filter((e): e is number => e !== null);
      const avgEngagement = engVals.length
        ? Math.round(engVals.reduce((a, b) => a + b, 0) / engVals.length)
        : null;
      subjectGroups.push({
        id: "__other__",
        name: "General / Other Sessions",
        totalSessions: orphanRecords.length,
        records: orphanRecords,
        attended: subAttended,
        held: orphanRecords.length,
        percent,
        avgEngagement,
        plan: classesStillNeeded(subAttended, orphanRecords.length, orphanRecords.length, threshold),
      });
    }

    const heatmapEntries = records.map((r) => ({
      date: r.class_sessions?.session_date ?? "",
      status: r.status as AttendanceStatus,
      title: r.class_sessions?.title ?? "Session",
      subject: r.class_sessions?.subject || "General",
    }));

    return { subjectGroups, heatmapEntries };
  }, [records, subjects, threshold]);

  const subjectIds = useMemo(() => grouped.subjectGroups.map((g) => g.id), [grouped.subjectGroups]);
  const { orderedIds: subjectOrder, draggedId, overId, getDragProps } = useReorderableIds(
    "unicapsule-student-subjects",
    subjectIds,
  );

  if (loading) return <FullPageLoader />;
  if (accountError || role !== "student") return <AccountUnavailable />;
  if (error) return <QueryError error={error} retry={refetch} />;

  const pct = attendancePercent(records.map((r) => r.status as AttendanceStatus));
  const absent = records.filter((r) => r.status === "absent").length;
  const attended = records.length - absent;
  const eng = records.filter((r) => r.engagement !== null);
  const avgEng = eng.length ? Math.round(eng.reduce((a, r) => a + (r.engagement ?? 0), 0) / eng.length) : null;

  const statuses = records.map((r) => r.status as AttendanceStatus);
  const streak = currentStreak(statuses);
  const plan = attendancePlanner(attended, records.length, threshold);

  const visibleGroups = subjectOrder
    .map((id) => grouped.subjectGroups.find((g) => g.id === id))
    .filter((g): g is NonNullable<typeof g> => g !== undefined && (subjectFilter === "all" || g.id === subjectFilter));
  const isExpanded = (id: string) => (id in expandedSubjects ? Boolean(expandedSubjects[id]) : subjectFilter === id);
  const toggleExpanded = (id: string, current: boolean) =>
    setExpandedSubjects((prev) => ({ ...prev, [id]: !current }));

  const defaultTab = search.checkin || search.code ? "checkin" : "subjects";

  return (
    <AppShell
      nav={[
        { to: "/student", label: "My attendance", icon: LayoutDashboard },
        { to: "/profile", label: "My profile", icon: UserRound },
      ]}
      title="Student portal"
    >
      <div className="animate-slide-up space-y-6">
        <div className="hidden border-b pb-6 print:block">
          <h1 className="text-2xl font-bold">UniCapsule — Attendance Transcript</h1>
          <p className="text-sm text-muted-foreground">
            {profile?.full_name} {profile?.roll_no ? `· Roll ${profile.roll_no}` : ""} · {profile?.college_name} ·
            Minimum Requirement: {threshold}%
          </p>
        </div>

        {/* Hero greeting banner */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary/15 via-primary/8 to-violet-500/10 border p-6 print:hidden">
          <div className="pointer-events-none absolute -right-8 -top-8 size-40 rounded-full bg-primary/10 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-6 right-20 size-28 rounded-full bg-violet-500/15 blur-2xl" />
          <div className="relative flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-primary">
                <UserRound className="size-3.5" />
                Student portal
              </div>
              <h1 className="text-3xl font-bold">
                Hi {profile?.full_name?.split(" ")[0] || "there"} 👋
              </h1>
              <p className="mt-1 text-muted-foreground">
                Consolidated attendance by subject{profile?.roll_no ? ` · Roll ${profile.roll_no}` : ""}
                {profile?.study_year ? ` · ${profile.study_year}` : ""}.
              </p>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={!records.length}
                className="bg-background/80 backdrop-blur-sm"
                onClick={() =>
                  downloadCsv(
                    "my-attendance.csv",
                    records.map((r) => ({
                      subject: r.class_sessions?.subject ?? "",
                      date: r.class_sessions?.session_date ?? "",
                      session: r.class_sessions?.title ?? "",
                      status: r.status,
                      engagement: r.engagement,
                    })),
                  )
                }
              >
                <Download className="size-4" /> Export CSV
              </Button>
              <Button variant="outline" size="sm" className="bg-background/80 backdrop-blur-sm" onClick={() => window.print()}>
                <Printer className="size-4" /> Print
              </Button>
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Attendance"
            value={records.length ? `${pct}%` : "—"}
            icon={Percent}
            hint={`Target ${threshold}%`}
            color={!records.length ? "primary" : pct >= threshold ? "success" : pct >= threshold - 10 ? "warning" : "destructive"}
          />
          <StatCard label="Classes recorded" value={records.length} icon={CalendarCheck} />
          <StatCard label="Absences" value={absent} icon={XCircle} color={absent > 5 ? "warning" : "primary"} />
          <StatCard label="Avg engagement" value={avgEng === null ? "—" : `${avgEng}%`} icon={Activity} />
        </div>

        {records.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="group flex items-start gap-4 rounded-2xl border bg-card p-5 shadow-card transition-all duration-300 hover:-translate-y-0.5 hover:shadow-glow">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-orange-500/15 text-orange-500">
                <Flame className="size-5" />
              </span>
              <div>
                <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Attendance streak</div>
                <div className="mt-1 font-display text-2xl font-bold">
                  {streak} {streak === 1 ? "class" : "classes"}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {streak === 0
                    ? "Attend your next class to start a new streak."
                    : streak >= 5
                      ? "🔥 On fire! Keep the streak going."
                      : "Nice — keep showing up to grow it."}
                </p>
              </div>
            </div>
            <div className="group flex items-start gap-4 rounded-2xl border bg-card p-5 shadow-card transition-all duration-300 hover:-translate-y-0.5 hover:shadow-glow">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/15 text-primary">
                <Target className="size-5" />
              </span>
              <div>
                <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Attendance planner</div>
                {plan.mustAttend > 0 ? (
                  <>
                    <div className="mt-1 font-display text-2xl font-bold">Attend next {plan.mustAttend}</div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Attend {plan.mustAttend} classes in a row to reach {threshold}%.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="mt-1 font-display text-2xl font-bold">
                      {plan.canMiss} spare {plan.canMiss === 1 ? "class" : "classes"}
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {plan.canMiss === 0
                        ? `You're right at ${threshold}% — don't miss the next class.`
                        : `You could miss ${plan.canMiss} and still stay at ${threshold}% or above.`}
                    </p>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        <Tabs defaultValue={defaultTab} className="space-y-5">
          <TabsList className="h-11 gap-1 p-1 print:hidden">
            <TabsTrigger value="subjects" className="gap-2 rounded-lg px-5">
              <BookOpen className="mr-1.5 size-4" /> Subjects & Dates
            </TabsTrigger>
            <TabsTrigger value="checkin" className="gap-2 rounded-lg px-5">
              <QrCode className="mr-1.5 size-4" /> Live QR Check-In
            </TabsTrigger>
          </TabsList>

          <TabsContent value="subjects" className="space-y-4">
            {records.length > 0 && <AttendanceHeatmap entries={grouped.heatmapEntries} />}

            {grouped.subjectGroups.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 print:hidden" role="tablist" aria-label="Filter by subject">
                <Button
                  size="sm"
                  variant={subjectFilter === "all" ? "default" : "outline"}
                  onClick={() => setSubjectFilter("all")}
                >
                  All subjects ({grouped.subjectGroups.length})
                </Button>
                {grouped.subjectGroups.map((g) => (
                  <Button
                    key={g.id}
                    size="sm"
                    variant={subjectFilter === g.id ? "default" : "outline"}
                    onClick={() => setSubjectFilter(g.id)}
                  >
                    {g.name}
                  </Button>
                ))}
              </div>
            )}

            {isLoading ? (
              <div className="p-6 text-muted-foreground">Loading…</div>
            ) : grouped.subjectGroups.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-muted-foreground/25 bg-muted/20 p-14 text-center">
                Your subject teachers have not enrolled you in a subject yet. Once added, each subject and all of its session dates will appear consolidated here.
              </div>
            ) : (
              <div className="space-y-4">
                {visibleGroups.map((group) => {
                  const open = isExpanded(group.id);
                  const tone = bandClass[group.held ? attendanceBand(group.percent, threshold) : "green"];
                  const stripOldest = [...group.records].reverse();
                  const drag = getDragProps(group.id);
                  const isDragging = draggedId === group.id;
                  const isOver = overId === group.id && draggedId !== group.id;
                  return (
                    <section
                      key={group.id}
                      {...drag}
                      className={`rounded-2xl border bg-card shadow-card transition-all duration-300 hover:shadow-glow ${
                        isDragging ? "scale-[0.98] opacity-50" : ""
                      } ${isOver ? "ring-2 ring-primary ring-offset-2" : ""}`}
                    >
                      <div className="space-y-3 p-5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <span
                              className="cursor-grab rounded-md p-1 text-muted-foreground/60 hover:bg-muted hover:text-foreground active:cursor-grabbing print:hidden"
                              title="Drag to reorder subject"
                            >
                              <GripVertical className="size-4" />
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleExpanded(group.id, open)}
                              className="flex items-center gap-2 text-left transition-opacity hover:opacity-80"
                            >
                              {open ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}
                              <div>
                                <h2 className="text-lg font-semibold">{group.name}</h2>
                                <p className="text-xs text-muted-foreground">
                                  {group.attended} attended of {group.held} held · {group.totalSessions} total sessions
                                  {group.avgEngagement !== null ? ` · ${group.avgEngagement}% avg engagement` : ""}
                                </p>
                              </div>
                            </button>
                          </div>

                          <span className={`text-xl font-bold ${tone}`}>
                            {group.held ? `${group.percent}%` : "—"}
                          </span>
                        </div>

                        <Progress value={group.percent} />

                        {stripOldest.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1 pt-0.5" aria-label={`${group.name} session timeline`}>
                            {stripOldest.map((r, i) => (
                              <span
                                key={`${r.session_id}-${i}`}
                                title={`${r.class_sessions?.session_date ?? ""} · ${r.class_sessions?.title ?? ""} (${r.status})`}
                                className={`size-3 rounded-sm ${
                                  r.status === "present"
                                    ? "bg-success"
                                    : r.status === "late"
                                      ? "bg-warning"
                                      : "bg-destructive"
                                }`}
                              />
                            ))}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <p className={tone}>
                            {group.plan.need === 0
                              ? `You have met the ${threshold}% minimum.`
                              : group.plan.reachable
                                ? `Attend ${group.plan.need} more of the remaining ${group.plan.remaining} classes to reach ${threshold}%.`
                                : `${group.plan.need} more classes are needed but only ${group.plan.remaining} remain — speak to your teacher.`}
                          </p>
                          <div className="flex items-center gap-2 print:hidden">
                            {group.records.length > 0 && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  downloadCsv(
                                    `${group.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-attendance.csv`,
                                    group.records.map((r) => ({
                                      date: r.class_sessions?.session_date ?? "",
                                      session: r.class_sessions?.title ?? "",
                                      status: r.status,
                                      engagement: r.engagement,
                                    })),
                                  )
                                }
                              >
                                <Download className="size-3.5" /> CSV
                              </Button>
                            )}
                            <Button size="sm" variant="outline" onClick={() => toggleExpanded(group.id, open)}>
                              {open
                                ? "Hide dates"
                                : `View ${group.records.length} ${group.records.length === 1 ? "date" : "dates"}`}
                            </Button>
                          </div>
                        </div>
                      </div>

                      {open && (
                        <div className="border-t">
                          {group.records.length === 0 ? (
                            <p className="p-4 text-sm text-muted-foreground">No attendance marked for {group.name} yet.</p>
                          ) : (
                            <div className="divide-y">
                              {group.records.map((r, idx) => {
                                const note = parseSessionMeta(r.class_sessions?.notes).teacherNote;
                                return (
                                  <div
                                    key={`${r.session_id}-${idx}`}
                                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-muted/30"
                                  >
                                    <div>
                                      <div className="font-medium">
                                        {r.class_sessions?.session_date} · {r.class_sessions?.title}
                                      </div>
                                      {note && <div className="text-xs text-muted-foreground">{note}</div>}
                                    </div>
                                    <div className="flex items-center gap-3">
                                      {r.engagement !== null && (
                                        <span className="text-xs text-muted-foreground">Engagement {r.engagement}%</span>
                                      )}
                                      <StatusBadge status={r.status} />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </TabsContent>

          <TabsContent value="checkin">
            <form className="rounded-2xl border bg-gradient-to-br from-primary/5 to-violet-500/5 p-6 shadow-card space-y-5"
              onSubmit={(e) => {
                e.preventDefault();
                checkInMutation.mutate();
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-lg font-bold"><QrCode className="size-5 text-primary" /> Live Class Check-In
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Scan the classroom QR or enter the rotating 6-digit code shown by your subject teacher.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={includeLocation ? "default" : "outline"}
                  onClick={() => setIncludeLocation((v) => !v)}
                >
                  <MapPin className="size-3.5" /> {includeLocation ? "GPS Attached" : "Attach GPS (if required)"}
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-[1fr_180px_auto]">
                <div className="space-y-1">
                  <Label htmlFor="ci-session">Session ID</Label>
                  <Input
                    id="ci-session"
                    required
                    placeholder="Paste or scan Session UUID"
                    value={sessionIdInput}
                    onChange={(e) => setSessionIdInput(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ci-code">6-Digit Code</Label>
                  <Input
                    id="ci-code"
                    required
                    maxLength={6}
                    placeholder="482910"
                    className="font-mono tracking-widest"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, ""))}
                  />
                </div>
                <div className="flex items-end">
                  <Button className="w-full bg-gradient-primary text-primary-foreground shadow-glow hover:opacity-90" disabled={checkInMutation.isPending}>
                    {checkInMutation.isPending ? "Verifying…" : "Check in"}
                  </Button>
                </div>
              </div>
            </form>
          </TabsContent>
        </Tabs>
      </div>
    </AppShell>
  );
}



