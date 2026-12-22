// 真实请求验证 cup2d 插件：列表、筛选、搜索、详情、阅读、图片、评论、关注更新等。
// 需要一份 HentaiPark 源码（v0.17.6 或更新），并在其中执行过 npm ci --prefix tools/source-runner。
// 用法：HENTAIPARK_ROOT=/path/to/Hentai-Park node tools/verify.mjs
// 脚本会把 cup2d.js 复制到 $HENTAIPARK_ROOT/assets/sources/ 后用官方 Node 宿主加载。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const root = process.env.HENTAIPARK_ROOT;
if (!root || !fs.existsSync(path.join(root, 'tools/source-runner/host.mjs'))) {
  console.error('请把 HENTAIPARK_ROOT 设为 HentaiPark 源码目录');
  process.exit(2);
}
const pluginPath = path.join(root, 'assets/sources/cup2d.js');
const pluginCode = fs.readFileSync(new URL('../cup2d.js', import.meta.url), 'utf8');
const pluginAlreadyExists = fs.existsSync(pluginPath);
if (pluginAlreadyExists && fs.readFileSync(pluginPath, 'utf8') !== pluginCode) {
  console.error('拒绝覆盖 HENTAIPARK_ROOT 中已有的不同 cup2d.js；请改用干净源码目录。');
  process.exit(2);
}
if (!pluginAlreadyExists) fs.writeFileSync(pluginPath, pluginCode, 'utf8');
process.on('exit', () => {
  if (!pluginAlreadyExists && fs.existsSync(pluginPath)) fs.unlinkSync(pluginPath);
});
const {loadSource, logs} = await import(pathToFileURL(path.join(root, 'tools/source-runner/host.mjs')).href);
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'cup2d-verify-'));
const results = [];
const record = (step, ok, data) => { results.push({step, ok, data}); console.log(ok ? 'PASS' : 'FAIL', step, typeof data === 'string' ? data : JSON.stringify(data)); };
async function step(name, fn) {
  try { const data = await fn(); record(name, true, data); return data; }
  catch (e) { record(name, false, (e.code || '') + ' ' + e.message); return null; }
}
function expect(cond, message) { if (!cond) throw new Error(message); }

const {manifest, call} = await loadSource('cup2d.js', {settings: {}});
await step('manifest', async () => {
  expect(manifest.key === 'cup2d' && manifest.version && manifest.minAppVersion === '0.17.6', 'manifest');
  const caps = Object.entries(manifest.capabilities).filter(([, v]) => v).map(([k]) => k);
  return {key: manifest.key, version: manifest.version, feeds: manifest.feeds.map(f => f.key), caps,
    updateDims: manifest.updateSubscriptions && manifest.updateSubscriptions.dimensions.map(d => d.key)};
});

