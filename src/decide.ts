/**
 * A tiny client for DECISION models: models that score closed questions
 * (yes/no, pick one, rate on a scale) and return a probability per answer,
 * instead of writing text. Not a library; just enough for the measure and
 * the demo, with fetch and nothing else.
 *
 * Default: Ollama's native decision endpoint (POST /v1/systemone, Ollama
 * 0.40+) with a small open decision model (`laya`, 421M, Apache-2.0):
 *
 *   ollama pull laya
 *
 * Optional, one hosted option: DECISIONS_BACKEND=google with
 * GOOGLE_GENERATIVE_AI_API_KEY uses Google's Decisions API, which takes the
 * same three question types. Use whichever decision system suits you; the
 * patterns in DECISIONS.md don't depend on the vendor.
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from "node:fs";

/** One closed question. The model never sees the key, only the text. */
export type DecisionQuestion =
  | {
      type: "noul"; // yes/no
      instructions: string;
      /** What counts as yes, and what counts as no. */
      criteria?: { true: string; false: string };
    }
  | {
      type: "choice"; // pick one
      instructions: string;
      /** option key → what that option means */
      criteria: Record<string, string>;
    }
  | {
      type: "score"; // rate on a scale
      instructions: string;
      /** level descriptions, lowest first */
      criteria: string[];
    };

export type DecisionAnswer =
  | { type: "noul"; noul: number }
  | { type: "choice"; choice: string; probabilities: Record<string, number>; confidence: number }
  | { type: "score"; score: number; probabilities: Record<string, number>; confidence: number };

export interface DecisionResult {
  answers: Record<string, DecisionAnswer>;
  ms: number;
}

export interface Decider {
  readonly label: string;
  /** Score every question against one input, in one call. */
  decide(input: string, questions: Record<string, DecisionQuestion>): Promise<DecisionResult>;
  /** Call once after a run succeeds. A recording decider saves its fixture here, and only here. */
  finish?(): void;
}

/** Probability of "yes" for a yes/no answer (0.5 when it's missing). */
export function pYes(a: DecisionAnswer | undefined): number {
  return a?.type === "noul" ? a.noul : 0.5;
}

// ─── Ollama (local, default) ─────────────────────────────────────────────

export class OllamaDecider implements Decider {
  readonly label: string;
  constructor(
    readonly model = process.env.DECISION_MODEL ?? "laya",
    private readonly baseUrl = process.env.OLLAMA_URL ?? "http://127.0.0.1:11434",
  ) {
    this.label = `ollama ${this.model}`;
  }

  async decide(input: string, questions: Record<string, DecisionQuestion>): Promise<DecisionResult> {
    const t0 = Date.now();
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/v1/systemone`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: this.model, state: input, questions }),
      });
    } catch (e) {
      throw new Error(
        `cannot reach Ollama at ${this.baseUrl}\n` +
        `      Start it with:  ollama serve\n` +
        `      Pull the model: ollama pull ${this.model}\n` +
        `      Or drop --live to run against recorded output.\n` +
        `      (underlying: ${(e as Error).message})`,
      );
    }
    if (res.status === 404) {
      const body = await res.text();
      throw new Error(
        /model/i.test(body)
          ? `Ollama has no model "${this.model}". Pull it:  ollama pull ${this.model}`
          : `This Ollama has no decision endpoint (/v1/systemone). It needs Ollama 0.40 or later:  ollama --version`,
      );
    }
    if (!res.ok) throw new Error(`ollama ${res.status}: ${await res.text()}`);
    const body = (await res.json()) as { answers: Record<string, DecisionAnswer> };
    return { answers: body.answers, ms: Date.now() - t0 };
  }
}

// ─── Google (hosted, optional) ───────────────────────────────────────────
// Same question types; the request names the input `input` instead of
// `state`, and a yes/no question's criteria use true_description /
// false_description. A safety-blocked input comes back as HTTP 400.

export class GoogleDecider implements Decider {
  readonly label: string;
  constructor(
    private readonly apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY ?? "",
    readonly model = process.env.DECISION_MODEL ?? "gemini-decision-1",
  ) {
    if (!this.apiKey) throw new Error("GOOGLE_GENERATIVE_AI_API_KEY is not set");
    this.label = `google ${this.model}`;
  }

  async decide(input: string, questions: Record<string, DecisionQuestion>): Promise<DecisionResult> {
    const t0 = Date.now();
    const mapped = Object.fromEntries(
      Object.entries(questions).map(([k, q]) => [
        k,
        q.type === "noul" && q.criteria
          ? { type: "noul", instructions: q.instructions, criteria: { true_description: q.criteria.true, false_description: q.criteria.false } }
          : q,
      ]),
    );
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/decisions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": this.apiKey },
      body: JSON.stringify({ model: this.model, input, questions: mapped }),
    });
    if (!res.ok) throw new Error(`google decisions ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const body = (await res.json()) as { answers: Record<string, DecisionAnswer> };
    return { answers: body.answers, ms: Date.now() - t0 };
  }
}

