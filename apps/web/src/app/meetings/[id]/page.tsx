import { Fragment } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { isMissingAudio, transcriptSegmentSchema, type MeetingStatus } from "@sr/shared";
import { profileQuery, requireUser, toMe } from "@/lib/session";
import { formatClock, formatIst, isStatus, scoreTone, statusInfo, storedScore } from "@/lib/view";
import { Nav } from "@/components/Nav";
import { NotForReps } from "@/components/Shell";
import { ClipButton } from "./ClipButton";
import { NoteForm } from "./NoteForm";

interface MeetingRow {
  id: string; type: string; status: string; started_at: string; failure_reason: string | null; client_form: Record<string, unknown> | null;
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
      .select("id,type,status,started_at,failure_reason,client_form,client:clients(name),project:projects(name),rep:profiles!rep_id(display_name)")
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

  return (
    <div className="shell">
      <div className="top"><Nav /></div>
      <p><Link href="/meetings">← All meetings</Link></p>
      <div className="top">
        <div>
          <h1>{meeting.client?.name ?? "Meeting"}</h1>
          <span className="muted">{meeting.project?.name} · {TYPE[meeting.type] ?? meeting.type} · {formatIst(meeting.started_at)} · {meeting.rep?.display_name ?? "Rep"}</span>
        </div>
        <span className={`badge ${badge.tone}`}>{badge.label}</span>
      </div>

      {missing && <div className="banner">No audio was uploaded for this meeting. Ask the rep to attach the recording from the app.</div>}
      {status === "logged" && !missing && <div className="card muted">Waiting for the rep to upload the recording.</div>}
      {status === "failed" && <div className="banner">Processing failed: {meeting.failure_reason ?? "unknown reason"}</div>}
      {status !== "logged" && status !== "failed" && status !== "scored" && <div className="card muted">This meeting is being processed ({badge.label.toLowerCase()}). Refresh in a minute.</div>}
      {status === "scored" && !score && <div className="banner">This score could not be displayed because its data is malformed.</div>}

      <div className="grid" style={{ marginTop: 16 }}>
        <div className="stack">
          {score && (<>
            <div className="card">
              <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
                <div className="big"><span className={`score ${scoreTone(score.overall)}`}>{Math.round(score.overall)}</span> <small>/ 100</small></div>
                <span className="muted">{score.rep_speaker ? `Rep identified as ${score.rep_speaker} · ` : ""}{score.model}</span>
              </div>
              {score.summary && <p>{score.summary}</p>}
              {(score.quality.warnings?.length ?? 0) > 0 && <p className="error">Transcript warning: {score.quality.warnings?.join("; ")}.</p>}
            </div>

            <div className="card">
              <h2>Checklist</h2>
              {score.areas.map((a) => (
                <div className="area" key={a.id}>
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <b>{a.label}</b><span className={`score ${scoreTone(a.score * 10)}`}>{a.score}/10</span>
                  </div>
                  <div className="bar"><i style={{ width: `${a.score * 10}%` }} /></div>
                  <span className="muted">{a.reasoning}</span>
                </div>
              ))}
            </div>

            <div className="card">
              <h2>Key moments</h2>
              {score.flags.length === 0 && <span className="muted">No flagged moments.</span>}
              {score.flags.map((f, i) => (
                <div className={`flag ${f.kind}`} key={i}>
                  <div className="row"><b>{KIND[f.kind]}</b><span className="muted">{formatClock(f.timestamp)} · {f.speaker}</span>
                    {hasAudio && <ClipButton meetingId={id} at={f.timestamp} duration={duration} />}</div>
                  <div className="quote">“{f.quote}”</div>
                  <div>{f.note}</div>
                </div>
              ))}
              {(score.quality.droppedFlags ?? 0) > 0 && <p className="muted">{score.quality.droppedFlags} AI flag(s) were hidden because their quote could not be verified in the transcript.</p>}
            </div>

            {score.coaching.length > 0 && (
              <div className="card"><h2>Suggested coaching</h2>
                <ul>{score.coaching.map((c, i) => <li key={i}>{c.suggestion}</li>)}</ul></div>
            )}
          </>)}

          {transcript.length > 0 && (
            <div className="card">
              <h2>Transcript</h2>
              {transcript.map((s, i) => (
                <div className={`seg ${score?.rep_speaker === s.speaker ? "rep" : ""}`} key={i}>
                  <span className="t muted">{hasAudio ? <ClipButton meetingId={id} at={s.start} duration={duration} /> : formatClock(s.start)}</span>
                  <span className="who">{s.speaker}</span><span>{s.text}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="stack">
          <div className="card">
            <h2>Coaching notes</h2>
            {noteRows.length === 0 && <span className="muted">No notes yet.</span>}
            {noteRows.map((n) => (
              <div className="note" key={n.id}><div>{n.body}</div><span className="muted">{n.author?.display_name ?? "Sales head"} · {formatIst(n.created_at)}</span></div>
            ))}
            <NoteForm meetingId={id} />
          </div>
          {meeting.client_form && Object.keys(meeting.client_form).length > 0 && (
            <div className="card"><h2>Post-meeting form</h2>
              <dl className="kv">{Object.entries(meeting.client_form).map(([k, v]) => (<Fragment key={k}><dt>{k.replace(/_/g, " ")}</dt><dd>{String(v)}</dd></Fragment>))}</dl></div>
          )}
        </div>
      </div>
    </div>
  );
}
