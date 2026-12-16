import { describe, it, expect, beforeEach } from "vitest";
import { AdminError, createRep, generatePassword, resetRepPassword, setRepActive, type AdminPorts, type CallerProfile } from "./reps";
import { createAdminHandler } from "./server";
import { createServer, type Server } from "node:http";

const T1 = "00000000-0000-0000-0000-0000000000b1", T2 = "00000000-0000-0000-0000-0000000000b2";
const ID = (n: number) => `00000000-0000-0000-0000-00000000020${n}`;

function world() {
  const profiles = new Map<string, CallerProfile>([
    [ID(1), { id: ID(1), role: "sales_head", team_id: T1, active: true }],
    [ID(2), { id: ID(2), role: "rep", team_id: T1, active: true }],
    [ID(3), { id: ID(3), role: "rep", team_id: T2, active: true }],
    [ID(4), { id: ID(4), role: "admin", team_id: T1, active: true }],
    [ID(5), { id: ID(5), role: "rep", team_id: T1, active: true }],
    [ID(6), { id: ID(6), role: "sales_head", team_id: T1, active: false }],
  ]);
  const w = { authUsers: new Map<string, string>(), passwords: new Map<string, string>(), banned: new Set<string>(), inserted: [] as { team_id: string; login_email: string }[], failProfile: false };
  const ports: AdminPorts = {
    verifyToken: async (t) => (t.startsWith("tok-") ? ID(Number(t.slice(4))) : null),
    getProfile: async (id) => profiles.get(id) ?? null,
    createAuthUser: async (email, pw) => {
      if ([...w.authUsers.values()].includes(email)) return "exists";
      const id = `00000000-0000-0000-0000-0000000009${String(w.authUsers.size).padStart(2, "0")}`;
      w.authUsers.set(id, email); w.passwords.set(id, pw); return { id };
    },
    deleteAuthUser: async (id) => { w.authUsers.delete(id); },
    insertProfile: async (p) => { if (w.failProfile) throw new Error("db down"); w.inserted.push(p); profiles.set(p.id, { id: p.id, role: "rep", team_id: p.team_id, active: true }); },
    setPassword: async (id, pw) => { w.passwords.set(id, pw); },
    setActive: async (id, a) => { if (a) w.banned.delete(id); else w.banned.add(id); const p = profiles.get(id)!; p.active = a; },
    teamExists: async (t) => t === T1 || t === T2,
  };
  return { w, ports };
}
const fails = async (p: Promise<unknown>, status: number) => { const e = await p.then(() => null, (x) => x); expect(e).toBeInstanceOf(AdminError); expect((e as AdminError).status).toBe(status); };

describe("createRep", () => {
  let x: ReturnType<typeof world>;
  beforeEach(() => { x = world(); });

  it("creates a rep on the sales head's own team, normalising the email, and returns a generated password once", async () => {
    const r = await createRep(x.ports, "tok-1", { email: "  Asha@Example.COM ", displayName: "Asha Rao" });
    expect(r.email).toBe("asha@example.com"); expect(r.password).toHaveLength(12);
    expect(x.w.inserted[0]).toMatchObject({ team_id: T1, login_email: "asha@example.com" });
    expect(x.w.passwords.get(r.id)).toBe(r.password);
  });
  it("uses a supplied password when it is long enough, rejects short ones", async () => {
    expect((await createRep(x.ports, "tok-1", { email: "a@b.in", displayName: "Aa", password: "longenough1" })).password).toBe("longenough1");
    await fails(createRep(x.ports, "tok-1", { email: "c@d.in", displayName: "Cc", password: "short" }), 400);
  });
  it("rejects bad email or name", async () => {
    await fails(createRep(x.ports, "tok-1", { email: "nope", displayName: "Asha" }), 400);
    await fails(createRep(x.ports, "tok-1", { email: "a@b.in", displayName: "A" }), 400);
  });
  it("rejects a duplicate email with a clear message", async () => {
    await createRep(x.ports, "tok-1", { email: "dup@b.in", displayName: "First" });
    await fails(createRep(x.ports, "tok-1", { email: "dup@b.in", displayName: "Second" }), 409);
  });
  it("rolls back the auth user when the profile insert fails (no half-created login)", async () => {
    x.w.failProfile = true;
    await expect(createRep(x.ports, "tok-1", { email: "r@b.in", displayName: "Rollback" })).rejects.toThrow("db down");
    expect(x.w.authUsers.size).toBe(0);
  });
  it("needs a valid token, an active account and the right role", async () => {
    await fails(createRep(x.ports, null, { email: "a@b.in", displayName: "Asha" }), 401);
    await fails(createRep(x.ports, "garbage", { email: "a@b.in", displayName: "Asha" }), 401);
    await fails(createRep(x.ports, "tok-2", { email: "a@b.in", displayName: "Asha" }), 403);   // a rep
    await fails(createRep(x.ports, "tok-6", { email: "a@b.in", displayName: "Asha" }), 403);   // deactivated head
    expect(x.w.authUsers.size).toBe(0);
  });
  it("a sales head cannot place a rep in another team, an admin can", async () => {
    await fails(createRep(x.ports, "tok-1", { email: "a@b.in", displayName: "Asha", teamId: T2 }), 403);
    await createRep(x.ports, "tok-4", { email: "z@b.in", displayName: "Zed", teamId: T2 });
    expect(x.w.inserted.at(-1)?.team_id).toBe(T2);
    await fails(createRep(x.ports, "tok-4", { email: "y@b.in", displayName: "Why", teamId: "00000000-0000-0000-0000-0000000000ff" }), 400);
  });
});

