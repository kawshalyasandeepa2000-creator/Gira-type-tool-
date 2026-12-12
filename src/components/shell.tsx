"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  Activity, Bell, CalendarRange, CircleHelp, Columns3, FolderKanban, LayoutDashboard,
  ListTodo, LogOut, Menu, Moon, Plus, Search, Settings, Sun, Timer, UserRound, Users,
} from "lucide-react";
import { toast } from "sonner";
import { createProject, createTask, logout, markAllNotifications, markNotification, searchWorkspace, setTheme, switchWorkspace } from "@/server/actions";
import { TEMPLATES } from "@/lib/constants";
import { Modal } from "./ui";

type ShellData = {
  user: { id: string; name: string; email: string; theme: string; timezone: string; language: string };
  workspace: { id: string; name: string };
  workspaces: { id: string; name: string }[];
  role: string;
  canCreate: boolean;
  projects: { id: string; key: string; name: string; color: string; statuses: { id: string; name: string }[] }[];
  members: { id: string; name: string }[];
  notifications: { id: string; title: string; body: string; href: string | null; read: boolean; createdAt: string }[];
  unread: number;
};

const NAV: [string, [string, string, typeof LayoutDashboard, string][]][] = [
  ["Overview", [
    ["/dashboard", "Dashboard", LayoutDashboard, "#e56910"],
    ["/my-work", "My Work", ListTodo, "#8270db"],
  ]],
  ["Plan", [
    ["/projects", "Projects", FolderKanban, "#1d7afc"],
    ["/tasks", "All tasks", ListTodo, "#22a06b"],
    ["/board", "Kanban board", Columns3, "#2898bd"],
    ["/scrum", "Scrum board", Columns3, "#0c66e4"],
    ["/backlog", "Backlog", ListTodo, "#cf9f02"],
    ["/sprints", "Sprints", Timer, "#c9372c"],
  ]],
  ["Schedule", [
    ["/calendar", "Calendar", CalendarRange, "#8270db"],
    ["/timeline", "Timeline", CalendarRange, "#1d7afc"],
  ]],
  ["People", [
    ["/reports", "Reports", Activity, "#22a06b"],
    ["/teams", "Teams", Users, "#e56910"],
    ["/users", "Users", UserRound, "#8270db"],
    ["/notifications", "Notifications", Bell, "#c9372c"],
    ["/activity", "Activity", Activity, "#2898bd"],
    ["/settings", "Settings", Settings, "#626f86"],
  ]],
];

