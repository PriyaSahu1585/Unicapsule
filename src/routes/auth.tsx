import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { GraduationCap, Lock, Mail, User, Building2, Phone, BookOpen, Hash, GraduationCap as YearIcon, Eye, EyeOff, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { authErrorMessage } from "@/lib/auth-errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { signupSchema, accountDestination } from "@/lib/signup";
import { PasswordInput } from "@/components/PasswordInput";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Sign in — UniCapsule" },
      { name: "description", content: "Sign in or create your UniCapsule account." },
      { property: "og:title", content: "Sign in — UniCapsule" },
      { property: "og:description", content: "Sign in or create your UniCapsule account." },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { user, role, loading, error: accountError, signOut, retry } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [requestedRole, setRequestedRole] = useState<"admin" | "teacher" | "student">("student");
  const [requestStatus, setRequestStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!user || role || loading) return;
    let active = true;
    supabase
      .from("access_requests")
      .select("status,requested_role")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (active)
          setRequestStatus(
            error
              ? "Your request could not be loaded. Try again."
              : data
                ? `Your ${data.requested_role} access request is ${data.status}.`
                : "Confirm your email to activate your account.",
          );
      });
    return () => { active = false; };
  }, [user, role, loading]);

  useEffect(() => {
    if (!loading && user && role) navigate({ to: accountDestination(role) });
  }, [user, role, loading, navigate]);

  const signIn = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setNotice(null);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: String(f.get("email")).trim(),
        password: String(f.get("password")),
      });
      if (error) throw error;
      toast.success("Welcome back! 🎉");
    } catch (error) {
      setNotice(authErrorMessage(error, "Could not sign in. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const signUp = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setNotice(null);
    try {
      const parsed = signupSchema.safeParse({ ...Object.fromEntries(f), requested_role: requestedRole });
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message || "Check your account details");
      if (parsed.data.requested_role === "admin") {
        const { data: taken, error: checkError } = await supabase.rpc("university_has_admin", {
          _name: parsed.data.college_name,
        });
        if (checkError) throw checkError;
        if (taken)
          throw new Error(
            "This university already has an administrator. Only one administrator is allowed per university.",
          );
      }
      const { email, password, ...details } = parsed.data;
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin + "/auth", data: details },
      });
      if (error) throw error;
      if (!data.session) setNotice("Check your email to confirm your account, then sign in.");
    } catch (error) {
      setNotice(authErrorMessage(error, "Could not create your account. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const forgot = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setNotice(null);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(String(f.get("email")).trim(), {
        redirectTo: window.location.origin + "/reset-password",
      });
      if (error) throw error;
      setNotice("If an account exists for this email, a password reset link will be sent.");
    } catch (error) {
      setNotice(authErrorMessage(error, "Could not send a reset link. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const roleConfig = {
    admin: { label: "Admin", emoji: "🏛️", desc: "University-wide settings" },
    teacher: { label: "Teacher", emoji: "📚", desc: "Manage subjects & sessions" },
    student: { label: "Student", emoji: "🎓", desc: "View your attendance" },
  } as const;

  return (
    <div className="relative min-h-screen overflow-hidden bg-hero">
      {/* Background decorations */}
      <div className="pointer-events-none absolute left-0 top-0 size-[600px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/8 blur-3xl" />
      <div className="pointer-events-none absolute bottom-0 right-0 size-[400px] translate-x-1/2 translate-y-1/2 rounded-full bg-violet-500/8 blur-3xl" />

      <div className="relative grid min-h-screen place-items-center px-4 py-10">
        <div className="w-full max-w-lg">
          {/* Logo card */}
          <div className="mb-6 flex flex-col items-center gap-3">
            <Link to="/" className="flex items-center gap-2.5">
              <span className="grid size-12 place-items-center rounded-2xl bg-gradient-primary text-primary-foreground shadow-glow">
                <GraduationCap className="size-6" />
              </span>
              <span className="font-display text-2xl font-bold">UniCapsule</span>
            </Link>
            <div className="flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs text-primary">
              <Sparkles className="size-3" />
              Smart attendance platform
            </div>
          </div>

          {/* Main card */}
          <div className="rounded-3xl border bg-card/95 p-6 shadow-glow backdrop-blur-sm sm:p-8">
            {(notice || accountError) && (
              <div className="mb-5 flex gap-3 rounded-xl border border-primary/20 bg-primary/10 p-3 text-sm text-foreground">
                <span className="mt-0.5 shrink-0 text-base">ℹ️</span>
                {notice || accountError}
              </div>
            )}

            {user && !role && !loading ? (
              <div className="space-y-4">
                <div className="flex size-14 items-center justify-center rounded-2xl bg-warning/15 text-2xl">⏳</div>
                <h1 className="text-xl font-semibold">Account approval</h1>
                <p className="text-muted-foreground">{requestStatus || "Checking your access request…"}</p>
                <div className="flex gap-2">
                  <Button onClick={() => void retry()}>Check approval</Button>
                  <Button variant="outline" onClick={() => void signOut()}>Sign out</Button>
                </div>
              </div>
            ) : (
              <>
                {mode === "forgot" ? (
                  <form onSubmit={forgot} className="space-y-5">
                    <div>
                      <h1 className="text-2xl font-semibold">Reset password</h1>
                      <p className="mt-1 text-sm text-muted-foreground">We'll send a reset link to your email.</p>
                    </div>
                    <Field name="email" label="Email address" type="email" icon={<Mail className="size-4" />} />
                    <Button variant="hero" className="h-11 w-full" disabled={busy}>
                      {busy ? "Sending…" : "Send reset link"}
                    </Button>
                    <Button type="button" variant="ghost" className="w-full" onClick={() => setMode("signin")}>
                      ← Back to sign in
                    </Button>
                  </form>
                ) : (
                  <Tabs
                    value={mode}
                    onValueChange={(v) => {
                      if (!busy && (v === "signin" || v === "signup")) {
                        setMode(v);
                        setNotice(null);
                      }
                    }}
                  >
                    <TabsList className="mb-6 grid h-11 w-full grid-cols-2 rounded-xl">
                      <TabsTrigger value="signin" disabled={busy} className="rounded-lg">Sign in</TabsTrigger>
                      <TabsTrigger value="signup" disabled={busy} className="rounded-lg">Create account</TabsTrigger>
                    </TabsList>

                    <TabsContent value="signin">
                      <form onSubmit={signIn} className="space-y-4">
                        <Field name="email" label="Email address" type="email" icon={<Mail className="size-4" />} />
                        <Field name="password" label="Password" type="password" icon={<Lock className="size-4" />} />
                        <Button variant="hero" className="h-11 w-full text-base" disabled={busy}>
                          {busy ? "Signing in…" : "Sign in →"}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          className="w-full text-muted-foreground"
                          onClick={() => setMode("forgot")}
                        >
                          Forgot password?
                        </Button>
                      </form>
                    </TabsContent>

                    <TabsContent value="signup">
                      <form onSubmit={signUp} className="space-y-5">
                        {/* Role selector */}
                        <div>
                          <p className="mb-2.5 text-sm font-medium">I am joining as</p>
                          <div className="grid grid-cols-3 gap-2">
                            {(["admin", "teacher", "student"] as const).map((r) => (
                              <button
                                key={r}
                                type="button"
                                onClick={() => !busy && setRequestedRole(r)}
                                className={`flex flex-col items-center gap-1.5 rounded-xl border p-3 text-center transition-all ${
                                  requestedRole === r
                                    ? "border-primary bg-primary/10 text-primary"
                                    : "border-border hover:border-primary/50 hover:bg-muted/50"
                                }`}
                              >
                                <span className="text-xl">{roleConfig[r].emoji}</span>
                                <span className="text-xs font-semibold">{roleConfig[r].label}</span>
                                <span className="text-[10px] text-muted-foreground leading-tight">{roleConfig[r].desc}</span>
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <Field name="full_name" label="Full name" icon={<User className="size-4" />} />
                          <Field name="college_name" label="College name" icon={<Building2 className="size-4" />} />
                          <Field name="department" label="Department" required={false} icon={<BookOpen className="size-4" />} />
                          <Field name="phone" label="Phone (optional)" type="tel" required={false} icon={<Phone className="size-4" />} />
                          <Field
                            name="teaching_subject"
                            label={requestedRole === "teacher" ? "Subject you teach" : "Subject (optional)"}
                            required={requestedRole === "teacher"}
                            icon={<BookOpen className="size-4" />}
                          />
                          <Field name="roll_no" label="Roll number" required={false} icon={<Hash className="size-4" />} />
                          <Field name="study_year" label="Year / semester" required={false} icon={<YearIcon className="size-4" />} />
                          <Field name="email" label="Email" type="email" icon={<Mail className="size-4" />} />
                        </div>
                        <Field name="password" label="Password (min 6 characters)" type="password" icon={<Lock className="size-4" />} />

                        <Button variant="hero" className="h-11 w-full text-base" disabled={busy}>
                          {busy ? "Creating…" : "Create account →"}
                        </Button>
                        <p className="text-center text-xs text-muted-foreground">
                          Each university has one admin. Teachers need admin approval. Students see subjects once enrolled by their teacher.
                        </p>
                      </form>
                    </TabsContent>
                  </Tabs>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({
  name,
  label,
  type = "text",
  required = true,
  icon,
}: {
  name: string;
  label: string;
  type?: string;
  required?: boolean;
  icon?: React.ReactNode;
}) {
  const Control = type === "password" ? PasswordInput : Input;
  const maxLen =
    name === "email" ? 255
    : name === "phone" ? 30
    : name === "roll_no" ? 50
    : name === "study_year" ? 30
    : name === "college_name" || name === "teaching_subject" ? 160
    : type === "password" ? 128
    : 100;

  return (
    <div className="space-y-1.5">
      <Label htmlFor={name} className="text-sm font-medium">{label}</Label>
      <div className="relative">
        {icon && (
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
            {icon}
          </span>
        )}
        <Control
          id={name}
          name={name}
          type={type}
          required={required}
          maxLength={maxLen}
          minLength={type === "password" ? 6 : undefined}
          className={icon ? "pl-9" : ""}
        />
      </div>
    </div>
  );
}
