import { z } from "zod";
import { normalizePhone, postMeetingForm, validateDraft, type MeetingDraft, type PostMeetingForm } from "@sr/shared";
import { supabase } from "../../lib/supabase";

const clientRow = z.object({ id: z.string(), name: z.string(), phone: z.string() });
const projectRow = z.object({ id: z.string(), name: z.string() });
const meetingRow = z.object({
  id: z.string(), team_id: z.string(), status: z.string(), type: z.string(), started_at: z.string(),
  ended_at: z.string().nullable(), start_place: z.string().nullable(), client_form: z.record(z.string(), z.unknown()),
  clients: z.object({ id: z.string(), name: z.string(), phone: z.string() }).nullable(), projects: z.object({ name: z.string() }).nullable(),
});
export type ClientRow = z.infer<typeof clientRow>;
export type ProjectRow = z.infer<typeof projectRow>;
export type MeetingListRow = z.infer<typeof meetingRow>;

function must<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error || r.data === null) throw new Error(r.error?.message ?? "No data");
  return r.data;
}

export async function listClients(): Promise<ClientRow[]> {
  return z.array(clientRow).parse(must(await supabase.from("clients").select("id,name,phone").order("name")));
}
/** Only the projects the sales head assigned to this rep. */
export async function listProjects(): Promise<ProjectRow[]> {
  const r = must(await supabase.from("rep_projects").select("projects(id,name)"));
  const rows = z.array(z.object({ projects: projectRow.nullable() })).parse(r);
  return rows.flatMap((x) => (x.projects ? [x.projects] : [])).sort((p, q) => p.name.localeCompare(q.name));
}
const MEETING_SELECT = "id,team_id,status,type,started_at,ended_at,start_place,client_form,clients(id,name,phone),projects(name)";
export async function listMyMeetings(): Promise<MeetingListRow[]> {
  const r = await supabase.from("meetings").select(MEETING_SELECT).order("started_at", { ascending: false }).limit(50);
  return z.array(meetingRow).parse(must(r));
}
/** The signed-in rep's meetings with one client (RLS keeps this to the rep's own meetings). */
export async function listClientMeetings(clientId: string): Promise<MeetingListRow[]> {
  const r = await supabase.from("meetings").select(MEETING_SELECT).eq("client_id", clientId).order("started_at", { ascending: false }).limit(100);
  return z.array(meetingRow).parse(must(r));
}

async function myContext(): Promise<{ userId: string; teamId: string; orgId: string }> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("Not signed in");
  const p = must(await supabase.from("profiles").select("team_id, teams(regions(org_id))").eq("id", u.user.id).single());
  const parsed = z.object({ team_id: z.string(), teams: z.object({ regions: z.object({ org_id: z.string() }) }) }).parse(p);
  return { userId: u.user.id, teamId: parsed.team_id, orgId: parsed.teams.regions.org_id };
}

/** Creates (or reuses by phone) a client, then the meeting with consent_at. Status stays `logged`. */
export async function logMeeting(draft: MeetingDraft, gps: { lat: number; lng: number; place: string | null } | null): Promise<string> {
  const errs = validateDraft(draft);
  if (errs.length) throw new Error(errs.join("; "));
  const ctx = await myContext();
  let clientId = draft.clientId;
  if (!clientId && draft.newClient) {
    const phone = normalizePhone(draft.newClient.phone);
    if (!phone) throw new Error("Invalid phone");
    const existing = await supabase.from("clients").select("id").eq("phone", phone).maybeSingle();
    if (existing.data) clientId = existing.data.id as string;
    else {
      const c = must(await supabase.from("clients").insert({
        team_id: ctx.teamId, org_id: ctx.orgId, name: draft.newClient.name.trim(), phone,
        lead_source: draft.newClient.lead_source ?? null,
      }).select("id").single());
      clientId = z.object({ id: z.string() }).parse(c).id;
    }
  }
  const m = must(await supabase.from("meetings").insert({
    team_id: ctx.teamId, rep_id: ctx.userId, client_id: clientId, project_id: draft.projectId,
    type: draft.type, consent_at: new Date().toISOString(),
    start_lat: gps?.lat ?? null, start_lng: gps?.lng ?? null, start_place: gps?.place ?? null,
  }).select("id").single());
  return z.object({ id: z.string() }).parse(m).id;
}

export async function savePostMeetingForm(meetingId: string, form: PostMeetingForm): Promise<void> {
  const parsed = postMeetingForm.parse(form);
  const r = await supabase.from("meetings")
    .update({ client_form: parsed, ended_at: new Date().toISOString() }).eq("id", meetingId).select("id");
  if (r.error) throw new Error(r.error.message);
  // RLS lets a rep edit a meeting only while it is still "logged"; otherwise the update silently matches 0 rows.
  if (!r.data || r.data.length === 0) throw new Error("This form can no longer be saved because the meeting has moved past the logged stage.");
}
