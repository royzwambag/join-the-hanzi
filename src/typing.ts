import { CHARACTERS, toneless, toneOf } from './game';

interface Suggestion {
  char: string;
  sounds: string[];
}

export interface Suggestions {
  items: Suggestion[];
  /** What's left to type after this character, when a whole word was typed. */
  rest: string;
}

const SHOWN = 20;

/** Lower case, no tone marks, and ü written as v. */
function plain(text: string): string {
  return toneless(text.toLowerCase()).replace(/ü|u:/g, 'v');
}

const entries = Object.entries(CHARACTERS).map(([char, sounds]) => ({
  char,
  sounds: sounds.map((sound) => ({ sound, base: plain(sound), tone: toneOf(sound) })),
}));

// People type ü as either v or u.
const spellings = (base: string) => [base, base.replace('v', 'u')];
const syllables = new Set(entries.flatMap((e) => e.sounds.flatMap((s) => spellings(s.base))));

function search(text: string, tone: number | null): { exact: Suggestion[]; longer: Suggestion[] } {
  const matching = (fits: (spelling: string) => boolean) =>
    entries.flatMap(({ char, sounds }) => {
      const hits = sounds.filter(
        (s) => (tone === null || s.tone === tone) && spellings(s.base).some(fits),
      );
      return hits.length ? [{ char, sounds: hits.map((s) => s.sound) }] : [];
    });
  const exact = matching((s) => s === text);
  const found = new Set(exact.map((s) => s.char));
  const longer =
    tone === null ? matching((s) => s.startsWith(text)).filter((s) => !found.has(s.char)) : [];
  return { exact, longer: longer.slice(0, Math.max(0, SHOWN - exact.length)) };
}

// 5 is the light tone. Most characters only list their full tone, so 5 matches any.
const toneFrom = (digit: string | undefined) => (digit && digit !== '5' ? Number(digit) : null);

/** Characters for typed pinyin (dian, dian4, diàn, diannao) or typed characters, without the placed ones. */
export function suggest(query: string, placed: (string | null)[] = []): Suggestions {
  const typed = [...query].filter((char) => CHARACTERS[char] && !placed.includes(char));
  if (typed[0]) {
    return {
      items: [{ char: typed[0], sounds: CHARACTERS[typed[0]]! }],
      rest: typed.slice(1).join(''),
    };
  }

  const unplaced = (items: Suggestion[]) => items.filter((s) => !placed.includes(s.char));
  const text = plain(query).trim();
  const single = /^([a-z]+)([1-5])?$/.exec(text);
  if (single) {
    const { exact, longer } = search(single[1]!, toneFrom(single[2]) ?? (toneOf(query) || null));
    if (exact.length || longer.length) return { items: unplaced([...exact, ...longer]), rest: '' };
  }

  const split = splitWord(text);
  if (!split) return { items: [], rest: '' };
  return { items: unplaced(search(split.head, split.tone).exact), rest: split.rest };
}

/** Takes the longest first syllable that leaves something typeable. */
function splitWord(text: string) {
  let fallback: { head: string; tone: number | null; rest: string } | undefined;
  for (let length = Math.min(6, text.length); length > 0; length--) {
    const head = text.slice(0, length);
    if (!syllables.has(head)) continue;
    const [, digit, gap, rest = ''] = /^([1-5])?([' ]*)(.*)$/.exec(text.slice(length))!;
    const next = /^[a-z]+/.exec(rest)?.[0];
    if (rest && (!next || ![...syllables].some((s) => s.startsWith(next) || next.startsWith(s)))) {
      continue;
    }
    const split = { head, tone: toneFrom(digit), rest };
    // Pinyin writes ren + ao as ren'ao, so renao is more likely re + nao.
    if (digit || gap || !/^[aeo]/.test(rest)) return split;
    fallback ??= split;
  }
  return fallback;
}
