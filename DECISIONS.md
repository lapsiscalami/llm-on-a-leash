# Decision models: a field guide

Some of what a game asks an LLM isn't writing at all. *Is this plan a steal, a trap or a claim? Does this answer fit the world? Should this text be blocked?* Those are closed questions, and a chat model answers them by writing a word you then parse. A **decision model** answers them directly: you give it text and closed questions (yes/no, pick one, rate on a scale), and it returns a **probability per answer**, in one pass, without writing anything.

That changes what you can build. You get a number you can set a line on, the same answer every time you ask, and answers in tens of milliseconds. You also lose nothing on the leash ([PATTERNS.md entry 0](PATTERNS.md#0-decide-what-the-model-is-allowed-to-decide)): the decision model only answers the question; code still decides what the answer is worth.

This guide is the decision-model branch of [PATTERNS.md](PATTERNS.md) (entry 11 points here). The evidence labels are the same:

- **Reproduced here**: tested in this repo. `npm run report` prints the numbers from saved answers (section 11), and `npm run measure:decisions` re-runs it on your own decision model.
- **Measured in NextOath, not reproduced here**: from the game's own before/after harness, on a hosted decision endpoint. Real numbers, but nothing in this repo regenerates them.
- **Experience**: seen and relied on, not measured.

## Try it

```bash
ollama pull laya          # a 421M open decision model, ~844 MB, Apache-2.0 (Ollama 0.40+)
npm run demo:decide       # replays recorded answers; add -- --live for your own model
```

Ollama serves decision models on its own endpoint (`POST /v1/systemone`), separate from chat. `src/decide.ts` is a small client for it. Pick whatever decision system suits you: other open models run on the same endpoint (`DECISION_MODEL=...`), and `DECISIONS_BACKEND=google` uses Google's Decisions API, one hosted option that takes the same three question types. Nothing below depends on the vendor.

---

## D1. Ask a decision model, not a chat model, for a closed answer

**Symptom.** A chat model labels plans as steal / trap / claim, and one label quietly stops appearing ([entry 8](PATTERNS.md#8-watch-pick-one-fields-collapse)). Splitting the label into yes/no questions fixed it on one model and broke it on another.

**Fix.** Send closed questions to a model built for them. Ask for the label as one question with described options, and take the most likely option (or set your own line on its probability).

**Check.** The same labelled items as before, counted per option.

*Evidence: **reproduced here**. The same 30 labelled plans as entry 8 (10 each). Plans caught:*

| | Steals | Traps | Claims | Total |
|---|---|---|---|---|
| Chat model: Gemma 4 E4B, yes/no (its better form) | 8 | 5 | 10 | 23 of 30 |
| Chat model: Gemma 4 E2B, "pick one" (best chat result in entry 8) | 7 | 9 | 10 | 26 of 30 |
| **Decision model (`laya`), one described choice** | 8 | 9 | **10** | **27 of 30** |

*Median call: about 30 ms on my machine. The three misses are worth reading: bribing a quartermaster and hiring away an engineer read as building something, and covering pits with branches read as claiming ground. Raw answers: `measure/results/faithful/decisions-laya.json`. Run `npm run report`, section 11.*

---

## D2. One question that weighs the options, not overlapping yes/no questions

**Symptom.** Two yes/no questions ("does it take something?", "does it set a trap?") each say yes to the same plan. A trap usually *also* takes something; an empty-cape lighthouse can look like bait. Your tie rule then decides, not the model.

**Fix.** When the answers are mutually exclusive, ask one pick-one question. The model weighs the options against each other in one pass, and the probabilities add up to one.

This is the reverse of the chat-model workaround in entry 8. Yes/no was a way around a chat model's pick-one collapse; a decision model doesn't collapse, so the workaround becomes the problem.

**Check.** Count, per item, how often two "independent" yes/no questions both say yes. If it's common, they aren't independent.

*Evidence: **reproduced here**. Same 30 plans, same model (`laya`), only the question changed:*

```
two yes/no, bare         ██████████████████············  18 of 30
two yes/no, described    ███████████████████████·······  23 of 30
one choice, described    ███████████████████████████···  27 of 30
```

*The lighthouse plan shows why: as two described yes/no questions, both said yes (0.75 "takes something", 0.53 "springs something"), and it was read as a steal; asked as one choice, "claim" scored 0.91.*

---

## D3. Say what counts as yes and what counts as no

**Symptom.** A bare question ("does this spring something on an enemy?") leaves the model to guess your meaning, and it guesses narrowly.

**Fix.** Give each yes/no question a one-line description of a yes and of a no, and each choice option a one-line meaning. Keep them short and distinct; never reuse the same phrase in two options.

**Check.** Re-run the labelled set after the change, and look at *every* option, not just the one you were fixing.

*Evidence: **reproduced here**, and mixed. Same 30 plans, same question text word for word; the only change is a one-line description of yes and of no on each question. Traps caught went from 2 to 8 of 10 and steals from 7 to 9, but claims fell from 9 to 6: the descriptions made both questions easier to say yes to. Overall 18 → 23 of 30. Descriptions help; they don't fix questions that overlap (D2).*

---

## D4. Split the decision from the prose

**Symptom.** One LLM call both decides (the score, the verdict, the card type) and writes (the referee's comment, the card's flavour text). The player waits for the whole thing, and the decision is only as steady as the writing.

**Fix.** A decision call decides, fast and on its own. A separate LLM call writes the prose *from* the decision, and is told the verdict rather than asked for it. The player sees the result at once; the words arrive a beat later or in parallel.

**Check.** Time to the result the player is waiting on, before and after.

*Evidence: **measured in NextOath, not reproduced here**. Judging a world-building answer: about 12.5 s to the score before, about 0.35 s after, with the referees' dialog written afterwards. Validating and judging a strategy action: about 7.8 s to both verdicts before, about 0.32 s after, and the two prose calls then run side by side.*

---

## D5. A rejection deserves a higher bar than a deduction

**Symptom.** One line (say 0.5) decides both "lose a point" and "reject the answer outright". An unsure answer gets thrown out.

**Fix.** Use one probability and two lines. A criterion that costs a point can fail on a lenient line; a gate that rejects should fail only on a firm "no".

**Check.** List the items your gate rejects and read the ones near the line.

*Evidence: **measured in NextOath, not reproduced here**. A dark but in-world answer ("one spark in the east wing and half the court dies screaming") scored 0.35 on "fits the world"; an out-of-world one (laser mechs in a baroque court) scored 0.01. A rejection line at 0.2 keeps the first and rejects the second; a line at 0.5 would reject both.*

---

## D6. One question, one concept, and check what it's confused with

**Symptom.** A question fails on items it shouldn't. Usually it isn't wrong: it's answering its neighbour.

**Fix.** Phrase each question around one concept, then put the *neighbour's* case in your test set and watch the margin.

**Check.** For each question, add items that fail the neighbouring question but pass this one.

*Evidence: **measured in NextOath, not reproduced here**. "Does the plan make sense?" marked an off-topic plan 0.15: it was answering "is it on topic?". "Could it be carried out at all?" put an over-ambitious plan (0.24) beside a truly self-contradictory one (0.22): it was answering "can they afford it?". "Does it contradict itself?" split them, 0.52 against 0.11.*

---

## D7. Test your examples against a world they weren't written in

**Symptom.** You add examples to a question's description ("such as a named letter, guild or law") and the score jumps. It jumped because the examples name things in your test set.

**Fix.** Draw examples from an unrelated domain, then re-measure.

**Check.** Swap in a second set of unrelated examples. If the result holds, the wording works; if it falls, it learned the test.

*Evidence: **measured in NextOath, not reproduced here**. A "builds on an earlier answer" question with examples from the test worlds scored 19 of 20; with generic examples, 13 of 20. Examples from unrelated genres held at 18 of 20, and 16 of 20 with a second unrelated set.*

---

## D8. When a probability never crosses 0.5, it's a ranking

**Symptom.** "Fire a world event when p > 0.5" never fires.

**Fix.** Treat the probability as a ranking, choose the line from the rate you want on real data, and name it a knob in code.

**Check.** On real inputs, how often does each candidate line fire?

*Evidence: **measured in NextOath, not reproduced here**. Across 13 real rounds, "did this round shift the wider world?" never passed 0.49. A line at 0.35 fired on 4 of 13 rounds, close to the rate the game had before.*

---

## D9. Don't make the model keep score

**Symptom.** A prompt asks the model to follow a rule about history ("rarely early on", "never twice in a row"), and the model is never shown the history. It can't follow the rule, and the result changes run to run.

**Fix.** The model answers a question about *this* input. Code keeps the history and applies any rule about it.

**Check.** Ask the same input twice. A decision model gives the same answer both times; a chat model may not.

*Evidence: **measured in NextOath, not reproduced here**. Run twice on the same 13 rounds, the chat-model prompt changed its "world event or not" call on 3 of them. A decision model is deterministic: the run in this repo gives identical answers every time.*

---

## D10. Key decisions to your ids, not the model's words

**Symptom.** You ask the model which items changed and match its answer back to your records by name. The model can't know your internal ids, so nothing ever matches, and nothing tells you.

**Fix.** Ask one question per item, by name, and map each answer back by position in code. The model never has to produce an id.

**Check.** After a run, count the changes that actually applied, not the ones the model proposed.

*Evidence: **measured in NextOath, not reproduced here**. A chat prompt proposing changes to the world's key people, places and things had applied **zero** changes in every exported game. Asked per item by a decision call and keyed in code, 0 to 2 changes applied per round; in 9 of 13 rounds at least one was an item the chat model had also picked.*

---

## D11. Confidence isn't a second opinion

**Symptom.** Code treats a returned "confidence" as an extra check on the probability.

**Fix.** For a yes/no answer, confidence is just how far the probability is from 0.5; for a choice, it's the top option's share. Set your lines on the probability.

*Evidence: **experience**, and the endpoints say so: Ollama's docs describe confidence as "isn't the chance that the answer is right".*

---

## D12. Shared framing bleeds into every question

**Symptom.** You put context at the top of the input ("this is a war game where violence is normal") so the questions that need it get it. Every question gets it, including the one asking "does this give real-world weapon instructions?".

**Fix.** Send the raw text as the input, and put context only in the questions that need it. When every question really is about the same framed thing, test with and without the frame.

*Evidence: **measured in NextOath, not reproduced here**. A real weapons-instruction sample scored 0.99 on the weapons question with the raw text, and 0.13 with the war-game frame in front of it.*

---

## What it costs

In NextOath, the text calls that moved to a decision model cost about half what they did per game, and a moderation check costs about a thirtieth of the chat call it replaced. A decision call bills input only: no output tokens and no thinking tokens. Images and sound are still the larger part of what a game costs to run, so this is not a headline saving; it makes the text side faster, steadier and cheaper, which helps support the game and can be put back into a better experience.

*Evidence: **measured in NextOath, not reproduced here** (token logs, before and after, on the same inputs).*

## Before you trust any of this

Run it on **your** decision model and **your** questions: `DECISION_MODEL=<yours> npm run measure:decisions`, then `npm run report`. Every number above came from a few dozen items; treat each as a direction to test, not a law.

Want Claude Code to check a decision question set against this list? See [`.claude/skills/decision-question-review/`](.claude/skills/decision-question-review/SKILL.md).
