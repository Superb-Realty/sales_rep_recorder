import type { SupabaseClient } from "@supabase/supabase-js";
import type pg from "pg";
import type { AdminPorts } from "./reps";

const BANNED = "876000h";   // about 100 years: effectively permanent until re-enabled

/** Production wiring: Supabase auth admin (service role, worker only) + Postgres for profiles. */
export function createAdminPorts(sb: SupabaseClient, pool: pg.Pool): AdminPorts {
  return {
    async verifyToken(token) {
      const { data, error } = await sb.auth.getUser(token);
      return error || !data.user ? null : data.user.id;
    },
    async getProfile(id) {
      const r = await pool.query("select id, role, team_id, active from profiles where id = $1", [id]);
      return r.rows[0] ?? null;
    },
    async createAuthUser(email, password) {
      const { data, error } = await sb.auth.admin.createUser({ email, password, email_confirm: true });
      if (error) {
        if (/already|registered|exists/i.test(error.message)) return "exists";
        throw new Error(`auth user create failed: ${error.message}`);
      }
      return { id: data.user.id };
    },
    async deleteAuthUser(id) { await sb.auth.admin.deleteUser(id); },
    async insertProfile(p) {
      await pool.query("insert into profiles (id, team_id, role, display_name, login_email) values ($1,$2,'rep',$3,$4)", [p.id, p.team_id, p.display_name, p.login_email]);
    },
    async setPassword(id, password) {
      const { error } = await sb.auth.admin.updateUserById(id, { password });
      if (error) throw new Error(`password update failed: ${error.message}`);
    },
    async setActive(id, active) {
      const { error } = await sb.auth.admin.updateUserById(id, { ban_duration: active ? "none" : BANNED });
      if (error) throw new Error(`ban update failed: ${error.message}`);
      await pool.query("update profiles set active = $2 where id = $1", [id, active]);
    },
    async teamExists(teamId) { return ((await pool.query("select 1 from teams where id = $1", [teamId])).rowCount ?? 0) > 0; },
  };
}
