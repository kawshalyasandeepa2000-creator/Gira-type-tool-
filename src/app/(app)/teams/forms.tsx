"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createTeam } from "@/server/actions";

export function TeamForms({ people }: { people: { id: string; name: string }[] }) {
  const router = useRouter();
  return (
    <form className="card glass grid-2" onSubmit={async (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const result = await createTeam({ name: String(form.get("name")), description: String(form.get("description") || "") });
      if (!result.ok) toast.error(result.error);
      else { toast.success("Team created"); event.currentTarget.reset(); router.refresh(); }
    }}>
      <input className="field" name="name" placeholder="Team name" required aria-label="Team name" />
      <input className="field" name="description" placeholder="What this team owns" aria-label="Team description" />
      <button className="btn-primary" type="submit">Create team</button>
      <span className="muted">{people.length} people in the workspace</span>
    </form>
  );
}
