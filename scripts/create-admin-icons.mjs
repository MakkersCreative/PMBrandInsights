import { chromium } from '@playwright/test';
import fs from 'node:fs';
const mark = fs.readFileSync('public/images/rimari-mark.svg', 'utf8');
const inner = mark.slice(mark.indexOf('>') + 1, mark.lastIndexOf('</svg>')).replace('fill="currentColor"', 'fill="#FFF0D9"');
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#00666B"/><g transform="translate(89.5 114.7) scale(1.11) translate(-40 -45)">${inner}</g></svg>`;
fs.mkdirSync('public/icons', { recursive: true });
fs.writeFileSync('public/icons/rimari-insights-icon.svg', icon);
const browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL || undefined});
try {
 const page = await browser.newPage({deviceScaleFactor:1});
 for (const size of [16,32,180,192,512]) {
  await page.setViewportSize({width:size,height:size});
  await page.setContent(`<html><head><style>*{box-sizing:border-box}html,body{background:#00666B;margin:0;width:100%;height:100%;overflow:hidden}svg{display:block;width:100%;height:100%}</style></head><body>${icon}</body></html>`);
  await page.screenshot({path:`public/icons/rimari-insights-${size}.png`});
 }
} finally {await browser.close();}
