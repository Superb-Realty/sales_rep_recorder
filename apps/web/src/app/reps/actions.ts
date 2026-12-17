"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { callWorker } from "@/lib/worker";
import { requireUser } from "@/lib/session";

export interface CredResult { error?: string; warning?: string; created?: { email: string; password: string; name: string } }

export async function createRep(_prev: CredResult | undefined, form: FormData): Promise<CredResult> {
  const password = String(form.get("password") ?? "").trim();
  const body = { email: String(form.get("email") ?? ""), displayName: String(form.get("name") ?? ""), ...(password ? { password } : {}) };
  const r = await callWorker<{ id: string; email: string; password: string }>("/admin/reps", body);
  if (!r.ok) return { error: r.error };
  const projectIds = form.getAll("project").map(String).filter((x) => z.guid().safeParse(x).success);
  let warning: string | undefined;
  if (projectIds.length) { const s = await setRepProjects(r.data.id, projectIds); if (s.error) warning = `Login created, but projects were not assigned: ${s.error}`; }
  revalidatePath("/reps");
  return { warning, created: { email: r.data.email, password: r.data.password, name: body.displayName } };
}

export interface ResetResult { error?: string; password?: string }

export async function resetPassword(repId: string): Promise<ResetResult> {
  if (!z.guid().safeParse(repId).success) return { error: "Bad request." };
  const r = await callWorker<{ password: string }>(`/admin/reps/${repId}/reset-password`, {});
  return r.ok ? { password: r.data.password } : { error: r.error };
}

export async function setActive(repId: string, active: boolean): Promise<{ error?: string }> {
  if (!z.guid().safeParse(repId).success) return { error: "Bad request." };
  const r = await callWorker<{ active: boolean }>(`/admin/reps/${repId}/active`, { active });
  if (!r.ok) return { error: r.error };
  revalidatePath("/reps"); revalidatePath(`/reps/${repId}`);
  return {};
}

/** Replaces the rep's project list. Runs as the signed-in head, so RLS decides whether they may. */
export async function setRepProjects(repId: string, projectIds: string[]): Promise<{ error?: string }> {
  if (!z.guid().safeParse(repId).success || !projectIds.every((p) => z.guid().safeParse(p).success)) return { error: "Bad request." };
  const { db } = await requireUser();
  const { data: rep } = await db.from("profiles").select("team_id").eq("id", repId).eq("role", "rep").maybeSingle();
  if (!rep) return { error: "Rep not found." };
  const del = await db.from("rep_projects").delete().eq("rep_id", repId);
  if (del.error) return { error: "Could not update projects." };
  if (projectIds.length) {
    const ins = await db.from("rep_projects").insert(projectIds.map((project_id) => ({ rep_id: repId, project_id, team_id: rep.team_id as string })));
    if (ins.error) return { error: "Could not save the project list." };
  }
  revalidatePath("/reps"); revalidatePath(`/reps/${repId}`); revalidatePath("/projects");
  return {};
}
