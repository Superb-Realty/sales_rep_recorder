import { redirect } from "next/navigation";
import type { UserRole } from "@sr/shared";
import { supabaseServer } from "./supabase/server";

export interface Me { id: string; role: UserRole; name: string | null }
export type Db = Awaited<ReturnType<typeof supabaseServer>>;

/** The signed-in user id (verified locally, no network call) and a user-scoped client, or a redirect to /login. */
export async function requireUser(): Promise<{ db: Db; userId: string }> {
  const db = await supabaseServer();
  const { data } = await db.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/login");
  return { db, userId };
}

/** Role lookup as a query the caller can run in parallel with its other queries. */
export const profileQuery = (db: Db, userId: string) =>
  db.from("profiles").select("role, display_name").eq("id", userId).maybeSingle();

export const toMe = (userId: string, p: { role?: unknown; display_name?: unknown } | null): Me =>
  ({ id: userId, role: (p?.role ?? "rep") as UserRole, name: (p?.display_name as string | null) ?? null });

/** Convenience for places that only need the role (one extra round trip). */
export async function requireMe(): Promise<{ me: Me; db: Db }> {
  const { db, userId } = await requireUser();
  const { data } = await profileQuery(db, userId);
  return { db, me: toMe(userId, data) };
}
