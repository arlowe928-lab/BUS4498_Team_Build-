// A message is meant for ShiftBot when it mentions "shift space" anywhere,
// in any capitalization, with or without a space, dash or underscore between
// the words: "ShiftSpace:", "yo shift space", "SHIFT-SPACE" all count.
const triggerPattern = /shift[\s_-]*space/i;

export function mentionsShiftSpace(text: string): boolean {
  return triggerPattern.test(text);
}
