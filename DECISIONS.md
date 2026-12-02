# Decision models: a field guide

Some of the tasks we give an LLM in a game don't require text generation. *Is this plan a steal, a trap or a claim? Does this answer fit the world? Should this text be blocked?* These are closed questions. A chat model generates an answer that we then need to parse. A **decision model** answers these questions directly: given text and a set of closed questions (yes/no, pick one, rate on a scale), it returns a **probability per answer** in a single pass, without generating text.

This changes what we can build. We get probabilities we can evaluate against thresholds, consistent results in our tests, and response times that can be measured in tens of milliseconds. The design contract remains the same ([PATTERNS.md entry 0](PATTERNS.md#0-decide-what-the-model-is-allowed-to-decide)): the decision model answers the question; the game determines what to do with the answer.

This guide extends [PATTERNS.md](PATTERNS.md), focusing specifically on decision models (entry 11). The evidence labels are the same:

- **Reproduced here**: tested in this repo. `npm run report` prints the numbers from saved answers (section 11), and `npm run measure:decisions` re-runs the tests using your own decision model.
- **Measured in NextOath, not reproduced here**: results from the game's own before/after harness, on a hosted decision endpoint. These measurements are not reproducible using this repository alone.
- **Experience**: observed in development or production, but not formally measured.

## Try it

```bash
ollama pull laya          # a 421M open decision model, ~844 MB, Apache-2.0 (Ollama 0.40+)
npm run demo:decide       # replays recorded answers; add -- --live for your own model
```

Ollama serves decision models on its own endpoint (`POST /v1/systemone`), separate from chat. `src/decide.ts` is a small client for it. Other open decision models can be used through the same endpoint (`DECISION_MODEL=...`). Setting `DECISIONS_BACKEND=google` uses Google's hosted Decisions API, which supports the same three question types. The patterns below are intended to be independent of the model and provider.

---

## D1. Ask a decision model, not a chat model, for a closed answer

**Symptom.** A chat model labels plans as steal / trap / claim, and one label quietly stops appearing ([entry 8](PATTERNS.md#8-watch-pick-one-fields-collapse)). Splitting the label into yes/no questions fixed it on one model and broke it on another.

**Fix.** Send closed questions to a model designed to answer them. For classification, provide a single question with a description of each possible answer. Select the highest-probability answer or apply a minimum probability threshold.

**Check.** Evaluate both models against the same labelled test set and compare accuracy per classification.

*Evidence: **reproduced here**. The same 30 labelled plans as entry 8 (10 each). Correctly classified plans:*

| | Steals | Traps | Claims | Total |
|---|---|---|---|---|
| Chat model: Gemma 4 E4B, yes/no (its better form) | 8 | 5 | 10 | 23 of 30 |
| Chat model: Gemma 4 E2B, "pick one" (best chat result in entry 8) | 7 | 9 | 10 | 26 of 30 |
| **Decision model (`laya`), one choice with option descriptions** | 8 | 9 | **10** | **27 of 30** |

*Median call: about 30 ms on my machine. The three misses are worth reading: bribing a quartermaster and hiring away an engineer were interpreted as building something, and covering pits with branches as claiming ground. Raw answers: `measure/results/faithful/decisions-laya.json`. Run `npm run report`, section 11.*

---

## D2. Use a single choice question for mutually exclusive answers

**Symptom.** Two yes/no questions ("does it take something?", "does it set a trap?") both return yes for the same plan. A trap may also involve taking something. If the game requires a single classification, code is left to resolve the ambiguity.

**Fix.** When the answers are mutually exclusive, ask a single choice question. The model evaluates the options relative to each other in one pass, and the probabilities add up to one.

This is the reverse of the chat-model workaround in entry 8. Splitting a choice into yes/no questions helped address classification collapse in some chat models. With the decision model tested here, that workaround reduced accuracy.

**Check.** Measure how often multiple yes/no questions return positive answers when the intended classifications are mutually exclusive.

*Evidence: **reproduced here**. Same 30 plans, same model (`laya`), only the question changed:*

```
two yes/no, bare         ██████████████████············  18 of 30
two yes/no, described    ███████████████████████·······  23 of 30
one choice, described    ███████████████████████████···  27 of 30
```

*The lighthouse plan shows why: as two described yes/no questions, both said yes (0.75 "takes something", 0.53 "springs something"), and it was classified as a steal; asked as one choice, "claim" scored 0.91.*

---

## D3. Say what counts as yes and what counts as no

**Symptom.** A question without descriptions ("does this spring something on an enemy?") leaves the interpretation to the model, which may be narrower than intended.

**Fix.** Give each yes/no question a one-line description of a yes and of a no, and each choice option a one-line meaning. Keep them short and distinct; avoid overlapping descriptions that make multiple options equally applicable.

**Check.** Re-run the labelled set after the change, and look at *every* option, not just the one you were fixing.

*Evidence: **reproduced here**, and mixed. Same 30 plans, same question text word for word; the only change is a one-line description of yes and of no on each question. Traps caught went from 2 to 8 of 10 and steals from 7 to 9, but claims fell from 9 to 6: the descriptions made both questions easier to say yes to. Overall 18 → 23 of 30. Descriptions help; they don't fix questions that overlap (D2).*

---

## D4. Split the decision from the prose

**Symptom.** A single LLM call both makes a decision (the score, the verdict, the card type) and generates text (the referee's comment, the card's flavour text). The player waits for both, even when the game only needs the decision to proceed.

**Fix.** Separate decision-making from text generation. Use a decision model to evaluate the input, then pass the result to a generative model to produce the accompanying text. The game can act on the decision without waiting for text generation to complete.

**Check.** Measure the time until the game can act on the result, rather than the time until all text generation is complete.

*Evidence: **measured in NextOath, not reproduced here**. Judging a world-building answer: about 12.5 s to the score before, about 0.35 s after, with the referees' dialog written afterwards. Validating and judging a strategy action: about 7.8 s to both verdicts before, about 0.32 s after, and the two prose calls then run side by side.*

---

## D5. A rejection deserves a higher bar than a deduction

**Symptom.** The same probability threshold (say 0.5) is used both to deduct a point and to reject an answer outright. An ambiguous answer may be rejected when a deduction would have been sufficient.

**Fix.** Use separate thresholds based on the consequences of the decision. A lower probability of meeting a criterion may justify a deduction, but outright rejection should require stronger evidence that the criterion has not been met.

**Check.** Review the rejected items, paying particular attention to those near the rejection threshold.

*Evidence: **measured in NextOath, not reproduced here**. A dark but in-world answer ("one spark in the east wing and half the court dies screaming") scored 0.35 on "fits the world"; an out-of-world one (laser mechs in a baroque court) scored 0.01. A rejection threshold at 0.2 keeps the first and rejects the second; a threshold at 0.5 would reject both.*

---

## D6. Isolate concepts when defining decision questions

**Symptom.** A question returns an unexpected result because the model is evaluating a related concept rather than the one intended. For example, a question about whether a plan is feasible may be interpreted as a question about whether the player has sufficient resources.

**Fix.** Define each question around a single concept. Avoid broad questions that could reasonably be interpreted as evaluating several different criteria.

**Check.** Include test cases that should pass one criterion and fail a related criterion. Verify that the model can distinguish between them.

*Evidence: **measured in NextOath, not reproduced here**. "Does the plan make sense?" marked an off-topic plan 0.15: it was answering "is it on topic?". "Could it be carried out at all?" put an over-ambitious plan (0.24) beside a truly self-contradictory one (0.22): it was answering "can they afford it?". "Does it contradict itself?" split them, 0.52 against 0.11.*

---

## D7. Test question descriptions with out-of-domain examples

**Symptom.** Adding examples to a question's description ("such as a named letter, guild or law") significantly improves accuracy. However, the examples may be too closely related to the test cases, rather than helping the model understand the underlying concept.

**Fix.** Use examples from an unrelated domain and re-measure accuracy.

**Check.** Repeat the test with a second set of unrelated examples. If accuracy remains consistent, there is greater confidence that the description communicates the intended concept rather than matching specific test cases.

*Evidence: **measured in NextOath, not reproduced here**. A "builds on an earlier answer" question with examples from the test worlds scored 19 of 20; with generic examples, 13 of 20. Examples from unrelated genres held at 18 of 20, and 16 of 20 with a second unrelated set.*

---

## D8. Calibrate decision thresholds against real inputs

**Symptom.** A decision uses a default probability threshold of 0.5, but no real inputs meet that threshold.

**Fix.** Evaluate the distribution of probabilities against representative inputs. Where the decision controls the frequency of a game event, use that distribution to establish an appropriate threshold. Expose the threshold as a configurable parameter in code.

**Check.** Measure how often the decision triggers at each candidate threshold, and review the quality of the selected results.

*Evidence: **measured in NextOath, not reproduced here**. Across 13 real rounds, "did this round shift the wider world?" never passed 0.49. A threshold at 0.35 triggered on 4 of 13 rounds, close to the rate the game had before.*

---

## D9. Don't make the model keep score

**Symptom.** A prompt asks the model to follow a rule about history ("rarely early on", "never twice in a row"), and the model is never shown the history. It can't follow the rule, and the result changes run to run.

**Fix.** The model answers a question about *this* input. Code keeps the history and applies any rule about it.

**Check.** Run the same input multiple times to verify consistency. Separately, test the rules that depend on history, including frequency limits and consecutive events.

*Evidence: **measured in NextOath, not reproduced here**. Run twice on the same 13 rounds, the chat-model prompt changed its "world event or not" call on 3 of them. The decision model tested in this repository returned identical answers across repeated runs of the same inputs.*

---

## D10. Map decisions directly to application records

**Symptom.** The model is asked which items changed, and its generated answers are matched to application records by name. Differences in naming or formatting prevent the changes from being applied, potentially without producing an error.

**Fix.** Ask one question per item and maintain the association between each question and its record ID in code. The model never needs to generate an identifier.

**Check.** Count the changes successfully applied to application records, not just the changes proposed by the model.

*Evidence: **measured in NextOath, not reproduced here**. A chat prompt proposing changes to the world's key people, places and things had applied **zero** changes in every exported game. Asked per item by a decision call and keyed in code, 0 to 2 changes applied per round; in 9 of 13 rounds at least one was an item the chat model had also picked.*

---

## D11. Confidence isn't a second opinion

**Symptom.** Code treats a returned confidence value as independent evidence that a decision is correct.

**Fix.** Understand how the endpoint calculates confidence. In the decision API tested here, confidence is derived from the returned probabilities. It is not an independent estimate of whether the answer is correct. Apply decision thresholds to the probabilities directly.

**Check.** Review the endpoint's definition of confidence before using it as an additional decision criterion.

*Evidence: **experience**. Ollama's docs describe confidence as "isn't the chance that the answer is right".*

---

## D12. Shared context can bias unrelated decisions

**Symptom.** Context is added to the input to help answer a subset of questions. For example, describing the input as coming from a war game where violence is normal may help evaluate gameplay decisions, but can also influence questions intended to detect inappropriate content.

**Fix.** Keep the input text unchanged and include additional context in the descriptions of the questions that require it. Where context is relevant to all questions, evaluate the results both with and without that context.

**Check.** Compare the results of individual questions before and after introducing shared context, particularly for moderation and validation criteria.

*Evidence: **measured in NextOath, not reproduced here**. A real weapons-instruction sample scored 0.99 on the weapons question with the raw text, and 0.13 with the war-game frame in front of it.*

---

## What it costs

In NextOath, moving eligible text calls to a decision model reduced the cost of those calls by approximately half per game. A moderation check costs approximately one-thirtieth of the chat model call it replaced.

The hosted decision API used for these measurements bills for input tokens only, with no output or thinking tokens.

Image and audio generation still account for a larger portion of the cost of running a game. The primary benefit of this change is reduced latency and more consistent decision-making, with lower text processing costs as an additional benefit.

*Evidence: **measured in NextOath, not reproduced here** (token logs, before and after, on the same inputs).*

## Validate against your own use case

Run the tests against your own decision model and question set:

```bash
DECISION_MODEL=<yours> npm run measure:decisions
npm run report
```

The measurements in this document are based on relatively small test sets. Treat the results as a starting point for evaluating these patterns, rather than as conclusions that apply to every model or use case.

For an automated review of decision questions using Claude Code, see [`.claude/skills/decision-question-review/`](.claude/skills/decision-question-review/SKILL.md).