describe("reset password and active", () => {
  let x: ReturnType<typeof world>;
  beforeEach(() => { x = world(); });
  it("resets a rep's password on the same team", async () => {
    const r = await resetRepPassword(x.ports, "tok-1", ID(2), {});
    expect(r.password).toHaveLength(12); expect(x.w.passwords.get(ID(2))).toBe(r.password);
  });
  it("a sales head cannot touch another team's rep, and gets the same 404 as for a missing rep", async () => {
    await fails(resetRepPassword(x.ports, "tok-1", ID(3), {}), 404);
    await fails(resetRepPassword(x.ports, "tok-1", "00000000-0000-0000-0000-0000000008aa", {}), 404);
    await fails(setRepActive(x.ports, "tok-1", ID(3), { active: false }), 404);
    expect(x.w.passwords.has(ID(3))).toBe(false); expect(x.w.banned.size).toBe(0);
  });
  it("only rep accounts can be managed (not other heads, not admins)", async () => {
    await fails(resetRepPassword(x.ports, "tok-1", ID(4), {}), 404);
    await fails(setRepActive(x.ports, "tok-1", ID(1), { active: false }), 404);
  });
  it("an admin can manage any team's rep", async () => {
    await resetRepPassword(x.ports, "tok-4", ID(3), {});
    expect(x.w.passwords.has(ID(3))).toBe(true);
  });
  it("a rep cannot manage anyone", async () => {
    await fails(resetRepPassword(x.ports, "tok-2", ID(5), {}), 403);
    await fails(setRepActive(x.ports, "tok-2", ID(5), { active: false }), 403);
  });
  it("deactivates and reactivates", async () => {
    expect(await setRepActive(x.ports, "tok-1", ID(2), { active: false })).toEqual({ active: false }); expect(x.w.banned.has(ID(2))).toBe(true);
    await setRepActive(x.ports, "tok-1", ID(2), { active: true }); expect(x.w.banned.has(ID(2))).toBe(false);
    await fails(setRepActive(x.ports, "tok-1", ID(2), { active: "no" }), 400);
  });
});

describe("generatePassword", () => {
  it("is random, the right length, and avoids look-alike characters", () => {
    const a = generatePassword(), b = generatePassword();
    expect(a).not.toBe(b); expect(a).toMatch(/^[a-km-zA-HJ-NP-Z2-9]{12}$/);
  });
});

describe("HTTP handler", () => {
  let server: Server; let base: string; let logged: string[]; let x: ReturnType<typeof world>;
  beforeEach(async () => {
    x = world(); logged = [];
    const h = createAdminHandler(x.ports, (_l, m, f) => logged.push(JSON.stringify([m, f])));
    server = createServer((req, res) => { void h(req, res).then((s) => { if (!s) res.writeHead(404).end(); }); });
    await new Promise<void>((r) => server.listen(0, r));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    return () => new Promise<void>((r) => server.close(() => r()));
  });
  const post = (path: string, body: unknown, token?: string) =>
    fetch(base + path, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });

  it("creates a rep over HTTP, never caches, and never logs the email or password", async () => {
    const res = await post("/admin/reps", { email: "secret@x.in", displayName: "Secret Person" }, "tok-1");
    const out = await res.json() as { id: string; password: string };
    expect(res.status).toBe(201); expect(res.headers.get("cache-control")).toBe("no-store");
    const all = logged.join(" ");
    expect(all).toContain(out.id); expect(all).not.toContain(out.password); expect(all).not.toContain("secret@x.in"); expect(all).not.toContain("Secret Person");
  });
  it("401 without a token, 403 for a rep, 404 for unknown routes, 405 for GET", async () => {
    expect((await post("/admin/reps", { email: "a@b.in", displayName: "Asha" })).status).toBe(401);
    expect((await post("/admin/reps", { email: "a@b.in", displayName: "Asha" }, "tok-2")).status).toBe(403);
    expect((await post("/admin/reps/not-a-uuid/reset-password", {}, "tok-1")).status).toBe(404);
    expect((await fetch(base + "/admin/reps")).status).toBe(405);
    expect((await fetch(base + "/other")).status).toBe(404);
  });
  it("reset-password and active routes work", async () => {
    expect((await post(`/admin/reps/${ID(2)}/reset-password`, {}, "tok-1")).status).toBe(200);
    expect((await post(`/admin/reps/${ID(2)}/active`, { active: false }, "tok-1")).status).toBe(200);
    expect((await post(`/admin/reps/${ID(3)}/active`, { active: false }, "tok-1")).status).toBe(404);
  });
  it("rejects invalid JSON", async () => {
    const res = await fetch(base + "/admin/reps", { method: "POST", headers: { authorization: "Bearer tok-1" }, body: "{nope" });
    expect(res.status).toBe(400);
  });
});
