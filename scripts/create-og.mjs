import { chromium } from "@playwright/test";
import fs from "node:fs";
const image = fs.readFileSync("public/images/rimari-1.jpg").toString("base64");
const mark = fs.readFileSync("public/images/rimari-mark.svg", "utf8");
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
});
const page = await browser.newPage({
  viewport: { width: 1200, height: 630 },
  deviceScaleFactor: 1,
});
await page.setContent(
  `<html><body style="margin:0;background:#171512;color:white;font-family:Arial,sans-serif"><img src="data:image/jpeg;base64,${image}" style="position:absolute;right:0;top:0;width:650px;height:630px;object-fit:cover"><div style="position:absolute;inset:0;background:linear-gradient(90deg,#171512 40%,transparent)"></div><div style="position:relative;padding:105px 90px;width:590px;box-sizing:border-box"><div style="color:#DFA161;width:70px;height:70px">${mark}</div><p style="text-transform:uppercase;letter-spacing:5px;color:#DFA161;margin-top:28px">Tequila</p><h1 style="font-size:76px;margin:8px 0 20px;letter-spacing:-3px">Rimari</h1><p style="font-size:28px;line-height:1.3">Tell us what you think.</p><p style="font-size:18px;color:#ddd">A beautiful dream in every sip.</p></div></body></html>`,
);
await page.screenshot({ path: "public/images/og.png" });
await browser.close();
