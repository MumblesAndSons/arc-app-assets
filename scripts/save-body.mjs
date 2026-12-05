// Saves a hand-written news body into the feed.
//
//   node scripts/save-body.mjs <post id> <markdown file>
//
// Checks the body first and refuses it if anything is off, so a bad body never
// reaches the app. Then writes feeds/news/<id>.json and the post's preview line
// in feeds/news.json. See scripts/missing-bodies.mjs for the whole routine.
import { readFileSync, writeFileSync } from 'node:fs';
import { REWRITE_VERSION, summaryOf } from './lib/article.mjs';

const INDEX = 'feeds/news.json';

const fail = (msg) => {
  console.error(`REFUSED: ${msg}`);
  process.exit(1);
};

const [id, file] = process.argv.slice(2);
if (!id || !file) fail('usage: node scripts/save-body.mjs <post id> <markdown file>');

const index = JSON.parse(readFileSync(INDEX, 'utf8'));
const row = index.articles.find((a) => a.id === id);
if (!row) fail(`"${id}" is not a post in ${INDEX}`);

const body = readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trim();
if (body.length < 80) fail(`the body is only ${body.length} characters`);
if (!body.startsWith('# ')) fail('the body must start with "# " and the post title');
if (/https?:\/\/|www\./i.test(body)) fail('the body has a web address; the app never sends readers off to another site');
if (body.includes('—')) fail('the body has an em-dash; use a full stop or a comma');
if (body.includes('```')) fail('the body has a code fence');

const summary = summaryOf(body);
if (!summary) fail('no paragraph of 40 or more characters to use as the preview line');

writeFileSync(
  `feeds/news/${id}.json`,
  JSON.stringify({ id, title: row.title, rewriteVersion: REWRITE_VERSION, body }, null, 2) + '\n',
  'utf8'
);
row.summary = summary;
writeFileSync(INDEX, JSON.stringify(index, null, 2) + '\n', 'utf8');
console.log(`saved feeds/news/${id}.json (${body.length} chars)\npreview line: ${summary}`);