export function Shell({ data, children }: { data: ShellData; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [theme, setThemeState] = useState(data.user.theme || "system");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Awaited<ReturnType<typeof searchWorkspace>> | null>(null);
  const [panel, setPanel] = useState<"search" | "create" | "help" | "bell" | "user" | null>(null);
  const [unread, setUnread] = useState(data.unread);
  const [notifications, setNotifications] = useState(data.notifications);
  const seenNotifications = useRef(new Set(data.notifications.map(item => item.id)));
  const refreshNotifications = useRef<() => void>(() => {});
  const notificationScope = useRef(data.user.id + ":" + data.workspace.id);
  const [, start] = useTransition();
  const [projectId, setProjectId] = useState(data.projects[0]?.id ?? "");
  const project = data.projects.find((item) => item.id === projectId);

  useEffect(() => { document.documentElement.lang = data.user.language || "en"; }, [data.user.language]);
  useEffect(() => {
    const scope = data.user.id + ":" + data.workspace.id;
    if (notificationScope.current !== scope) {
      notificationScope.current = scope;
      seenNotifications.current = new Set();
    }
    for (const item of data.notifications) seenNotifications.current.add(item.id);
    setNotifications(data.notifications);
    setUnread(data.unread);
  }, [data.user.id, data.workspace.id, data.notifications, data.unread]);
  useEffect(() => {
    let stopped = false;
    let pending = false;
    const controller = new AbortController();
    async function poll() {
      if (pending || stopped || document.visibilityState !== "visible") return;
      pending = true;
      try {
        const response = await fetch("/api/notifications/count?workspace=" + encodeURIComponent(data.workspace.id), { cache: "no-store", signal: controller.signal });
        if (!response.ok || stopped) return;
        const next: { count: number; notifications: ShellData["notifications"] } = await response.json();
        if (stopped) return;
        for (const item of [...next.notifications].reverse()) {
          if (!seenNotifications.current.has(item.id) && !item.read) {
            const href = item.href;
            toast(item.title, { description: item.body, id: "notification-" + item.id,
              ...(href ? { action: { label: "Open", onClick: () => router.push(href) } } : {}) });
          }
          seenNotifications.current.add(item.id);
        }
        setUnread(next.count);
        setNotifications(next.notifications);
      } catch { /* retry on the next poll; don't interrupt work */ }
      finally { pending = false; }
    }
    refreshNotifications.current = () => { void poll(); };
    const timer = setInterval(poll, 30000);
    window.addEventListener("focus", poll);
    document.addEventListener("visibilitychange", poll);
    void poll();
    return () => {
      stopped = true;
      controller.abort();
      clearInterval(timer);
      window.removeEventListener("focus", poll);
      document.removeEventListener("visibilitychange", poll);
      refreshNotifications.current = () => {};
    };
  }, [data.user.id, data.workspace.id, router]);
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPanel("search");
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function runSearch(value: string) {
    setQuery(value);
    if (value.trim().length < 2) { setResults(null); return; }
    setResults(await searchWorkspace(value));
  }

  function applyTheme(next: "light" | "dark" | "system") {
    const dark = next === "dark" || (next === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
    localStorage.setItem("velora-theme", next);
    setThemeState(next);
    start(async () => { await setTheme(next); });
  }

  return (
    <div className="shell">
      {open && <button className="scrim" aria-label="Close menu" onClick={() => setOpen(false)} />}
      <div className={open ? "nav-wrap open" : "nav-wrap"}>
        <aside className="rail">
          <button className="rail-logo" type="button" aria-label="Sandy Velora home" onClick={() => router.push("/dashboard")}>SV</button>
          <button className="rail-btn" type="button" aria-label="Search" onClick={() => setPanel("search")}><Search size={18} /></button>
          {data.canCreate && <button className="rail-btn" type="button" aria-label="Create" onClick={() => setPanel("create")}><Plus size={18} /></button>}
          <div className="rail-gap" />
          <button className={theme === "light" ? "rail-btn on" : "rail-btn"} type="button" aria-label="Light mode" onClick={() => applyTheme("light")}><Sun size={18} /></button>
          <button className={theme === "dark" ? "rail-btn on" : "rail-btn"} type="button" aria-label="Dark mode" onClick={() => applyTheme("dark")}><Moon size={18} /></button>
          <button className="rail-btn" type="button" aria-label="Notifications" style={{ position: "relative" }} onClick={() => { setPanel(panel === "bell" ? null : "bell"); if (panel !== "bell") refreshNotifications.current(); }}>
            <Bell size={18} />{unread > 0 && <span className="dot" />}
          </button>
          <button className="rail-btn" type="button" aria-label="Help" onClick={() => setPanel("help")}><CircleHelp size={18} /></button>
          <button className="rail-btn" type="button" aria-label="Account" onClick={() => setPanel(panel === "user" ? null : "user")}>
            <span className="avatar" style={{ width: 28, height: 28 }}>{data.user.name.slice(0, 1)}</span>
          </button>
        </aside>
        <aside className="sidepanel">
          <strong className="app-name">Sandy Velora</strong>
          <label className="label workspace-select">
            Workspace
            <select className="field" value={data.workspace.id} aria-label="Workspace" onChange={async (event) => {
              const result = await switchWorkspace(event.target.value);
              if (!result.ok) toast.error(result.error);
              else router.refresh();
            }}>
              {data.workspaces.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}
            </select>
          </label>
          {NAV.map(([group, items]) => (
            <div key={group}>
              <div className="nav-group">{group}</div>
              {items.map(([href, label, Icon, color]) => {
                const active = pathname === href || (href !== "/dashboard" && pathname.startsWith(href));
                return (
                  <Link prefetch={false} key={href} href={href} className={active ? "nav-link active" : "nav-link"} onClick={() => setOpen(false)}>
                    <span className="nav-ico" style={{ background: color }}><Icon size={14} /></span>
                    {label}
                  </Link>
                );
              })}
            </div>
          ))}
        </aside>
      </div>
      <div className="main">
        <div className="content">
          <button className="icon-btn mobile-only" type="button" aria-label="Open navigation" onClick={() => setOpen(true)} style={{ marginBottom: 12 }}><Menu size={18} /></button>
          {children}
        </div>
      </div>
      {panel === "bell" && (
        <div className="menu" style={{ left: 72, bottom: 88 }}>
          <div className="spread"><strong>Notifications</strong><button className="btn-ghost" type="button" onClick={async () => { const result = await markAllNotifications(); if (result.ok) { setUnread(0); setNotifications(items => items.map(item => ({ ...item, read: true }))); router.refresh(); } else toast.error(result.error); }}>Mark all read</button></div>
          {notifications.length === 0 && <p className="muted">You are caught up.</p>}
          {notifications.map((item) => (
            <Link prefetch={false} key={item.id} href={item.href || "/notifications"} onClick={async () => { const result = await markNotification(item.id); if (result.ok) { setNotifications(items => items.map(n => n.id === item.id ? { ...n, read: true } : n)); if (!item.read) setUnread(n => Math.max(0, n - 1)); } setPanel(null); }}>
              <strong>{item.title}</strong>
              <div className="muted">{item.body}</div>
            </Link>
          ))}
          <Link prefetch={false} href="/notifications">View history</Link>
        </div>
      )}
      {panel === "user" && (
        <div className="menu" style={{ left: 72, bottom: 16, width: 240 }}>
          <div><strong>{data.user.name}</strong><div className="muted">{data.user.email}</div><div className="muted">{data.role}</div></div>
          <Link prefetch={false} href="/settings" onClick={() => setPanel(null)}>Profile and settings</Link>
          <form action={logout}><button className="btn" type="submit"><span className="row"><LogOut size={16} /> Log out</span></button></form>
        </div>
      )}
      <Modal open={panel === "search"} title="Search" onClose={() => setPanel(null)}>
        <input className="field" autoFocus value={query} onChange={(event) => runSearch(event.target.value)} placeholder="Projects, tasks, people, teams, comments" aria-label="Global search" />
        {results && Object.entries(results).map(([group, items]) => (
          <div key={group}>
            <div className="kicker">{group}</div>
            {items.length === 0 && <p className="muted">No matches</p>}
            {items.map((item) => <Link prefetch={false} key={item.id} href={item.href} onClick={() => setPanel(null)} className="nav-link">{item.label}</Link>)}
          </div>
        ))}
      </Modal>
      <Modal open={panel === "help"} title="How Sandy Velora works" onClose={() => setPanel(null)}>
        <p>Create a project, add tasks, and move them across the board. Scrum sprints live under Sprints and Backlog. Viewers can read but cannot change work — that rule is enforced on the server.</p>
        <p>Mention a teammate with @Name in a comment. Invitations return a link because this server has no outbound email.</p>
        <p>Ctrl/Cmd K opens search. Theme buttons switch light, dark, and the saved preference follows your account.</p>
      </Modal>
      <Modal open={panel === "create"} title="Create" onClose={() => setPanel(null)}>
        <h3>Task</h3>
        {data.projects.length === 0 ? <p className="muted">Create a project first.</p> : (
          <form className="page" onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const result = await createTask({
              projectId: String(form.get("projectId")),
              title: String(form.get("title")),
              type: String(form.get("type")) as "TASK",
              priority: String(form.get("priority")) as "MEDIUM",
              statusId: String(form.get("statusId") || "") || undefined,
              assigneeId: String(form.get("assigneeId") || "") || null,
            });
            if (!result.ok) toast.error(result.error);
            else { toast.success("Task created"); setPanel(null); router.push(result.href || "/tasks"); router.refresh(); }
          }}>
            <input className="field" name="title" placeholder="Task title" required aria-label="Task title" />
            <select className="field" name="projectId" value={projectId} onChange={(event) => setProjectId(event.target.value)} aria-label="Project">
              {data.projects.map((item) => <option key={item.id} value={item.id}>{item.key} · {item.name}</option>)}
            </select>
            <div className="grid-2">
              <select className="field" name="type" aria-label="Type"><option>TASK</option><option>STORY</option><option>BUG</option><option>FEATURE</option><option>EPIC</option><option>SUBTASK</option></select>
              <select className="field" name="priority" defaultValue="MEDIUM" aria-label="Priority"><option>HIGHEST</option><option>HIGH</option><option>MEDIUM</option><option>LOW</option><option>LOWEST</option></select>
            </div>
            <select className="field" name="statusId" aria-label="Status">
              {project?.statuses.map((status) => <option key={status.id} value={status.id}>{status.name}</option>)}
            </select>
            <select className="field" name="assigneeId" aria-label="Assignee"><option value="">Unassigned</option>{data.members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select>
            <button className="btn-primary" type="submit">Create task</button>
          </form>
        )}
        <h3>Project</h3>
        <form className="page" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const result = await createProject({
            name: String(form.get("name")),
            key: String(form.get("key")),
            template: String(form.get("template")) as "scrum",
            description: String(form.get("description") || ""),
          });
          if (!result.ok) toast.error(result.error);
          else { toast.success("Project created"); setPanel(null); router.push(result.href || "/projects"); router.refresh(); }
        }}>
          <input className="field" name="name" placeholder="Project name" required aria-label="Project name" />
          <input className="field" name="key" placeholder="KEY" required aria-label="Project key" />
          <select className="field" name="template" aria-label="Template">{TEMPLATES.map((template) => <option key={template.id} value={template.id}>{template.label} — {template.detail}</option>)}</select>
          <textarea className="field" name="description" placeholder="Description" aria-label="Description" />
          <button className="btn" type="submit">Create project</button>
        </form>
      </Modal>
    </div>
  );
}

export function signOut() {
  return logout();
}
