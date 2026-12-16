import { randomInt } from "node:crypto";
import { z } from "zod";

export type Role = "rep" | "sales_head" | "regional_head" | "admin";
export interface CallerProfile { id: string; role: Role; team_id: string; active: boolean }
export interface TargetProfile { id: string; role: Role; team_id: string }
export class AdminError extends Error { constructor(readonly status: number, message: string) { super(message); } }

/** Everything the admin endpoints need from the outside world. Tests use fakes; production wires Supabase + Postgres. */
export interface AdminPorts {
  verifyToken(token: string): Promise<string | null>;            // access token -> user id
  getProfile(id: string): Promise<(CallerProfile & { team_id: string }) | null>;
  createAuthUser(email: string, password: string): Promise<{ id: string } | "exists">;
  deleteAuthUser(id: string): Promise<void>;
  insertProfile(p: { id: string; team_id: string; display_name: string; login_email: string }): Promise<void>;
  setPassword(id: string, password: string): Promise<void>;
  setActive(id: string, active: boolean): Promise<void>;          // profiles.active + sign-in ban
  teamExists(teamId: string): Promise<boolean>;
}

const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // no look-alike characters
export function generatePassword(length = 12): string {
  return Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
}

export const createRepInput = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  displayName: z.string().trim().min(2).max(80),
  password: z.string().min(8).max(72).optional(),
  teamId: z.guid().optional(),                           // admins only
});
export const passwordInput = z.object({ password: z.string().min(8).max(72).optional() });
export const activeInput = z.object({ active: z.boolean() });

async function caller(p: AdminPorts, token: string | null): Promise<CallerProfile> {
  const uid = token ? await p.verifyToken(token) : null;
  if (!uid) throw new AdminError(401, "Sign in again.");
  const me = await p.getProfile(uid);
  if (!me || !me.active) throw new AdminError(403, "Not allowed.");
  if (me.role !== "sales_head" && me.role !== "admin") throw new AdminError(403, "Only a sales head or admin can manage reps.");
  return me;
}

/** A sales head manages reps on their own team; an admin manages any. Only role=rep accounts can be managed here. */
async function target(p: AdminPorts, me: CallerProfile, id: string): Promise<TargetProfile> {
  const t = await p.getProfile(id);
  if (!t || t.role !== "rep") throw new AdminError(404, "Rep not found.");
  if (me.role !== "admin" && t.team_id !== me.team_id) throw new AdminError(404, "Rep not found.");   // same answer: do not reveal other teams
  return t;
}

export async function createRep(p: AdminPorts, token: string | null, raw: unknown): Promise<{ id: string; email: string; password: string }> {
  const me = await caller(p, token);
  const parsed = createRepInput.safeParse(raw);
  if (!parsed.success) throw new AdminError(400, parsed.error.issues[0]?.message ?? "Invalid details.");
  const { email, displayName, teamId } = parsed.data;
  if (teamId && me.role !== "admin" && teamId !== me.team_id) throw new AdminError(403, "You can only add reps to your own team.");
  const team = me.role === "admin" ? (teamId ?? me.team_id) : me.team_id;
  if (!(await p.teamExists(team))) throw new AdminError(400, "Unknown team.");
  const password = parsed.data.password ?? generatePassword();

  const created = await p.createAuthUser(email, password);
  if (created === "exists") throw new AdminError(409, "An account with this email already exists.");
  try {
    await p.insertProfile({ id: created.id, team_id: team, display_name: displayName, login_email: email });
  } catch (e) {
    await p.deleteAuthUser(created.id);                           // no half-created login
    throw e;
  }
  return { id: created.id, email, password };
}

export async function resetRepPassword(p: AdminPorts, token: string | null, repId: string, raw: unknown): Promise<{ password: string }> {
  const me = await caller(p, token);
  const parsed = passwordInput.safeParse(raw ?? {});
  if (!parsed.success) throw new AdminError(400, parsed.error.issues[0]?.message ?? "Invalid password.");
  await target(p, me, repId);
  const password = parsed.data.password ?? generatePassword();
  await p.setPassword(repId, password);
  return { password };
}

export async function setRepActive(p: AdminPorts, token: string | null, repId: string, raw: unknown): Promise<{ active: boolean }> {
  const me = await caller(p, token);
  const parsed = activeInput.safeParse(raw);
  if (!parsed.success) throw new AdminError(400, "Invalid request.");
  await target(p, me, repId);
  await p.setActive(repId, parsed.data.active);
  return { active: parsed.data.active };
}
