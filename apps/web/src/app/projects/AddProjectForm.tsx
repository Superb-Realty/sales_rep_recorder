"use client";
import { useActionState } from "react";
import { Icon } from "@/components/icons";
import { Card } from "@/components/ui";
import { addProject } from "./actions";

export function AddProjectForm() {
  const [state, action, pending] = useActionState(addProject, undefined);
  return (
    <Card title="Add a project">
      <form action={action} className="inline two-col">
        <label>Project name<input name="name" required minLength={2} maxLength={80} placeholder="e.g. Superb Heights, Andheri" key={state?.ok ?? "n"} /></label>
        <button disabled={pending}><Icon name="plus" size={16} />{pending ? "Adding…" : "Add project"}</button>
      </form>
      {state?.error && <p className="error" role="alert" style={{ marginBottom: 0 }}>{state.error}</p>}
      {state?.ok && <p className="muted" role="status" style={{ marginBottom: 0 }}>{state.ok}</p>}
    </Card>
  );
}
