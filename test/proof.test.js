import { test} from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync} from 'node:fs';
import { fileURLToPath} from 'node:url';
import { dirname, join} from 'node:path';
import { checkText, fixText} from '../src/proof.js';

const here = dirname(fileURLToPath(import.meta.url));
const examples = join(here, '..', 'examples');

const byCode = (issues, code) => issues.filter((i) => i.code === code);

// --- JP001: mixed style ------------------------------------------------

test('JP001 flags the minority-style sentence at its start position', () => {
const issues = byCode(
checkText('今日は晴れです。明日も晴れるだろう。明後日は雨です。'),
'JP001',
);
assert.equal(issues.length, 1);
assert.equal(issues[0].line, 1);
assert.equal(issues[0].column, 9); // second sentence starts after 。 at col 8
assert.equal(issues[0].severity, 'error');
});

test('JP001 stays silent for uniformly polite text', () => {
const issues = byCode(checkText('今日は晴れです。明日も晴れるでしょう。'), 'JP001');
assert.equal(issues.length, 0);
});

test('JP001 stays silent for uniformly plain text', () => {
const issues = byCode(checkText('彼は学生だ。毎日勉強する。'), 'JP001');
assert.equal(issues.length, 0);
});

test('JP001 stays silent on a 1-1 tie (no majority)', () => {
const issues = byCode(checkText('彼は学生だ。彼女は先生です。'), 'JP001');
assert.equal(issues.length, 0);
});

test('JP001 honors a forced --style target', () => {
const a = byCode(checkText('彼は学生です。', { style: 'plain'}), 'JP001');
assert.equal(a.length, 1);
assert.equal(a[0].column, 1);
const b = byCode(checkText('彼は学生だ。', { style: 'desu'}), 'JP001');
assert.equal(b.length, 1);
});

test('JP001 does not flag style-less fragments (noun endings)', () => {
const issues = byCode(checkText('今日は晴れです。明日は雨。'), 'JP001');
assert.equal(issues.length, 0);
});

// --- JP002: punctuation consistency ------------------------------------

test('JP002 flags the minority full-width period at its position', () => {
const issues = byCode(checkText('一つ目です。二つ目です．三つ目です。'), 'JP002');
assert.equal(issues.length, 1);
assert.equal(issues[0].column, 12);
assert.match(issues[0].suggestion, /。/);
});

test('JP002 flags the minority full-width comma at its position', () => {
const issues = byCode(checkText('りんご、みかん、ぶどう，すいか'), 'JP002');
assert.equal(issues.length, 1);
assert.equal(issues[0].column, 12);
});

test('JP002 flags an ASCII period inside a Japanese sentence', () => {
const issues = byCode(checkText('これはテストです.次です。'), 'JP002');
assert.equal(issues.length, 1);
assert.equal(issues[0].column, 9);
});

test('JP002 ignores ASCII dots in numbers and Latin words', () => {
const issues = byCode(
checkText('合計は3.14です。example.comは便利です。Ver 2.0を使います。'),
'JP002',
);
assert.equal(issues.length, 0);
});

test('JP002 stays silent when punctuation is consistent', () => {
const issues = byCode(checkText('一つ目です、二つ目です。三つ目です。'), 'JP002');
assert.equal(issues.length, 0);
});

// --- JP003: full-width alphanumerics -----------------------------------

test('JP003 flags each full-width run with its start column', () => {
const issues = byCode(checkText('ＡＢＣと１２３'), 'JP003');
assert.equal(issues.length, 2);
assert.equal(issues[0].column, 1);
assert.equal(issues[1].column, 5);
assert.equal(issues[0].severity, 'warning');
assert.match(issues[0].suggestion, /ABC/);
});

test('JP003 stays silent for half-width text', () => {
const issues = byCode(checkText('ABCと123です。'), 'JP003');
assert.equal(issues.length, 0);
});

// --- JP004: doubled particles ------------------------------------------

test('JP004 flags はは before a kanji predicate', () => {
const issues = byCode(checkText('私はは学生です。'), 'JP004');
assert.equal(issues.length, 1);
assert.equal(issues[0].column, 2);
assert.equal(issues[0].severity, 'error');
});

test('JP004 flags がが and をを', () => {
assert.equal(byCode(checkText('彼がが行きます。'), 'JP004').length, 1);
const wo = byCode(checkText('本をを読む。'), 'JP004');
assert.equal(wo.length, 1);
assert.equal(wo[0].column, 2);
});

test('JP004 flags もも when a real doubling is meant (before kanji)', () => {
const issues = byCode(checkText('私もも行きます。'), 'JP004');
assert.equal(issues.length, 1);
assert.equal(issues[0].column, 2);
});

test('JP004 exception: は + kana word (花 written はな)', () => {
const issues = byCode(checkText('今日ははなが咲きます。'), 'JP004');
assert.equal(issues.length, 0);
});

