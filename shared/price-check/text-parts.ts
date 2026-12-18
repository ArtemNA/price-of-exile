/** One part of a mod text: the rolled number is drawn in Exo 2 (APT `ItemModifierText`). */
export interface TextPart {
  text: string;
  roll?: boolean;
}

/** Mod text with the rolled value in place of `#` (APT splits on `[+-]?#`, dropping the sign). */
export function modTextParts(text: string, roll: number | undefined): TextPart[] {
  const parts: TextPart[] = [];
  const pieces = text.split(/(?<![#])[+-]?[#]/gm);
  pieces.forEach((piece, i) => {
    if (piece !== '') parts.push({ text: piece });
    if (i !== pieces.length - 1) parts.push(roll == null ? { text: '#' } : { text: String(roll), roll: true });
  });
  return parts;
}

/** A text with its numbers already in it, the numbers apart ("Adds 36 to 79 Physical Damage"). */
export function numberParts(text: string): TextPart[] {
  return text.split(/(\d+(?:\.\d+)?)/).filter(Boolean).map((part) => (/^\d/.test(part) ? { text: part, roll: true } : { text: part }));
}
