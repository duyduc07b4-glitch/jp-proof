# jp-proof

Offline, rule-based proofreader for Japanese text. It catches the surface
mistakes that slip into Japanese documents — mixed です・ます / plain style,
inconsistent punctuation, full-width alphanumerics, doubled particles,
unbalanced brackets, over-long sentences and stray spaces — with stable
rule codes, exact `file:line:column` positions, and a CI-friendly exit code.

**Zero dependencies. No dictionary. No API calls.** Every check is a
character-level rule, so it runs anywhere Node.js runs, completely offline.

## Install

```sh
git clone https://github.com/duyduc07b4-glitch/jp-proof.git
cd jp-proof
npm link # optional: puts `jp-proof` on your PATH
```

Or run it in place: `node src/cli.js <file...>`. Requires Node.js ≥ 18.

## Usage

```sh
jp-proof draft.txt # check one or more files
jp-proof --style desu draft.txt # force です・ます as the target style
jp-proof --max-length 60 draft.txt # sentence length limit (default 80)
jp-proof --fix draft.txt # apply safe fixes in place, then re-check
jp-proof --json draft.txt # machine-readable output
cat draft.txt | jp-proof - # read from stdin (check only)
```

Output — one line per issue, plus a summary:

```
draft.txt:3:2 [JP004] Doubled particle 'はは' — likely a typo. → Remove one 'は'.
draft.txt:5:4 [JP007] Full-width space (　) inside the line. → Remove the full-width space.
jp-proof: 1 error(s), 1 warning(s) in 1 file(s)
```

Exit status: **1** when any error-severity issue exists (use it as a CI
gate), **0** when the text is clean or only warnings remain, **2** on
usage errors.

### `--fix`

Applies only character-level fixes that can never change what a sentence
says, then re-checks and reports what is left:

- JP002 — punctuation unified to the majority style of the text
(on a tie, the standard 。 / 、 wins)
- JP003 — full-width Latin letters and digits converted to half-width
- JP007 — trailing whitespace at line ends removed

Style, particles, brackets and sentence length are reported but never
auto-fixed.

## Rules

| Code | Severity | Fixable | What it checks |
|------|----------|---------|----------------|
| JP001 | error | – | Sentence style mixing: sentences ending in plain style （常体） inside mostly polite （です・ます） text, or vice versa. The target is the majority style, or the one forced with `--style`. Sentences with no clear style marker (noun endings, fragments) are ignored. |
| JP002 | error | ✓ | Punctuation consistency: 。 vs ． and 、 vs ， mixed in one text (minority style flagged), plus ASCII `.` / `,` used directly after a Japanese character. Dots inside numbers (`3.14`) and Latin words (`example.com`) are ignored. |
| JP003 | warning | ✓ | Full-width Latin letters / digits (`ＡＢＣ`, `１２３`) in regular text, reported per run. |
| JP004 | error | – | Doubled particles: はは, がが, をを, にに, へへ, とと, もも. See the exception list below. |
| JP005 | error | – | Bracket balance per line for 「」『』（）: unclosed opening brackets and closing brackets with no opener. |
| JP006 | warning | – | Sentences longer than the limit (default 80 characters, `--max-length`). Length counts the ending punctuation. |
| JP007 | warning | partly | Full-width spaces inside a line, half-width spaces at line start, and trailing whitespace. A leading full-width space (paragraph indent, 字下げ） is accepted. Only trailing whitespace is auto-fixed. |

### JP004 exceptions (verified)

A naive scan for doubled particles false-positives on real Japanese, so
these cases are deliberately **not** flagged:

- **ははは…** (three or more は) — laughter, not particles.
- **はは** right after 「/『 or at the start of a line — dialogue laughter.
- **A pair followed by hiragana** — the second character starts a
kana-written word: は+はな （花・鼻）, は+はじ （始）, は+はず （筈）,
も+もも (followed by its own particle), へ+へや （部屋）, に+にし （西）,
と+とり （鳥）, and similar word boundaries.
- **もも at the end of a sentence or clause** — read as the noun 桃.

をを has no legitimate reading in modern standard Japanese and is always
flagged.

## Examples

`examples/sample-good.txt` is a clean text (jp-proof reports nothing);
`examples/sample-bad.txt` contains one planted error of every rule:

```sh
$ jp-proof examples/sample-bad.txt
examples/sample-bad.txt:1:15 [JP001] Mixed style: this sentence is plain (常体), but the text's majority style is polite (です・ます). → Unify the sentence ending to polite (です・ます).
examples/sample-bad.txt:2:4 [JP003] Full-width Latin/digit characters 'ＡＢＣ' in regular text. → Use half-width 'ABC'.
...
jp-proof: 6 error(s), 5 warning(s) in 1 file(s)
```

## Limitations (honest)

- **Surface rules only.** jp-proof does not parse grammar or understand
meaning. It cannot catch wrong word choice, wrong particles used once
(は vs が）, missing particles, or unnatural phrasing.
- **Style detection is ending-based.** Only sentences whose endings carry
a clear style marker are classified; noun-ending sentences （体言止め）
and fragments are skipped, so a text can mix styles in ways JP001
cannot see.
- **JP004 is heuristic.** The exception list covers common legitimate
patterns, but rare kana-written words can still be flagged, and a
doubled particle followed by a hiragana-starting word can be missed.
- **Brackets are balanced per line.** A quotation that legitimately
spans multiple lines is reported as unclosed on its first line.
- This is a lightweight companion, not a replacement for a full
proofreading tool with a real dictionary (such as textlint with
Japanese rule presets) when you need deep checks.

## Development

```sh
npm test # node --test, no dependencies to install
```

## License

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 Nguyen Duy Duc.
