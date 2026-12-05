// Checks the news reader against a real page saved from arcraiders.com.
// Run with: npm test
//
// This exists because of September 2026. Embark redesigned the news page, the
// old parser found no cards, and the app's News screen stood still for three
// weeks. When the page changes again, save a fresh copy beside this one and
// add a case; keep the old one.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseNewsPage, parsePayload, parseRows, displayDate } from './lib/newsPage.mjs';
import { publish } from './lib/util.mjs';
import { bodyOverdue } from './lib/newsBodies.mjs';
import { rewriteArticle } from './lib/rewrite.mjs';
import { parseFaq, summaryOf } from './lib/article.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const page = readFileSync(join(here, 'fixtures', 'news-2026-09-21.html'), 'utf8');

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`  ok  ${name}`);
}

console.log('the news page saved on 2026-09-21, after the redesign');

check('reads the full list out of the payload, not the featured band', () => {
  const { cards, via, complete } = parseNewsPage(page);
  assert.equal(via, 'payload');
  assert.equal(complete, true);
  assert.ok(cards.length >= 90, `only ${cards.length} articles`);
});

check('the newest article comes first, in the shape the app expects', () => {
  const [first] = parsePayload(page);
  assert.equal(first.id, 'store-update-1-46-0');
  assert.equal(first.title, 'Store Update 1.46.0');
  assert.equal(first.date, 'September 15, 2026');
  assert.deepEqual(first.tags, ['Store Update']);
  assert.match(first.image, /^https:\/\/assets\.arcraiders\.com\/.+300x200\.png$/);
  assert.equal(first.url, 'https://arcraiders.com/news/store-update-1-46-0');
});

check('every article has an id, a title, a date and an image', () => {
  for (const c of parsePayload(page)) {
    assert.match(c.id, /^[a-z0-9-]+$/);
    assert.ok(c.title, `${c.id} has no title`);
    assert.ok(c.date, `${c.id} has no date`);
    assert.ok(c.image, `${c.id} has no image`);
  }
});

check('no article appears twice', () => {
  const ids = parsePayload(page).map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
});

check('the rows reader agrees with the payload on the newest dozen', () => {
  const rows = parseRows(page);
  const payload = parsePayload(page);
  assert.equal(rows.length, 12);
  rows.forEach((r, i) => {
    assert.equal(r.id, payload[i].id);
    assert.equal(r.title, payload[i].title);
    assert.equal(r.date, payload[i].date);
    assert.deepEqual(r.tags, payload[i].tags);
    assert.ok(r.image.startsWith('https://assets.arcraiders.com/'));
  });
});

check('falls back to the rows when the payload is gone', () => {
  const noPayload = page.split('\\"articles\\":').join('\\"renamed\\":');
  const { cards, via, complete } = parseNewsPage(noPayload);
  assert.equal(via, 'rows');
  assert.equal(complete, false);
  assert.equal(cards.length, 12);
});

check('a page with neither gives nothing, so the old file is left alone', () => {
  assert.equal(parseNewsPage('<html><body>maintenance</body></html>').cards.length, 0);
});

check('dates read the way the app has always shown them', () => {
  assert.equal(displayDate('2026-09-08T09:00:00.000Z'), 'September 8, 2026');
  assert.equal(displayDate('not a date'), '');
});

// October 2026. The workflow fails a run when news.json is over a day old, to
// catch a broken reader. But an unchanged index was never rewritten, so every
// quiet day at Embark looked like a broken reader.
console.log('\nthe stamp on the index');

const H = 3600000;
const dir = mkdtempSync(join(tmpdir(), 'topside-news-'));
const file = join(dir, 'news.json');
const articles = [1, 2, 3, 4, 5].map((n) => ({ id: `a${n}` }));
const index = (at) => ({ generatedAt: new Date(at).toISOString(), articles });
const opts = { minItems: 5, itemsKey: 'articles', heartbeatMs: 6 * H };
const T0 = Date.parse('2026-10-02T20:00:00Z');
const stamp = () => JSON.parse(readFileSync(file, 'utf8')).generatedAt;

check('the same articles an hour later leave the file alone', () => {
  assert.equal(publish(file, index(T0), opts), 'written');
  assert.equal(publish(file, index(T0 + H), opts), 'unchanged');
  assert.equal(stamp(), new Date(T0).toISOString());
});

check('the same articles seven hours later still get a fresh stamp', () => {
  assert.equal(publish(file, index(T0 + 7 * H), opts), 'written');
  assert.equal(stamp(), new Date(T0 + 7 * H).toISOString());
});

