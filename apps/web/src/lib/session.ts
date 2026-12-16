import { redirect } from "next/navigation";
import type { UserRole } from "@sr/shared";
import { supabaseServer } from "./supabase/server";

export interface Me { id: string; role: UserRole; name: string | null }

/** The signed-in user and their role, or a redirect to /login. */
export async function requireMe(): Promise<{ me: Me; db: Awaited<ReturnType<typeof supabaseServer>> }> {
  const db = await supabaseServer();
  const { data } = await db.auth.getUser();
  if (!data.user) redirect("/login");
  const { data: p } = await db.from("profiles").select("role, display_name").eq("id", data.user.id).maybeSingle();
  return { db, me: { id: data.user.id, role: (p?.role ?? "rep") as UserRole, name: (p?.display_name as string | null) ?? null } };
}
