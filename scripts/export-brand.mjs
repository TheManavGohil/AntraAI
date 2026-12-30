import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";
const root = "public/brand";
const symbol = readFileSync(`${root}/symbol.svg`, "utf8");
const logo = readFileSync(`${root}/logo.svg`, "utf8");
const body = (s) =>
  s.replace(/^[\s\S]*?<title>[\s\S]*?<\/title>/, "").replace(/<\/svg>\s*$/, "");
writeFileSync(
  `${root}/logo-stacked.svg`,
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 238 145"><title>AntraAI stacked logo</title><svg x="87" y="4" width="64" height="64" viewBox="0 0 64 64">${body(symbol)}</svg><svg x="0" y="85" width="238" height="50" viewBox="72 0 238 64">${body(logo)}</svg></svg>`,
);
const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH, args: ["--no-sandbox"] }
    : {}),
});
try {
  for (const size of [16, 24, 32, 180, 192, 512]) {
    const page = await browser.newPage({
      viewport: { width: size, height: size },
      deviceScaleFactor: 1,
    });
    await page.setContent(
      `<style>body{margin:0}svg{display:block;width:100%;height:100%}</style>${symbol}`,
    );
    await page.screenshot({
      path: `${root}/icon-${size}.png`,
      omitBackground: true,
    });
    await page.close();
  }
  console.log(
    "Exported stacked vector and six app-icon sizes from the original SVG.",
  );
} finally {
  await browser.close();
}