check('a feed with no heartbeat never rewrites an unchanged file', () => {
  const plain = { minItems: 5, itemsKey: 'articles' };
  assert.equal(publish(file, index(T0 + 90 * H), plain), 'unchanged');
});

check('a reader that finds too few articles still writes nothing', () => {
  const thin = { generatedAt: new Date(T0 + 99 * H).toISOString(), articles: articles.slice(0, 2) };
  assert.equal(publish(file, thin, opts), 'rejected');
  assert.equal(stamp(), new Date(T0 + 7 * H).toISOString());
});

rmSync(dir, { recursive: true, force: true });

// December 2026: the rewrite failed on every run for five days and every run
// went green. These prove a stuck post is noticed and the reason survives.
console.log('\nposts waiting for a body');

const NOV30 = Date.parse('2026-11-30T00:00:00Z');

check('a post is not stuck on the day it went up', () => {
  assert.equal(bodyOverdue('November 30, 2026', NOV30 + 20 * H), false);
});

check('a post is stuck 36 hours after its date', () => {
  assert.equal(bodyOverdue('November 30, 2026', NOV30 + 37 * H), true);
});

check('a date that cannot be read never raises a false alarm', () => {
  assert.equal(bodyOverdue('', NOV30 + 900 * H), false);
  assert.equal(bodyOverdue('soon', NOV30 + 900 * H), false);
});

const source = 'Raiders, the store has new outfits this week. '.repeat(10).trim();
const reply = (text, stop = 'end_turn') => ({
  messages: { create: async () => ({ stop_reason: stop, content: [{ type: 'text', text }] }) },
});
async function reasonFor(client) {
  let reason = '';
  const out = await rewriteArticle('Store Update', source, {
    client,
    onProblem: (m) => {
      reason = m;
    },
  });
  return { out, reason };
}

// console.error is expected below; keep the test output readable.
const quiet = console.error;
console.error = () => {};
const apiDown = await reasonFor({
  messages: {
    create: async () => {
      throw new Error('400 Your credit balance is too low to access the Anthropic API.');
    },
  },
});
const tooShort = await reasonFor(reply('Short.'));
const capped = await reasonFor(reply(source, 'max_tokens'));
const good = await reasonFor(reply(source));
console.error = quiet;

check('an API error comes back as the reason, not just an empty body', () => {
  assert.equal(apiDown.out, '');
  assert.match(apiDown.reason, /credit balance is too low/);
});

check('a rewrite that lost most of the text says it was too short', () => {
  assert.equal(tooShort.out, '');
  assert.match(tooShort.reason, /too short/);
});

check('a rewrite that hit the token cap says so', () => {
  assert.equal(capped.out, '');
  assert.match(capped.reason, /token cap/);
});

check('a good rewrite comes back with no problem reported', () => {
  assert.equal(good.out, source);
  assert.equal(good.reason, '');
});

console.log('\nreading a post for the hand rewrite');

check('the preview line is the first real paragraph, never the heading', () => {
  const body = '# A long title that is well over forty characters\n\nShort.\n\nThe first real paragraph of the post, long enough to show.';
  assert.equal(summaryOf(body), 'The first real paragraph of the post, long enough to show.');
});

// Shaped like the Ceasefire page's data payload (30 November 2026): each answer
// sits in a closed accordion, so only the payload carries its text.
const item = (n, q, a) =>
  `["$","$L5e","faq-item-${n}-${q}",{"value":"faq-item-${n}","className":"accordion_accordionItem__O",` +
  `"children":[["$","$L60",null,{"className":"accordion_trigger__Y","children":[["$","div",null,{"children":"${q}"}]]}],` +
  `["$","$L62",null,{"className":"accordion_content__b","children":["$","div",null,{"className":"accordion_contentInner__V",` +
  `"children":["$","div",null,{"className":"payload-richtext","children":[["$","p","0",{"children":["${a}"]}]]}]}]}]]}]`;
const faqPage =
  item(0, 'Can I play solo, duo or trio?', 'Yes. Solos, duos and trios share a session.') +
  item(1, 'Is PvE loot worse?', 'No. It pays about the same.') +
  '["$","h2",null,{"className":"latest-art","children":"More articles:"}]';

check('reads every collapsed FAQ answer, and nothing after the last one', () => {
  assert.deepEqual(parseFaq(faqPage), [
    { question: 'Can I play solo, duo or trio?', answer: 'Yes. Solos, duos and trios share a session.' },
    { question: 'Is PvE loot worse?', answer: 'No. It pays about the same.' },
  ]);
});

check('a post with no FAQ gives an empty list', () => {
  assert.deepEqual(parseFaq('<p>Just a post.</p>'), []);
});

console.log(`\n${passed} passed`);
