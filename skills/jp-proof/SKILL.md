---
name: jp-proof
description: Offline, rule-based proofreader for Japanese text files — catches mixed polite/plain sentence style, inconsistent punctuation, full-width Latin letters and digits, doubled particles, unbalanced brackets, over-long sentences and stray spaces, reporting each issue with a stable rule code (JP001–JP007) and an exact line and column. Use to lint Japanese documents in CI or before publishing, and to apply the safe character-level fixes automatically. Never use it for grammar or meaning — it reads no dictionary and checks surface form only, and never use it on non-Japanese text.
---

# jp-proof

`jp-proof` is an offline, rule-based proofreader for
Japanese text. It catches the surface mistakes that
slip into Japanese documents — mixed です・ます /
plain style, inconsistent punctuation, full-width
alphanumerics, doubled particles, unbalanced
brackets, over-long sentences and stray spaces —
with stable rule codes, exact `file:line:column`
positions, and a CI-friendly exit code.

Requires Node.js ≥ 18. Zero dependencies, no
dictionary, no API calls — every check is a
character-level rule, fully offline. Not on npm —
run it in place from a clone of the repository
(the README's install is a clone plus an optional
`npm link`; from a clone use the `node src/cli.js`
form below).

## When to use

- Linting a Japanese document, README or manual
  before publishing — one line per issue, each with
  its rule code, position and a suggested fix.
- Gating Japanese text in CI — exit code 1 whenever
  an error-severity issue exists.
- Cleaning up the mechanically safe issues with
  `--fix` (punctuation style, full-width alphanumerics,
  trailing whitespace) without touching wording.
- Checking text from stdin in a pipeline
  (`cat draft.txt | node src/cli.js -`, check only).

## When NOT to use

- Grammar or meaning — wrong word choice, a wrong
  particle used once, missing particles and unnatural
  phrasing are invisible to surface rules. For deep
  checks use a dictionary-based tool (for example
  textlint with Japanese rule presets).
- Non-Japanese text — the rules assume Japanese
  punctuation, particles and sentence endings.

## Commands

Run from the repository clone:

```bash
node src/cli.js draft.txt                        # check one or more files
node src/cli.js --style desu draft.txt           # force です・ます as the target style
node src/cli.js --max-length 60 draft.txt        # sentence length limit (default 80)
node src/cli.js --fix draft.txt                  # apply safe fixes in place, then re-check
node src/cli.js --json draft.txt                 # machine-readable output
cat draft.txt | node src/cli.js -                # read from stdin (check only)
node src/cli.js --help
```

Output — one line per issue, plus a summary:

```
draft.txt:3:2 [JP004] Doubled particle 'はは' — likely a typo. → Remove one 'は'.
draft.txt:5:4 [JP007] Full-width space (　) inside the line. → Remove the full-width space.
jp-proof: 1 error(s), 1 warning(s) in 1 file(s)
```

Exit codes, verified below: `1` when any
error-severity issue exists; `0` when the text is
clean or only warnings remain; `2` on usage errors
(such as a missing file or an unknown option).

### `--fix`

Applies only character-level fixes that can never
change what a sentence says, then re-checks and
reports what is left:

- JP002 — punctuation unified to the majority style
  of the text (on a tie, the standard 。 / 、 wins)
- JP003 — full-width Latin letters and digits
  converted to half-width
- JP007 — trailing whitespace at line ends removed

Style, particles, brackets and sentence length are
reported but never auto-fixed.

## Rules