const p1 = await step('feed latest p1', async () => {
  const r = await call('feed', 'latest', {page: 1, options: {}});
  expect(r.items.length >= 15 && r.hasNext, 'few items');
  expect(r.items.every(i => i.id && i.title && /^https:\/\//.test(i.cover)), 'item fields');
  return {n: r.items.length, total: r.total, totalPages: r.totalPages, first: r.items[0], aspect: r.items.filter(i => i.coverAspect).length};
});
await step('feed latest p2 differs', async () => {
  const r = await call('feed', 'latest', {page: 2, options: {}});
  const a = new Set((p1 ? p1.first : {}).id ? [p1.first.id] : []);
  expect(r.items.length >= 15, 'few items');
  expect(!r.items.some(i => a.has(i.id)), 'overlap with page1 first item');
  return {n: r.items.length, first: r.items[0].title};
});
for (const feed of ['favorite', 'cosplay']) {
  await step('feed ' + feed, async () => {
    const r = await call('feed', feed, {page: 1, options: {}});
    expect(r.items.length >= 15, 'few items');
    return {n: r.items.length, total: r.total, first: r.items[0].title};
  });
}
const studios = await step('filterOptions studio', async () => {
  const rows = await call('filterOptions', {scope: 'feed', feed: 'latest', filter: 'studio', values: {}});
  expect(rows.length > 50 && rows[0].value === '', 'studio list');
  return {n: rows.length, top: rows.slice(1, 6).map(r => r.label)};
});
await step('filterOptions studio (search scope)', async () => {
  const rows = await call('filterOptions', {scope: 'search', filter: 'studio', values: {}});
  return {n: rows.length};
});
await step('filter region=韩国', async () => {
  const r = await call('feed', 'latest', {page: 1, options: {region: '4'}});
  expect(r.items.length >= 10 && r.items.every(i => /Korean/.test(i.category)), 'region mismatch: ' + r.items.map(i => i.category).join('|'));
  return {n: r.items.length, total: r.total};
});
await step('filter region+studio AND', async () => {
  const r = await call('feed', 'latest', {page: 1, options: {region: '10', studio: '1352'}});
  expect(r.items.length >= 10 && r.items.every(i => /HuaYang/i.test(i.category) && /Chinese/.test(i.category)), 'AND mismatch');
  return {n: r.items.length, total: r.total, cat: r.items[0].category};
});
await step('filter subject=Bikini + favorite feed', async () => {
  const r = await call('feed', 'favorite', {page: 1, options: {subject: '24'}});
  expect(r.items.length > 0 && r.items.every(i => i.tags.includes('Bikini') && i.tags.includes('Favorite')), 'subject mismatch');
  return {n: r.items.length, total: r.total};
});
await step('invalid filter rejected', async () => {
  try { await call('feed', 'latest', {page: 1, options: {region: '999'}}); } catch (e) { return e.code; }
  throw new Error('accepted invalid region');
});
await step('invalid studio rejected', async () => {
  try { await call('feed', 'latest', {page: 1, options: {studio: '999999'}}); } catch (e) { return e.code; }
  throw new Error('accepted unknown studio');
});
await step('hidden tag filter rejected', async () => {
  try { await call('search', {keyword: '', page: 1, filters: {tag: '2529'}}); } catch (e) { return e.code; }
  throw new Error('accepted hidden tag');
});
await step('unknown filter rejected', async () => {
  try { await call('search', {keyword: '', page: 1, filters: {unknown: '1'}}); } catch (e) { return e.code; }
  throw new Error('accepted unknown filter');
});

let keyword = 'Tiny Asa';
await step('search', async () => {
  // WordPress 原生搜索也匹配正文里的文件名，只要求大部分结果标题命中。
  const r = await call('search', {keyword, page: 1, filters: {}});
  const hits = r.items.filter(i => /tiny asa/i.test(i.title + ' ' + i.tags.join(' '))).length;
  expect(r.items.length >= 10 && hits >= r.items.length * 0.7, `search mismatch ${hits}/${r.items.length}`);
  return {n: r.items.length, hits, total: r.total, first: r.items[0].title};
});
await step('search CJK', async () => {
  const r = await call('search', {keyword: '秀人', page: 1, filters: {}});
  expect(r.items.length > 0, 'no CJK results');
  return {n: r.items.length, total: r.total, first: r.items[0].title};
});
await step('search page 2', async () => {
  const a = await call('search', {keyword: 'Coser', page: 1, filters: {}});
  const b = await call('search', {keyword: 'Coser', page: 2, filters: {}});
  expect(b.items.length && !b.items.some(i => a.items.some(j => j.id === i.id)), 'page2 overlap');
  return {p1: a.items.length, p2: b.items.length, total: a.total};
});

const sampleId = p1 ? p1.first.id : '35735';
const detail = await step('detail', async () => {
  const d = await call('detail', sampleId, null);
  expect(d.title && d.pages > 0 && d.chapters === null && d.thumbnails.length === d.pages, 'detail');
  return {id: d.id, title: d.title, pages: d.pages, url: d.url, cover: d.cover, desc: d.description,
    groups: d.tags.map(g => g.label + ':' + g.tags.map(t => t.name + JSON.stringify(t.filters)).slice(0, 4).join(',')), thumb0: d.thumbnails[0]};
});
const chapter = await step('chapter', async () => {
  const c = await call('chapter', sampleId, '_');
  expect(c.pages.length === (detail ? detail.pages : c.pages.length), 'page count mismatch');
  expect(!c.pages.some(p => /download-\d+_640/.test(p.url)), 'download button leaked into pages');
  return {n: c.pages.length, first: c.pages[0], last: c.pages[c.pages.length - 1].url.slice(-70)};
});
const decode = [];
if (chapter) decode.push(['page1', chapter.first.url]);
if (detail) decode.push(['cover', detail.cover], ['thumb', detail.thumb0]);
for (const [name, url] of decode) {
  await step('image ' + name, async () => {
    let last;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(url, {headers: manifest.imageHeaders, signal: AbortSignal.timeout(90000)});
        const buf = Buffer.from(await res.arrayBuffer());
        expect(res.status === 200 && /image\//.test(res.headers.get('content-type')), 'image http ' + res.status);
        fs.writeFileSync(path.join(out, `${name}.bin`), buf);
        return {status: res.status, bytes: buf.length, type: res.headers.get('content-type'), head: buf.subarray(0, 4).toString('hex'), attempt};
      } catch (e) { last = e; }
    }
    throw last;
  });
}
await step('chapter original size setting', async () => {
  const {call: call2} = await loadSource('cup2d.js', {settings: {imageSize: 'original'}});
  const c = await call2('chapter', sampleId, '_');
  expect(c.pages.every(p => !p.fallbacks), 'original should have no fallbacks');
  return {first: c.pages[0].url.slice(-60)};
});

await step('comments', async () => {
  const r = await call('comments', '27924', {page: 1});
  expect(Array.isArray(r.items), 'comments');
  return {n: r.items.length, total: r.total, first: r.items[0] && {author: r.items[0].author.name, body: JSON.stringify(r.items[0].body).slice(0, 120)}};
});
await step('random', async () => {
  const id = await call('random');
  expect(/^\d+$/.test(id), 'random id');
  return id;
});
await step('resolveLink slug (encoded)', async () => {
  const id = await call('resolveLink', 'coser%e9%92%9b%e5%90%88%e9%87%91titi-%e8%83%ad%e8%84%82%e6%89%a3');
  expect(id === '35721', 'got ' + id);
  return id;
});
await step('resolveLink slug (decoded)', async () => call('resolveLink', 'coser钛合金titi-胭脂扣'));
await step('resolveLink numeric', async () => call('resolveLink', '35721'));
await step('resolveLink reserved rejected', async () => {
  try { await call('resolveLink', 'tag'); } catch (e) { return e.code; }
  throw new Error('accepted reserved');
});
await step('linkPatterns', async () => {
  const cases = {
    'https://cup2d.com/coser%e9%92%9b%e5%90%88%e9%87%91titi-%e8%83%ad%e8%84%82%e6%89%a3/': 'coser%e9%92%9b%e5%90%88%e9%87%91titi-%e8%83%ad%e8%84%82%e6%89%a3',
    '看看 https://cup2d.com/cosertiny-asa-raiden-shogun/ 这个': 'cosertiny-asa-raiden-shogun',
    'https://cup2d.com/?p=35721': '35721',
    'https://cup2d.com/tag/bikini/': null, 'https://cup2d.com/category/photographer/xiuren/': null,
    'https://cup2d.com/': null, 'https://cup2d.com/page/2/': null,
  };
  const out = {};
  for (const [input, want] of Object.entries(cases)) {
    let got = null;
    for (const p of manifest.linkPatterns) { const m = new RegExp(p).exec(input); if (m) { got = m[1]; break; } }
    out[input.slice(0, 50)] = got;
    expect(got === want, `${input} -> ${got}`);
  }
  return out;
});
await step('blocked: protected post', async () => {
  try { await call('detail', '35753', null); } catch (e) { return e.code + ' ' + e.message; }
  throw new Error('protected post opened');
});
await step('blocked: hidden tag post', async () => {
  try { await call('detail', '35735', null); } catch (e) { return e.code + ' ' + e.message; }
  throw new Error('hidden tag post opened');
});
await step('blocked: AI post with blockAI', async () => {
  try { await call('detail', '33784', null); } catch (e) { return e.code + ' ' + e.message; }
  throw new Error('AI post opened');
});
await step('AI post allowed when blockAI=false', async () => {
  const {call: call3} = await loadSource('cup2d.js', {settings: {blockAI: false}});
  const d = await call3('detail', '33784', null);
  const f = await call3('search', {keyword: '', page: 1, filters: {category: '1049'}});
  expect(d.pages > 0 && f.items.length > 0, 'AI blocked unexpectedly');
  return {pages: d.pages, aiList: f.items.length};
});
await step('latest excludes hidden/protected (5 pages)', async () => {
  let n = 0;
  for (let page = 1; page <= 5; page++) {
    const r = await call('feed', 'latest', {page, options: {}});
    n += r.items.length;
    expect(!r.items.some(i => i.tags.includes('Loli') || i.tags.includes('Leak')), 'hidden tag in list');
    expect(!r.items.some(i => /AI Art|AIModel|拟实画风/.test(i.category)), 'AI in list');
  }
  return {items: n};
});
await step('detail tag click → filter search', async () => {
  const d = await call('detail', sampleId, null);
  const tag = d.tags.find(g => g.namespace === 'tag').tags[0];
  const r = await call('search', {keyword: tag.keyword, page: 1, filters: tag.filters});
  expect(r.items.length > 0 && r.items.every(i => i.tags.includes(tag.name)), 'tag search mismatch');
  return {tag: tag.name, n: r.items.length, total: r.total};
});
await step('update subscription: search', async () => {
  const norm = await call('updateSubscriptions.normalize', 'search', 'Tiny Asa');
  const r = await call('updateSubscriptions.check', {dimension: 'search', target: norm.id}, {});
  expect(r.items.length > 0 && r.hasNext, 'check');
  return {norm, n: r.items.length, first: r.items[0], cursor: r.cursor};
});
await step('update subscription: filter', async () => {
  const target = JSON.stringify({keyword: '', filters: {category: '1352'}});
  const norm = await call('updateSubscriptions.normalize', 'filter', target);
  const r = await call('updateSubscriptions.check', {dimension: 'filter', target: norm.id}, {});
  expect(r.items.length > 0, 'check');
  return {n: r.items.length, first: r.items[0].title};
});

fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 1));
console.log('输出目录：' + out);
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (logs.length) console.log('logs:', logs.slice(0, 10));
process.exit(failed.length ? 1 : 0);
