"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { callWorker } from "@/lib/worker";

export interface CredResult { error?: string; created?: { email: string; password: string; name: string } }

export async function createRep(_prev: CredResult | undefined, form: FormData): Promise<CredResult> {
  const password = String(form.get("password") ?? "").trim();
  const body = { email: String(form.get("email") ?? ""), displayName: String(form.get("name") ?? ""), ...(password ? { password } : {}) };
  const r = await callWorker<{ id: string; email: string; password: string }>("/admin/reps", body);
  if (!r.ok) return { error: r.error };
  revalidatePath("/reps");
  return { created: { email: r.data.email, password: r.data.password, name: body.displayName } };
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
