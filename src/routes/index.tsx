import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  Flame,
  GraduationCap,
  QrCode,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useAuth } from "@/lib/auth-context";
import { accountDestination } from "@/lib/signup";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "UniCapsule — Smart Attendance & Engagement" },
      { name: "description", content: "Mark attendance, track engagement and let students check their own record." },
      { property: "og:title", content: "UniCapsule — Smart Attendance & Engagement" },
      { property: "og:description", content: "Mark attendance, track engagement and let students check their own record." },
    ],
  }),
  component: Index,
});

const features = [
  {
    icon: QrCode,
    title: "Rotating QR Check-in",
    text: "30-second rotating codes with geofencing stop proxy attendance cold.",
    color: "from-violet-500/15 to-purple-500/10",
    iconBg: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
  },
  {
    icon: BarChart3,
    title: "Live analytics",
    text: "Per-session attendance and engagement charts, updated in real time.",
    color: "from-blue-500/15 to-cyan-500/10",
    iconBg: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  },
  {
    icon: UserCheck,
    title: "Roll-number marking",
    text: "Paste a list of roll numbers to bulk-mark attendance in one shot.",
    color: "from-emerald-500/15 to-teal-500/10",
    iconBg: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  },
  {
    icon: BookOpen,
    title: "Subject-wise portal",
    text: "Students see consolidated attendance cards, grouped by subject and date.",
    color: "from-orange-500/15 to-amber-500/10",
    iconBg: "bg-orange-500/15 text-orange-600 dark:text-orange-400",
  },
  {
    icon: Users,
    title: "Year-of-study groups",
    text: "Enroll entire year cohorts at once and filter rosters by year.",
    color: "from-pink-500/15 to-rose-500/10",
    iconBg: "bg-pink-500/15 text-pink-600 dark:text-pink-400",
  },
  {
    icon: ShieldCheck,
    title: "Private by design",
    text: "Students only ever see their own records. University-isolated data.",
    color: "from-slate-500/15 to-gray-500/10",
    iconBg: "bg-slate-500/15 text-slate-600 dark:text-slate-400",
  },
];

const stats = [
  { value: "3", label: "Roles" },
  { value: "30s", label: "QR Rotation" },
  { value: "100%", label: "Private" },
];

