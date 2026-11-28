// jp-proof core — offline, rule-based proofreading for Japanese text.
//
// No dictionary, no API calls, no dependencies: every check is a surface
// rule over the characters themselves. That keeps the tool fast and fully
// offline, at the documented cost of not understanding meaning (see the
// "Limitations" section of the README).
//
// Issue shape: { line, column, code, severity, message, suggestion}
// line/column are 1-based; column counts Unicode code points.
// severity is "error" (exit 1 in the CLI) or "warning".
//
// Stable rule codes:
// JP001 mixed sentence style (です・ます vs plain) error
// JP002 inconsistent punctuation (。/． 、/，, ASCII) error fixable
// JP003 full-width Latin letters / digits warning fixable
// JP004 doubled particle (はは, がが, をを,...) error
// JP005 unbalanced brackets on a line error
// JP006 sentence longer than the limit warning
// JP007 stray spaces (full-width inside a line, edges) warning partly fixable

const TERMINATORS = new Set(['。', '．', '！', '？']);
const CLOSERS = new Set(['」', '』', '）', '】', '〉', '》']);

// Sentence-ending style markers. Polite is tested first because several
// polite endings contain plain-looking substrings (ました contains した).
const POLITE_ENDING =
/(です|ます|でした|ました|でしょう|ましょう|ください|なさい|ません)$/;
const PLAIN_ENDING =
/(である|であった|だった|した|する|いる|ある|ない|だろう|ではない|じゃない|のだ|んだ|った|しない|なかった|できた|なった|いた|あった|たい|だ)$/;

const BRACKET_PAIRS = { '「': '」', '『': '』', '（': '）', '【': '】' };
const CLOSING_BRACKETS = new Set(Object.values(BRACKET_PAIRS));

const DOUBLED_PARTICLES = ['は', 'が', 'を', 'に', 'へ', 'と', 'も'];

const FULLWIDTH_ALNUM = /[０-９Ａ-Ｚａ-ｚ]/;

function isHiragana(ch) {
return ch >= 'ぁ' && ch <= 'ん';
}

// Characters after which an ASCII '.' or ',' counts as "inside Japanese
// text" (as opposed to 3.14, example.com or "a, b").
function isJapaneseChar(ch) {
if (ch === undefined) return false;
const cp = ch.codePointAt(0);
return (
(cp >= 0x3040 && cp <= 0x30ff) || // hiragana + katakana
(cp >= 0x4e00 && cp <= 0x9fff) || // kanji
'。、！？「」『』（）・'.includes(ch)
);
}

function toHalfwidth(ch) {
const cp = ch.codePointAt(0);
if (cp >= 0xff10 && cp <= 0xff19) return String.fromCodePoint(cp - 0xff10 + 0x30);
if (cp >= 0xff21 && cp <= 0xff3a) return String.fromCodePoint(cp - 0xff21 + 0x41);
if (cp >= 0xff41 && cp <= 0xff5a) return String.fromCodePoint(cp - 0xff41 + 0x61);
return ch;
}

// Split one line into sentences. A sentence ends at a Japanese sentence
// terminator (。．！？), swallowing any closing brackets that follow it;
// the trailing fragment of a line (no terminator) is also a sentence.
// Returns [{ start, text}] where start is the 0-based code-point index
// of the first non-space character of the sentence in the line.
function splitSentences(chars) {
const sentences = [];
let segStart = 0;
const push = (endExclusive) => {
const raw = chars.slice(segStart, endExclusive);
let lead = 0;
while (lead < raw.length && (raw[lead] === ' ' || raw[lead] === '\t' || raw[lead] === '　')) lead++;
const body = raw.slice(lead);
if (body.length > 0) {
sentences.push({ start: segStart + lead, text: body.join('')});
}
};
let i = 0;
while (i < chars.length) {
if (TERMINATORS.has(chars[i])) {
let j = i + 1;
while (j < chars.length && CLOSERS.has(chars[j])) j++;
push(j);
segStart = j;
i = j;
} else {
i++;
}
}
if (segStart < chars.length) push(chars.length);
return sentences;
}

