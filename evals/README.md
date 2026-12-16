# Scoring evals

`cases/*.json` are transcripts with expected outcomes. **The three cases here are synthetic**, written to exercise the pipeline. They are not evidence that scoring works on real calls. Add real, consented, hand-checked transcripts (set `"synthetic": false`) before relying on the result.

Run (needs `ANTHROPIC_API_KEY`; each run spends real money, roughly cents per case):

    pnpm --filter @sr/worker eval

A case passes when ALL of these hold:
- `rep_speaker` equals the expected speaker.
- `overall` falls inside `expect.overall` [min, max].
- At least one verified flag of every kind in `expect.flag_kinds`, and none of `expect.no_flag_kinds`.
- Every stored flag quote is verbatim in its cited segment (enforced by the validator, reported here).

**Proposed threshold (needs your agreement): at least 80% of cases pass, and 100% of stored flags verified.** The plan says "the agreed threshold": change it in `THRESHOLD` in `apps/worker/src/evals/run.ts` once agreed.
