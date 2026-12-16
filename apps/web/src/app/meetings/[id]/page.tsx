import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { isMissingAudio, transcriptSegmentSchema, type MeetingStatus } from "@sr/shared";
import { profileQuery, requireUser, toMe } from "@/lib/session";
import { formatClock, formatIst, isStatus, scoreTone, statusInfo, storedScore } from "@/lib/view";
import { Icon } from "@/components/icons";
import { NotForReps, Shell } from "@/components/Shell";
import { Alert, Avatar, Badge, Card, ScoreRing } from "@/components/ui";
import { formatCoords, formPairs, mapsLink, recordingState } from "@/lib/reports";
import { ClipButton } from "./ClipButton";
import { NoteForm } from "./NoteForm";

interface MeetingRow {
  id: string; type: string; status: string; started_at: string; failure_reason: string | null; start_lat: number | null; start_lng: number | null; client_form: Record<string, unknown> | null;
  client: { name: string } | null; project: { name: string } | null; rep: { display_name: string | null } | null;
}
const KIND: Record<string, string> = { strength: "Strength", gap: "Missed opportunity", compliance: "Compliance risk" };
const TYPE: Record<string, string> = { site_visit: "Site visit", sample_flat: "Sample flat", office: "Office" };
const segments = z.array(transcriptSegmentSchema);

