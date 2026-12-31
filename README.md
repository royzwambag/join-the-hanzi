# Join the Hanzi

A web game for learning Chinese words. You see what a word means, then find the two characters that join to make it.

电 (electricity) + 脑 (brain) = 电脑 (diànnǎo), computer

Play it at [jointhehanzi.royzwambag.nl](https://jointhehanzi.royzwambag.nl).

## How it works

- There are 300 words: 50 for each level from HSK 1 to 6, using the newest HSK levels.
- You guess both characters together, with four tries. A right character stays in place for the next guess.
- You start with five stars. Each hint costs one.
- Words you miss come back a few rounds later.
- Progress is saved in your browser. There is no account.

There are two ways to play:

- **Type it** (default): type pinyin, with or without tones, and choose from the dropdown.
- **Show characters**: pick from ten characters. You can turn pinyin on.

| Tile | Meaning |
|---|---|
| Green | Right |
| Blue | Right pinyin, wrong tone |
| Purple | Right pinyin and tone, wrong character |
| Yellow | Belongs in the other place |
| Grey | Not in the word |

## Run it locally

You need [Node.js](https://nodejs.org) 22.12 or newer, on an even-numbered version such as 22, 24 or 26.

```sh
npm install
npm run dev      # play it locally
npm test         # check the words and rules
npm run build    # make the website in dist/
```

It's plain TypeScript, built with Vite. The rules are in `src/game.ts` and the page is in `src/main.ts`.

## Change the words

1. Edit `data/meanings.txt`. Each level needs 50 words.
2. Download `complete.json` from [Complete HSK Vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary).
3. Run `npm run words -- path/to/complete.json`. It adds the pinyin and stops if a word is in the wrong level.
4. If another word or character also fits a clue, add it to `src/synonyms.ts`.

The English meanings and the lists in `src/synonyms.ts` are written by hand. Corrections are welcome.

To rebuild the typing dropdown, download `Unihan.zip` from [Unicode](https://www.unicode.org/Public/UCD/latest/ucd/), unzip it, then run:

```sh
npm run characters -- path/to/complete.json path/to/Unihan_Readings.txt
```

## Host it

Run `npm run build` and upload the `dist/` folder to any static host. There is no server code, and it works from any folder or domain.

## License

The code is under the [MIT License](LICENSE). The HSK and Unicode data and the Font Awesome icon have their own licenses, listed in [third-party-notices.txt](public/third-party-notices.txt).