function Index() {
  const { user, role } = useAuth();
  const dest = accountDestination(role);
  return (
    <div className="min-h-screen bg-hero">
      {/* Header */}
      <header className="sticky top-0 z-10 border-b border-border/50 bg-background/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-gradient-primary text-primary-foreground shadow-glow">
              <GraduationCap className="size-5" />
            </span>
            <span className="font-display text-lg font-bold">UniCapsule</span>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle compact />
            {user && role ? (
              <Button asChild size="sm" className="bg-gradient-primary text-primary-foreground shadow-glow hover:opacity-90">
                <Link to={dest}>Open dashboard</Link>
              </Button>
            ) : (
              <Button asChild variant="outline" size="sm">
                <Link to="/auth">Sign in</Link>
              </Button>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden px-5 py-20 md:py-28">
        {/* Decorative blobs */}
        <div className="pointer-events-none absolute left-1/4 top-10 size-96 -translate-x-1/2 rounded-full bg-primary/10 blur-3xl" />
        <div className="pointer-events-none absolute right-1/4 top-32 size-72 translate-x-1/2 rounded-full bg-violet-500/10 blur-3xl" />

        {/* Movable floating interactive badges on desktop */}
        <MovableHeroBadge icon={QrCode} label="30s QR Active" className="left-[7%] top-16 hidden lg:flex" delay="0s" />
        <MovableHeroBadge icon={CheckCircle2} label="92% Turnout" className="right-[8%] top-20 hidden lg:flex" delay="1.2s" />
        <MovableHeroBadge icon={Flame} label="14-day Streak" className="left-[10%] bottom-16 hidden lg:flex" delay="0.6s" />
        <MovableHeroBadge icon={UserCheck} label="Roll-No Batch" className="right-[10%] bottom-20 hidden lg:flex" delay="1.8s" />

        <div className="relative mx-auto max-w-4xl text-center">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-4 py-1.5 text-sm font-medium text-primary">
            <Sparkles className="size-3.5" />
            Your classroom, connected
          </div>

          <h1 className="mb-6 font-display text-5xl font-bold leading-tight tracking-tight text-foreground md:text-7xl">
            Attendance that{" "}
            <span className="text-gradient">actually works</span>
          </h1>

          <p className="mx-auto mb-10 max-w-xl text-lg font-medium text-foreground/80 md:text-xl">
            One platform for admins, teachers and students — with rotating QR codes,
            roll-number marking, and real-time dashboards.
          </p>

          <div className="flex flex-wrap justify-center gap-3">
            <Button
              asChild
              size="lg"
              className="h-12 bg-gradient-primary px-8 text-primary-foreground shadow-glow hover:opacity-90"
            >
              <Link to={user && role ? dest : "/auth"}>
                Get started — it's free
              </Link>
            </Button>
          </div>

          {/* Mini stats strip */}
          <div className="mt-14 flex flex-wrap justify-center gap-10">
            {stats.map((s) => (
              <div key={s.label} className="text-center">
                <div className="font-display text-3xl font-bold text-primary">{s.value}</div>
                <div className="mt-0.5 text-sm font-medium text-foreground/75">{s.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features grid */}
      <section className="mx-auto max-w-6xl px-5 pb-20">
        <div className="mb-10 text-center">
          <h2 className="font-display text-3xl font-bold text-foreground">Everything in one place</h2>
          <p className="mt-2 text-base text-foreground/75">Built for the full university workflow, not just tick boxes.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div
              key={f.title}
              className={`group rounded-2xl bg-card/85 bg-gradient-to-br ${f.color} border border-border p-6 shadow-card backdrop-blur-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-glow`}
            >
              <span className={`mb-4 grid size-11 place-items-center rounded-2xl ${f.iconBg}`}>
                <f.icon className="size-5" />
              </span>
              <div className="font-display text-base font-semibold text-foreground">{f.title}</div>
              <div className="mt-1.5 text-sm leading-relaxed text-foreground/80">{f.text}</div>
            </div>
          ))}
        </div>
      </section>

      {/* CTA footer */}
      <section className="border-t bg-muted/40 px-5 py-16 text-center">
        <CalendarCheck className="mx-auto mb-4 size-10 text-primary" />
        <h2 className="font-display text-2xl font-bold text-foreground">Ready to simplify attendance?</h2>
        <p className="mt-2 text-foreground/75">Create your account and have your first session running in minutes.</p>
        <Button
          asChild
          size="lg"
          className="mt-6 h-12 bg-gradient-primary px-8 text-primary-foreground shadow-glow hover:opacity-90"
        >
          <Link to={user && role ? dest : "/auth"}>Start for free</Link>
        </Button>
      </section>
    </div>
  );
}

function MovableHeroBadge({
  icon: Icon,
  label,
  className,
  delay,
}: {
  icon: LucideIcon;
  label: string;
  className: string;
  delay: string;
}) {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const drag = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);

  return (
    <div
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { sx: e.clientX, sy: e.clientY, ox: offset.x, oy: offset.y };
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        setOffset({
          x: drag.current.ox + (e.clientX - drag.current.sx),
          y: drag.current.oy + (e.clientY - drag.current.sy),
        });
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      style={{
        transform: `translate(${offset.x}px, ${offset.y}px)`,
        animationDelay: delay,
      }}
      title="Drag me!"
      className={`animate-float absolute z-10 cursor-grab select-none items-center gap-2 rounded-2xl border border-border/80 bg-card/90 px-3.5 py-2 text-xs font-semibold shadow-card backdrop-blur-md transition-shadow hover:shadow-glow active:cursor-grabbing ${className}`}
    >
      <span className="grid size-6 place-items-center rounded-lg bg-primary/15 text-primary">
        <Icon className="size-3.5" />
      </span>
      {label}
    </div>
  );
}
