import { createContext, useContext, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, BarChart3, BookOpen, BriefcaseBusiness,
  Check, CheckCircle2, ChevronDown, CircleHelp, ClipboardCheck, FileText, GraduationCap,
  LayoutDashboard, Lightbulb, LoaderCircle, LockKeyhole, LogOut, Menu, MessageSquareText,
  Mic2, Plus, Settings2, ShieldCheck, Sparkles, Target, Upload, UserRound,
  X, Zap,
  type LucideIcon,
} from "lucide-react";
import {
  Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import {
  Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate,
} from "react-router-dom";
import { ApiError, api, downloadReport, getToken, setToken } from "./api";
import type {
  DashboardData, Interview, JobMatch, Profile, ResumeAnalysis, Roadmap,
  RoadmapTask, SkillGapResult,
} from "./types";

type AuthContextValue = { token: string | null; signIn: (value: string) => void; signOut: () => void };
const AuthContext = createContext<AuthContextValue | null>(null);

function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside the application.");
  return context;
}

const navigation: { to: string; label: string; icon: LucideIcon }[] = [
  { to: "/app/dashboard", label: "Overview", icon: LayoutDashboard },
  { to: "/app/resume", label: "Resume analyzer", icon: FileText },
  { to: "/app/jobs", label: "Job matching", icon: BriefcaseBusiness },
  { to: "/app/skills", label: "Skill gaps", icon: Target },
  { to: "/app/roadmap", label: "Learning roadmap", icon: BookOpen },
  { to: "/app/interview", label: "Mock interview", icon: Mic2 },
  { to: "/app/profile", label: "Profile & settings", icon: Settings2 },
];

const buttonPrimary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-4 focus:ring-indigo-100 disabled:cursor-not-allowed disabled:opacity-55";
const buttonSecondary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-indigo-200 hover:bg-indigo-50/60 focus:outline-none focus:ring-4 focus:ring-indigo-100 disabled:cursor-not-allowed disabled:opacity-55";
const inputClass = "mt-2 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50";

function PageTitle({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="mb-2 text-xs font-bold uppercase tracking-[.16em] text-indigo-600">{eyebrow}</p>}
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">{description}</p>}
      </div>
      {action}
    </div>
  );
}

function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_30px_rgba(27,36,73,.035)] sm:p-6 ${className}`}>{children}</section>;
}

function Notice({ tone = "info", children }: { tone?: "info" | "error" | "success"; children: ReactNode }) {
  const styles = {
    info: "border-indigo-100 bg-indigo-50/75 text-indigo-900",
    error: "border-rose-100 bg-rose-50 text-rose-800",
    success: "border-emerald-100 bg-emerald-50 text-emerald-800",
  };
  return <div role={tone === "error" ? "alert" : "status"} className={`rounded-xl border px-4 py-3 text-sm leading-6 ${styles[tone]}`}>{children}</div>;
}

function Loading({ label = "Loading your data..." }: { label?: string }) {
  return <div className="flex min-h-48 items-center justify-center gap-2 text-sm text-slate-500"><LoaderCircle className="animate-spin text-indigo-600" size={18} />{label}</div>;
}

function MethodNote({ children }: { children: ReactNode }) {
  return <div className="mt-5 flex gap-2 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-500"><CircleHelp size={15} className="mt-0.5 shrink-0 text-slate-400" />{children}</div>;
}

function Tag({ children, tone = "indigo" }: { children: ReactNode; tone?: "indigo" | "green" | "amber" | "rose" | "slate" }) {
  const tones = {
    indigo: "bg-indigo-50 text-indigo-700 ring-indigo-100",
    green: "bg-emerald-50 text-emerald-700 ring-emerald-100",
    amber: "bg-amber-50 text-amber-700 ring-amber-100",
    rose: "bg-rose-50 text-rose-700 ring-rose-100",
    slate: "bg-slate-100 text-slate-600 ring-slate-200",
  };
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${tones[tone]}`}>{children}</span>;
}

function EmptyState({ icon: Icon, title, detail, action }: { icon: LucideIcon; title: string; detail: string; action?: ReactNode }) {
  return <div className="flex min-h-56 flex-col items-center justify-center px-5 py-10 text-center">
    <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-indigo-50 text-indigo-600"><Icon size={22} /></div>
    <h3 className="font-semibold text-slate-900">{title}</h3>
    <p className="mt-1 max-w-md text-sm leading-6 text-slate-500">{detail}</p>
    {action && <div className="mt-5">{action}</div>}
  </div>;
}

