// Lists the news posts the app shows without a body, with the text to rewrite.
//
// For the scheduled task on the owner's PC. The GitHub job rewrites bodies with
// the Anthropic API; when that cannot run (no credit, December 2026), Claude on
// the PC writes them by hand instead:
//
//   1. node scripts/missing-bodies.mjs         lists each missing post and its source text
//   2. write the body in our own words to a file outside the repository
//   3. node scripts/save-body.mjs <id> <file>  checks the body and saves it into feeds/
//
// Changes nothing itself. Prints "nothing to do" when every post has its body.
import { fetchText, readExisting } from './lib/util.mjs';
import { isCurrent, parseArticle, parseFaq } from './lib/article.mjs';

// The parsed text keeps a few HTML entities; decode them so the text reads cleanly.
const decode = (t) =>
  t
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ');

const index = readExisting('feeds/news.json');
if (!index?.articles?.length) {
  console.error('feeds/news.json is missing or empty');
  process.exit(1);
}

const missing = index.articles.filter((a) => !isCurrent(`feeds/news/${a.id}.json`));
if (!missing.length) {
  console.log('nothing to do: every post in feeds/news.json has its body');
  process.exit(0);
}

console.log(`${missing.length} post(s) need a body\n`);
for (const a of missing) {
  console.log('='.repeat(70));
  console.log(`id:    ${a.id}\ntitle: ${a.title}\ndate:  ${a.date}`);
  try {
    const html = await fetchText(`https://arcraiders.com/news/${a.id}`);
    const text = decode(parseArticle(html));
    const faq = parseFaq(html);
    console.log(`\n--- source text (${text.length} chars) ---\n${text || '(empty: the page could not be read)'}`);
    if (faq.length) {
      console.log('\n--- FAQ (collapsed on the page, so not in the text above) ---');
      for (const f of faq) console.log(`Q: ${decode(f.question)}\nA: ${decode(f.answer)}`);
    }
  } catch (e) {
    console.log(`\nCOULD NOT FETCH: ${e.message}`);
  }
  console.log();
  await new Promise((r) => setTimeout(r, 600)); // be gentle on their server
}