| Code | Severity | Fixable | What it checks |
| --- | --- | --- | --- |
| JP001 | error | – | Sentence style mixing — plain-style （常体） sentences inside mostly polite （です・ます） text, or vice versa. Target is the majority style, or the one forced with `--style`. Sentences with no clear style marker are ignored. |
| JP002 | error | ✓ | Punctuation consistency — 。 vs ． and 、 vs ， mixed in one text (minority style flagged), plus ASCII `.` / `,` directly after a Japanese character. Dots inside numbers (`3.14`) and Latin words (`example.com`) are ignored. |
| JP003 | warning | ✓ | Full-width Latin letters / digits (`ＡＢＣ`, `１２３`) in regular text, reported per run. |
| JP004 | error | – | Doubled particles — はは, がが, をを, にに, へへ, とと, もも. |
| JP005 | error | – | Bracket balance per line for 「」『』（） — unclosed openers and closers with no opener. |
| JP006 | warning | – | Sentences longer than the limit (default 80 characters, `--max-length`). |
| JP007 | warning | partly | Full-width spaces inside a line, half-width spaces at line start, trailing whitespace. A leading full-width space (paragraph indent, 字下げ） is accepted. Only trailing whitespace is auto-fixed. |

JP004 has a verified exception list so real Japanese
is not flagged — ははは… laughter, はは right after
「/『 or at line start (dialogue laughter), a pair
followed by hiragana where the second character
starts a kana-written word (は+はな, も+もも, へ+へや,
に+にし, と+とり…), and もも at the end of a sentence
or clause (the noun 桃）. をを has no legitimate
reading in modern standard Japanese and is always
flagged.

## Verified behavior (smoke-tested 30/11/2026, fictional data)

The repository ships two fixtures under `examples/`
— `sample-good.txt` (clean) and `sample-bad.txt`
(one planted issue of every rule); both were used,
plus a small fictional draft written for this test.

- `node src/cli.js examples/sample-good.txt`
  printed `jp-proof: 0 error(s), 0 warning(s) in 1
  file(s)` and exited 0.
- `node src/cli.js examples/sample-bad.txt` exited
  1 and reported 6 errors and 5 warnings, including
  JP001 at 1:15 (plain sentence in polite text),
  JP003 at 2:4 (full-width `ＡＢＣ`), a JP004 doubled
  particle and the JP006 over-long sentence.
- A fictional two-line draft containing `私はは`
  and full-width `２０２６` was flagged JP004 and
  JP003 and exited 1; the same text piped through
  stdin (`-`) produced the same issues.
- `--fix` on a copy of that draft converted `２０２６`
  to `2026` (JP003) and stripped trailing whitespace
  (JP007), left the doubled particle reported but
  untouched, and the re-check still exited 1.
- `--json` printed an object whose `issues` array
  carries `file`, `line`, `column`, `code`,
  `severity`, `message` and `suggestion` per issue,
  alongside a `fixes` list and a `summary` count.
- A nonexistent input file exited 2 with a one-line
  error.
- Library calls verified: `checkText` returned the
  issue list for the fictional draft (each issue an
  object with `line`, `column`, `code`, `severity`,
  `message`, `suggestion`), and `fixText` returned
  `{ text, applied }` with the corrected text.

## Library use

```js
import { checkText, fixText } from './src/proof.js';

const issues = checkText(text, { style: 'desu', maxLength: 80 });
// issues: [{ line, column, code, severity, message, suggestion }, ...]
// line/column are 1-based; code is one of JP001–JP007.

const { text: fixed, applied } = fixText(text);
// applied: [{ code, count }] — only JP002, JP003, JP007 can appear.
```

## Limitations

Honest list (from the README, confirmed in testing):

- **Surface rules only.** No grammar parsing, no
  meaning — wrong word choice, single wrong
  particles, missing particles and unnatural
  phrasing pass silently.
- **Style detection is ending-based.** Only
  sentences whose endings carry a clear style marker
  are classified; noun-ending sentences （体言止め）
  and fragments are skipped, so JP001 can miss
  mixing it cannot see.
- **JP004 is heuristic.** The exception list covers
  common legitimate patterns, but rare kana-written
  words can still be flagged, and a doubled particle
  followed by a hiragana-starting word can be missed.
- **Brackets are balanced per line.** A quotation
  that legitimately spans multiple lines is reported
  as unclosed on its first line.
