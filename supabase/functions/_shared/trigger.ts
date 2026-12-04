// A message is meant for ShiftBot when it mentions "shift space" anywhere,
// in any capitalization, with or without a space, dash or underscore between
// the words: "ShiftSpace:", "yo shift space", "SHIFT-SPACE" all count.
// Small typos count too ("shfit space", "shift sapce", "shiftspce").
const triggerPattern = /shift[\s_-]*space/i;
const target = "shiftspace";

// Typo distance between two words: the fewest letter swaps, deletions,
// insertions, or substitutions to turn one into the other.
function typoDistance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      rows[i][j] = Math.min(
        rows[i - 1][j] + 1,
        rows[i][j - 1] + 1,
        rows[i - 1][j - 1] + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
      }
    }
  }
  return rows[a.length][b.length];
}

// Looks for "shift space" with small typos: one typo across the phrase
// ("shiftspce", "shfit space"), or at most one in each word ("shfit sapce").
// That keeps ordinary chat like "shifts paid", "short space", or "gift space"
// from waking the bot.
function nearShiftSpace(text: string): boolean {
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  return words.some((word, index) => {
    if (typoDistance(word, target) <= 1) return true;
    const next = words[index + 1];
    if (!next) return false;
    return typoDistance(word + next, target) <= 1 ||
      (typoDistance(word, "shift") <= 1 && typoDistance(next, "space") <= 1);
  });
}

export function mentionsShiftSpace(text: string): boolean {
  return triggerPattern.test(text) || nearShiftSpace(text);
}
