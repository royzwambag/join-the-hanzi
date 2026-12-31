import './style.css';
import {
  canCheck,
  CARD_HINTS,
  check,
  isKnown,
  isRuledOut,
  joinPinyin,
  LEVELS,
  MAX_STARS,
  MAX_TRIES,
  newRound,
  openHint,
  pick,
  soundIn,
  starsFor,
  target,
  toneOf,
  unpick,
  WORDS,
  type Checked,
  type Hint,
  type Mode,
  type Side,
} from './game';
import { loadProgress, nextWord, record, saveProgress, solvedIn } from './progress';
import { suggest } from './typing';

const app = document.querySelector<HTMLElement>('#app')!;
const status = document.querySelector<HTMLElement>('#status')!;
// On touch screens, focusing the text field opens the keyboard over the board.
const hasMouse = matchMedia('(pointer: fine)');

const progress = loadProgress();
let round = newRound(nextWord(progress));
let message = '';
let helpOpen = !progress.seenHelp;
let saved = true;
let query = '';
let highlighted = 0;

const HINT_NAMES: Record<Hint, string> = {
  first: 'Show first word',
  second: 'Show second word',
  tone: 'Tones',
  character: 'One character',
};
const TONE_NAMES = ['light tone', '1st tone ˉ', '2nd tone ˊ', '3rd tone ˇ', '4th tone ˋ'];
const EXTRA_HINTS: Hint[] = ['tone', 'character'];
const PLACES = ['first', 'second'] as const;
const MARK_NAMES = {
  green: 'right',
  yellow: 'right character, wrong place',
  sound: 'right pinyin and tone, different character',
  tone: 'right pinyin, wrong tone',
  grey: 'not in the word',
};

function stars(count: number): string {
  const full = '★'.repeat(count);
  const empty = '★'.repeat(MAX_STARS - count);
  return `<span class="stars" role="img" aria-label="${count} of ${MAX_STARS} stars">${full}<i>${empty}</i></span>`;
}

function settings(): string {
  const mode = (value: Mode, label: string) => `
    <button data-action="mode" data-value="${value}" aria-pressed="${progress.mode === value}">${label}</button>`;
  return `
    <div class="settings">
      <div class="modes" role="group" aria-label="Difficulty">
        ${mode('pick', 'Show characters')}${mode('type', 'Type it')}
      </div>
      ${
        progress.mode === 'pick'
          ? `<button class="switch" role="switch" data-action="pinyin" aria-checked="${progress.pinyin}">Pinyin<i></i></button>`
          : ''
      }
    </div>`;
}

function clues(): string {
  const { word, hints } = round;
  const card = (side: Side) => {
    const sound = soundIn(word, word.word[side]!);
    const note = hints.includes('tone') ? `<small>${TONE_NAMES[toneOf(sound)]}</small>` : '';
    const card = CARD_HINTS[side];
    return hints.includes(card) || round.phase === 'done'
      ? `<div class="clue"><strong>${word.parts[side]}</strong>${note}</div>`
      : `<button class="clue closed" data-action="hint" data-value="${card}">${HINT_NAMES[card]}${note}</button>`;
  };
  return `
    <h2 class="goal" tabindex="-1">${word.meaning}</h2>
    <div class="clues">${card(0)}<span class="plus" aria-hidden="true">+</span>${card(1)}</div>`;
}

function typingField(): string {
  const side = target(round);
  const label = side === null ? 'Now check them' : `Type pinyin for the ${PLACES[side]} word`;
  return `
    <div class="typing">
      <input id="typed" type="text" role="combobox" aria-label="${label}" placeholder="${label}"
        aria-autocomplete="list" aria-controls="suggestions" aria-expanded="false"
        autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" />
      <ul id="suggestions" class="suggestions" role="listbox" aria-label="Characters"></ul>
    </div>`;
}

const currentSuggestions = () => suggest(query, round.picks);

