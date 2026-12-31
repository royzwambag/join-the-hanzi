import characters from './characters.json';
import { ALSO_MEANS, SAME_WORD, TOO_CLOSE } from './synonyms';
import data from './words.json';

export interface Word {
  level: number;
  word: string;
  pinyin: string[];
  parts: string[];
  meaning: string;
}

/** 'tone' is the right pinyin with the wrong tone, 'sound' is a different character that sounds the same. */
type Mark = 'green' | 'yellow' | 'sound' | 'tone' | 'grey';
export type Hint = 'first' | 'second' | 'tone' | 'character';
export type Side = 0 | 1;
/** Pick from a tray of characters, or type them. */
export type Mode = 'pick' | 'type';

interface Guess {
  char: string;
  mark: Mark;
  /** The reading to show, which is the one that matched if any did. */
  sound: string;
}

export interface Round {
  word: Word;
  tray: string[];
  picks: [string | null, string | null];
  /** Which place the player wants to fill first. */
  side: Side;
  /** The checked pairs, each a left and a right character. */
  tries: [Guess, Guess][];
  hints: Hint[];
  /** Which character the character hint gave away. */
  given: Side | null;
  phase: 'characters' | 'done';
  won: boolean;
}

export const WORDS: Word[] = data;
/** Every HSK 1 to 6 character with its readings, most common first. */
export const CHARACTERS: Record<string, string[]> = characters;
export const LEVELS = [1, 2, 3, 4, 5, 6];
/** The hints that open the left and right cards. */
export const CARD_HINTS = ['first', 'second'] as const;
export const MAX_TRIES = 4;
export const MAX_STARS = 5;
export const TRAY_SIZE = 10;

type Random = () => number;

const meaningsOf = new Map<string, Set<string>>();
for (const { word, parts } of WORDS) {
  [...word].forEach((char, i) => {
    meaningsOf.set(char, (meaningsOf.get(char) ?? new Set()).add(parts[i]!));
  });
}

/** Tone number of one syllable, 0 for the light tone. */
export function toneOf(syllable: string): number {
  const marks = ['\u0304', '\u0301', '\u030c', '\u0300'];
  const letters = syllable.normalize('NFD');
  return marks.findIndex((m) => letters.includes(m)) + 1;
}

/** Pinyin without its tone mark. */
export function toneless(syllable: string): string {
  return syllable.normalize('NFD').replace(/[\u0304\u0301\u030c\u0300]/g, '').normalize('NFC');
}

/** A character's pinyin in this round: the word's own reading, unless it's light there. */
export function soundIn(word: Word, char: string): string {
  const i = [...word.word].indexOf(char);
  const own = i < 0 ? undefined : word.pinyin[i]!.toLowerCase();
  if (own && toneOf(own) > 0) return own;
  const readings = CHARACTERS[char] ?? [];
  // Our words can end in a light tone. Show how that character sounds on its own.
  const full = meaningsOf.has(char) ? readings.find((r) => toneOf(r) > 0) : undefined;
  return full ?? readings[0] ?? '';
}

export function joinPinyin([a, b]: string[]): string {
  return /^[aoeāáǎàōóǒòēéěè]/.test(b!) ? `${a}'${b}` : `${a}${b}`;
}

export function synonymsOf(word: Word): string[] {
  return SAME_WORD[word.word] ?? [];
}

function sameMeaning(char: string, clue: string): boolean {
  return !!meaningsOf.get(char)?.has(clue) || !!ALSO_MEANS[clue]?.includes(char);
}

export function tooClose(char: string, clue: string, answer: string): boolean {
  return (
    sameMeaning(char, clue) ||
    TOO_CLOSE.some((group) => group.includes(char) && group.includes(answer))
  );
}

