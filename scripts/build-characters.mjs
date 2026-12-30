// Usage: node scripts/build-characters.mjs <complete.json> <Unihan_Readings.txt>
// Lists every character in HSK 1 to 6 with its readings, for the typing dropdown.
// Most common characters first, and each character's most common reading first.
// Characters: https://github.com/drkameleon/complete-hsk-vocabulary (MIT)
// Readings: https://www.unicode.org/Public/UCD/latest/ucd/Unihan.zip
import { readFileSync, writeFileSync } from 'node:fs';

const [listPath, unihanPath] = process.argv.slice(2);
if (!listPath || !unihanPath) {
  console.error('Pass the paths to complete.json and Unihan_Readings.txt.');
  process.exit(1);
}

const ranks = new Map();
for (const entry of JSON.parse(readFileSync(listPath, 'utf8'))) {
  if (!entry.level.some((l) => /^newest-[1-6]$/.test(l))) continue;
  for (const char of entry.simplified) {
    if (!/^[\u4e00-\u9fff]$/.test(char)) continue;
    ranks.set(char, Math.min(ranks.get(char) ?? Infinity, entry.frequency ?? Infinity));
  }
}

// kHanyuPinlu lists readings by how often they're used, e.g. "de(75596) dì(157)".
// kMandarin is the usual reading, for characters without those counts.
const counted = new Map();
const usual = new Map();
for (const line of readFileSync(unihanPath, 'utf8').split('\n')) {
  if (!line.startsWith('U+')) continue;
  const [code, field, value] = line.split('\t');
  if (field !== 'kHanyuPinlu' && field !== 'kMandarin') continue;
  const char = String.fromCodePoint(parseInt(code.slice(2), 16));
  const sounds = value.normalize('NFC').split(' ').map((s) => s.replace(/\(\d+\)/, ''));
  if (field === 'kHanyuPinlu') counted.set(char, sounds);
  else usual.set(char, sounds.slice(0, 1));
}

// Make sure every word in the game can be found by the way it is said in that word.
for (const { word, pinyin } of JSON.parse(readFileSync(new URL('../src/words.json', import.meta.url), 'utf8'))) {
  [...word].forEach((char, i) => {
    const sounds = counted.get(char) ?? usual.get(char) ?? [];
    const sound = pinyin[i].toLowerCase();
    if (!sounds.includes(sound)) counted.set(char, [...sounds, sound]);
  });
}

const toneless = (s) => s.normalize('NFD').replace(/[\u0304\u0301\u030c\u0300]/g, '');
const isLight = (s) => toneless(s) === s.normalize('NFD');

const missing = [];
const rows = [...ranks]
  .sort(([, a], [, b]) => (a === b ? 0 : a - b))
  .flatMap(([char]) => {
    const sounds = counted.get(char) ?? usual.get(char);
    if (!sounds) {
      missing.push(char);
      return [];
    }
    // Many characters go light at the end of a word. Only keep that when it's the main reading.
    const kept = sounds.filter(
      (s, i) => i === 0 || !isLight(s) || !sounds.some((o) => o !== s && toneless(o) === toneless(s)),
    );
    return [`  ${JSON.stringify(char)}: ${JSON.stringify(kept)}`];
  });

if (missing.length) {
  console.error(`No reading for: ${missing.join(' ')}`);
  process.exit(1);
}
writeFileSync(new URL('../src/characters.json', import.meta.url), `{\n${rows.join(',\n')}\n}\n`);
console.log(`Wrote ${rows.length} characters.`);