/** Redraws only the dropdown, so typing isn't interrupted. */
function drawSuggestions(): void {
  const input = app.querySelector<HTMLInputElement>('#typed');
  const list = app.querySelector<HTMLElement>('#suggestions');
  if (!input || !list) return;
  const { items } = currentSuggestions();
  highlighted = Math.max(0, Math.min(highlighted, items.length - 1));
  list.innerHTML = items
    .map(
      ({ char, sounds }, i) =>
        `<li id="option-${i}" role="option" aria-selected="${i === highlighted}" data-action="suggest" data-value="${char}"${
          isRuledOut(round, char) ? ' class="out"' : ''
        }><span lang="zh-CN">${char}</span>${sounds.join(' / ')}</li>`,
    )
    .join('');
  if (query.trim() && !items.length) list.innerHTML = '<li class="none">No match in HSK 1 to 6</li>';
  input.setAttribute('aria-expanded', String(items.length > 0));
  if (items.length) input.setAttribute('aria-activedescendant', `option-${highlighted}`);
  else input.removeAttribute('aria-activedescendant');
  list.children[highlighted]?.scrollIntoView({ block: 'nearest' });
}

function board(): string {
  const open = round.phase === 'characters';
  const checked = ({ char, mark, sound }: { char: string; mark: keyof typeof MARK_NAMES; sound: string }) => `
    <div class="tile ${mark}" role="img" aria-label="${char}, ${MARK_NAMES[mark]}">
      <span lang="zh-CN">${char}</span><small>${sound}</small>
    </div>`;
  const current = (side: Side) => {
    const char = round.picks[side];
    if (isKnown(round, side)) {
      return `
        <div class="tile picked known" role="img" aria-label="${char}, ${round.given === side ? 'given' : 'right'}">
          <span lang="zh-CN">${char}</span>
        </div>`;
    }
    return char
      ? `<button class="tile picked" data-action="unpick" data-value="${side}" aria-label="Take back ${char}">
          <span lang="zh-CN">${char}</span>
        </button>`
      : `<button class="tile ${target(round) === side ? 'next' : ''}" data-action="aim" data-value="${side}"
          aria-label="Fill the ${PLACES[side]} character"></button>`;
  };
  const rows = round.tries.map((pair) => pair.map(checked).join(''));
  // The character hint can finish a word without a last check.
  const solvedByHint = round.won && !round.tries.at(-1)?.every(({ mark }) => mark === 'green');
  if (open || solvedByHint) rows.push(current(0) + current(1));
  while (open && rows.length < MAX_TRIES) rows.push('<div class="tile later"></div>'.repeat(2));
  return `<div class="board">${rows.map((row) => `<div class="pair">${row}</div>`).join('')}</div>`;
}

function tray(): string {
  const keys = round.tray.map((char) => {
    const used = round.picks.includes(char);
    return `
      <button class="key ${used ? 'used' : ''} ${isRuledOut(round, char) ? 'out' : ''}"
        data-action="pick" data-value="${char}" aria-pressed="${used}">
        <span lang="zh-CN">${char}</span>${progress.pinyin ? `<small>${soundIn(round.word, char)}</small>` : ''}
      </button>`;
  });
  return `<div class="tray">${keys.join('')}</div>`;
}

function charactersStep(): string {
  const hintButtons = EXTRA_HINTS.map(
    (hint) => `
      <button class="hint" data-action="hint" data-value="${hint}" ${round.hints.includes(hint) ? 'disabled' : ''}>
        ${HINT_NAMES[hint]}
      </button>`,
  );
  return `
    ${progress.mode === 'pick' ? tray() : ''}
    <button class="main" data-action="check" ${canCheck(round) ? '' : 'disabled'}>Check</button>
    <div class="hints"><span>Hints, 1 star each</span><div>${hintButtons.join('')}</div></div>`;
}

function result(): string {
  const { word, won } = round;
  return `
    <div class="result">
      ${won ? stars(starsFor(round)) : '<p>Not this time. This word will come back later.</p>'}
      <div class="answer" lang="zh-CN">${word.word}</div>
      <div class="pinyin">${joinPinyin(word.pinyin)}</div>
      <p>${word.parts[0]} + ${word.parts[1]} = <strong>${word.meaning}</strong></p>
      <button class="main" data-action="next">Next word</button>
    </div>`;
}