/** The decider the environment asks for: Ollama unless DECISIONS_BACKEND=google. */
export function liveDecider(): Decider {
  return process.env.DECISIONS_BACKEND === "google" ? new GoogleDecider() : new OllamaDecider();
}

// ─── Replay / record (for the demo) ──────────────────────────────────────
// Same contract as src/llm.ts: with no flags a demo replays answers recorded
// from a real model (fixtures/<name>.json says which model and when);
// --live asks your model; --live --record saves the answers as the new
// recording. Nothing is typed in by hand.

interface DecisionRecording {
  model: string;
  recordedAt: string;
  calls: { input: string; questions: Record<string, DecisionQuestion>; answers: Record<string, DecisionAnswer> }[];
}

const decisionFixture = (name: string) => `fixtures/${name}.json`;
const callKey = (input: string, questions: Record<string, DecisionQuestion>) => JSON.stringify([input, questions]);

class ReplayDecider implements Decider {
  readonly label: string;
  private readonly byKey = new Map<string, Record<string, DecisionAnswer>>();
  private readonly found: boolean;
  constructor(private readonly name: string) {
    this.found = existsSync(decisionFixture(name));
    if (!this.found) { this.label = "replay (no recording yet)"; return; }
    const rec = JSON.parse(readFileSync(decisionFixture(name), "utf8")) as DecisionRecording;
    for (const c of rec.calls) this.byKey.set(callKey(c.input, c.questions), c.answers);
    this.label = `replay: real answers from ${rec.model}, recorded ${rec.recordedAt.slice(0, 10)}`;
  }
  async decide(input: string, questions: Record<string, DecisionQuestion>): Promise<DecisionResult> {
    if (!this.found) {
      throw new Error(`no recording at ${decisionFixture(this.name)}\n      Record one:  npm run demo:decide -- --live --record`);
    }
    const answers = this.byKey.get(callKey(input, questions));
    if (!answers) {
      throw new Error(`the recording in ${decisionFixture(this.name)} has no answer for this call ` +
        `(the demo changed since it was recorded)\n      Re-record:  npm run demo:decide -- --live --record`);
    }
    return { answers, ms: 0 };
  }
}

class RecordingDecider implements Decider {
  readonly label: string;
  private readonly rec: DecisionRecording;
  constructor(private readonly inner: Decider, private readonly name: string) {
    this.label = `${inner.label} (recording)`;
    this.rec = { model: inner.label.replace(/^\w+ /, ""), recordedAt: new Date().toISOString(), calls: [] };
  }
  // Answers collect in memory and go to a temporary file as they arrive;
  // the replay fixture is replaced only by finish(), after the whole run
  // succeeded. A failed or interrupted recording leaves the old fixture,
  // and the default replay, intact.
  async decide(input: string, questions: Record<string, DecisionQuestion>): Promise<DecisionResult> {
    const r = await this.inner.decide(input, questions);
    this.rec.calls.push({ input, questions, answers: r.answers });
    mkdirSync("fixtures", { recursive: true });
    writeFileSync(`${decisionFixture(this.name)}.partial`, JSON.stringify(this.rec, null, 2));
    return r;
  }
  finish(): void {
    renameSync(`${decisionFixture(this.name)}.partial`, decisionFixture(this.name));
  }
}

/** A demo's decider: replay by default, `--live` for your model, `--live --record` to save. */
export function demoDecider(name: string): Decider {
  if (!process.argv.includes("--live")) return new ReplayDecider(name);
  const live = liveDecider();
  return process.argv.includes("--record") ? new RecordingDecider(live, name) : live;
}
