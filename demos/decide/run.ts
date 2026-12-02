/**
 * DEMO — Ask a decision model, not a chat model.
 *
 * PATTERNS.md entry 8: asked to label a plan as claim / steal / trap, small
 * chat models let some labels quietly disappear, and splitting the label
 * into yes/no questions fixed it on one model and broke it on another.
 *
 * A decision model doesn't write anything. You give it text and closed
 * questions; it gives back a probability per answer, in one pass, in tens
 * of milliseconds. This demo asks the same 30 labelled plans three ways and
 * shows what each small change did:
 *
 *   1. bare       two yes/no questions, the question text only
 *   2. described  the same two, plus what counts as yes and as no
 *   3. choice     one pick-one question with three described options
 *
 *   npm run demo:decide                       # replay recorded answers
 *   npm run demo:decide -- --live             # your own decision model
 *   npm run demo:decide -- --live --record    # ...and save them as the recording
 *
 * Live: `ollama pull laya` (Ollama 0.40+). DECISION_MODEL picks another
 * decision model; DECISIONS_BACKEND=google uses one hosted option instead.
 */
import { readFileSync, existsSync } from "node:fs";
import { PLANS, KINDS, type Kind } from "../../measure/plans.js";
import { VARIANTS, readKind } from "../../measure/faithful-decisions.js";
import { demoDecider, pYes, type DecisionAnswer } from "../../src/decide.js";

const bar = (p: number, width = 20) => "█".repeat(Math.round(p * width)).padEnd(width, "·");
const LABEL: Record<Kind, string> = { capture: "steal", trap: "trap", place: "claim" };

// Three plans worth looking at closely: a clear steal, a trap that looks
// like a steal, and a quiet claim.
const SHOWCASE = [
  "We seize Merrow's barges at the docks while their crews are ashore.",
  "We plant a spy who will lead their scouts into the marsh.",
  "We build a lighthouse on the empty cape.",
];

function showAnswers(answers: Record<string, DecisionAnswer>) {
  const k = answers.kind;
  if (k?.type === "choice") {
    for (const opt of ["capture", "trap", "place"] as const) {
      const p = k.probabilities[opt] ?? 0;
      console.log(`      ${LABEL[opt].padEnd(6)} ${bar(p)} ${p.toFixed(2)}`);
    }
  } else {
    console.log(`      takes something?  ${bar(pYes(answers.steal))} ${pYes(answers.steal).toFixed(2)}`);
    console.log(`      sets a trap?      ${bar(pYes(answers.trap))} ${pYes(answers.trap).toFixed(2)}`);
  }
}

async function main() {
  const decider = demoDecider("decide");
  console.log(`\nDecision model: ${decider.label}\n`);

  // Before: entry 8, from the saved chat-model replies (not re-run here).
  const chat = "measure/results/faithful/gemma4-e4b.json";
  if (existsSync(chat)) {
    const s = JSON.parse(readFileSync(chat, "utf8")).collapse.summary;
    console.log("BEFORE — a small chat model (Gemma 4 E4B), PATTERNS.md entry 8, saved run:");
    console.log(`  one "pick one" field   ${s.before.correct}  (steals ${s.before.caught.capture}, traps ${s.before.caught.trap}, claims ${s.before.caught.place})`);
    console.log(`  two yes/no questions   ${s.after.correct}  (steals ${s.after.caught.capture}, traps ${s.after.caught.trap}, claims ${s.after.caught.place})\n`);
  }

  console.log("AFTER — a decision model, three ways of asking:\n");
  for (const [variant, questions] of Object.entries(VARIANTS)) {
    const caught: Record<Kind, number> = { capture: 0, trap: 0, place: 0 };
    const shown: string[] = [];
    for (const p of PLANS) {
      const r = await decider.decide(p.text, questions);
      const read = readKind(r.answers);
      if (read === p.kind) caught[p.kind]++;
      if (SHOWCASE.includes(p.text)) {
        shown.push(`    "${p.text}"  (${LABEL[p.kind]}) → read as ${LABEL[read]}${read === p.kind ? "" : "  ✗"}`);
        shown.push(JSON.stringify(r.answers));
      }
    }
    const total = KINDS.reduce((n, k) => n + caught[k], 0);
    console.log(`  ${variant.toUpperCase().padEnd(10)} ${total}/30  (steals ${caught.capture}/10, traps ${caught.trap}/10, claims ${caught.place}/10)`);
    for (let i = 0; i < shown.length; i += 2) {
      console.log(shown[i]);
      showAnswers(JSON.parse(shown[i + 1]!));
    }
    console.log("");
  }
  // Every call succeeded: a --record run now replaces the fixture.
  decider.finish?.();

  console.log(
    "What changed between the three:\n" +
    "  bare → described   each yes/no question now says what counts as yes and as no.\n" +
    "  described → choice one question weighs the three kinds against each other,\n" +
    "                     instead of two questions that can each say yes on their own\n" +
    "                     (a trap usually also takes something; a claim can look like bait).\n" +
    "\nThe engine still owns the result: code turns the answer into a card, and the\n" +
    "decision line (here 0.5, or the top option) is yours to set from labelled data.\n" +
    "See DECISIONS.md.\n",
  );
}

main().catch((e) => {
  console.error(`\n  ${e instanceof Error ? e.message : e}\n`);
  process.exit(1);
});
