import { chromium } from 'playwright';
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
await fs.mkdir('qa/share-cards', { recursive: true });
await build({ entryPoints: ['src/lib/share-content.ts', 'src/lib/demo-data.ts', 'src/lib/market-catalog.ts'], bundle: true, platform: 'node', format: 'esm', outdir: 'qa/share-cards/model' });
const share = await import('../qa/share-cards/model/share-content.js?' + Date.now());
const { createInitialStore } = await import('../qa/share-cards/model/demo-data.js?' + Date.now());
const { externalAssets } = await import('../qa/share-cards/model/market-catalog.js?' + Date.now());
const now = Date.now(), tokens = createInitialStore(now).tokens, token = id => tokens.find(t => t.id === id);
const earned = { ...token('mira'), ledger: { ...token('mira').ledger, recipient: 100, recipientWithdrawn: 80, creator: 555, pending: 999, expired: 777 } };
const confirmed = share.tokenShareContent(earned, now, 'endorsement');
assert.equal(confirmed.reward, 100); assert.equal(confirmed.verified, true);
assert.match(share.shareCopy(confirmed, 'https://stands.social/token/mira', 'zh'), /已确认站台，回应了这份支持/);
assert.doesNotMatch(share.shareCopy(confirmed, 'x', 'zh'), /本次领取|已到账|555|999|777/);
assert.equal(share.tokenShareContent({ ...earned, ledger: { ...earned.ledger, recipient: 0 } }, now, 'endorsement').reward, 0);
assert.equal(share.shareReward(0, 'zh'), '0'); assert.equal(share.shareReward(null, 'en'), '—');
for (const id of ['offline', 'kai', 'echo']) assert.equal(share.tokenShareContent(token(id), now).verified, false);
assert.equal(share.tokenShareContent(token('offline'), now, 'endorsement').kind, 'market');
const pending = share.tokenShareContent(token('kai'), now, 'endorsement');assert.equal(pending.reward, token('kai').ledger.pending);
const expired = share.tokenShareContent(token('echo'), now, 'endorsement');assert.equal(expired.reward, null);assert.equal(expired.verified, false);
assert.doesNotMatch(share.shareCopy(expired, 'x', 'zh'), /待认领奖励/);assert.match(share.shareCopy(expired, 'x', 'zh'), /45%/);
const unknown = share.tokenShareContent(token('kai'), now, 'endorsement', false, false);assert.equal(unknown.reward, null);assert.equal(unknown.valuationUsd, null);
const fdv = share.assetShareContent(externalAssets[5]);assert.equal(fdv.valuation, 'FDV');assert.equal(fdv.verified, false);assert.match(share.shareCopy(fdv, 'x', 'zh'), /你会为它站台吗/);
assert.equal(share.assetShareContent({ ...externalAssets[0], priceUsd: NaN }).valuationUsd, null);
assert.equal(share.shareValue(0), '$0');assert.equal(share.shareChange(0), '0%');assert.equal(share.shareChange(-2.6), '-2.6%');assert.equal(share.shareChange(18.4), '+18.4%');
for (const [value, expected] of [[1234, '$1.23K'], [1234567, '$1.23M'], [1234567890, '$1.23B']]) assert.equal(share.shareValue(value), expected);
console.log('PASS share semantics: cumulative earned rewards, pending/expired isolation, token-specific verification, FDV, zero/unknown, compact USD and 24h change');
const browser = await chromium.launch({ channel: 'chrome', headless: true }); const errors = [];
const cases = [
 { id: 'mira', intent: 'market', verified: true }, { id: 'kai', intent: 'market', verified: false },
 { id: 'echo', intent: 'market', verified: false }, { id: 'offline', intent: 'market', verified: false },
 { id: 'kai', intent: 'endorsement', verified: false }, { id: 'mira', intent: 'endorsement', verified: true },
 { id: 'echo', intent: 'endorsement', verified: false },
 { id: externalAssets[0].id, intent: 'market', verified: false }, { id: externalAssets[5].id, intent: 'market', verified: false },
];
try {
 for (const [width, language, theme] of [[1440, 'zh', 'light'], [1440, 'en', 'dark'], [390, 'zh', 'light'], [390, 'en', 'dark']]) {
  const c = await browser.newContext({ viewport: { width, height: 984 }, acceptDownloads: true, reducedMotion: 'reduce' });
  await c.addInitScript(({ language, theme }) => { localStorage.setItem('stands-language', language); localStorage.setItem('stands-theme', JSON.stringify(theme)); Object.defineProperty(navigator, 'clipboard', { value: { writeText: async value => { window.__copiedLink = value; } } }); }, { language, theme });
  const p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => errors.push(e.message));
  for (const item of cases) {
   await p.goto('http://127.0.0.1:4173/token/' + encodeURIComponent(item.id), { waitUntil: 'networkidle' });
   const label = item.intent === 'market' ? language === 'zh' ? '分享代币' : 'Share token' : item.id === 'mira' ? language === 'zh' ? '分享站台' : 'Share endorsement' : language === 'zh' ? '邀请本人站台' : 'Invite the endorser';
   await p.getByRole('button', { name: label, exact: true }).click();
   const dialog = p.getByRole('dialog'), poster = dialog.locator('.share-poster');
   assert.equal(await poster.getAttribute('data-share-kind'), item.intent);assert.equal(await poster.getAttribute('data-token-key'), item.id);assert.equal(await poster.getAttribute('data-verified'), String(item.verified));
   const save = dialog.getByRole('button', { name: language === 'zh' ? '保存图片' : 'Save image', exact: true });
   await p.waitForFunction(() => !document.querySelector('.share-poster-tools button')?.disabled);
   assert.deepEqual(await poster.locator('canvas').evaluate(c => [c.width, c.height]), [1200, 630]);
   assert.deepEqual(await poster.locator('canvas').evaluate(c => [...c.getContext('2d').getImageData(600, 590, 1, 1).data]), [255,255,255,255]);
   const bluePixels = await poster.locator('canvas').evaluate((c, kind) => { const data=c.getContext('2d').getImageData(kind==='market'?190:156,kind==='market'?180:55,kind==='market'?65:980,85).data;let count=0;for(let i=0;i<data.length;i+=4)if(data[i]===29&&data[i+1]===155&&data[i+2]===240&&data[i+3]===255)count++;return count; }, item.intent);
   assert.equal(bluePixels > 20, item.verified, 'Blue V pixels follow token state');
   const canvasAlt = await poster.locator('canvas').getAttribute('aria-label');
   if (item.id === 'echo' && item.intent === 'endorsement') { assert.match(canvasAlt, /45%/);assert.doesNotMatch(canvasAlt, /待认领奖励|Unclaimed rewards/); }
   const editor = dialog.locator('textarea'), draft = await editor.inputValue(), link = await dialog.locator('.share-url').inputValue();
   assert.equal(decodeURIComponent(new URL(link).pathname.slice(7)), item.id); assert.ok(draft.endsWith(link));
   if (item.id === 'mira' && item.intent === 'endorsement') assert.match(draft, language === 'zh' ? /已确认站台/ : /officially endorsed/);
   if (item.id === externalAssets[5].id) assert.match(draft, language === 'zh' ? /看最新成交/ : /latest trades/);
   if (language === 'en') assert.ok(!/[\u3400-\u9fff]/.test(await dialog.innerText()));
   await editor.fill('My editable share draft'); assert.equal(new URL(await dialog.locator('a.primary').getAttribute('href')).searchParams.get('text'), 'My editable share draft');
   await dialog.getByRole('button', { name: language === 'zh' ? '复制链接' : 'Copy link', exact: true }).click(); assert.equal(await p.evaluate(() => window.__copiedLink), link);
   const [download] = await Promise.all([p.waitForEvent('download'), save.click()]);
   const png = await fs.readFile(await download.path());assert.equal(png.readUInt32BE(16), 1200);assert.equal(png.readUInt32BE(20), 630);
   if (width === 1440 && language === 'zh') await fs.writeFile(`qa/share-cards/${item.id.replaceAll(':','-')}-${item.intent}.png`, png);
   assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1));assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
   await p.screenshot({ path: `qa/share-cards/dialog-${width}-${language}-${item.id.replaceAll(':','-')}-${item.intent}.png` });
  }
  await c.close();
 }
 assert.deepEqual(errors, []);console.log('PASS 36 desktop/H5/bilingual/theme share flows, actual 1200x630 PNG downloads, white brand footer, copy/edit/X links and correct entry routing');
} finally { await browser.close(); }