function help(): string {
  const example = (char: string, mark: string, text: string) =>
    `<li><span class="tile ${mark}" lang="zh-CN">${char}</span>${text}</li>`;
  return `
    <dialog aria-labelledby="help-title">
      <h2 id="help-title">How to play</h2>
      <p>Two Chinese characters join into one word. You see what the word means.</p>
      <p>Type the pinyin for each character and choose it, then check both together. You have four tries.</p>
      <p>If the first character is <span lang="zh-CN">电</span> (diàn):</p>
      <ul>
        ${example('电', 'green', 'Right')}
        ${example('点', 'tone', 'Right pinyin, wrong tone (diǎn)')}
        ${example('店', 'sound', 'Right pinyin and tone, wrong character')}
        ${example('脑', 'yellow', 'Belongs in the other place')}
        ${example('茶', 'grey', 'Not in the word')}
      </ul>
      <p>You start with five stars, and each hint costs one. For an easier game, switch to Show characters.</p>
      <button class="main" data-action="close-help" autofocus>Play</button>
      <a href="./third-party-notices.txt">Word data licenses</a>
    </dialog>`;
}

function render(): void {
  const wasTyping = document.activeElement?.id === 'typed';
  const { action, value } = (document.activeElement as HTMLElement | null)?.dataset ?? {};
  const solved = solvedIn(progress, progress.level);
  const levels = LEVELS.map(
    (level) => `
      <button data-action="level" data-value="${level}" aria-pressed="${level === progress.level}"
        aria-label="HSK ${level}">${level}</button>`,
  );
  const step = round.phase === 'characters' ? charactersStep() : result();

  app.innerHTML = `
    <header>
      <h1>Join the Hanzi</h1>
      <button class="help" data-action="help" aria-label="How to play">?</button>
    </header>
    <nav aria-label="Level"><span>HSK</span>${levels.join('')}</nav>
    ${settings()}
    <main>
      <div class="score"><span>${solved} of ${WORDS.filter((w) => w.level === progress.level).length} solved</span>${round.phase === 'done' ? '' : stars(starsFor(round))}</div>
      ${clues()}
      ${progress.mode === 'type' && round.phase === 'characters' ? typingField() : ''}
      ${board()}
      <p class="message">${message}</p>
      ${step}
      ${saved ? '' : '<p class="message">This browser is not saving your progress.</p>'}
    </main>
    <footer>
      <a href="https://github.com/royzwambag/join-the-hanzi">Source code</a>
      <a href="https://royzwambag.nl">Made by Roy Zwambag</a>
    </footer>
    ${helpOpen ? help() : ''}`;
  status.textContent = round.phase === 'done' ? describeResult() : message;

  const input = app.querySelector<HTMLInputElement>('#typed');
  if (input) {
    input.value = query;
    drawSuggestions();
  }

  const dialog = app.querySelector('dialog');
  if (dialog) {
    dialog.addEventListener('close', closeHelp);
    dialog.showModal();
    return;
  }

  if (input && (hasMouse.matches || wasTyping)) {
    input.focus({ preventScroll: true });
    return;
  }
  // Redrawing drops keyboard focus, so put it back or move it to the next step.
  if (!action && !wasTyping) return;
  const same = [...app.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.dataset.action === action && b.dataset.value === value && !b.disabled,
  );
  const next = app.querySelector<HTMLElement>(
    round.phase === 'done' ? '.main' : action === 'check' && !input ? '.key' : '.goal',
  );
  (same ?? next)?.focus({ preventScroll: true });
}

function save(): void {
  saved = saveProgress(progress);
}

function closeHelp(): void {
  if (!helpOpen) return;
  helpOpen = false;
  progress.seenHelp = true;
  save();
  render();
}

function finish(): void {
  message = '';
  record(progress, round.word, starsFor(round));
  save();
}

function startRound(): void {
  message = '';
  query = '';
  round = newRound(nextWord(progress));
}

function describeGuess(char: string, mark: keyof typeof MARK_NAMES): string {
  switch (mark) {
    case 'green':
      return `${char} is right.`;
    case 'yellow':
      return `${char} goes in the other place.`;
    case 'sound':
      return `${char}: same pinyin and tone, different character.`;
    case 'tone':
      return `${char}: right pinyin, wrong tone.`;
    case 'grey':
      return `${char} is not in the word.`;
  }
}

function describe(checked: Checked): string {
  switch (checked.outcome) {
    case 'marked': {
      const left = MAX_TRIES - round.tries.length;
      const marks = checked.sides.map((side) => {
        const { char, mark } = checked.guesses[side];
        return describeGuess(char, mark);
      });
      return `${marks.join(' ')} ${left} ${left === 1 ? 'try' : 'tries'} left.`;
    }
    case 'repeat':
      return 'You already tried that pair. No try used.';
    case 'synonym':
      return `${checked.synonym} means that too, but look for another word. No try used.`;
    case 'near': {
      const fits = checked.near.map(({ side, char }) => `${char} fits “${round.word.parts[side]}”`);
      return `${fits.join(' and ')}, but this word uses another character. No try used.`;
    }
  }
}