function shuffle<T>(items: T[], random: Random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

function makeTray(word: Word, random: Random): string[] {
  const answer = [...word.word];
  const nearby = WORDS.filter((w) => w.level === word.level || w.level === word.level - 1);
  const pool = new Set(nearby.flatMap((w) => [...w.word]));
  const others = [...pool].filter(
    (char) =>
      !answer.includes(char) &&
      !synonymsOf(word).some((s) => s.includes(char)) &&
      !answer.some((a, i) => tooClose(char, word.parts[i]!, a)),
  );
  return shuffle([...answer, ...shuffle(others, random).slice(0, TRAY_SIZE - 2)], random);
}

export function newRound(word: Word, random: Random = Math.random): Round {
  return {
    word,
    tray: makeTray(word, random),
    picks: [null, null],
    side: 0,
    tries: [],
    hints: [],
    given: null,
    phase: 'characters',
    won: false,
  };
}

export function markGuess(word: Word, side: Side, char: string): Guess {
  const usual = soundIn(word, char);
  if (word.word[side] === char) return { char, mark: 'green', sound: usual };
  if (word.word.includes(char)) return { char, mark: 'yellow', sound: usual };
  const answer = soundIn(word, word.word[side]!);
  const readings = [usual, ...(CHARACTERS[char] ?? [])];
  if (readings.includes(answer)) return { char, mark: 'sound', sound: answer };
  const close = readings.find((r) => toneless(r) === toneless(answer));
  return close ? { char, mark: 'tone', sound: close } : { char, mark: 'grey', sound: usual };
}

/** True when this side's character is already known, from a green tile or the hint. */
export function isKnown(round: Round, side: Side): boolean {
  return round.given === side || round.tries.some((pair) => pair[side].mark === 'green');
}

export function isRuledOut(round: Round, char: string): boolean {
  return round.tries.flat().some((g) => g.char === char && !round.word.word.includes(char));
}

/** The place the next character goes, or null when both are filled. */
export function target(round: Round): Side | null {
  if (!round.picks[round.side]) return round.side;
  const free = round.picks.indexOf(null);
  return free < 0 ? null : (free as Side);
}

export function pick(round: Round, char: string): void {
  if (round.phase !== 'characters') return;
  const at = round.picks.indexOf(char);
  if (at >= 0) return unpick(round, at as Side);
  const free = target(round);
  if (free !== null) round.picks[free] = char;
}

export function unpick(round: Round, side: Side): void {
  if (round.phase === 'characters' && !isKnown(round, side)) round.picks[side] = null;
}

export type Checked =
  | { outcome: 'marked'; guesses: [Guess, Guess]; /** The places that weren't known before. */ sides: Side[] }
  | { outcome: 'repeat' }
  | { outcome: 'synonym'; synonym: string }
  | { outcome: 'near'; near: { side: Side; char: string }[] };

export function canCheck(round: Round): boolean {
  return round.phase === 'characters' && !round.picks.includes(null);
}

/** Checks both characters together. Only a marked pair uses a try. */
export function check(round: Round): Checked | null {
  const { word, tries, hints } = round;
  const [left, right] = round.picks;
  if (!canCheck(round) || !left || !right) return null;
  round.side = 0;
  const sides = ([0, 1] as const).filter((side) => !isKnown(round, side));

  if (tries.some(([a, b]) => a.char === left && b.char === right)) {
    clear(round, sides);
    return { outcome: 'repeat' };
  }
  const synonym = synonymsOf(word).find((s) => s === left + right);
  if (synonym) {
    clear(round, sides);
    return { outcome: 'synonym', synonym };
  }
  // Only fair once the player has seen what that side means.
  const near = sides
    .map((side) => ({ side, char: round.picks[side]! }))
    .filter(
      ({ side, char }) =>
        hints.includes(CARD_HINTS[side]) && !word.word.includes(char) && sameMeaning(char, word.parts[side]!),
    );
  if (near.length) {
    clear(round, near.map(({ side }) => side));
    return { outcome: 'near', near };
  }

  const guesses: [Guess, Guess] = [markGuess(word, 0, left), markGuess(word, 1, right)];
  tries.push(guesses);
  clear(round, sides.filter((side) => !isKnown(round, side)));
  settle(round);
  return { outcome: 'marked', guesses, sides };
}

function clear(round: Round, sides: Side[]): void {
  for (const side of sides) round.picks[side] = null;
}

function settle(round: Round): void {
  if (isKnown(round, 0) && isKnown(round, 1)) {
    round.phase = 'done';
    round.won = true;
  } else if (round.tries.length >= MAX_TRIES) {
    round.phase = 'done';
  }
}

export function openHint(round: Round, hint: Hint): void {
  if (round.phase !== 'characters' || round.hints.includes(hint)) return;
  round.hints.push(hint);
  if (hint !== 'character') return;
  const side = isKnown(round, 0) ? 1 : 0;
  const char = round.word.word[side]!;
  const elsewhere = round.picks.indexOf(char);
  if (elsewhere >= 0) round.picks[elsewhere] = null;
  round.given = side;
  round.picks[side] = char;
  settle(round);
}

/** Five stars, less one per hint. A solved word always earns one. */
export function starsFor(round: Round): number {
  if (round.phase === 'done' && !round.won) return 0;
  return Math.max(1, MAX_STARS - round.hints.length);
}
