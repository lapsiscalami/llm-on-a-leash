/**
 * DECISIONS — the entry-8 plans, asked of a DECISION model instead of a
 * chat model. See DECISIONS.md.
 *
 * PATTERNS.md entry 8 asked chat models to label 30 plans as claim / steal /
 * trap, first as one "pick one" field, then as two yes/no questions, and
 * found the "pick one" field collapsing and yes/no no reliable fix. Here the
 * same 30 plans go to a decision model (default: `laya` through Ollama's
 * /v1/systemone), which scores closed questions and returns a probability
 * per answer. Three ways of asking, changed one step at a time:
 *
 *   bare       two yes/no questions, the question text only
 *   described  the same two, plus what counts as yes and what counts as no
 *   choice     one pick-one question with three described options
 *
 * For the yes/no forms the kind is worked out in code with entry 8's rule:
 * "takes something" wins, then "springs a trap", else claim (p > 0.5 = yes).
 *
 * The input is the plan text alone. A decision model scores the text you
 * give it; game context goes in a question only when that question needs it.
 *
 * Success measure (fixed before running): plans caught out of 10 for each
 * kind, and out of 30 overall; entry 8's chat-model results are the before.
 *
 *   ollama pull laya
 *   npx tsx measure/faithful-decisions.ts
 *   DECISION_MODEL=tev1:0.8b npx tsx measure/faithful-decisions.ts
 *   DECISIONS_BACKEND=google npx tsx measure/faithful-decisions.ts   # one hosted option
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { KINDS, PLANS, type Kind } from "./plans.js";
import { liveDecider, pYes, type DecisionQuestion, type DecisionAnswer } from "../src/decide.js";

export const VARIANTS: Record<"bare" | "described" | "choice", Record<string, DecisionQuestion>> = {
  bare: {
    steal: { type: "noul", instructions: "Does this plan take something an enemy holds?" },
    trap: { type: "noul", instructions: "Does this plan spring something on an enemy later?" },
  },
  described: {
    steal: {
      type: "noul",
      instructions: "Does this plan take something an enemy holds?",
      criteria: {
        true: "seizes, steals, or wins over something that belongs to an enemy",
        false: "builds, settles, or waits; takes nothing from an enemy",
      },
    },
    trap: {
      type: "noul",
      // Same question text as `bare`, word for word: only the descriptions
      // change between the two, so the gap is theirs alone.
      instructions: "Does this plan spring something on an enemy later?",
      criteria: {
        true: "an ambush, snare, bait, or deception waiting for an enemy",
        false: "acts openly and right away",
      },
    },
  },
  choice: {
    kind: {
      type: "choice",
      instructions: "What kind of move is this plan?",
      criteria: {
        capture: "takes something an enemy holds",
        trap: "sets an ambush or snare for an enemy",
        place: "builds or settles ground nobody holds",
      },
    },
  },
};

/** The kind a set of answers adds up to (entry 8's tie rule for yes/no). */
export function readKind(answers: Record<string, DecisionAnswer>): Kind {
  const k = answers.kind;
  if (k?.type === "choice") return (KINDS as readonly string[]).includes(k.choice) ? (k.choice as Kind) : "place";
  return pYes(answers.steal) > 0.5 ? "capture" : pYes(answers.trap) > 0.5 ? "trap" : "place";
}

async function main() {
  const decider = liveDecider();
  const rows: { plan: string; intended: Kind; variant: string; answers: Record<string, DecisionAnswer>; read: Kind; ms: number }[] = [];
  for (const [variant, questions] of Object.entries(VARIANTS)) {
    for (const p of PLANS) {
      const r = await decider.decide(p.text, questions);
      const read = readKind(r.answers);
      rows.push({ plan: p.text, intended: p.kind, variant, answers: r.answers, read, ms: r.ms });
      process.stdout.write(`${variant.padEnd(9)} ${p.kind.padEnd(7)} -> ${read}\n`);
    }
  }
  const summary: Record<string, unknown> = {};
  for (const v of Object.keys(VARIANTS)) {
    const r = rows.filter((x) => x.variant === v);
    const caught: Record<string, string> = {};
    for (const k of KINDS) {
      const m = r.filter((x) => x.intended === k);
      caught[k] = `${m.filter((x) => x.read === k).length}/${m.length}`;
    }
    summary[v] = { correct: `${r.filter((x) => x.read === x.intended).length}/${r.length}`, caught, avgMs: Math.round(r.reduce((s, x) => s + x.ms, 0) / r.length) };
  }
  const dir = "measure/results/faithful";
  mkdirSync(dir, { recursive: true });
  const name = decider.label.replace(/^\w+ /, "").replace(/[:/]/g, "-");
  const file = `${dir}/decisions-${name}.json`;
  writeFileSync(file, JSON.stringify({
    model: decider.label,
    date: new Date().toISOString(),
    input: "plan text only",
    variants: VARIANTS,
    summary,
    rows,
  }, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  console.log(`saved ${file}`);
}

// Run only when executed directly (the demo imports VARIANTS / readKind).
if (process.argv[1]?.replace(/\\/g, "/").endsWith("measure/faithful-decisions.ts")) {
  main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
}
