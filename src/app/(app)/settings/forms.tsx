"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { LANGUAGES, TIMEZONES } from "@/lib/constants";
import { changePassword, revokeSession, updateProfile, updateWorkspace } from "@/server/actions";

export function SettingsForms({
  admin,
  profile,
  workspace,
  sessions,
  invites,
}: {
  admin: boolean;
  profile: {
    name: string;
    title: string;
    timezone: string;
    language: string;
    theme: string;
    notifyAssign: boolean;
    notifyMention: boolean;
    notifyComment: boolean;
    notifyDue: boolean;
    notifyProject: boolean;
  };
  workspace: { name: string; description: string };
  sessions: { id: string; userAgent: string; createdAt: string }[];
  invites: { id: string; email: string; status: string; role: string }[];
}) {
  const router = useRouter();
  return (
    <div className="page">
      <div><div className="kicker">Account</div><h1>Settings</h1></div>
      <form className="card glass page" onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const result = await updateProfile({
          name: String(form.get("name")),
          title: String(form.get("title") || ""),
          timezone: String(form.get("timezone")),
          language: String(form.get("language")) as "en",
          theme: String(form.get("theme")) as "system",
          notifyAssign: form.get("notifyAssign") === "on",
          notifyMention: form.get("notifyMention") === "on",
          notifyComment: form.get("notifyComment") === "on",
          notifyDue: form.get("notifyDue") === "on",
          notifyProject: form.get("notifyProject") === "on",
        });
        if (!result.ok) toast.error(result.error);
        else {
          localStorage.setItem("velora-theme", String(form.get("theme")));
          const theme = String(form.get("theme"));
          const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
          document.documentElement.classList.toggle("dark", dark);
          toast.success("Saved");
          router.refresh();
        }
      }}>
        <h2>Profile</h2>
        <input className="field" name="name" defaultValue={profile.name} aria-label="Name" />
        <input className="field" name="title" defaultValue={profile.title} placeholder="Title" aria-label="Title" />
        <select className="field" name="timezone" defaultValue={profile.timezone} aria-label="Time zone">{TIMEZONES.map((zone) => <option key={zone}>{zone}</option>)}</select>
        <select className="field" name="language" defaultValue={profile.language} aria-label="Language">{LANGUAGES.map((language) => <option key={language.id} value={language.id}>{language.label}</option>)}</select>
        <p className="muted">The interface stays in English. Dates follow your time zone, and the language preference is saved on your account.</p>
        <select className="field" name="theme" defaultValue={profile.theme} aria-label="Theme"><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select>
        <label className="row"><input type="checkbox" name="notifyAssign" defaultChecked={profile.notifyAssign} /> Assignments</label>
        <label className="row"><input type="checkbox" name="notifyMention" defaultChecked={profile.notifyMention} /> Mentions</label>
        <label className="row"><input type="checkbox" name="notifyComment" defaultChecked={profile.notifyComment} /> Comments</label>
        <label className="row"><input type="checkbox" name="notifyDue" defaultChecked={profile.notifyDue} /> Deadlines</label>
        <label className="row"><input type="checkbox" name="notifyProject" defaultChecked={profile.notifyProject} /> Project changes</label>
        <label className="label">Profile photo
          <input className="field" type="file" accept="image/*" aria-label="Profile photo" onChange={async (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            const body = new FormData();
            body.set("purpose", "avatar");
            body.set("file", file);
            const response = await fetch("/api/upload", { method: "POST", body });
            const json = await response.json();
            if (!response.ok) toast.error(json.error || "Upload failed");
            else { toast.success("Photo updated"); router.refresh(); }
          }} />
        </label>
        <button className="btn-primary" type="submit">Save profile</button>
      </form>
      <form className="card glass page" onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const result = await changePassword({ current: String(form.get("current")), next: String(form.get("next")) });
        if (!result.ok) toast.error(result.error);
        else { toast.success(result.message); event.currentTarget.reset(); }
      }}>
        <h2>Password</h2>
        <input className="field" type="password" name="current" required aria-label="Current password" />
        <input className="field" type="password" name="next" required aria-label="New password" />
        <button className="btn" type="submit">Change password</button>
      </form>
      <section className="card glass page">
        <h2>Sessions</h2>
        {sessions.map((session) => (
          <div key={session.id} className="spread">
            <span>{session.userAgent}</span>
            <button className="btn-ghost" type="button" onClick={async () => { const result = await revokeSession(session.id); if (!result.ok) toast.error(result.error); else router.refresh(); }}>Revoke</button>
          </div>
        ))}
      </section>
      {admin && (
        <form className="card glass page" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const result = await updateWorkspace({ name: String(form.get("name")), description: String(form.get("description")) });
          if (!result.ok) toast.error(result.error);
          else toast.success("Workspace saved");
        }}>
          <h2>Workspace</h2>
          <input className="field" name="name" defaultValue={workspace.name} aria-label="Workspace name" />
          <textarea className="field" name="description" defaultValue={workspace.description} aria-label="Workspace description" />
          <label className="label">Logo
            <input className="field" type="file" accept="image/*" aria-label="Workspace logo" onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              const body = new FormData();
              body.set("purpose", "logo");
              body.set("file", file);
              const response = await fetch("/api/upload", { method: "POST", body });
              const json = await response.json();
              if (!response.ok) toast.error(json.error || "Upload failed");
              else toast.success("Logo updated");
            }} />
          </label>
          <button className="btn" type="submit">Save workspace</button>
        </form>
      )}
      <section className="card glass page">
        <h2>Invitations</h2>
        {invites.length === 0 && <p className="muted">No invitations.</p>}
        {invites.map((invite) => <p key={invite.id}>{invite.email} · {invite.role} · {invite.status}</p>)}
      </section>
      <section className="card glass">
        <h2>Security</h2>
        <p className="muted">Passwords are hashed. Sessions live in the database and can be revoked. Every task and project read is checked against your workspace and project role on the server.</p>
      </section>
    </div>
  );
}
