import { Link, useRouterState } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import { GraduationCap, LogOut, Menu, X } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { MovableDock } from "@/components/MovableDock";
import { ThemeToggle } from "@/components/ThemeToggle";

export type NavItem = { to: string; label: string; icon: LucideIcon };

export function AppShell({ nav, title, children }: { nav: NavItem[]; title: string; children: ReactNode }) {
  const { profile, user, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const router = useRouterState();

  const initials = (profile?.full_name ?? user?.email ?? "?")
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-screen md:flex">
      {/* Mobile top bar */}
      <div className="flex items-center justify-between border-b bg-sidebar px-4 py-3 md:hidden print:hidden">
        <div className="flex items-center gap-2">
          <span className="grid size-8 place-items-center rounded-xl bg-gradient-primary text-primary-foreground shadow-glow">
            <GraduationCap className="size-4" />
          </span>
          <span className="font-display font-semibold text-sidebar-foreground">UniCapsule</span>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle compact />
          <button
            onClick={() => setMobileOpen((o) => !o)}
            className="grid size-9 place-items-center rounded-lg text-sidebar-foreground hover:bg-sidebar-accent"
            aria-label="Toggle menu"
          >
            {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>

      {/* Mobile drawer overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`
          fixed inset-y-0 left-0 z-50 flex w-72 flex-col bg-sidebar transition-transform duration-300 md:static md:w-64 md:translate-x-0 md:flex
          ${mobileOpen ? "translate-x-0" : "-translate-x-full"}
          print:hidden
        `}
      >
        {/* Logo */}
        <div className="flex items-center justify-between px-5 py-5">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-2xl bg-gradient-primary text-primary-foreground shadow-glow">
              <GraduationCap className="size-5" />
            </span>
            <div>
              <div className="font-display text-sm font-bold text-sidebar-foreground">UniCapsule</div>
              <div className="text-xs text-sidebar-foreground/50">{title}</div>
            </div>
          </div>
          <ThemeToggle compact />
        </div>

        {/* Divider */}
        <div className="mx-4 h-px bg-sidebar-border" />

        {/* Nav */}
        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 py-4">
          {nav.map((n) => {
            const isActive = router.location.pathname === n.to || (n.to !== "/admin" && router.location.pathname.startsWith(n.to));
            return (
              <Link
                key={n.to}
                to={n.to}
                onClick={() => setMobileOpen(false)}
                className={`
                  group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all duration-200
                  ${isActive
                    ? "bg-gradient-primary font-semibold text-primary-foreground shadow-glow"
                    : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                  }
                `}
              >
                {/* Active indicator */}
                {isActive && (
                  <span className="absolute right-3 size-1.5 rounded-full bg-primary-foreground/60" />
                )}
                <span className={`grid size-7 shrink-0 place-items-center rounded-lg transition-all ${isActive ? "bg-white/20" : "bg-sidebar-accent/50 group-hover:bg-sidebar-accent"}`}>
                  <n.icon className="size-4" />
                </span>
                {n.label}
              </Link>
            );
          })}
        </nav>

        {/* User profile footer */}
        <div className="mx-3 mb-4 rounded-2xl border border-sidebar-border bg-sidebar-accent/30 p-3">
          <div className="flex items-center gap-3">
            <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-primary text-xs font-bold text-primary-foreground shadow-glow">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-sidebar-foreground">{profile?.full_name || "User"}</div>
              <div className="truncate text-xs text-sidebar-foreground/50">{user?.email}</div>
            </div>
            <button
              onClick={async () => { await signOut(); }}
              className="grid size-8 shrink-0 place-items-center rounded-lg text-sidebar-foreground/50 transition-colors hover:bg-destructive/20 hover:text-destructive"
              title="Sign out"
            >
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <main className="min-w-0 flex-1 bg-background pb-20 md:pb-16">
        <div className="mx-auto max-w-6xl p-5 md:p-8">
          {children}
        </div>
      </main>

      <MovableDock items={nav} />
    </div>
  );
}

export function FullPageLoader() {
  return (
    <div className="grid min-h-screen place-items-center bg-background">
      <div className="flex flex-col items-center gap-4">
        <div className="grid size-14 place-items-center rounded-2xl bg-gradient-primary shadow-glow animate-pulse">
          <GraduationCap className="size-7 text-primary-foreground" />
        </div>
        <div className="flex gap-1.5">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="size-2 rounded-full bg-primary"
              style={{ animation: `pulse 1.2s ease-in-out ${i * 0.2}s infinite` }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