// The classifiable core of a sentence: terminators, closing brackets and
// a trailing question particle か removed.
function sentenceCore(text) {
const chars = [...text];
while (chars.length > 0) {
const last = chars[chars.length - 1];
if (TERMINATORS.has(last) || CLOSERS.has(last)) chars.pop();
else break;
}
if (chars[chars.length - 1] === 'か') chars.pop();
return chars.join('');
}

function classifyStyle(core) {
if (POLITE_ENDING.test(core)) return 'polite';
if (PLAIN_ENDING.test(core)) return 'plain';
return null;
}

function styleName(style) {
return style === 'polite'? 'polite (です・ます)': 'plain (常体)';
}

// --- Individual checks -------------------------------------------------

function checkStyle(lines, options, issues) {
const classified = [];
lines.forEach((chars, li) => {
for (const s of splitSentences(chars)) {
const style = classifyStyle(sentenceCore(s.text));
if (style) classified.push({ line: li + 1, column: s.start + 1, style});
}
});
if (classified.length === 0) return;

let target = null;
if (options.style === 'desu') target = 'polite';
else if (options.style === 'plain') target = 'plain';
else {
const polite = classified.filter((s) => s.style === 'polite').length;
const plain = classified.length - polite;
if (polite > plain) target = 'polite';
else if (plain > polite) target = 'plain';
}
if (!target) return; // tie: no majority to deviate from

for (const s of classified) {
if (s.style!== target) {
issues.push({
line: s.line,
column: s.column,
code: 'JP001',
severity: 'error',
message:
`Mixed style: this sentence is ${styleName(s.style)}, ` +
`but the text's ${options.style? 'requested': 'majority'} style is ${styleName(target)}.`,
suggestion: `Unify the sentence ending to ${styleName(target)}.`,
});
}
}
}

function countChar(lines, target) {
let n = 0;
for (const chars of lines) for (const ch of chars) if (ch === target) n++;
return n;
}

function checkPunctuation(lines, issues) {
const jpPeriods = countChar(lines, '。');
const fwPeriods = countChar(lines, '．');
const jpCommas = countChar(lines, '、');
const fwCommas = countChar(lines, '，');
const majorityPeriod = jpPeriods >= fwPeriods? '。': '．';
const majorityComma = jpCommas >= fwCommas? '、': '，';

lines.forEach((chars, li) => {
chars.forEach((ch, i) => {
const column = i + 1;
if (ch === '。' && fwPeriods > jpPeriods) {
issues.push(punctIssue(li + 1, column, '。', majorityPeriod));
} else if (ch === '．' && jpPeriods > fwPeriods) {
issues.push(punctIssue(li + 1, column, '．', majorityPeriod));
} else if (ch === '、' && fwCommas > jpCommas) {
issues.push(punctIssue(li + 1, column, '、', majorityComma));
} else if (ch === '，' && jpCommas > fwCommas) {
issues.push(punctIssue(li + 1, column, '，', majorityComma));
} else if (ch === '.' && isJapaneseChar(chars[i - 1])) {
issues.push({
line: li + 1, column, code: 'JP002', severity: 'error',
message: `ASCII period '.' inside a Japanese sentence.`,
suggestion: `Use '${majorityPeriod}' instead.`,
});
} else if (ch === ',' && isJapaneseChar(chars[i - 1])) {
issues.push({
line: li + 1, column, code: 'JP002', severity: 'error',
message: `ASCII comma ',' inside a Japanese sentence.`,
suggestion: `Use '${majorityComma}' instead.`,
});
}
});
});
}

function punctIssue(line, column, found, majority) {
return {
line, column, code: 'JP002', severity: 'error',
message: `Inconsistent punctuation: '${found}' is used here, but '${majority}' is the majority style in this text.`,
suggestion: `Replace '${found}' with '${majority}'.`,
};
}