function App() {
  const [token, setTokenState] = useState<string | null>(() => getToken());
  const navigate = useNavigate();
  const auth = useMemo<AuthContextValue>(() => ({
    token,
    signIn(value) {
      setToken(value);
      setTokenState(value);
      navigate("/app/dashboard");
    },
    signOut() {
      setToken(null);
      setTokenState(null);
      navigate("/");
    },
  }), [token, navigate]);

  return <AuthContext.Provider value={auth}>
    <Routes>
      <Route path="/" element={token ? <Navigate to="/app/dashboard" replace /> : <LandingPage />} />
      <Route path="/login" element={token ? <Navigate to="/app/dashboard" replace /> : <AuthPage mode="login" />} />
      <Route path="/signup" element={token ? <Navigate to="/app/dashboard" replace /> : <AuthPage mode="signup" />} />
      <Route path="/app" element={token ? <AppShell /> : <Navigate to="/login" replace />}>
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="resume" element={<ResumePage />} />
        <Route path="jobs" element={<JobsPage />} />
        <Route path="skills" element={<SkillsPage />} />
        <Route path="roadmap" element={<RoadmapPage />} />
        <Route path="interview" element={<InterviewPage />} />
        <Route path="profile" element={<ProfilePage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </AuthContext.Provider>;
}

function LandingPage() {
  const features = [
    { icon: FileText, title: "Resume clarity", copy: "Find missing sections and role-relevant skill keywords in your own resume." },
    { icon: BriefcaseBusiness, title: "Job fit, explained", copy: "Compare against a real job description with transparent text-similarity signals." },
    { icon: BookOpen, title: "A plan you can follow", copy: "Turn role skill gaps into a day-by-day learning plan you can track." },
    { icon: MessageSquareText, title: "Practice with purpose", copy: "Answer role-aware interview prompts and get an explainable feedback rubric." },
  ];
  return <div className="min-h-screen bg-[#f7f8fc] text-slate-800">
    <header className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
      <Link to="/" className="flex items-center gap-2.5 font-bold tracking-tight text-slate-900"><BrandMark /><span>Career<span className="text-indigo-600">AI</span></span></Link>
      <nav className="flex items-center gap-2"><Link className="hidden rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-white sm:inline-flex" to="/login">Log in</Link><Link className={buttonPrimary} to="/signup">Get started <ArrowRight size={16} /></Link></nav>
    </header>
    <main>
      <section className="soft-grid relative isolate overflow-hidden border-y border-indigo-100/70">
        <div className="pointer-events-none absolute -right-32 -top-32 -z-10 h-96 w-96 rounded-full bg-indigo-200/40 blur-3xl" />
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-[1.05fr_.95fr] lg:py-28">
          <div className="page-enter">
            <Tag><Sparkles size={13} className="mr-1.5" /> Placement preparation, made personal</Tag>
            <h1 className="mt-6 max-w-2xl text-4xl font-bold leading-[1.12] tracking-tight text-slate-950 sm:text-5xl lg:text-[3.7rem]">Your next opportunity starts with <span className="text-indigo-600">a clearer plan.</span></h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-slate-600">Analyze your resume, compare it with real roles, and turn skill gaps into a practical learning plan. No mystery scores—every signal comes with its method.</p>
            <div className="mt-8 flex flex-wrap gap-3"><Link to="/signup" className={buttonPrimary}>Build my plan <ArrowRight size={16} /></Link><Link to="/login" className={buttonSecondary}>I already have an account</Link></div>
            <div className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-xs font-medium text-slate-500"><span className="inline-flex items-center gap-1.5"><ShieldCheck size={15} className="text-emerald-600" /> Private by account</span><span className="inline-flex items-center gap-1.5"><Zap size={15} className="text-amber-500" /> Transparent scoring</span><span className="inline-flex items-center gap-1.5"><GraduationCap size={15} className="text-indigo-500" /> Student-first</span></div>
          </div>
          <div className="relative mx-auto w-full max-w-lg page-enter">
            <div className="absolute -left-7 top-10 h-32 w-32 rounded-full bg-purple-200/60 blur-2xl" />
            <div className="relative rounded-[26px] border border-white bg-white/90 p-3 shadow-[0_28px_90px_rgba(63,55,142,.15)] backdrop-blur">
              <div className="rounded-[20px] bg-slate-50 p-5 sm:p-6">
                <div className="flex items-center justify-between"><div className="flex items-center gap-2"><BrandMark /><div><p className="text-xs font-bold text-slate-800">Readiness workspace</p><p className="text-[10px] text-slate-400">A live view of your preparation</p></div></div><span className="h-2 w-2 rounded-full bg-emerald-400 ring-4 ring-emerald-50" /></div>
                <div className="mt-5 grid grid-cols-2 gap-3">
                  {[["Resume structure", "Based on your sections", "bg-violet-500"], ["Job match", "Compare a real role", "bg-blue-500"], ["Skill coverage", "Role checklist", "bg-emerald-500"], ["Practice plan", "Track your own tasks", "bg-amber-500"]].map(([label, sub, color]) => <div key={label} className="rounded-2xl border border-slate-100 bg-white p-4"><div className={`mb-4 h-2 w-7 rounded-full ${color}`} /><p className="text-xs font-bold text-slate-800">{label}</p><p className="mt-1 text-[10px] leading-4 text-slate-400">{sub}</p></div>)}
                </div>
                <div className="mt-3 rounded-2xl border border-indigo-100 bg-white p-4"><div className="flex items-center gap-2 text-xs font-bold text-indigo-900"><Lightbulb size={14} className="text-amber-500" /> Recommendations follow your data</div><p className="mt-2 text-[10px] leading-4 text-slate-400">Your dashboard starts empty. Scores appear only after you add your own preparation data.</p></div>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-2xl text-center"><p className="text-xs font-bold uppercase tracking-[.16em] text-indigo-600">One focused workspace</p><h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-950">Make every preparation step count.</h2><p className="mt-3 text-sm leading-6 text-slate-500">Move from “what should I work on?” to a plan grounded in the resume and roles you actually provide.</p></div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{features.map(({ icon: Icon, title, copy }, index) => <div key={title} className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-md"><div className={`mb-5 grid h-11 w-11 place-items-center rounded-xl ${["bg-violet-50 text-violet-600", "bg-blue-50 text-blue-600", "bg-emerald-50 text-emerald-600", "bg-amber-50 text-amber-600"][index]}`}><Icon size={20} /></div><h3 className="font-bold text-slate-900">{title}</h3><p className="mt-2 text-sm leading-6 text-slate-500">{copy}</p></div>)}</div>
      </section>
      <section className="mx-5 mb-14 rounded-3xl bg-gradient-to-r from-indigo-700 to-violet-600 px-6 py-10 text-center text-white sm:mx-8 sm:px-10"><h2 className="text-2xl font-bold">Start with what you have. Build from there.</h2><p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-indigo-100">Create a free local account and bring your own resume and target job description.</p><Link to="/signup" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-indigo-700 transition hover:bg-indigo-50">Create your workspace <ArrowRight size={16} /></Link></section>
      <footer className="border-t border-slate-200 bg-white px-5 py-6 text-center text-xs text-slate-400">CareerAI · Local-first preparation tools. Analysis is guidance, not a hiring prediction.</footer>
    </main>
  </div>;
}

function BrandMark() {
  return <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-500 text-white shadow-sm"><GraduationCap size={19} /></span>;
}

function AuthPage({ mode }: { mode: "login" | "signup" }) {
  const { signIn } = useAuth();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      const path = signup ? "/auth/register" : "/auth/login";
      const body = signup
        ? { email: String(form.get("email")), password: String(form.get("password")), full_name: String(form.get("full_name")) }
        : new URLSearchParams({ username: String(form.get("email")), password: String(form.get("password")) });
      const result = await api<{ access_token: string }>(path, { method: "POST", body: JSON.stringify(body) });
      signIn(result.access_token);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Account request failed.");
    } finally {
      setBusy(false);
    }
  }
  return <div className="flex min-h-screen items-center justify-center bg-[#f7f8fc] px-4 py-10">
    <div className="w-full max-w-md page-enter">
      <Link to="/" className="mb-8 flex items-center justify-center gap-2.5"><BrandMark /><span className="text-lg font-bold text-slate-900">Career<span className="text-indigo-600">AI</span></span></Link>
      <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_20px_70px_rgba(27,36,73,.08)] sm:p-8">
        <div className="mb-6 text-center"><h1 className="text-2xl font-bold text-slate-900">{signup ? "Create your account" : "Welcome back"}</h1><p className="mt-2 text-sm text-slate-500">{signup ? "Set up your private placement workspace." : "Sign in to continue your preparation."}</p></div>
        {error && <div className="mb-4"><Notice tone="error">{error}</Notice></div>}
        <form onSubmit={submit} className="space-y-4">
          {signup && <label className="block text-sm font-semibold text-slate-700">Full name<input className={inputClass} name="full_name" autoComplete="name" required minLength={1} maxLength={120} placeholder="Your name" /></label>}
          <label className="block text-sm font-semibold text-slate-700">Email address<input className={inputClass} name="email" type="email" autoComplete="email" required placeholder="you@college.edu" /></label>
          <label className="block text-sm font-semibold text-slate-700">Password<input className={inputClass} name="password" type="password" autoComplete={signup ? "new-password" : "current-password"} required minLength={signup ? 10 : 1} maxLength={72} placeholder={signup ? "At least 10 characters" : "Your password"} /></label>
          {signup && <p className="-mt-2 flex items-center gap-1.5 text-xs text-slate-400"><LockKeyhole size={13} /> Password is securely hashed before storage.</p>}
          <button className={`${buttonPrimary} w-full`} disabled={busy}>{busy ? <LoaderCircle className="animate-spin" size={16} /> : null}{signup ? "Create account" : "Sign in"} {!busy && <ArrowRight size={16} />}</button>
        </form>
        <p className="mt-6 text-center text-sm text-slate-500">{signup ? "Already have an account?" : "New to CareerAI?"} <Link className="font-semibold text-indigo-600 hover:text-indigo-700" to={signup ? "/login" : "/signup"}>{signup ? "Sign in" : "Create an account"}</Link></p>
      </div>
      <p className="mt-5 text-center text-xs text-slate-400"><Link to="/" className="inline-flex items-center gap-1 hover:text-slate-600"><ArrowLeft size={13} /> Back to CareerAI</Link></p>
    </div>
  </div>;
}

