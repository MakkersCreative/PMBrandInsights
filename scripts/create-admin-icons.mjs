import { chromium } from '@playwright/test';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const mark = fs.readFileSync('public/images/rimari-mark.svg', 'utf8');
const inner = mark.slice(mark.indexOf('>') + 1, mark.lastIndexOf('</svg>')).replace('fill="currentColor"', 'fill="#FFF0D9"');
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#00666B"/><g transform="translate(89.5 114.7) scale(1.11) translate(-40 -45)">${inner}</g></svg>`;
fs.mkdirSync('public/icons', { recursive: true });
fs.writeFileSync('public/icons/rimari-insights-icon.svg', icon);
const browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL || undefined});
try {
 const page = await browser.newPage({viewport:{width:512,height:512},deviceScaleFactor:1});
 await page.setContent(`<html><head><style>html,body{background:#00666B;margin:0;width:512px;height:512px;overflow:hidden}svg{display:block;width:512px;height:512px}</style></head><body>${icon}</body></html>`);
 await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
 await page.screenshot({path:'public/icons/rimari-insights-512.png'});
 for (const size of [16,32,180,192]) {
  execFileSync('/usr/bin/sips',['-z',String(size),String(size),'public/icons/rimari-insights-512.png','--out',`public/icons/rimari-insights-${size}.png`]);
 }
} finally {await browser.close();}