function checkFullwidth(lines, issues) {
lines.forEach((chars, li) => {
let i = 0;
while (i < chars.length) {
if (FULLWIDTH_ALNUM.test(chars[i])) {
let j = i;
while (j < chars.length && FULLWIDTH_ALNUM.test(chars[j])) j++;
const run = chars.slice(i, j).join('');
issues.push({
line: li + 1,
column: i + 1,
code: 'JP003',
severity: 'warning',
message: `Full-width Latin/digit characters '${run}' in regular text.`,
suggestion: `Use half-width '${[...run].map(toHalfwidth).join('')}'.`,
});
i = j;
} else {
i++;
}
}
});
}

// Doubled-particle check with a verified exception list. A bare surface
// scan would false-positive on legitimate word boundaries, so the
// following cases are deliberately NOT flagged (each has a test):
// - ははは… (3+ は): laughter, not particles.
// - はは right after 「/『 or at line start: dialogue laughter.
// - pair followed by hiragana: the second character starts a
// kana-written word — は+はな (花・鼻), は+はじ (始), は+はず (筈),
// も+もも (桃, itself followed by a particle), へ+へや (部屋),
// に+にし (西), と+とり (鳥), が+がっこう (学校) and so on.
// - もも at the end of a sentence/clause: read as the noun 桃.
// をを has no legitimate reading in modern standard Japanese and is
// always flagged.
function checkDoubledParticles(lines, issues) {
lines.forEach((chars, li) => {
let i = 0;
while (i < chars.length) {
const ch = chars[i];
if (!DOUBLED_PARTICLES.includes(ch)) {
i++;
continue;
}
let j = i;
while (j < chars.length && chars[j] === ch) j++;
const runLength = j - i;
if (runLength >= 2) {
const after = chars[j]; // first character after the run
let flagged = true;
if (ch === 'は' && runLength >= 3) flagged = false; // laughter
else if (ch === 'は' && runLength === 2 && (i === 0 || chars[i - 1] === '「' || chars[i - 1] === '『')) flagged = false; // dialogue laughter
else if (ch === 'も' && runLength === 2 && (after === undefined || '。、！？'.includes(after))) flagged = false; // 桃
else if (ch!== 'を' && after!== undefined && isHiragana(after)) flagged = false; // word boundary
if (flagged) {
issues.push({
line: li + 1,
column: i + 1,
code: 'JP004',
severity: 'error',
message: `Doubled particle '${ch.repeat(runLength)}' — likely a typo.`,
suggestion: `Remove one '${ch}'.`,
});
}
}
i = j;
}
});
}

function checkBrackets(lines, issues) {
lines.forEach((chars, li) => {
const stack = [];
chars.forEach((ch, i) => {
if (BRACKET_PAIRS[ch]) {
stack.push({ ch, column: i + 1});
} else if (CLOSING_BRACKETS.has(ch)) {
const top = stack[stack.length - 1];
if (top && BRACKET_PAIRS[top.ch] === ch) {
stack.pop();
} else {
issues.push({
line: li + 1,
column: i + 1,
code: 'JP005',
severity: 'error',
message: `Closing bracket '${ch}' has no matching opening bracket on this line.`,
suggestion: `Remove '${ch}' or add the matching opening bracket.`,
});
}
}
});
for (const open of stack) {
issues.push({
line: li + 1,
column: open.column,
code: 'JP005',
severity: 'error',
message: `Opening bracket '${open.ch}' is not closed on this line.`,
suggestion: `Add '${BRACKET_PAIRS[open.ch]}' or remove '${open.ch}'.`,
});
}
});
}

function checkLongSentences(lines, options, issues) {
const limit = options.maxLength?? 80;
lines.forEach((chars, li) => {
for (const s of splitSentences(chars)) {
const len = [...s.text].length;
if (len > limit) {
issues.push({
line: li + 1,
column: s.start + 1,
code: 'JP006',
severity: 'warning',
message: `Sentence is ${len} characters long (limit ${limit}).`,
suggestion: 'Consider splitting this sentence.',
});
}
}
});
}

