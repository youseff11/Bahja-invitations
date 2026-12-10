import { createRequire } from 'node:module';
const require = createRequire(process.cwd() + '/');
const { chromium } = require('playwright');
const [html, outDir] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome' });
const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
for (const lang of ['ar', 'en']) {
  await p.goto('file:///' + html.replace(/\\/g, '/') + '#' + lang);
  await p.reload();
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${outDir}/responses-share-${lang}.jpg`, type: 'jpeg', quality: 90 });
}
await b.close();
