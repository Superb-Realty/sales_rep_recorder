import type { Pool } from "pg";
import { z } from "zod";
import type { JobMessage, Queue } from "../ports";

const msgSchema = z.object({ job: z.enum(["normalize", "transcribe", "score"]), meeting_id: z.string().uuid() }).passthrough();
export interface Delivery { msgId: number; readCount: number; raw: unknown }

export function createQueue(pool: Pool, name: string) {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error("invalid queue name");
  const table = `q_${name}`;
  const queue: Queue = {
    /** Idempotent: no new message when an identical one is still pending (rule 6). */
    async send(msg: JobMessage) {
      await pool.query(`select pgmq.send($1, $2::jsonb) where not exists (select 1 from pgmq.${table} where message @> $2::jsonb)`, [name, JSON.stringify(msg)]);
    },
  };
  return {
    queue,
    async read(visibilitySeconds: number, qty: number): Promise<Delivery[]> {
      const r = await pool.query("select msg_id, read_ct, message from pgmq.read($1, $2, $3)", [name, visibilitySeconds, qty]);
      return r.rows.map((x) => ({ msgId: Number(x.msg_id), readCount: Number(x.read_ct), raw: x.message as unknown }));
    },
    async archive(msgId: number) { await pool.query("select pgmq.archive($1, $2::bigint)", [name, msgId]); },
    async retryIn(msgId: number, seconds: number) { await pool.query("select pgmq.set_vt($1, $2::bigint, $3)", [name, msgId, seconds]); },
    parse: (raw: unknown): JobMessage => msgSchema.parse(raw),
  };
}
