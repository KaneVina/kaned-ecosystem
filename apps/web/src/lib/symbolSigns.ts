/**
 * Word's symbol fonts (Symbol, Wingdings) keep their signs at private places no other font knows. Phones, Macs without
 * Office and Linux have no such font, so a bullet came out as an empty box or nothing: here each becomes the ordinary sign.
 */
const SYMBOL: Record<number, string> = { 0xb7: '•', 0xa7: '▪', 0xa8: '□', 0xfc: '✓', 0xfe: '☑', 0xd8: '➢', 0x76: '❖', 0x71: '□', 0x6e: '■', 0x6c: '●', 0xe0: '→', 0xf0: '⇒', 0xb0: '°', 0xb1: '±', 0xb3: '≥', 0xa3: '≤', 0xb4: '×', 0x2d: '-', 0x6f: 'o' };
export const plainSigns = (s: string) => s.replace(/[\uF000-\uF0FF]/g, (c) => SYMBOL[c.charCodeAt(0) - 0xf000] ?? String.fromCharCode(c.charCodeAt(0) - 0xf000));

export const isSymbolFont = (font: string | undefined) => /symbol|wingding|webding/i.test(font ?? '');
/** The ordinary sign for a place in a symbol font, or null when there is none to put instead. */
export const signAt = (code: number): string | null => SYMBOL[code & 0xff] ?? null;
