#!/usr/bin/env node
// jp-proof CLI — offline, rule-based proofreading for Japanese text.
//
// Usage:
//   jp-proof [options] <file...>
//   jp-proof [options] -            read from stdin (check only)
//
// Options:
//   --fix              apply safe fixes in place, then re-check
//   --json             machine-readable output
//   --style <desu|plain>  force the target style for rule JP001
//                         (default: the majority style of the text)
//   --max-length <n>   sentence length limit for rule JP006 (default 80)
//   -h, --help         show this help
//
// Output: one line per issue — file:line:column [CODE] message → suggestion
// Exit status: 1 when any error-severity issue is found, 0 otherwise,
// 2 on usage errors.

import { readFileSync, writeFileSync } from 'node:fs';
import { checkText, fixText } from './proof.js';

const USAGE = `Usage: jp-proof [options] <file...>

Offline, rule-based proofreader for Japanese text (no dictionary, no API).

Options:
  --fix              apply safe fixes in place, then re-check
  --json             machine-readable output
  --style <desu|plain>  force the target style for rule JP001
  --max-length <n>   sentence length limit for rule JP006 (default 80)
  -h, --help         show this help

Input: one or more files, or "-" to read stdin (check only).
Exit: 1 if any error-severity issue exists, 0 otherwise, 2 on usage error.`;

function fail(msg) {
  process.stderr.write(`jp-proof: ${msg}\n`);
  process.exit(2);
}

function parseArgs(argv) {
  const opts = { fix: false, json: false, style: null, maxLength: 80, files: [] };
  const args = argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--fix') opts.fix = true;
    else if (a === '--json') opts.json = true;
    else if (a === '-h' || a === '--help') {
      process.stdout.write(USAGE + '\n');
      process.exit(0);
    } else if (a === '--style') {
      const v = args[++i];
      if (v !== 'desu' && v !== 'plain') fail(`--style must be "desu" or "plain", got "${v ?? ''}"`);
      opts.style = v;
    } else if (a === '--max-length') {
      const v = Number(args[++i]);
      if (!Number.isInteger(v) || v <= 0) fail('--max-length must be a positive integer');
      opts.maxLength = v;
    } else if (a.startsWith('--')) {
      fail(`unknown option: ${a}`);
    } else {
      opts.files.push(a);
    }
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv);
  if (opts.files.length === 0) {
    process.stderr.write(USAGE + '\n');
    process.exit(2);
  }
  if (opts.fix && opts.files.includes('-')) {
    fail('--fix is not supported for stdin input');
  }

  const allIssues = [];
  const allFixes = [];
  let errors = 0;
  let warnings = 0;

  for (const file of opts.files) {
    let text;
    if (file === '-') {
      try {
        text = readFileSync(0, 'utf8');
      } catch {
        fail('could not read stdin');
      }
    } else {
      try {
        text = readFileSync(file, 'utf8');
      } catch {
        fail(`cannot read file: ${file}`);
      }
    }

    if (opts.fix) {
      const { text: fixed, applied } = fixText(text, opts);
      if (applied.length > 0) {
        writeFileSync(file, fixed);
        text = fixed;
        for (const a of applied) allFixes.push({ file, code: a.code, count: a.count });
        if (!opts.json) {
          const total = applied.reduce((s, a) => s + a.count, 0);
          const detail = applied.map((a) => `${a.code}×${a.count}`).join(', ');
          process.stdout.write(`${file}: applied ${total} fix(es) (${detail})\n`);
        }
      }
    }

    const issues = checkText(text, opts);
    for (const issue of issues) {
      allIssues.push({ file, ...issue });
      if (issue.severity === 'error') errors++;
      else warnings++;
    }
  }

  if (opts.json) {
    process.stdout.write(
      JSON.stringify(
        {
          issues: allIssues,
          fixes: allFixes,
          summary: { errors, warnings, files: opts.files.length },
        },
        null,
        2,
      ) + '\n',
    );
  } else {
    for (const issue of allIssues) {
      const sug = issue.suggestion ? ` → ${issue.suggestion}` : '';
      process.stdout.write(
        `${issue.file}:${issue.line}:${issue.column} [${issue.code}] ${issue.message}${sug}\n`,
      );
    }
    process.stdout.write(
      `jp-proof: ${errors} error(s), ${warnings} warning(s) in ${opts.files.length} file(s)\n`,
    );
  }

  process.exit(errors > 0 ? 1 : 0);
}

main();
