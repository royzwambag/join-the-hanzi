// Usage: node scripts/build-words.mjs <path to complete.json>
// Joins our own meanings with the level and pinyin from the HSK list:
// https://github.com/drkameleon/complete-hsk-vocabulary (MIT)
import { readFileSync, writeFileSync } from 'node:fs';

const listPath = process.argv[2];
if (!listPath) {
  console.error('Pass the path to complete.json from the HSK list.');
  process.exit(1);
}

const list = new Map(JSON.parse(readFileSync(listPath, 'utf8')).map((e) => [e.simplified, e]));
const source = readFileSync(new URL('../data/meanings.txt', import.meta.url), 'utf8');
const problems = [];
const seen = new Set();
const words = [];

for (const line of source.split('\n')) {
  if (!line.trim() || line.startsWith('#')) continue;
  const [level, word, left, right, meaning] = line.split('|');
  const entry = list.get(word);
  if (!meaning) problems.push(`${word}: incomplete line`);
  if (seen.has(word)) problems.push(`${word}: listed twice`);
  seen.add(word);
  if (!entry) {
    problems.push(`${word}: not in the HSK list`);
    continue;
  }
  if (!entry.level.includes(`newest-${level}`)) {
    problems.push(`${word}: expected newest-${level}, list says ${entry.level.join(', ')}`);
  }
  const readings = [...new Set(entry.forms.map((f) => f.transcriptions.pinyin.toLowerCase()))];
  if (readings.length !== 1) problems.push(`${word}: several readings: ${readings.join(' / ')}`);
  // Keep the capital only when the word is always a name, like Zhōngguó.
  const spellings = entry.forms.map((f) => f.transcriptions.pinyin);
  const pinyin = (spellings.includes(readings[0]) ? readings[0] : spellings[0]).split(' ');
  if (pinyin.length !== 2) problems.push(`${word}: expected two syllables, got ${readings[0]}`);
  words.push({ level: Number(level), word, pinyin, parts: [left, right], meaning });
}

for (const level of [1, 2, 3, 4, 5, 6]) {
  const count = words.filter((w) => w.level === level).length;
  if (count !== 50) problems.push(`HSK ${level}: ${count} words, expected 50`);
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}

const out = new URL('../src/words.json', import.meta.url);
writeFileSync(out, '[\n' + words.map((w) => '  ' + JSON.stringify(w)).join(',\n') + '\n]\n');
console.log(`Wrote ${words.length} words.`);