function AppShell() {
  const { signOut } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState("");
  const location = useLocation();
  const [mobileMenu, setMobileMenu] = useState(false);

  useEffect(() => {
    let active = true;
    api<Profile>("/profile").then(value => {
      if (active) setProfile(value);
    }).catch(reason => {
      if (active) setProfileError(reason instanceof Error ? reason.message : "Profile could not be loaded.");
    });
    return () => { active = false; };
  }, []);

  useEffect(() => { setMobileMenu(false); }, [location.pathname]);

  const navLinks = (mobile = false) => navigation.map(({ to, label, icon: Icon }) => (
    <NavLink key={to} to={to} className={({ isActive }) => `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${isActive ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"} ${mobile ? "shrink-0 whitespace-nowrap" : ""}`}>
      {({ isActive }) => <><Icon size={18} strokeWidth={isActive ? 2.2 : 1.8} /><span>{label}</span>{isActive && !mobile && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-indigo-600" />}</>}
    </NavLink>
  ));

  return <div className="min-h-screen bg-[#f7f8fc]">
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[250px] flex-col border-r border-slate-200/80 bg-white px-4 py-5 lg:flex">
      <Link to="/app/dashboard" className="mb-8 flex items-center gap-2.5 px-2"><BrandMark /><span className="text-lg font-bold tracking-tight text-slate-900">Career<span className="text-indigo-600">AI</span></span></Link>
      <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[.16em] text-slate-400">Workspace</p>
      <nav className="flex flex-col gap-1">{navLinks()}</nav>
      <div className="mt-auto">
        <div className="mb-4 rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-violet-50 p-4"><div className="mb-2 flex items-center gap-2 text-xs font-bold text-indigo-900"><Sparkles size={14} /> Data, not guesswork</div><p className="text-[11px] leading-5 text-indigo-800/70">Scores explain their method. Missing data stays blank until you add it.</p></div>
        <div className="flex items-center gap-3 border-t border-slate-100 px-2 pt-4">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">{profile?.full_name?.slice(0, 1).toUpperCase() || <UserRound size={17} />}</div>
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-800">{profile?.full_name || (profileError ? "Profile unavailable" : "Loading profile...")}</p><p className="truncate text-xs text-slate-400">{profile?.target_role || profile?.email || ""}</p></div>
          <button className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" onClick={signOut} aria-label="Sign out"><LogOut size={17} /></button>
        </div>
      </div>
    </aside>
    <div className="lg:pl-[250px]">
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur-xl">
        <div className="flex h-[68px] items-center justify-between px-4 sm:px-7">
          <Link to="/app/dashboard" className="flex items-center gap-2.5 lg:hidden"><BrandMark /><span className="font-bold text-slate-900">Career<span className="text-indigo-600">AI</span></span></Link>
          <div className="hidden text-sm font-semibold text-slate-500 lg:block">Your preparation, one clear step at a time</div>
          <div className="ml-auto flex items-center gap-3"><span className="hidden text-xs text-slate-400 sm:inline">{profile?.target_role || ""}</span><button className="grid h-9 w-9 place-items-center rounded-full bg-indigo-100 font-bold text-indigo-700 lg:hidden" aria-label="Sign out" onClick={signOut}>{profile?.full_name?.slice(0, 1).toUpperCase() || <LogOut size={16} />}</button></div>
          <button className="ml-2 grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 lg:hidden" onClick={() => setMobileMenu(value => !value)} aria-label={mobileMenu ? "Close navigation" : "Open navigation"}>{mobileMenu ? <X size={19} /> : <Menu size={19} />}</button>
        </div>
        <nav className={`${mobileMenu ? "flex" : "hidden"} gap-1 overflow-x-auto border-t border-slate-100 px-3 py-2 lg:hidden`}>{navLinks(true)}</nav>
      </header>
      <main className="mx-auto max-w-[1480px] px-4 py-6 sm:px-7 sm:py-8">
        <Outlet />
      </main>
    </div>
  </div>;
}

function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [gaps, setGaps] = useState<SkillGapResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    Promise.all([api<DashboardData>("/dashboard"), api<SkillGapResult>("/skills/gaps")])
      .then(([dashboard, skillData]) => { if (active) { setData(dashboard); setGaps(skillData); } })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Dashboard could not load."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  if (loading) return <Loading />;
  if (error || !data) return <Notice tone="error">{error || "Dashboard data was unavailable."}</Notice>;
  const values = [
    ["Resume structure", data.metrics.resume_score, "out of 100", FileText, "text-violet-600 bg-violet-50"],
    ["Job text match", data.metrics.job_match_percent, "similarity %", BriefcaseBusiness, "text-blue-600 bg-blue-50"],
    ["Role skill coverage", data.metrics.skill_coverage_percent, "checklist %", Target, "text-emerald-600 bg-emerald-50"],
    ["Interview rubric", data.metrics.interview_score_out_of_15, "out of 15", Mic2, "text-amber-600 bg-amber-50"],
  ] as const;
  const chartData = gaps?.has_resume ? gaps.requirements.map(skill => ({ skill: skill.name, status: skill.status === "Mentioned in resume" ? 100 : 0 })) : [];
  return <div className="page-enter">
    <PageTitle eyebrow="Student workspace" title={`Good to see you${data.student_name ? `, ${data.student_name.split(" ")[0]}` : ""}.`} description={`Your placement preparation for ${data.target_role}. Add your own resume and target roles to see data-driven progress.`} action={<Link to="/app/profile" className={buttonSecondary}><Settings2 size={16} /> Edit profile</Link>} />
    <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{values.map(([label, value, unit, Icon, color]) => <Panel key={label} className="p-5"><div className="flex items-center justify-between"><div className={`grid h-10 w-10 place-items-center rounded-xl ${color}`}><Icon size={19} /></div><span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{unit}</span></div><p className="mt-4 text-2xl font-bold tracking-tight text-slate-900">{value === null ? "—" : value}{value !== null && label !== "Interview rubric" ? "%" : ""}</p><p className="mt-1 text-xs font-medium text-slate-500">{label}</p>{value === null && <p className="mt-3 text-[11px] text-slate-400">Add data to calculate</p>}</Panel>)}</div>
    <div className="grid gap-5 xl:grid-cols-[1.15fr_.85fr]">
      <Panel>
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-bold text-slate-900">Role skill checklist</h2><p className="mt-1 text-xs text-slate-500">Keyword evidence in your latest resume · {data.target_role}</p></div><Link to="/app/skills" className="text-xs font-semibold text-indigo-600 hover:text-indigo-800">View skill gaps <ArrowRight size={13} className="ml-1 inline" /></Link></div>
        {chartData.length ? <div className="h-[245px] w-full">
          <ResponsiveContainer width="100%" height="100%"><BarChart data={chartData} layout="vertical" margin={{ left: 10, right: 30, top: 5, bottom: 5 }}>
            <CartesianGrid stroke="#eef0f6" horizontal={false} />
            <XAxis type="number" domain={[0, 100]} hide />
            <YAxis type="category" dataKey="skill" width={118} tick={{ fill: "#64748b", fontSize: 11 }} axisLine={false} tickLine={false} />
            <Tooltip formatter={(value: number) => [value ? "Keyword found" : "Not found", "Resume evidence"]} />
            <Bar dataKey="status" fill="#6c5ce7" radius={[0, 7, 7, 0]} barSize={13} background={{ fill: "#f0effb", radius: 7 }} />
          </BarChart></ResponsiveContainer>
        </div> : <EmptyState icon={Target} title={gaps?.has_resume ? "Add a target role" : "Upload a resume"} detail={gaps?.has_resume ? "Choose a role in your profile to create a checklist." : "Your role checklist appears after resume keywords can be checked."} />}
        <MethodNote>{gaps?.methodology || "No skill checklist is available yet."}</MethodNote>
      </Panel>
      <Panel>
        <div className="mb-4 flex items-center justify-between"><div><h2 className="font-bold text-slate-900">Next best steps</h2><p className="mt-1 text-xs text-slate-500">Recommendations from your actual workspace data</p></div><Lightbulb size={19} className="text-amber-500" /></div>
        {data.recommendations.length ? <div className="space-y-3">{data.recommendations.map((item, index) => <div key={`${item.title}-${index}`} className="flex gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5"><span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-white text-xs font-bold text-indigo-600 shadow-sm">{index + 1}</span><div><h3 className="text-sm font-semibold text-slate-800">{item.title}</h3><p className="mt-1 text-xs leading-5 text-slate-500">{item.detail}</p></div></div>)}</div> : <Notice tone="success">No recommendations are pending. Keep your workspace up to date as your preparation changes.</Notice>}
      </Panel>
    </div>
    <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {[
        [FileText, "Review your resume", "Check structure and extracted skill evidence.", "/app/resume", "Resume analyzer"],
        [BriefcaseBusiness, "Check a role match", "Use a real job description to compare text.", "/app/jobs", "Compare a job"],
        [BookOpen, "Plan your next month", "Build and track daily learning tasks.", "/app/roadmap", "Create a roadmap"],
      ].map(([Icon, title, detail, to, label]) => <Link key={title as string} to={to as string} className="group rounded-2xl border border-slate-200/80 bg-white p-4 transition hover:border-indigo-200 hover:shadow-md"><div className="flex items-center justify-between"><span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Icon size={18} /></span><ArrowRight size={15} className="text-slate-300 transition group-hover:translate-x-1 group-hover:text-indigo-600" /></div><p className="mt-3 text-sm font-bold text-slate-900">{title as string}</p><p className="mt-1 text-xs leading-5 text-slate-500">{detail as string}</p><p className="mt-3 text-xs font-semibold text-indigo-600">{label as string}</p></Link>)}
    </div>
  </div>;
}

function ResumePage() {
  const [analysis, setAnalysis] = useState<ResumeAnalysis | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    api<ResumeAnalysis>("/resumes/latest").then(value => { if (active) setAnalysis(value); })
      .catch(reason => {
        if (active && (!(reason instanceof ApiError) || reason.status !== 404)) setError(reason instanceof Error ? reason.message : "Resume analysis could not load.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!file) { setError("Choose a PDF or DOCX file first."); return; }
    setError(""); setSuccess(""); setBusy(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const result = await api<ResumeAnalysis>("/resumes/upload", { method: "POST", body });
      setAnalysis(result);
      setFile(null);
      form.reset();
      setSuccess("Resume analyzed. The uploaded file itself was not stored.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Resume upload failed.");
    } finally { setBusy(false); }
  }
  async function report() {
    if (!analysis) return;
    setError("");
    try { await downloadReport(analysis.id); setSuccess("Your resume report has been downloaded."); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Report download failed."); }
  }
  return <div className="page-enter">
    <PageTitle eyebrow="Resume intelligence" title="Resume analyzer" description="Upload your resume to extract skill keywords, check section coverage, and get practical structural suggestions." />
    {error && <div className="mb-4"><Notice tone="error">{error}</Notice></div>}
    {success && <div className="mb-4"><Notice tone="success">{success}</Notice></div>}
    <div className="grid gap-5 xl:grid-cols-[.8fr_1.2fr]">
      <Panel>
        <div className="mb-5"><h2 className="font-bold text-slate-900">Upload a resume</h2><p className="mt-1 text-sm leading-6 text-slate-500">PDF or DOCX · up to 8 MB · selectable text required</p></div>
        <form onSubmit={upload}>
          <label htmlFor="resume-file" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); const dropped = event.dataTransfer.files[0]; if (dropped) setFile(dropped); }} className="flex min-h-52 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-indigo-200 bg-indigo-50/40 px-4 text-center transition hover:border-indigo-400 hover:bg-indigo-50">
            <span className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-white text-indigo-600 shadow-sm"><Upload size={21} /></span>
            <span className="text-sm font-bold text-slate-800">{file ? file.name : "Choose your resume"}</span>
            <span className="mt-1 text-xs text-slate-500">{file ? `${(file.size / (1024 * 1024)).toFixed(2)} MB selected` : "Drop a file here or browse your device"}</span>
            <input id="resume-file" className="sr-only" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={event => setFile(event.target.files?.[0] || null)} />
          </label>
          <button className={`${buttonPrimary} mt-4 w-full`} disabled={!file || busy}>{busy ? <LoaderCircle className="animate-spin" size={16} /> : <Sparkles size={16} />}{busy ? "Analyzing resume..." : "Analyze resume"}</button>
        </form>
        <MethodNote>The file is parsed in memory; the original upload is not saved. Extracted resume text and analysis are stored in your account database so you can use matching and recommendations. Scanned PDFs need OCR first.</MethodNote>
      </Panel>
      <Panel>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold text-slate-900">Latest analysis</h2><p className="mt-1 text-sm text-slate-500">{analysis ? analysis.filename : "Your result will appear here"}</p></div>
          {analysis && <button className={buttonSecondary} onClick={report}><ArrowDownToLine size={16} /> Download report</button>}</div>
        {loading ? <Loading label="Checking your latest analysis..." /> : analysis ? <div>
          <div className="mb-5 flex items-center gap-5 rounded-2xl bg-gradient-to-r from-indigo-50 to-violet-50 p-5"><div className="grid h-[82px] w-[82px] shrink-0 place-items-center rounded-full border-[6px] border-indigo-200 bg-white"><span className="text-xl font-bold text-indigo-700">{analysis.score}</span></div><div><p className="font-bold text-slate-900">Resume structure score</p><p className="mt-1 text-xs leading-5 text-slate-600">Counts six detectable sections. It does not rate writing quality or hiring likelihood.</p></div></div>
          <div className="grid gap-5 md:grid-cols-2">
            <div><h3 className="mb-3 text-sm font-bold text-slate-800">Detected sections</h3><div className="flex flex-wrap gap-2">{analysis.sections.length ? analysis.sections.map(item => <Tag key={item} tone="green"><Check size={12} className="mr-1" />{item}</Tag>) : <span className="text-xs text-slate-400">No supported sections detected.</span>}</div></div>
            <div><h3 className="mb-3 text-sm font-bold text-slate-800">Skill keywords</h3><div className="flex flex-wrap gap-2">{analysis.skills.length ? analysis.skills.map(item => <Tag key={item}>{item}</Tag>) : <span className="text-xs text-slate-400">No supported skill keywords found.</span>}</div></div>
          </div>
          <div className="mt-5 rounded-xl border border-amber-100 bg-amber-50/60 p-4"><h3 className="mb-2 text-sm font-bold text-amber-900">Suggestions</h3>{analysis.suggestions.length ? <ul className="space-y-2">{analysis.suggestions.map(item => <li key={item} className="flex gap-2 text-xs leading-5 text-amber-900/80"><ArrowRight size={14} className="mt-0.5 shrink-0" />{item}</li>)}</ul> : <p className="text-xs text-amber-900/80">All six structural sections were detected. Review content and role relevance manually.</p>}</div>
          <MethodNote>{analysis.methodology}</MethodNote>
        </div> : <EmptyState icon={FileText} title="No resume analysis yet" detail="Upload a PDF or DOCX file. Your score will reflect detected sections only—not a subjective AI rating." />}
      </Panel>
    </div>
  </div>;
}

function JobsPage() {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [result, setResult] = useState<JobMatch | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setBusy(true); setResult(null);
    try {
      setResult(await api<JobMatch>("/jobs/match", { method: "POST", body: JSON.stringify({ title, description }) }));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Job match could not be calculated."); }
    finally { setBusy(false); }
  }
  return <div className="page-enter">
    <PageTitle eyebrow="Role alignment" title="Job description match" description="Compare your latest resume with a real role. Similarity and skill overlap are shown separately so you can see what each signal means." />
    {error && <div className="mb-4"><Notice tone="error">{error}</Notice></div>}
    <div className="grid gap-5 xl:grid-cols-[1fr_.85fr]">
      <Panel>
        <form onSubmit={submit} className="space-y-4">
          <label className="block text-sm font-semibold text-slate-700">Job title<input className={inputClass} required minLength={1} maxLength={180} value={title} onChange={event => setTitle(event.target.value)} placeholder="e.g. Junior Backend Engineer" /></label>
          <label className="block text-sm font-semibold text-slate-700">Job description<textarea className={`${inputClass} min-h-64 resize-y`} required minLength={50} maxLength={30000} value={description} onChange={event => setDescription(event.target.value)} placeholder="Paste the responsibilities and requirements from a real job listing..." /><span className="mt-1 block text-right text-xs font-normal text-slate-400">{description.length.toLocaleString()} / 30,000</span></label>
          <button className={buttonPrimary} disabled={busy || description.trim().length < 50}>{busy ? <LoaderCircle className="animate-spin" size={16} /> : <BarChart3 size={16} />}{busy ? "Comparing text..." : "Compare with my resume"}</button>
        </form>
      </Panel>
      <Panel>
        {result ? <div>
          <div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-wider text-indigo-600">Match report</p><h2 className="mt-2 text-xl font-bold text-slate-900">{result.title}</h2></div><div className="grid h-20 w-20 shrink-0 place-items-center rounded-2xl bg-indigo-50 text-center"><div><p className="text-xl font-bold text-indigo-700">{result.similarity_percent}%</p><p className="text-[9px] font-semibold uppercase tracking-wide text-indigo-500">text match</p></div></div></div>
          <p className="mt-4 text-sm leading-6 text-slate-500">Cosine similarity across resume and job-description text. Skill keyword overlap is reported separately below.</p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2"><SkillList title="Matched keywords" values={result.matched_skills} tone="green" empty="No supported keyword overlap detected." /><SkillList title="Not found in resume" values={result.missing_skills} tone="amber" empty="No supported job skill keywords were found." /></div>
          <MethodNote>{result.methodology}</MethodNote>
        </div> : <EmptyState icon={BriefcaseBusiness} title="Add a real job description" detail="The match needs both your latest resume and at least 50 characters of job requirements. No result is generated until then." />}
      </Panel>
    </div>
  </div>;
}

function SkillList({ title, values, tone, empty }: { title: string; values: string[]; tone: "green" | "amber"; empty: string }) {
  return <div className="rounded-xl border border-slate-100 p-4"><div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-bold text-slate-800">{title}</h3><Tag tone={tone}>{values.length}</Tag></div><div className="flex flex-wrap gap-2">{values.length ? values.map(item => <Tag key={item} tone={tone}>{item}</Tag>) : <p className="text-xs leading-5 text-slate-400">{empty}</p>}</div></div>;
}

function SkillsPage() {
  const [role, setRole] = useState("Software Engineer");
  const [result, setResult] = useState<SkillGapResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const roles = ["Software Engineer", "Frontend Developer", "Backend Developer", "Data Scientist", "Machine Learning Engineer", "Product Manager"];
  async function load(target = role) {
    setError("");
    try { setResult(await api<SkillGapResult>(`/skills/gaps?target_role=${encodeURIComponent(target)}`)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Skill gaps could not load."); }
  }
  useEffect(() => {
    let active = true;
    api<Profile>("/profile").then(profile => {
      if (!active) return;
      const target = profile.target_role || "Software Engineer";
      setRole(target);
      return api<SkillGapResult>(`/skills/gaps?target_role=${encodeURIComponent(target)}`).then(value => { if (active) setResult(value); });
    }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Skill gaps could not load."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  async function selectRole(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    await load(role);
    setLoading(false);
  }
  const chartData = result?.has_resume ? result.requirements.map(skill => ({ name: skill.name, evidence: skill.status === "Mentioned in resume" ? 1 : 0 })) : [];
  return <div className="page-enter">
    <PageTitle eyebrow="Personalized preparation" title="Skill gap analysis" description="Review a transparent built-in role checklist against skill keywords found in your latest resume." />
    {error && <div className="mb-4"><Notice tone="error">{error}</Notice></div>}
    <Panel className="mb-5">
      <form className="flex flex-wrap items-end gap-3" onSubmit={selectRole}>      <label className="min-w-[220px] flex-1 text-sm font-semibold text-slate-700">Target role<select className={inputClass} value={role} onChange={event => setRole(event.target.value)}>{!roles.includes(role) && <option>{role}</option>}{roles.map(item => <option key={item}>{item}</option>)}</select></label><button className={buttonSecondary} disabled={loading}><ChevronDown size={16} /> Update checklist</button><Link to="/app/profile" className="px-2 py-3 text-xs font-semibold text-indigo-600 hover:text-indigo-800">Edit profile role</Link></form>
    </Panel>
    {loading ? <Panel><Loading label="Comparing role requirements..." /></Panel> : result ? <div className="grid gap-5 xl:grid-cols-[.9fr_1.1fr]">
      <Panel>
        <div className="mb-4 flex items-center justify-between gap-3"><div><h2 className="font-bold text-slate-900">Checklist coverage</h2><p className="mt-1 text-xs text-slate-500">{result.target_role} requirements</p></div><div className="text-right"><p className="text-2xl font-bold text-indigo-700">{result.completion_percent === null ? "—" : `${result.completion_percent}%`}</p><p className="text-[10px] text-slate-400">{result.has_resume ? "keywords found" : "resume needed"}</p></div></div>
        <div className="h-[250px]">{chartData.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={chartData} layout="vertical" margin={{ left: 5, right: 20, top: 3, bottom: 3 }}><CartesianGrid stroke="#eef0f6" horizontal={false} /><XAxis type="number" domain={[0, 1]} hide /><YAxis type="category" dataKey="name" width={115} tick={{ fill: "#64748b", fontSize: 11 }} axisLine={false} tickLine={false} /><Tooltip formatter={(value: number) => [value ? "Mentioned" : "Not found", "Resume keyword"]} /><Bar dataKey="evidence" fill="#6758dc" radius={[0, 6, 6, 0]} background={{ fill: "#f1f0fa", radius: 6 }} barSize={14} /></BarChart></ResponsiveContainer> : <div className="flex h-full items-center justify-center rounded-xl bg-slate-50 text-center text-xs text-slate-500">Upload your resume to measure keyword coverage.</div>}</div>
        <MethodNote>{result.methodology}</MethodNote>
      </Panel>
      <Panel><div className="mb-4 flex items-center justify-between"><div><h2 className="font-bold text-slate-900">Role requirements</h2><p className="mt-1 text-xs text-slate-500">Keyword presence is not a proficiency assessment.</p></div><Tag>{result.requirements.length} checks</Tag></div>
        <div className="space-y-2">{result.requirements.map(item => <div key={item.name} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 px-3.5 py-3"><div><p className="text-sm font-semibold text-slate-800">{item.name}</p><p className="mt-0.5 text-[11px] text-slate-400">{item.category} · {item.proficiency}</p></div><Tag tone={item.status === "Mentioned in resume" ? "green" : "amber"}>{item.status}</Tag></div>)}</div>
        {!result.matched_skills.length && <div className="mt-4"><Notice tone="info">Upload a resume to check which role keywords it contains.</Notice></div>}
      </Panel>
    </div> : <Panel><EmptyState icon={Target} title="No skill checklist available" detail="Update your target role or try again." /></Panel>}
  </div>;
}

function RoadmapPage() {
  const [roadmap, setRoadmap] = useState<Roadmap | null>(null);
  const [duration, setDuration] = useState(30);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    api<Roadmap>("/roadmaps/latest").then(value => { if (active) { setRoadmap(value); setDuration(value.duration_days); } })
      .catch(reason => { if (active && (!(reason instanceof ApiError) || reason.status !== 404)) setError(reason instanceof Error ? reason.message : "Roadmap could not load."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  async function generate() {
    setError(""); setNotice(""); setBusy(true);
    try {
      const next = await api<Roadmap>("/roadmaps", { method: "POST", body: JSON.stringify({ duration_days: duration }) });
      setRoadmap(next); setNotice(`${next.duration_days}-day roadmap generated from your profile and role checklist.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Roadmap could not be generated."); }
    finally { setBusy(false); }
  }
  async function toggle(task: RoadmapTask) {
    if (!roadmap) return;
    setError("");
    try {
      await api(`/roadmaps/tasks/${task.id}`, { method: "PATCH", body: JSON.stringify({ completed: !task.completed }) });
      setRoadmap({ ...roadmap, completed_count: roadmap.completed_count + (task.completed ? -1 : 1), progress_percent: Math.round((roadmap.completed_count + (task.completed ? -1 : 1)) / roadmap.tasks.length * 100), tasks: roadmap.tasks.map(item => item.id === task.id ? { ...item, completed: !item.completed } : item) });
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Task progress could not be saved."); }
  }
  return <div className="page-enter">
    <PageTitle eyebrow="Consistent progress" title="Your learning roadmap" description="Create a 30- or 60-day daily plan spanning DSA, programming, aptitude, communication, and role-focused technical practice." />
    {error && <div className="mb-4"><Notice tone="error">{error}</Notice></div>}
    {notice && <div className="mb-4"><Notice tone="success">{notice}</Notice></div>}
    {loading ? <Panel><Loading label="Checking your saved roadmap..." /></Panel> : <div>
      <Panel className="mb-5">
        <div className="flex flex-wrap items-end justify-between gap-5"><div><p className="text-sm font-bold text-slate-900">Build a learning plan</p><p className="mt-1 max-w-xl text-xs leading-5 text-slate-500">A new plan is generated from your profile role and missing resume keywords. Existing plans remain in your account history.</p></div><div className="flex flex-wrap items-end gap-3"><label className="text-xs font-semibold text-slate-600">Duration<select className="mt-1.5 block rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-400" value={duration} onChange={event => setDuration(Number(event.target.value))}><option value={30}>30 days</option><option value={60}>60 days</option></select></label><button className={buttonPrimary} onClick={generate} disabled={busy}>{busy ? <LoaderCircle className="animate-spin" size={16} /> : <Plus size={16} />}{roadmap ? "Generate new roadmap" : "Create roadmap"}</button></div></div>
      </Panel>
      {roadmap ? <>
        <Panel className="mb-5"><div className="flex flex-wrap items-center justify-between gap-4"><div><div className="flex items-center gap-2"><h2 className="text-lg font-bold text-slate-900">{roadmap.duration_days}-day plan</h2><Tag>{roadmap.target_role}</Tag></div><p className="mt-1 text-sm text-slate-500">{roadmap.completed_count} of {roadmap.tasks.length} tasks completed</p></div><div className="w-full max-w-xs"><div className="mb-2 flex justify-between text-xs font-semibold text-slate-500"><span>Overall progress</span><span>{roadmap.progress_percent}%</span></div><div className="h-2.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all" style={{ width: `${roadmap.progress_percent}%` }} /></div></div></div></Panel>
        <div className="space-y-3">{roadmap.tasks.map(task => <div key={task.id} className={`flex gap-3 rounded-2xl border p-4 transition ${task.completed ? "border-emerald-100 bg-emerald-50/40" : "border-slate-200/80 bg-white"}`}>
          <button className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg border transition ${task.completed ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300 bg-white text-transparent hover:border-indigo-400"}`} onClick={() => toggle(task)} aria-label={`${task.completed ? "Mark incomplete" : "Mark complete"}: day ${task.day_number}`}><Check size={15} /></button>
          <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><Tag tone="slate">Day {task.day_number}</Tag><Tag>{task.category}</Tag>{task.completed && <span className="text-[11px] font-semibold text-emerald-700">Completed</span>}</div><h3 className={`mt-2 text-sm font-bold ${task.completed ? "text-slate-500 line-through" : "text-slate-900"}`}>{task.title}</h3><p className="mt-1 text-xs leading-5 text-slate-500">{task.description}</p><a className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800" href={task.resource_url} target="_blank" rel="noreferrer">Open learning resource <ArrowRight size={13} /></a></div>
        </div>)}</div>
      </> : <Panel><EmptyState icon={BookOpen} title="Your roadmap starts with one click" detail="Choose a duration and generate a plan based on the role in your profile. Tasks are editable as you make progress." /></Panel>}
    </div>}
  </div>;
}

function InterviewPage() {
  const [interview, setInterview] = useState<Interview | null>(null);
  const [targetRole, setTargetRole] = useState("Software Engineer");
  const [category, setCategory] = useState("mixed");
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState<string[] | null>(null);
  const [scores, setScores] = useState<{ clarity: number; relevance: number; evidence: number; total: number; out_of: number } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setBusy(true);
    try {
      const session = await api<Interview>("/interviews", { method: "POST", body: JSON.stringify({ target_role: targetRole, category }) });
      setInterview(session); setQuestionIndex(0); setAnswer(""); setFeedback(null); setScores(null);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Interview could not start."); }
    finally { setBusy(false); }
  }
  async function submitAnswer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!interview) return;
    setError(""); setBusy(true);
    try {
      const result = await api<{ feedback: string[]; scores: { clarity: number; relevance: number; evidence: number; total: number; out_of: number } }>(`/interviews/${interview.id}/answers`, { method: "POST", body: JSON.stringify({ question_index: questionIndex, answer }) });
      setFeedback(result.feedback); setScores(result.scores);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Answer could not be evaluated."); }
    finally { setBusy(false); }
  }
  function nextQuestion() {
    setQuestionIndex(value => value + 1);
    setAnswer(""); setFeedback(null); setScores(null);
  }
  const currentQuestion = interview?.questions[questionIndex];
  return <div className="page-enter">
    <PageTitle eyebrow="Practice with feedback" title="AI mock interview" description="Questions adapt to the selected role and resume keywords. The answer rubric is rule-based and does not claim to verify technical correctness." />
    {error && <div className="mb-4"><Notice tone="error">{error}</Notice></div>}
    {!interview ? <div className="grid gap-5 xl:grid-cols-[.85fr_1.15fr]">
      <Panel>
        <div className="mb-5"><div className="mb-4 grid h-11 w-11 place-items-center rounded-xl bg-violet-50 text-violet-600"><Mic2 size={20} /></div><h2 className="font-bold text-slate-900">Set up your interview</h2><p className="mt-1 text-sm leading-6 text-slate-500">Technical questions use supported keywords from your latest resume when available.</p></div>
        <form onSubmit={start} className="space-y-4">
          <label className="block text-sm font-semibold text-slate-700">Target role<input className={inputClass} required maxLength={120} value={targetRole} onChange={event => setTargetRole(event.target.value)} /></label>
          <label className="block text-sm font-semibold text-slate-700">Interview type<select className={inputClass} value={category} onChange={event => setCategory(event.target.value)}><option value="mixed">Technical + HR</option><option value="technical">Technical</option><option value="hr">HR / behavioral</option></select></label>
          <button className={`${buttonPrimary} w-full`} disabled={busy}>{busy ? <LoaderCircle className="animate-spin" size={16} /> : <Sparkles size={16} />}Generate questions</button>
        </form>
      </Panel>
      <Panel className="soft-grid flex min-h-72 flex-col justify-center"><div className="mx-auto max-w-md text-center"><div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-white text-indigo-600 shadow-sm"><MessageSquareText size={23} /></div><h2 className="text-lg font-bold text-slate-900">A calmer way to practice</h2><p className="mt-2 text-sm leading-6 text-slate-500">Take one question at a time. Your answer is evaluated for length, prompt keyword overlap, and evidence markers—never presented as an objective correctness score.</p><div className="mt-5 flex justify-center gap-2"><Tag>Clarity</Tag><Tag>Relevance</Tag><Tag>Evidence</Tag></div></div></Panel>
    </div> : currentQuestion ? <Panel className="mx-auto max-w-3xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><Tag>{currentQuestion.category}</Tag><h2 className="mt-3 text-lg font-bold text-slate-900">Question {questionIndex + 1} of {interview.questions.length}</h2></div><button className={buttonSecondary} onClick={() => { setInterview(null); setFeedback(null); }}><X size={15} /> End session</button></div>
      <div className="rounded-2xl bg-gradient-to-br from-indigo-50 to-violet-50 p-5"><p className="text-base font-semibold leading-7 text-indigo-950">{currentQuestion.question}</p></div>
      {!feedback ? <form onSubmit={submitAnswer} className="mt-5"><label htmlFor="interview-answer" className="block text-sm font-semibold text-slate-700">Your answer<textarea id="interview-answer" className={`${inputClass} min-h-48 resize-y`} required minLength={10} maxLength={12000} value={answer} onChange={event => setAnswer(event.target.value)} placeholder="Use a real example where possible. Explain what you did and what happened..." /><span className="mt-1 block text-right text-xs font-normal text-slate-400">{answer.trim().split(/\s+/).filter(Boolean).length} words</span></label><button className={`${buttonPrimary} mt-4`} disabled={busy || answer.trim().length < 10}>{busy ? <LoaderCircle className="animate-spin" size={16} /> : <CheckCircle2 size={16} />}Submit answer</button></form>
        : <div className="mt-5"><div className="mb-4 grid grid-cols-3 gap-3">{[["Clarity", scores?.clarity], ["Relevance", scores?.relevance], ["Evidence", scores?.evidence]].map(([label, value]) => <div key={label as string} className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-center"><p className="text-xl font-bold text-indigo-700">{value as number}/5</p><p className="text-xs font-medium text-slate-500">{label as string}</p></div>)}</div><div className="space-y-2">{feedback.map(item => <p key={item} className="rounded-xl bg-slate-50 px-3.5 py-3 text-xs leading-5 text-slate-600">{item}</p>)}</div><div className="mt-4 flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-slate-400">Total heuristic rubric: {scores?.total}/{scores?.out_of}</p><button className={buttonPrimary} onClick={nextQuestion}>{questionIndex + 1 === interview.questions.length ? "Finish session" : "Next question"} <ArrowRight size={15} /></button></div></div>}
      <MethodNote>{interview.methodology}</MethodNote>
    </Panel> : <Panel className="mx-auto max-w-3xl"><EmptyState icon={ClipboardCheck} title="Interview practice complete" detail="Your answers and rule-based feedback have been saved. Start another session whenever you are ready." action={<button className={buttonPrimary} onClick={() => { setInterview(null); setQuestionIndex(0); }}>Start another interview</button>} /></Panel>}
  </div>;
}

function ProfilePage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    api<Profile>("/profile").then(value => { if (active) setProfile(value); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Profile could not load."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!profile) return;
    setError(""); setNotice(""); setBusy(true);
    try {
      const updated = await api<Profile>("/profile", { method: "PUT", body: JSON.stringify({ ...profile, graduation_year: profile.graduation_year || null }) });
      setProfile(updated); setNotice("Profile saved successfully.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Profile could not be saved."); }
    finally { setBusy(false); }
  }
  if (loading) return <Loading label="Loading your profile..." />;
  return <div className="page-enter">
    <PageTitle eyebrow="Your workspace" title="Profile & settings" description="Update the role and background CareerAI uses to personalize your checklist and roadmap." />
    {error && <div className="mb-4"><Notice tone="error">{error}</Notice></div>}
    {notice && <div className="mb-4"><Notice tone="success">{notice}</Notice></div>}
    {profile && <div className="grid gap-5 xl:grid-cols-[1fr_.72fr]">
      <Panel>
        <div className="mb-5 flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-2xl bg-indigo-50 text-indigo-600"><UserRound size={20} /></span><div><h2 className="font-bold text-slate-900">Student profile</h2><p className="text-xs text-slate-500">{profile.email}</p></div></div>
        <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-semibold text-slate-700">Full name<input className={inputClass} maxLength={120} required value={profile.full_name} onChange={event => setProfile({ ...profile, full_name: event.target.value })} /></label>
          <label className="text-sm font-semibold text-slate-700">College or university<input className={inputClass} maxLength={180} value={profile.college} onChange={event => setProfile({ ...profile, college: event.target.value })} placeholder="Optional" /></label>
          <label className="text-sm font-semibold text-slate-700">Target role<input className={inputClass} maxLength={120} required value={profile.target_role} onChange={event => setProfile({ ...profile, target_role: event.target.value })} placeholder="Software Engineer" /></label>
          <label className="text-sm font-semibold text-slate-700">Graduation year<input className={inputClass} type="number" min={2000} max={2100} value={profile.graduation_year ?? ""} onChange={event => setProfile({ ...profile, graduation_year: event.target.value ? Number(event.target.value) : null })} placeholder="Optional" /></label>
          <div className="sm:col-span-2"><button className={buttonPrimary} disabled={busy}>{busy ? <LoaderCircle className="animate-spin" size={16} /> : <Check size={16} />}Save profile</button></div>
        </form>
      </Panel>
      <Panel><div className="mb-4 flex items-center gap-2"><ShieldCheck className="text-emerald-600" size={19} /><h2 className="font-bold text-slate-900">Privacy & analysis</h2></div><div className="space-y-3 text-sm leading-6 text-slate-600"><p>Your account data is separated by user ID, and protected API routes require a signed-in session.</p><p>Uploaded resume files are parsed in memory and discarded. Extracted resume text and analysis are stored in the configured database.</p><p>Resume section coverage and role-keyword presence are structural signals. The mock interview evaluator uses a transparent heuristic and cannot assess factual or technical correctness.</p><p>Use your own database and a strong environment-based secret before deploying beyond local development.</p></div><MethodNote>CareerAI does not send resume content to an external AI provider in this version. Job text match uses local TF-IDF and cosine similarity.</MethodNote></Panel>
    </div>}
  </div>;
}

export default App;
