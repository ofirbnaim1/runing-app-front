// Server text that may still carry inline HTML (comparison insights wrap names in <span> tags) shown as
// plain text. Tags are dropped, the basic entities decoded and whitespace collapsed. The result is always
// rendered as a React text node, never as HTML.

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

// Only tag-shaped text ("<span ...>", "</span>", "<br/>"): a "<" not followed by a letter, as in "Run <3", stays.
const TAG_PATTERN = /<\/?[a-zA-Z][^<>]*>/g;
const ENTITY_PATTERN = /&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g;

function decodeEntity(entity: string) {
  if (entity.startsWith('#')) {
    const hex = entity[1] === 'x' || entity[1] === 'X';
    const codePoint = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
    const valid = Number.isInteger(codePoint) && codePoint > 0 && codePoint <= 0x10ffff && (codePoint < 0xd800 || codePoint > 0xdfff);
    return valid ? String.fromCodePoint(codePoint) : null;
  }
  return NAMED_ENTITIES[entity.toLowerCase()] ?? null;
}

export function toPlainText(value: string | null | undefined) {
  if (!value) return '';
  return value
    .replace(TAG_PATTERN, '')
    // One pass, so "&amp;lt;" becomes the text "&lt;" and is not decoded twice.
    .replace(ENTITY_PATTERN, (match, entity: string) => decodeEntity(entity) ?? match)
    .replace(/\s+/g, ' ')
    .trim();
}
