export type ParsedRssItem = {
  title: string;
  link: string;
  description: string;
  publishedAt?: string;
};

export function parseRssItems(xml: string): ParsedRssItem[] {
  const blocks = collectBlocks(xml, 'item');
  const atomBlocks = blocks.length > 0 ? [] : collectBlocks(xml, 'entry');
  return [...blocks, ...atomBlocks].map(parseItemBlock).filter((item): item is ParsedRssItem => Boolean(item));
}

export function normalizeRssTitle(title: string) {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function rssTitlesAreSimilar(left: string, right: string) {
  const normalizedLeft = normalizeRssTitle(left);
  const normalizedRight = normalizeRssTitle(right);
  if (!normalizedLeft || !normalizedRight) return false;
  return normalizedLeft === normalizedRight || normalizedLeft.includes(normalizedRight) || normalizedRight.includes(normalizedLeft);
}

function collectBlocks(xml: string, tag: string) {
  return [...xml.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'gi'))].map((match) => match[1] ?? '');
}

function parseItemBlock(block: string): ParsedRssItem | null {
  const title = cleanXmlText(firstTagValue(block, ['title']));
  const link = cleanXmlText(firstTagValue(block, ['link']) || firstAtomLink(block));
  const description = cleanXmlText(firstTagValue(block, ['description', 'summary', 'content:encoded', 'content']));
  const publishedAt = cleanXmlText(firstTagValue(block, ['pubDate', 'published', 'updated']));

  if (!title || !link) return null;
  return {
    title,
    link,
    description: description || title,
    ...(publishedAt ? { publishedAt } : {}),
  };
}

function firstTagValue(block: string, tags: string[]) {
  for (const tag of tags) {
    const escapedTag = tag.replace(':', '\\:');
    const match = block.match(new RegExp(`<${escapedTag}\\b[^>]*>([\\s\\S]*?)<\\/${escapedTag}>`, 'i'));
    if (match?.[1]) return match[1];
  }
  return '';
}

function firstAtomLink(block: string) {
  const alternate = block.match(/<link\b[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*>/i);
  if (alternate?.[1]) return alternate[1];
  const href = block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*>/i);
  return href?.[1] ?? '';
}

function cleanXmlText(value: string) {
  return decodeXmlEntities(value)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeXmlEntities(value: string) {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}