function checkSpaces(lines, issues) {
lines.forEach((chars, li) => {
// Trailing whitespace run.
let trailStart = chars.length;
while (trailStart > 0 && (chars[trailStart - 1] === ' ' || chars[trailStart - 1] === '\t' || chars[trailStart - 1] === '　')) trailStart--;
if (trailStart < chars.length) {
issues.push({
line: li + 1,
column: trailStart + 1,
code: 'JP007',
severity: 'warning',
message: 'Trailing whitespace at the end of the line.',
suggestion: 'Remove the trailing whitespace.',
});
}
// Leading half-width spaces/tabs (a leading full-width space is the
// standard paragraph indent 字下げ and is not flagged). Skipped when
// the whole line is whitespace — already reported as trailing above.
if (trailStart > 0 && (chars[0] === ' ' || chars[0] === '\t')) {
issues.push({
line: li + 1,
column: 1,
code: 'JP007',
severity: 'warning',
message: 'Half-width space at the start of the line.',
suggestion: 'Remove it, or use a full-width space (　) for paragraph indentation.',
});
}
// Full-width spaces inside the line: skip the leading indent run and
// the trailing run (already reported above).
let indentEnd = 0;
while (indentEnd < chars.length && chars[indentEnd] === '　') indentEnd++;
for (let i = indentEnd; i < trailStart; i++) {
if (chars[i] === '　') {
issues.push({
line: li + 1,
column: i + 1,
code: 'JP007',
severity: 'warning',
message: 'Full-width space (　) inside the line.',
suggestion: 'Remove the full-width space.',
});
}
}
});
}

// --- Public API --------------------------------------------------------

export function checkText(text, options = {}) {
const clean = text.replace(/^﻿/, '');
const lines = clean.split('\n').map((l) => [...l.replace(/\r$/, '')]);
const issues = [];
checkStyle(lines, options, issues);
checkPunctuation(lines, issues);
checkFullwidth(lines, issues);
checkDoubledParticles(lines, issues);
checkBrackets(lines, issues);
checkLongSentences(lines, options, issues);
checkSpaces(lines, issues);
issues.sort((a, b) => a.line - b.line || a.column - b.column || a.code.localeCompare(b.code));
return issues;
}

// Safe fixes only — character-level, never touching sentence wording:
// JP002 unify punctuation to the majority style of the text
// JP003 full-width Latin/digits -> half-width
// JP007 trailing whitespace at line ends removed
// Returns { text, applied: [{ code, count}]} with count = number of
// characters changed/removed; codes with zero changes are omitted.
export function fixText(text, options = {}) {
const counts = { JP002: 0, JP003: 0, JP007: 0};

// Majority styles are judged on the original text.
const rawLines = text.split('\n').map((l) => [...l.replace(/\r$/, '')]);
const jpPeriods = countChar(rawLines, '。');
const fwPeriods = countChar(rawLines, '．');
const jpCommas = countChar(rawLines, '、');
const fwCommas = countChar(rawLines, '，');
const majorityPeriod = jpPeriods >= fwPeriods? '。': '．';
const majorityComma = jpCommas >= fwCommas? '、': '，';
const minorityPeriod = majorityPeriod === '。'? '．': '。';
const minorityComma = majorityComma === '、'? '，': '、';

const fixedLines = text.split('\n').map((line) => {
const hadCR = line.endsWith('\r');
const chars = [...line.replace(/\r$/, '')];
const out = chars.map((ch, i) => {
if (FULLWIDTH_ALNUM.test(ch)) {
counts.JP003++;
return toHalfwidth(ch);
}
if (ch === minorityPeriod || ch === minorityComma) {
counts.JP002++;
return ch === minorityPeriod? majorityPeriod: majorityComma;
}
if (ch === '.' && isJapaneseChar(chars[i - 1])) {
counts.JP002++;
return majorityPeriod;
}
if (ch === ',' && isJapaneseChar(chars[i - 1])) {
counts.JP002++;
return majorityComma;
}
return ch;
});
let joined = out.join('');
const trimmed = joined.replace(/[ \t　]+$/, '');
counts.JP007 += [...joined].length - [...trimmed].length;
return trimmed + (hadCR? '\r': '');
});

return {
text: fixedLines.join('\n'),
applied: Object.entries(counts)
.filter(([, count]) => count > 0)
.map(([code, count]) => ({ code, count})),
};
}
