/**
 * Whether the text is made of these pieces and nothing else. `piece` is sticky (`y`), and each match is kept, so this
 * takes one pass however long the text is. The same check as one pattern, `(piece)*$`, can take forever, since it
 * tries every way of cutting up a run of digits.
 */
export function isOnly(text: string, piece: RegExp): boolean {
  let at = 0;
  while (at < text.length) {
    piece.lastIndex = at;
    const length = piece.exec(text)?.[0].length;
    if (!length) return false;
    at += length;
  }
  return true;
}
