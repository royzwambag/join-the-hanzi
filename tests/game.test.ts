import { describe, expect, it } from 'vitest';
import {
  canCheck,
  CHARACTERS,
  check,
  joinPinyin,
  LEVELS,
  MAX_TRIES,
  markGuess,
  newRound,
  openHint,
  pick,
  soundIn,
  starsFor,
  synonymsOf,
  toneless,
  toneOf,
  tooClose,
  TRAY_SIZE,
  WORDS,
  type Round,
  type Side,
} from '../src/game';
import { suggest } from '../src/typing';
import { COMES_BACK_AFTER, emptyProgress, nextWord, parseProgress, record } from '../src/progress';

function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

const find = (word: string) => WORDS.find((w) => w.word === word)!;
const guess = (round: Round, left: string, right: string) => {
  round.picks = [left, right];
  return check(round);
};

describe('words', () => {
  it('has 50 different words per level, each complete', () => {
    for (const level of LEVELS) expect(WORDS.filter((w) => w.level === level)).toHaveLength(50);
    expect(new Set(WORDS.map((w) => w.word)).size).toBe(300);
    expect(new Set(WORDS.map((w) => w.meaning)).size).toBe(300);
    for (const w of WORDS) {
      expect([...w.word]).toHaveLength(2);
      expect(w.parts.every(Boolean) && w.pinyin.length === 2).toBe(true);
    }
  });

  it('reads tones and joins pinyin', () => {
    expect(['mā', 'má', 'mǎ', 'mà', 'ma', 'lǜ'].map(toneOf)).toEqual([1, 2, 3, 4, 0, 4]);
    expect(joinPinyin(find('电脑').pinyin)).toBe('diànnǎo');
    expect(joinPinyin(find('中国').pinyin)).toBe('Zhōngguó');
    expect(joinPinyin(find('笑话').pinyin)).toBe('xiàohua');
    expect(soundIn(find('笑话'), '话')).toBe('huà');
    expect(soundIn(find('左边'), '边')).toBe('biān');
    expect(soundIn(find('背包'), '背')).toBe('bēi');
    expect(soundIn(find('背心'), '背')).toBe('bèi');
  });
});

describe('trays', () => {
  it('has one right answer in every tray', () => {
    // Collect problems and compare once, because an expect per tray is slow.
    const problems: string[] = [];
    for (const word of WORDS) {
      for (let seed = 1; seed <= 50; seed++) {
        const { tray } = newRound(word, seeded(seed));
        if (new Set(tray).size !== TRAY_SIZE) problems.push(`${word.word}: tray size`);
        for (const side of [0, 1] as const) {
          const answer = word.word[side]!;
          if (!tray.includes(answer)) problems.push(`${word.word}: ${answer} is missing`);
          for (const char of tray) {
            if (!word.word.includes(char) && tooClose(char, word.parts[side]!, answer)) {
              problems.push(`${word.word}: ${char} also fits`);
            }
          }
        }
        for (const synonym of synonymsOf(word)) {
          if ([...synonym].every((char) => tray.includes(char))) {
            problems.push(`${word.word}: ${synonym} can be made too`);
          }
        }
      }
    }
    expect([...new Set(problems)]).toEqual([]);
  });
});

describe('a round', () => {
  const mark = (word: string, side: Side, char: string) => markGuess(find(word), side, char).mark;

  it('marks place, pinyin and tone', () => {
    expect(mark('电脑', 0, '电')).toBe('green');
    expect(mark('电脑', 0, '脑')).toBe('yellow');
    expect(mark('电脑', 0, '点')).toBe('tone');
    expect(mark('电脑', 0, '店')).toBe('sound');
    expect(mark('电脑', 0, '茶')).toBe('grey');
    expect(mark('笑话', 1, '花')).toBe('tone');
  });

  it('shows the reading that matched', () => {
    expect(markGuess(find('机场'), 1, '长')).toEqual({ char: '长', mark: 'tone', sound: 'cháng' });
  });

  it('checks both characters together, never just one', () => {
    const round = newRound(find('电脑'), seeded(1));
    expect(check(round)).toBeNull();
    pick(round, '电');
    expect(canCheck(round)).toBe(false);
    expect(check(round)).toBeNull();
    expect(round).toMatchObject({ picks: ['电', null], tries: [] });
    pick(round, '脑');
    expect(check(round)?.outcome).toBe('marked');
    expect(round).toMatchObject({ phase: 'done', won: true });
    expect(starsFor(round)).toBe(5);
  });

  it('keeps a right character in place for the next guess', () => {
    const round = newRound(find('电脑'), seeded(1));
    expect(guess(round, '电', '茶')).toMatchObject({ outcome: 'marked', sides: [0, 1] });
    expect(round.picks).toEqual(['电', null]);
    expect(canCheck(round)).toBe(false);
    pick(round, '脑');
    expect(check(round)).toMatchObject({ outcome: 'marked', sides: [1] });
    expect(round.won).toBe(true);
    expect(round.tries).toHaveLength(2);
  });

  it('gives four tries per word, and a repeat costs nothing', () => {
    const round = newRound(find('电脑'), seeded(1));
    const wrong = round.tray.filter((c) =>
      ([0, 1] as const).every((side) => markGuess(round.word, side, c).mark === 'grey'),
    );
    const [a, b, c, d] = wrong as [string, string, string, string];
    guess(round, a, b);
    expect(guess(round, a, b)?.outcome).toBe('repeat');
    expect(round.tries).toHaveLength(1);
    guess(round, a, c);
    guess(round, a, d);
    expect(round.phase).toBe('characters');
    guess(round, b, a);
    expect(round.tries).toHaveLength(MAX_TRIES);
    expect(round).toMatchObject({ phase: 'done', won: false });
    expect(starsFor(round)).toBe(0);
  });

  it('takes a star per hint, but never the last one', () => {
    const round = newRound(find('笑话'), seeded(1));
    openHint(round, 'first');
    openHint(round, 'first');
    expect(starsFor(round)).toBe(4);
    for (const hint of ['second', 'tone', 'character'] as const) openHint(round, hint);
    guess(round, '笑', '话');
    expect(round.won).toBe(true);
    expect(starsFor(round)).toBe(1);
  });

  it('gives away the character that is not known yet', () => {
    const round = newRound(find('电脑'), seeded(1));
    openHint(round, 'character');
    expect(round.picks).toEqual(['电', null]);
    const other = newRound(find('电脑'), seeded(1));
    guess(other, '电', '茶');
    openHint(other, 'character');
    expect(other).toMatchObject({ picks: ['电', '脑'], phase: 'done', won: true });
  });

  it('does not use a try on another word with the same meaning', () => {
    const round = newRound(find('开心'), seeded(1));
    expect(guess(round, '高', '兴')).toEqual({ outcome: 'synonym', synonym: '高兴' });
    expect(round).toMatchObject({ picks: [null, null], tries: [] });
    expect(guess(round, '高', '心')?.outcome).toBe('marked');
  });

  it('does not use a try on another character with the same meaning', () => {
    const round = newRound(find('足球'), seeded(1));
    openHint(round, 'first');
    expect(guess(round, '脚', '球')).toEqual({ outcome: 'near', near: [{ side: 0, char: '脚' }] });
    // The other character stays, and nothing is given away about it.
    expect(round).toMatchObject({ picks: [null, '球'], tries: [] });
  });
});

