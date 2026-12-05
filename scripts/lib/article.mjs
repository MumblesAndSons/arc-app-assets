// Reading one news post, and the rules a published body follows.
//
// Shared by news.mjs (the GitHub job, which rewrites with the Anthropic API) and
// by missing-bodies.mjs and save-body.mjs (the daily task on the owner's PC,
// where Claude writes the body by hand when the API cannot).
import { readFileSync, existsSync } from 'node:fs';
import { clean } from './util.mjs';

// Bump this after any change to the rewrite instructions. Every body below the
// current version is rewritten again, a dozen per run, until they all match.
// That is also how the first batch of scraped bodies got replaced.
export const REWRITE_VERSION = 1;

/** True when a body is already published at the current rewrite version. */
export function isCurrent(path) {
  if (!existsSync(path)) return false;
  try {
    const f = JSON.parse(readFileSync(path, 'utf8'));
    return (f.rewriteVersion ?? 0) >= REWRITE_VERSION;
  } catch {
    return false; // unreadable file, treat it as missing
  }
}

/**
 * The preview line the app shows under a post's title: the first real
 * paragraph, never a heading. 14 posts showed "# Title" until December 2026.
 */
export function summaryOf(body) {
  return body.split('\n\n').find((p) => p.length > 40 && !p.startsWith('#'))?.slice(0, 240) ?? '';
}

/**
 * Cuts the page furniture off the end of an article.
 *
 * Two things sit after the real text on every post. A "More articles:" heading
 * that belongs to the page, not the article, and about 1,560 characters of
 * terms, trademarks and copyright lines. On a short post that footer is 89% of
 * the text. Both are noise in the app, and both would skew the length check
 * the rewriter uses to catch a lossy rewrite.
 */
export function stripBoilerplate(text) {
  const markers = [
    /^#+ More articles/m,
    /Internet connection, Embark ID user account/,
    /ARC RAIDERS ©/,
    /Age restrictions apply/,
  ];
  let cut = text.length;
  for (const re of markers) {
    const i = text.search(re);
    if (i >= 0 && i < cut) cut = i;
  }
  let out = text.slice(0, cut).trim();

  // Drop a heading left dangling at the end with nothing underneath it.
  const blocks = out.split('\n\n');
  while (blocks.length && /^#{1,3} /.test(blocks[blocks.length - 1])) blocks.pop();
  return blocks.join('\n\n').trim();
}

/** Pulls the readable body out of an article page as light markdown. */
export function parseArticle(html) {
  // the article body sits in a container whose class starts with article_
  let scope = html;
  const m = html.match(/<article[\s\S]*?<\/article>/i);
  if (m) scope = m[0];

  const blocks = [];
  const re =
    /<(h2|h3|p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let b;
  while ((b = re.exec(scope))) {
    const tag = b[1].toLowerCase();
    let text = b[2]
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<strong\b[^>]*>([\s\S]*?)<\/strong>/gi, '**$1**')
      .replace(/<b\b[^>]*>([\s\S]*?)<\/b>/gi, '**$1**')
      .replace(/<[^>]+>/g, '');
    text = clean(text);
    if (!text) continue;
    if (tag === 'h2') blocks.push('# ' + text);
    else if (tag === 'h3') blocks.push('## ' + text);
    else if (tag === 'li') blocks.push('* ' + text);
    else blocks.push(text);
  }
  return stripBoilerplate(blocks.join('\n\n'));
}

/**
 * The questions and answers in a post's collapsed FAQ section.
 *
 * The page renders each answer closed and empty; the text only exists in the
 * page's data payload. parseArticle() never sees it, which is how the
 * Ceasefire post's six answers were nearly missed in December 2026.
 * Returns [] when the post has no FAQ.
 */
export function parseFaq(html) {
  const data = html.replace(/\\"/g, '"');
  const out = [];
  const seen = new Set();
  const items = data.split('accordion_trigger').slice(1);
  for (const item of items) {
    const q = item.match(/"children":"([^"]{5,300}\?)"/);
    if (!q || seen.has(q[1])) continue;
    const at = item.indexOf('payload-richtext');
    if (at < 0) continue;
    // The answer ends where the next item, or the rest of the page, begins.
    const ends = ['faq-item', 'accordion_', 'latest-art', 'More articles']
      .map((s) => item.indexOf(s, at + 16))
      .filter((i) => i > 0);
    const block = item.slice(at, ends.length ? Math.min(...ends) : undefined);
    const answer = [...block.matchAll(/"children":\[?"([^"$][^"]{2,})"/g)]
      .map((m) => m[1])
      .join(' ')
      .trim();
    if (!answer) continue;
    seen.add(q[1]);
    out.push({ question: clean(q[1]), answer: clean(answer) });
  }
  return out;
}