export default async function MeetingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const { db, userId } = await requireUser();

  // One parallel batch (a round trip to the database costs far more than the work in it).
  const [{ data: prof }, { data: m }, { data: scoreRows }, { data: tr }, { data: rec }, { data: notes }] = await Promise.all([
    profileQuery(db, userId),
    db.from("meetings")
      .select("id,type,status,started_at,failure_reason,start_lat,start_lng,client_form,client:clients(name),project:projects(name),rep:profiles!rep_id(display_name)")
      .eq("id", id).maybeSingle(),
    db.from("scores").select("overall,summary,rep_speaker,model,areas,flags,coaching,quality").eq("meeting_id", id).limit(1),
    db.from("transcripts").select("segments").eq("meeting_id", id).maybeSingle(),
    db.from("recordings").select("normalized_path,duration_seconds").eq("meeting_id", id).maybeSingle(),
    db.from("coaching_notes").select("id,body,created_at,author:profiles!author_id(display_name)").eq("meeting_id", id).order("created_at", { ascending: false }),
  ]);
  const me = toMe(userId, prof);
  if (me.role === "rep") return <NotForReps name={me.name} />;
  if (!m) notFound();                                   // not found or not visible under RLS: same answer
  const meeting = m as unknown as MeetingRow;
  const status = (isStatus(meeting.status) ? meeting.status : "logged") as MeetingStatus;
  const missing = isMissingAudio({ status, started_at: new Date(meeting.started_at) });
  const badge = statusInfo(status, missing);

  const parsed = scoreRows?.[0] ? storedScore.safeParse(scoreRows[0]) : null;
  const score = parsed?.success ? parsed.data : null;
  const segs = tr ? segments.safeParse(tr.segments) : null;
  const transcript = segs?.success ? segs.data : [];
  const hasAudio = Boolean(rec?.normalized_path);
  const duration = rec?.duration_seconds === null || rec?.duration_seconds === undefined ? null : Number(rec.duration_seconds);
  const noteRows = (notes ?? []) as unknown as { id: string; body: string; created_at: string; author: { display_name: string | null } | null }[];

  const rep = meeting.rep?.display_name ?? "Rep";
  const link = mapsLink(meeting.start_lat, meeting.start_lng);
  const form = formPairs(meeting.client_form ?? {});

  return (
    <Shell name={me.name} role={me.role} title={meeting.client?.name ?? "Meeting"}
      subtitle={`${meeting.project?.name ?? "-"} · ${TYPE[meeting.type] ?? meeting.type} · ${formatIst(meeting.started_at)}`}
      actions={<Badge tone={badge.tone}>{badge.label}</Badge>}>
      <Link href="/meetings" className="crumb"><Icon name="arrow" size={15} />All meetings</Link>

      {missing && <Alert>No audio was uploaded for this meeting. Ask the rep to attach the recording from the app.</Alert>}
      {status === "logged" && !missing && <Alert tone="neutral" icon="clock">Waiting for the rep to upload the recording.</Alert>}
      {status === "failed" && <Alert>Processing failed: {meeting.failure_reason ?? "unknown reason"}</Alert>}
      {status !== "logged" && status !== "failed" && status !== "scored" && <Alert tone="ok" icon="clock">This meeting is being processed ({badge.label.toLowerCase()}). Refresh in a minute.</Alert>}
      {status === "scored" && !score && <Alert>This score could not be displayed because its data is malformed.</Alert>}

      <div className="grid">
        <div className="stack">
          {score && (<>
            <Card>
              <div className="hero">
                <ScoreRing value={score.overall} />
                <div className="txt">
                  <h2 style={{ marginBottom: 8 }}>Pitch summary</h2>
                  {score.summary && <p>{score.summary}</p>}
                  <span className="muted small">{score.rep_speaker ? `Rep identified as ${score.rep_speaker} · ` : ""}scored by {score.model}</span>
                  {(score.quality.warnings?.length ?? 0) > 0 && <p className="error" style={{ margin: "8px 0 0" }}>Transcript warning: {score.quality.warnings?.join("; ")}.</p>}
                </div>
              </div>
            </Card>

            <Card title="Checklist">
              {score.areas.map((a) => (
                <div className="area" key={a.id}>
                  <div className="head"><span>{a.label}</span><span className={`score ${scoreTone(a.score * 10)}`}>{a.score}/10</span></div>
                  <div className="bar" style={{ margin: "2px 0 8px" }}><i className={scoreTone(a.score * 10)} style={{ width: `${a.score * 10}%` }} /></div>
                  <span className="muted">{a.reasoning}</span>
                </div>
              ))}
            </Card>

            <Card title="Key moments" action={hasAudio ? <span className="muted small">Click a time to hear it</span> : undefined}>
              {score.flags.length === 0 && <span className="muted">No flagged moments.</span>}
              {score.flags.map((f, i) => (
                <div className={`flag ${f.kind}`} key={i}>
                  <div className="meta"><b>{KIND[f.kind]}</b><span className="muted">{formatClock(f.timestamp)} · {f.speaker}</span>
                    {hasAudio && <ClipButton meetingId={id} at={f.timestamp} duration={duration} />}</div>
                  <div className="quote">“{f.quote}”</div>
                  <div className="note">{f.note}</div>
                </div>
              ))}
              {(score.quality.droppedFlags ?? 0) > 0 && <p className="muted small" style={{ marginBottom: 0 }}>{score.quality.droppedFlags} AI flag(s) were hidden because their quote could not be verified in the transcript.</p>}
            </Card>

            {score.coaching.length > 0 && (
              <Card title="Suggested coaching"><ul style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 6 }}>{score.coaching.map((c, i) => <li key={i}>{c.suggestion}</li>)}</ul></Card>
            )}
          </>)}

          {transcript.length > 0 && (
            <Card title="Transcript" action={<span className="muted small">{transcript.length} segments</span>}>
              <div className="chat">
                {transcript.map((s, i) => (
                  <div className={`bubble ${score?.rep_speaker === s.speaker ? "rep" : "other"}`} key={i}>
                    <div className="who">{s.speaker}{score?.rep_speaker === s.speaker ? " · Rep" : ""}
                      {hasAudio ? <ClipButton meetingId={id} at={s.start} duration={duration} /> : <span>{formatClock(s.start)}</span>}</div>
                    {s.text}
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>

        <div className="stack">
          <Card title="Meeting details">
            <dl className="kv">
              <dt>Rep</dt><dd><span className="person"><Avatar name={rep} size={26} />{rep}</span></dd>
              <dt>Location</dt><dd>{link && meeting.start_lat !== null && meeting.start_lng !== null ? <a href={link} target="_blank" rel="noopener noreferrer">{formatCoords(meeting.start_lat, meeting.start_lng)}</a> : <span className="muted">Not captured</span>}</dd>
              <dt>Recording</dt><dd><Badge tone={recordingState({ status, submitted: status !== "logged", missing }).tone}>{recordingState({ status, submitted: status !== "logged", missing }).label}</Badge></dd>
            </dl>
            {form.length > 0 && <div style={{ marginTop: 14 }}><div className="muted small" style={{ marginBottom: 4 }}>Post-meeting form</div>{form.map((p) => <span className="pill" key={p.label}><b>{p.label}:</b> {p.value}</span>)}</div>}
          </Card>
          <Card title="Coaching notes">
            {noteRows.length === 0 && <span className="muted">No notes yet.</span>}
            {noteRows.map((n) => (
              <div className="note-item" key={n.id}><div>{n.body}</div><span className="muted small">{n.author?.display_name ?? "Sales head"} · {formatIst(n.created_at)}</span></div>
            ))}
            <NoteForm meetingId={id} />
          </Card>
        </div>
      </div>
    </Shell>
  );
}
