"use client";
import { useActionState, useEffect, useRef } from "react";
import { addNote } from "./actions";

export function NoteForm({ meetingId }: { meetingId: string }) {
  const [state, action, pending] = useActionState(addNote, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok) ref.current?.reset(); }, [state]);
  return (
    <form ref={ref} action={action} style={{ display: "grid", gap: 10, marginTop: 14 }}>
      <input type="hidden" name="meetingId" value={meetingId} />
      <textarea name="body" rows={3} maxLength={2000} placeholder="Add a coaching note for the rep…" style={{ resize: "vertical" }} />
      {state?.error && <span className="error" role="alert">{state.error}</span>}
      <div><button disabled={pending}>{pending ? "Saving…" : "Add note"}</button></div>
    </form>
  );
}
