// Populated by the locale loader before the first Japanese page is mounted.
// Keep live bindings so that visiting a Chinese page first never freezes empty labels.
export let pokemon = {};
export let terms = {};
export let moves = {};
export let dictionary;

export function installJapanese(data) {
  dictionary = data;
  pokemon = data.pokemon;
  terms = data.terms;
  // The game uses full-width letters and digits in a few move names.
  moves = Object.fromEntries(Object.entries(data.moves).map(([name, value]) => [name.normalize('NFKC'), value]));
}