test('JP004 exception: laughter ははは', () => {
const issues = byCode(checkText('彼ははははと笑いました。'), 'JP004');
assert.equal(issues.length, 0);
});

test('JP004 exception: もも as the noun 桃 before a particle', () => {
assert.equal(byCode(checkText('ももが木から落ちました。'), 'JP004').length, 0);
assert.equal(byCode(checkText('ももは甘い果物です。'), 'JP004').length, 0);
});

test('JP004 stays silent for normal particle use', () => {
const issues = byCode(checkText('私は本を読んで、彼は学校へ行きます。'), 'JP004');
assert.equal(issues.length, 0);
});

// --- JP005: bracket balance --------------------------------------------

test('JP005 flags an unclosed opening bracket at its position', () => {
const issues = byCode(checkText('彼は「行くと言った。'), 'JP005');
assert.equal(issues.length, 1);
assert.equal(issues[0].column, 3);
});

test('JP005 flags a closing bracket with no opening bracket', () => {
const issues = byCode(checkText('彼は行く」と言った。'), 'JP005');
assert.equal(issues.length, 1);
assert.equal(issues[0].column, 5);
});

test('JP005 accepts nested quotes and full-width parentheses', () => {
assert.equal(byCode(checkText('彼は『「行く」と言った』と話した。'), 'JP005').length, 0);
assert.equal(byCode(checkText('（注意）大事です。見てください。'), 'JP005').length, 0);
});

// --- JP006: long sentences ----------------------------------------------

test('JP006 flags a sentence over the default 80 characters', () => {
const issues = byCode(checkText('あ'.repeat(81) + '。'), 'JP006');
assert.equal(issues.length, 1);
assert.equal(issues[0].column, 1);
assert.equal(issues[0].severity, 'warning');
});

test('JP006 accepts a sentence of exactly 80 characters', () => {
const issues = byCode(checkText('あ'.repeat(79) + '。'), 'JP006');
assert.equal(issues.length, 0);
});

test('JP006 honors a custom maxLength', () => {
const issues = byCode(checkText('今日は晴れです。', { maxLength: 5}), 'JP006');
assert.equal(issues.length, 1);
});

// --- JP007: stray spaces -------------------------------------------------

test('JP007 flags a full-width space inside a line', () => {
const issues = byCode(checkText('今日は　晴れです。'), 'JP007');
assert.equal(issues.length, 1);
assert.equal(issues[0].column, 4);
});

test('JP007 accepts a leading full-width space as paragraph indent', () => {
const issues = byCode(checkText('　今日は晴れです。'), 'JP007');
assert.equal(issues.length, 0);
});

test('JP007 flags trailing whitespace and leading half-width space', () => {
const trail = byCode(checkText('今日は晴れです。 '), 'JP007');
assert.equal(trail.length, 1);
assert.equal(trail[0].column, 9);
const lead = byCode(checkText(' 今日は晴れです。'), 'JP007');
assert.equal(lead.length, 1);
assert.equal(lead[0].column, 1);
});

// --- --fix ----------------------------------------------------------------

test('fix unifies punctuation to the majority and half-widths alphanumerics', () => {
const { text, applied} = fixText('資料はＡＢＣです．次もテストです。本文です。');
assert.equal(text, '資料はABCです。次もテストです。本文です。');
assert.deepEqual(
applied.map((a) => a.code).sort(),
['JP002', 'JP003'],
);
const rest = checkText(text).filter((i) => i.code === 'JP002' || i.code === 'JP003');
assert.equal(rest.length, 0);
});

test('fix unifies commas and strips trailing whitespace', () => {
const { text} = fixText('りんご、みかん、ぶどう，すいか \n次です。');
assert.equal(text, 'りんご、みかん、ぶどう、すいか\n次です。');
assert.equal(checkText(text).length, 0);
});

test('fix never rewrites sentence wording (style issues untouched)', () => {
const src = '今日は晴れです。明日も晴れるだろう。明後日は雨です。';
const { text, applied} = fixText(src);
assert.equal(text, src);
assert.equal(applied.length, 0);
assert.equal(byCode(checkText(text), 'JP001').length, 1);
});

// --- Bundled examples ------------------------------------------------------

test('examples/sample-good.txt is completely clean', () => {
const text = readFileSync(join(examples, 'sample-good.txt'), 'utf8');
assert.deepEqual(checkText(text), []);
});

test('examples/sample-bad.txt triggers every rule code at least once', () => {
const text = readFileSync(join(examples, 'sample-bad.txt'), 'utf8');
const codes = new Set(checkText(text).map((i) => i.code));
for (const code of ['JP001', 'JP002', 'JP003', 'JP004', 'JP005', 'JP006', 'JP007']) {
assert.ok(codes.has(code), `expected ${code} in sample-bad.txt`);
}
});
