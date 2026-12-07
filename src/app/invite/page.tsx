import Link from "next/link";
import { redirect } from "next/navigation";
import { acceptInvite } from "@/server/actions";
import { getCurrentUser } from "@/server/auth";

export default async function InvitePage({ searchParams }: { searchParams: Promise<{ token?: string | string[]; error?: string }> }) {
  const query = await searchParams;
  const token = typeof query.token === "string" ? query.token : "";
  const user = await getCurrentUser();
  if (user && token) {
    async function join() {
      "use server";
      const result = await acceptInvite(token);
      if (!result.ok) redirect(`/invite?token=${encodeURIComponent(token)}&error=1`);
    }
      return (
        <main className="content" style={{ minHeight: "100vh", display: "grid", placeItems: "center" }}>
          <section className="card glass-strong page" style={{ width: "min(460px, 100%)" }}>
            <h1>Invitation</h1>
            {query.error === "1" && <p>This invitation is unavailable for this account. Check the invited email or ask an administrator for a new link.</p>}
            <form action={join}><button className="btn-primary" type="submit">Accept invitation</button></form>
            <Link href="/dashboard">Back to Sandy Velora</Link>
          </section>
        </main>
      );
  }
  const next = `/invite?token=${encodeURIComponent(token)}`;
  return (
    <main className="content" style={{ minHeight: "100vh", display: "grid", placeItems: "center" }}>
      <section className="card glass-strong page" style={{ width: "min(460px, 100%)" }}>
        <h1>Workspace invitation</h1>
        <p className="muted">Sign in with the invited email, or create that account, then open this link again.</p>
        <Link className="btn-primary" href={`/login?next=${encodeURIComponent(next)}`} style={{ textAlign: "center" }}>Sign in</Link>
        <Link href={`/register`}>Create account</Link>
      </section>
    </main>
  );
}
