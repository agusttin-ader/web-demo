/**
 * Captura mockup desktop 1440×900 de un sitio.
 * Uso: node scripts/capture-desktop-mockup.mjs <id> <url>
 */
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const [id, url] = process.argv.slice(2);
if (!id || !url) {
  console.error("Uso: node scripts/capture-desktop-mockup.mjs <id> <url>");
  process.exit(1);
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BRAVE = "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser";

const browser = await puppeteer.launch({
  executablePath: BRAVE,
  headless: true,
  args: ["--hide-scrollbars"],
});

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  await page.goto(url, { waitUntil: "networkidle2", timeout: 90_000 });
  await page.evaluate(() => new Promise((r) => setTimeout(r, 1500)));
  const out = join(ROOT, "public/images/mockups", `${id}-desktop.jpg`);
  await page.screenshot({ path: out, type: "jpeg", quality: 90 });
  console.log(`OK ${id} -> ${out}`);
} finally {
  await browser.close();
}
