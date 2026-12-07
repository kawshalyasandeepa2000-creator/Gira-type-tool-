import { getContext } from "@/server/context";
import { prisma } from "@/server/db";
import { addTeamMember, removeTeamMember } from "@/server/actions";
import { TeamForms } from "./forms";

export default async function TeamsPage() {
  const ctx = await getContext();
  const [teams, members] = await Promise.all([
    prisma.team.findMany({
      where: { workspaceId: ctx.workspace.id },
      include: { members: { include: { user: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.workspaceMember.findMany({ where: { workspaceId: ctx.workspace.id }, include: { user: true } }),
  ]);
  const people = members.map((member) => ({ id: member.user.id, name: member.user.name }));
  return (
    <div className="page">
      <div><div className="kicker">Collaboration</div><h1>Teams</h1></div>
      {ctx.role !== "VIEWER" && <TeamForms people={people} />}
      {teams.length === 0 && <div className="card glass empty"><h2>No teams</h2><p className="muted">Create a team and add the people who work together.</p></div>}
      {teams.map((team) => (
        <article key={team.id} className="card glass page">
          <h2>{team.name}</h2>
          <p className="muted">{team.description}</p>
          {team.members.map((member) => (
            <form key={member.id} className="spread" action={async () => { "use server"; await removeTeamMember({ teamId: team.id, userId: member.userId }); }}>
              <span>{member.user.name}</span>
              {ctx.role !== "VIEWER" && <button className="btn-ghost" type="submit">Remove</button>}
            </form>
          ))}
          {ctx.role !== "VIEWER" && (
            <form className="row" action={async (formData) => { "use server"; await addTeamMember({ teamId: team.id, userId: String(formData.get("userId")) }); }}>
              <select className="field" name="userId" aria-label={`Add to ${team.name}`}>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select>
              <button className="btn" type="submit">Add</button>
            </form>
          )}
        </article>
      ))}
    </div>
  );
}
