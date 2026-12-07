import Link from "next/link";
import { getContext } from "@/server/context";
import { searchWorkspace } from "@/server/data";

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const ctx = await getContext();
  const { q: rawQuery } = await searchParams;
  const q = typeof rawQuery === "string" ? rawQuery.slice(0, 191) : "";
  const results = await searchWorkspace(ctx, q);
  const groups = Object.entries(results);
  return (
    <div className="page">
      <div><div className="kicker">Search</div><h1>{q ? `Results for “${q}”` : "Search"}</h1></div>
      <form className="row" action="/search">
        <input className="field" name="q" defaultValue={q} placeholder="Projects, tasks, people, comments" aria-label="Search" />
        <button className="btn-primary" type="submit">Search</button>
      </form>
      {q.trim().length < 2 && <p className="muted">Type at least two characters.</p>}
      {groups.map(([name, items]) => (
        <section key={name} className="card glass page">
          <h2>{name}</h2>
          {items.length === 0 && <p className="muted">No matches</p>}
          {items.map((item) => <Link key={item.id} href={item.href}>{item.label}</Link>)}
        </section>
      ))}
    </div>
  );
}
