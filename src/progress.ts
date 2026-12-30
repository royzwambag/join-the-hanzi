import { LEVELS, WORDS, type Mode, type Word } from './game';

interface WordRecord {
  /** Best stars so far, 0 if never solved. */
  best: number;
  lastSeen: number;
  /** Round number from which a missed word comes back, null if it isn't owed. */
  due: number | null;
}

interface Progress {
  level: number;
  rounds: number;
  words: Record<string, WordRecord>;
  seenHelp: boolean;
  mode: Mode;
  /** Show pinyin on the tray. */
  pinyin: boolean;
}

const KEY = 'join-the-hanzi';
export const COMES_BACK_AFTER = 3;

export const emptyProgress = (): Progress => ({
  level: 1,
  rounds: 0,
  words: {},
  seenHelp: false,
  mode: 'type',
  pinyin: false,
});

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** Keeps what is usable, so damaged or old data can't break the game. */
export function parseProgress(saved: unknown): Progress {
  const start = emptyProgress();
  if (!isObject(saved)) return start;
  const rounds = Number.isInteger(saved.rounds) ? (saved.rounds as number) : start.rounds;
  const isRecord = (entry: [string, unknown]): entry is [string, WordRecord] => {
    const value = entry[1];
    return (
      isObject(value) &&
      Number.isInteger(value.best) &&
      Number.isInteger(value.lastSeen) &&
      (value.lastSeen as number) <= rounds &&
      (value.due === null || Number.isInteger(value.due))
    );
  };
  return {
    level: LEVELS.find((level) => level === saved.level) ?? start.level,
    rounds,
    words: Object.fromEntries(Object.entries(isObject(saved.words) ? saved.words : {}).filter(isRecord)),
    seenHelp: saved.seenHelp === true,
    mode: saved.mode === 'pick' ? 'pick' : 'type',
    pinyin: saved.pinyin === true,
  };
}

export function loadProgress(): Progress {
  try {
    return parseProgress(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return emptyProgress();
  }
}

/** False when the browser won't store anything, e.g. in some private windows. */
export function saveProgress(progress: Progress): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}

export function record(progress: Progress, word: Word, stars: number): void {
  progress.rounds += 1;
  progress.words[word.word] = {
    best: Math.max(stars, progress.words[word.word]?.best ?? 0),
    lastSeen: progress.rounds,
    due: stars === 0 ? progress.rounds + COMES_BACK_AFTER : null,
  };
}

export function solvedIn(progress: Progress, level: number): number {
  return WORDS.filter((w) => w.level === level && (progress.words[w.word]?.best ?? 0) > 0).length;
}

/** Missed words that are due, then new words, then the ones that went worst. */
export function nextWord(progress: Progress, random: () => number = Math.random): Word {
  const get = (w: Word) => progress.words[w.word];
  const isRecent = (w: Word) =>
    (get(w)?.lastSeen ?? -Infinity) > progress.rounds - COMES_BACK_AFTER;
  const words = WORDS.filter((w) => w.level === progress.level && !isRecent(w));

  const due = words
    .filter((w) => get(w)?.due != null && get(w)!.due! <= progress.rounds)
    .sort((a, b) => get(a)!.due! - get(b)!.due!);
  if (due[0]) return due[0];

  const fresh = words.filter((w) => !get(w));
  if (fresh.length) return fresh[Math.floor(random() * fresh.length)]!;

  return words.sort(
    (a, b) => get(a)!.best - get(b)!.best || get(a)!.lastSeen - get(b)!.lastSeen,
  )[0]!;
}