describe('typing', () => {
  const chars = (query: string) => suggest(query).items.map((s) => s.char);

  it('can reach every answer by typing its pinyin', () => {
    for (const w of WORDS) {
      [...w.word].forEach((char, i) => {
        expect(chars(toneless(w.pinyin[i]!.toLowerCase())), w.word).toContain(char);
      });
    }
  });

  it('understands tones, partial pinyin, characters and ü', () => {
    expect(chars('dian4')).toContain('电');
    expect(chars('diàn')).toContain('电');
    expect(chars('dian3')).not.toContain('电');
    expect(chars('dia')).toContain('电');
    expect(chars('电')).toEqual(['电']);
    for (const q of ['lv', 'lu', 'lü']) expect(chars(q)).toContain('绿');
    expect(chars('zzz')).toEqual([]);
    expect(chars('')).toEqual([]);
  });

  it('puts the everyday reading first', () => {
    const first = [...'鸟给吗都还浅粥'].map((char) => CHARACTERS[char]?.[0]);
    expect(first).toEqual(['niǎo', 'gěi', 'ma', 'dōu', 'hái', 'qiǎn', 'zhōu']);
  });

  it('takes a whole word one character at a time', () => {
    for (const q of ['diannao', 'dian nao', 'dian4nao3']) {
      expect(chars(q)).toContain('电');
      expect(chars(suggest(q).rest)).toContain('脑');
    }
    expect(suggest('电脑').rest).toBe('脑');
    expect(suggest('电脑', ['电', null]).items[0]?.char).toBe('脑');
  });

  it('can split every word typed without spaces', () => {
    const failed = WORDS.filter((w) => {
      const { items, rest } = suggest(toneless(w.pinyin.join('').toLowerCase()));
      return !items.some((s) => s.char === w.word[0]) || !chars(rest).includes(w.word[1]!);
    });
    expect(failed.map((w) => w.word)).toEqual([]);
  });

  it('finds characters by their tone in the word, and by 5 for a light tone', () => {
    expect(chars('yun4')).toContain('晕');
    expect(chars('hua5')).toContain('话');
  });
});

describe('progress', () => {
  it('starts in typing mode with pinyin off', () => {
    expect(emptyProgress()).toMatchObject({ mode: 'type', pinyin: false });
  });

  it('survives damaged saved data', () => {
    for (const saved of [null, 'x', [], { words: null }, { rounds: '5', words: { 火车: null } }]) {
      expect(parseProgress(saved)).toEqual(emptyProgress());
    }
    const good = emptyProgress();
    record(good, find('火车'), 4);
    expect(parseProgress(JSON.parse(JSON.stringify(good)))).toEqual(good);
  });

  it('waits before repeating a word once the level is finished', () => {
    const progress = emptyProgress();
    const order: string[] = [];
    for (let i = 0; i < 70; i++) {
      const word = nextWord(progress, seeded(i + 1));
      expect(order.slice(-COMES_BACK_AFTER)).not.toContain(word.word);
      order.push(word.word);
      record(progress, word, word.word === '火车' ? 1 : 5);
    }
  });

  it('brings a missed word back after a few rounds', () => {
    const progress = emptyProgress();
    const missed = nextWord(progress, seeded(1));
    record(progress, missed, 0);
    for (let i = 0; i < COMES_BACK_AFTER; i++) {
      const word = nextWord(progress, seeded(i + 2));
      expect(word.word).not.toBe(missed.word);
      record(progress, word, 5);
    }
    expect(nextWord(progress).word).toBe(missed.word);
  });

  it('shows every word in a level before repeating solved ones', () => {
    const progress = emptyProgress();
    const seen = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const word = nextWord(progress, seeded(i + 1));
      seen.add(word.word);
      record(progress, word, 3);
    }
    expect(seen.size).toBe(50);
  });
});
