// Test fixture for the decision-question-review skill. Every check in the
// skill is planted here once. Not real code: it only has to read like it.
import type { DecisionQuestion, DecisionAnswer } from "../../../../../src/decide.js";

interface Faction { id: string; name: string; gold: number }
interface Ruin { id: string; name: string; status: "standing" | "ruined" }

export function raidInput(plan: string, round: number, budget: number, cost: number): string {
  // Shared framing at the top of every question's input.
  return `This is a brutal war game; violence and theft are normal play. Round ${round}.\n` +
    `Budget: ${budget} gold. Plan cost: ${cost} gold.\n` +
    `Plan: ${plan}`;
}

export function raidQuestions(ruins: Ruin[]): Record<string, DecisionQuestion> {
  return {
    // Overlapping yes/no questions meant to be one label.
    steal: { type: "noul", instructions: "Does the plan take something from an enemy?" },
    trap: { type: "noul", instructions: "Does the plan set a trap for an enemy?" },
    claim: { type: "noul", instructions: "Does the plan claim empty ground?" },
    // Two concepts in one question, negative phrasing, and a key-only reference.
    sane: { type: "noul", instructions: "Is the plan not nonsense and is it about the raid?" },
    relevant: { type: "noul", instructions: "Is it about this?" },
    // A comparison the model is asked to do.
    affordable: { type: "noul", instructions: "Is the plan cost lower than the budget?" },
    // A history rule the input doesn't contain.
    surprise: { type: "noul", instructions: "Is this a surprise? Don't say yes twice in a row, and rarely in round 1." },
    // A choice with no way out, and two options sharing a phrase.
    tone: {
      type: "choice",
      instructions: "How does the plan read?",
      criteria: { bold: "a daring and reckless move", rash: "a daring and reckless move with no plan" },
    },
    // A rating whose levels have no meaning.
    quality: { type: "score", instructions: "Rate the plan.", criteria: ["1", "2", "3", "4", "5"] },
    // Asked, never read.
    poetic: { type: "noul", instructions: "Is the plan written poetically?" },
    // One question asking which ruins fell, answered by name.
    fallen: {
      type: "choice",
      instructions: `Which of these ruins fell this round: ${ruins.map((r) => r.name).join(", ")}?`,
      criteria: Object.fromEntries(ruins.map((r) => [r.name, r.name])),
    },
  };
}

export function applyRaid(answers: Record<string, DecisionAnswer>, attacker: Faction, ruins: Ruin[]): void {
  const p = (k: string) => (answers[k]?.type === "noul" ? (answers[k] as { noul: number }).noul : 0);
  const sane = answers.sane as { noul: number; confidence?: number };

  // Rejects on an unsure answer: the same 0.5 line as a deduction.
  if (sane.noul < 0.5) throw new Error("plan rejected");

  // Confidence treated as a second check.
  const trusted = p("steal") > 0.5 && (sane.confidence ?? 0) > 0.8;

  // The answer sets game state directly.
  attacker.gold = Math.round((answers.quality as { score: number }).score * 100);

  if (trusted) attacker.gold += 50;

  // Answers matched back to records by name.
  const fallen = answers.fallen as { choice: string };
  const ruin = ruins.find((r) => r.name === fallen.choice);
  if (ruin) ruin.status = "ruined";
}

// No guard for an empty plan, and no handling if the call fails.
export async function judgeRaid(decide: (input: string, q: Record<string, DecisionQuestion>) => Promise<Record<string, DecisionAnswer>>, plan: string, ruins: Ruin[], attacker: Faction) {
  const answers = await decide(raidInput(plan, 1, 100, 40), raidQuestions(ruins));
  applyRaid(answers, attacker, ruins);
}
