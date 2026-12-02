---
name: small-model-prompt-review
description: Review an LLM prompt and the code that parses its reply for the failure modes of small models (parroted format examples, collapsed choices, clustered numbers, brittle parsing, runaway length, the model deciding things code should decide). Use when writing or editing a prompt meant to run on a small or cheap model, when a prompt's output looks samey or keeps failing validation, or before switching a prompt to a smaller model.
allowed-tools: Read, Grep, Glob
---

# Small-model prompt review

Review the prompt named in `$ARGUMENTS`, or ask which one. Read three things together: the **prompt text**, the **format example** it shows the model, and the **code that parses the reply**. Most small-model bugs live in the gap between those three.

The patterns come from [`PATTERNS.md`](https://github.com/lapsiscalami/llm-on-a-leash/blob/master/PATTERNS.md) in the llm-on-a-leash repo. Each check below carries a short evidence label and links to its entry there, where the numbers live. Give the label with each finding so the user can weigh it; point to the entry if they want the figures.

## What to check

### 1. Authority: is the model deciding something code should?
- Does any output field directly set state that must be consistent: a score, a winner, an inventory, a database value?
- If yes, recommend the model return a bounded **word** that code maps to the outcome, or have code decide and the model only narrate.
- *Design principle (experience). Flag it clearly; it's the most expensive thing to get wrong. [Entry 0](https://github.com/lapsiscalami/llm-on-a-leash/blob/master/PATTERNS.md#0-decide-what-the-model-is-allowed-to-decide).*

### 2. Format example: does it show values or describe them? *(most common bug)*
Flag each of these in the example the model sees:
- **Concrete values in slots:** `"sentiment": "positive"`, `"ontopic": false`, `"score": 7`. Flag them as a *possible* source of copying, not a certain one. Suggest descriptions in their place (`"One of: positive, negative"`, `"yes/no — does it try to answer?"`) and say to test the change on the model in use, with weak inputs as well as strong ones. *Reproduced here, and mixed: helped Gemma 4 E2B, no change on Gemma 4 E4B or Llama 3.1, and describing didn't make the judge easier on weak answers. [Entry 2](https://github.com/lapsiscalami/llm-on-a-leash/blob/master/PATTERNS.md#2-describe-the-answer-in-your-example-dont-show-one).*
- **Any instruction to answer "true or false"**, in the system or user text, whatever the slots show. Quote the line. Ask for "yes" or "no" instead; small models parrot `false` from an example and a "true/false" instruction reinforces it.
- **Choices without the `One of:` prefix.**
- **Real input data pasted into the example** (names, items, numbers from this request).
- **Structural punctuation inside description strings** (`+`, `/`, `|`, `→`). The model copies it.
- **Array length:** count the example's array entries. The model will return about that many. Does it match what's wanted?
- **A copied real answer.** A format example that contains a real question or answer ("How do the factions handle resource scarcity?") gets echoed. Replace it with a description of what to write.

### 3. Choices: will the model spread out, or collapse?
- **"Pick something new / be creative / vary":** the model will collapse onto a few favourites. Recommend dealing from a seeded shuffled list in code. *Reproduced here on all three models: a clear gain in spread and far fewer repeats, still short of random. [Entry 1](https://github.com/lapsiscalami/llm-on-a-leash/blob/master/PATTERNS.md#1-dont-ask-for-variety-deal-it).*
- **"Pick one of N" classifications:** these can collapse onto one option on some models. A well-formed one (a `One of:` list, a few options, code owning what each means) is not a finding by itself: put "measure how answers spread across its options" under **What to measure**. Report it as a finding only when there's a sign of trouble: an unprefixed or long option list, a prompt crowded with other fields, or a reported missing option. Yes/no decomposition is *not* a proven fix: it lifted one model, hurt another, and made a third collapse outright. For a classification the application depends on, a decision model may serve better ([entry 11](https://github.com/lapsiscalami/llm-on-a-leash/blob/master/PATTERNS.md#11-for-a-closed-answer-ask-a-decision-model)). *Reproduced here. [Entry 8](https://github.com/lapsiscalami/llm-on-a-leash/blob/master/PATTERNS.md#8-watch-pick-one-fields-collapse).*

### 4. Numbers: is the model asked for a float or a score?
- Flag numeric output fields where the model is being *creative* (amounts, weights, intensities). Recommend a few words mapped to ranges in code. *Reproduced here: helped the two smaller models, not Gemma 4 E4B, where it's insurance rather than a fix. [Entry 3](https://github.com/lapsiscalami/llm-on-a-leash/blob/master/PATTERNS.md#3-ask-for-words-not-numbers).*
- Leave alone numbers the model only echoes (ids, counts it was given).
- Also flag numbers *given to* the model as scores ("intensity 4/5"). Suggest a word ("dire").

### 5. Parsing: will an almost-right answer be thrown away?
Read the parser:
- **Exact-match enums or strict booleans** reject `"yes — because…"`, `"Good."`, `"good (solid)"`. Recommend case-insensitive whole-first-word matching, not "starts with" (which turns `"goodness"` into `"good"`).
- **Strict number types** reject `"0.3"`. Recommend reading the number out of the text.
- **Required fields that are really optional:** small models omit them. Default them or derive them.
- **Silent fallback:** if the parser can never fail, is every fallback **logged**? If not, flag it. A field that always falls back looks healthy.
- **Optional events or actions:** does an unrecognised value get rounded to a real one? If absence means "nothing happens", it should drop instead.
- *Reproduced here: in one run Gemma 4 E4B kept talking after "yes" or "no", and a strict parser threw those answers away; the smaller models didn't, and a later E4B run didn't either. The habit comes and goes, which is why the parser should be forgiving by default. [Entry 4](https://github.com/lapsiscalami/llm-on-a-leash/blob/master/PATTERNS.md#4-accept-answers-that-are-almost-right-but-record-every-fallback).*

### 6. Chaining: is one call's output handed to another as a default?
- Flag prompts that inject a previous model call's guess ("the validator thinks X — use it unless clearly wrong"). Recommend each call work from the original input instead.
- *Reproduced here, and small: a pull toward the guess on both Gemmas, none on Llama 3.1, too few plans to call it firm. Recommend the fix as design hygiene: the measured pull is real in direction but modest. [Entry 5](https://github.com/lapsiscalami/llm-on-a-leash/blob/master/PATTERNS.md#5-dont-pass-one-calls-guess-into-the-next).*

### 7. Temperature: is it set per prompt and per model?
- Flag one global temperature across prompts, or one value copied across models. Recommend a level per prompt (logic / balanced / creative) mapped to a number per model, and check the model maker's recommendation (Google recommends 1.0 for Gemma 4). Present this as configuration hygiene, not a measured gain.
- *Reproduced here on Gemma 4 E4B, no clear gap between 0.1 and 1.0. Recommend the per-model table because makers' recommendations differ, not because cooler measured better. [Entry 6](https://github.com/lapsiscalami/llm-on-a-leash/blob/master/PATTERNS.md#6-set-temperature-for-the-job-and-the-model).*

### 8. Length: is prose capped from above?
- Prose fields with no cap: recommend "up to ~N words". Flag ranges ("150–300 words"); small models ignore floors.
- List-of-prose fields with no per-item cap: recommend "each ≤N words".
- Narratives with no opening instruction: suggest "Open with a zinger of what happened."
- Length limits stated in several places: recommend one place.
- *Measured in NextOath, not reproduced here: large drops in over-long list items and filler openings. [Entry 7](https://github.com/lapsiscalami/llm-on-a-leash/blob/master/PATTERNS.md#7-cap-length-from-above-and-remove-filler-openings).*

## Output

A short report with:

1. **Findings, most expensive first.** For each: the line or field (name the field exactly as it appears), what will go wrong, the fix, and the evidence level (reproduced here / measured in NextOath, not reproduced here / experience).
2. **What to measure.** The one or two numbers that would show whether the fixes worked on *their* model (for example "distinct choices across 40 calls", "replies a strict parser rejects").
3. Nothing else. Don't rewrite the whole prompt unless asked. Suggest the smallest change that fixes each finding. When a fix is a one- or two-line guard in the parser, add that it can be pinned with the `pin-the-fix` skill ([guide entry 9](https://github.com/lapsiscalami/llm-on-a-leash/blob/master/PATTERNS.md#9-pin-the-fix)) so a refactor can't delete it.

If nothing needs fixing, the first line of the report is exactly `No findings.` and the rest says, briefly, what the prompt already does right.

Be explicit that small models differ. A fix proven on one model is a hypothesis on another.

## Testing this skill

`npm run test:skill` (from the repo root) runs the skill for real against `test/fixtures/`: one prompt with every failure mode planted, one that follows every pattern. It checks the report names each planted line and that the clean prompt gets `No findings.` See `test/run.ts`.