function describeHint(hint: Hint): string {
  const { word, given } = round;
  if (hint === 'character') return `The ${PLACES[given!]} character is ${word.word[given!]}.`;
  if (hint !== 'tone') return `The ${hint} word means ${word.parts[PLACES.indexOf(hint)]}.`;
  const tones = [...word.word].map((char) => TONE_NAMES[toneOf(soundIn(word, char))]!.slice(0, -2));
  return `Tones: ${tones.join(', then ')}.`;
}

function describeResult(): string {
  const { word, won } = round;
  const outcome = won ? `Solved with ${starsFor(round)} of ${MAX_STARS} stars.` : 'Not this time.';
  return `${outcome} ${word.word}, ${joinPinyin(word.pinyin)}, means ${word.meaning}.`;
}

function checkPicks(): void {
  const checked = check(round);
  if (round.phase === 'done') {
    finish();
  } else {
    message = checked ? describe(checked) : '';
  }
}

/** Puts a character from the dropdown in the next empty place. */
function choose(char: string): void {
  if (target(round) === null) {
    message = 'Both places are full. Select a character to take it back.';
    render();
    return;
  }
  const { rest } = currentSuggestions();
  message = '';
  pick(round, char);
  query = round.picks.includes(null) ? rest : '';
  highlighted = 0;
  render();
  // Still inside the tap, so phones keep the keyboard open for the second one.
  const isFull = target(round) === null;
  app.querySelector<HTMLElement>(isFull && !hasMouse.matches ? '.main' : '#typed')?.focus();
}

app.addEventListener('click', (event) => {
  const target = (event.target as Element).closest<HTMLElement>('[data-action]');
  if (!target) return;
  const { action, value = '' } = target.dataset;

  switch (action) {
    case 'suggest':
      choose(value);
      return;
    case 'pick':
      message = '';
      pick(round, value);
      break;
    case 'unpick':
      unpick(round, Number(value) as Side);
      break;
    case 'aim':
      round.side = Number(value) as Side;
      render();
      app.querySelector<HTMLInputElement>('#typed')?.focus();
      return;
    case 'check':
      checkPicks();
      break;
    case 'hint':
      openHint(round, value as Hint);
      if (round.phase === 'done') finish();
      render();
      if (round.phase !== 'done') status.textContent = describeHint(value as Hint);
      return;
    case 'next':
      startRound();
      break;
    case 'level':
      if (Number(value) === progress.level) return;
      progress.level = Number(value);
      save();
      startRound();
      break;
    case 'mode':
      progress.mode = value as Mode;
      query = '';
      save();
      break;
    case 'pinyin':
      progress.pinyin = !progress.pinyin;
      save();
      break;
    case 'help':
      helpOpen = true;
      break;
    case 'close-help':
      closeHelp();
      return;
  }
  render();
});

app.addEventListener('input', (event) => {
  query = (event.target as HTMLInputElement).value;
  highlighted = 0;
  drawSuggestions();
});

// Keep the text field focused while a suggestion is clicked.
app.addEventListener('mousedown', (event) => {
  if ((event.target as Element).closest('.suggestions')) event.preventDefault();
});

app.addEventListener('keydown', (event) => {
  // Holding Enter would run through several steps at once.
  if (event.key === 'Enter' && event.repeat) {
    event.preventDefault();
    return;
  }
  // Enter also confirms text in a Chinese keyboard, so leave that alone. Safari only shows it as 229.
  if ((event.target as Element).id !== 'typed' || event.isComposing || event.keyCode === 229) return;
  const { items } = currentSuggestions();
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    if (!items.length) return;
    const step = event.key === 'ArrowDown' ? 1 : items.length - 1;
    highlighted = (highlighted + step) % items.length;
    drawSuggestions();
  } else if (event.key === 'Enter') {
    const item = items[highlighted];
    if (item) {
      choose(item.char);
    } else if (!query.trim() && canCheck(round)) {
      checkPicks();
      render();
    }
  } else if (event.key === 'Escape') {
    query = '';
    (event.target as HTMLInputElement).value = '';
    drawSuggestions();
  } else {
    return;
  }
  event.preventDefault();
});

render();
