/**
 * Captura mockups mobile con safe-area y Dynamic Island.
 * Uso: node scripts/capture-mobile-mockups.mjs [id]
 */
import { mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import sharp from "sharp";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "public/images/mockups");
const CHROME_CANDIDATES = [
  process.env.PUPPETEER_EXECUTABLE_PATH,
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);

function resolveBrowser() {
  for (const path of CHROME_CANDIDATES) {
    if (existsSync(path)) return path;
  }
  throw new Error(
    "No se encontró Chrome/Chromium. Definí PUPPETEER_EXECUTABLE_PATH.",
  );
}

const MOBILE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const SITES = [
  ["dr-chinski", "https://rinoplastia.com.ar/"],
  ["rhinoscopy", "https://www.rhinoscopy.com.ar/es"],
  ["alo-patagonia", "https://www.alopatagonia.com/"],
  ["la-guarida", "https://www.laguaridainstrumentos.com/"],
  ["dra-karla-armijos", "https://www.drakarmijos.com/"],
  ["dr-lopez-moris", "https://drlopezmoris.com/"],
  ["dr-stoppini-gallagher", "https://drstoppinigallagher.com/"],
];

const ONLY = process.argv[2];

/** Assets are served as immutable: bump this (and the paths in projects.ts) on every recapture. */
const VERSION = "v3";
const DPR = 2;
const WIDTH = 393;
const HEIGHT = 852;
const SAFE_TOP = 47;

/**
 * Moves the site header below the notch. Returns whether a band was inserted:
 * transparent headers over a hero image get no band, so the photo keeps filling the top like on a real phone.
 */
async function applyMockupSafeArea(page, insetTop) {
  return page.evaluate((inset) => {
    const pinned = [...document.querySelectorAll("body *")].filter((el) => {
      if (!(el instanceof HTMLElement)) return false;
      const st = getComputedStyle(el);
      if (st.position !== "fixed" && st.position !== "sticky") return false;
      const top = Number.parseFloat(st.top);
      return (
        !Number.isNaN(top) &&
        top <= inset + 4 &&
        el.getBoundingClientRect().top <= 4
      );
    });

    const isTransparent = (el) => {
      const st = getComputedStyle(el);
      const alpha = st.backgroundColor.match(/[\d.]+/g)?.[3];
      return (
        st.backgroundImage === "none" &&
        (st.backgroundColor === "transparent" || alpha === "0")
      );
    };
    const header = pinned.find(
      (el) => el.getBoundingClientRect().width >= window.innerWidth - 2,
    );
    const overlayHeader = Boolean(header && isTransparent(header));

    pinned.forEach((el) => {
      el.style.top = `${Number.parseFloat(getComputedStyle(el).top) + inset}px`;
    });

    if (!overlayHeader) {
      const style = document.createElement("style");
      style.textContent = `
        body { margin: 0; box-sizing: border-box; }
        body::before { content: ""; display: block; height: ${inset}px; width: 100%; }
      `;
      document.head.appendChild(style);
    }
    return !overlayHeader;
  }, insetTop);
}

/** Paints the safe-area band with the row just below it, column by column. */
async function fillSafeAreaBand(png, bandPx) {
  const { data, info } = await sharp(png)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, channels } = info;
  const sampleRow = bandPx + 2;

  for (let y = 0; y < bandPx; y++) {
    for (let x = 0; x < width; x++) {
      const src = (sampleRow * width + x) * channels;
      const dst = (y * width + x) * channels;
      for (let c = 0; c < channels; c++) data[dst + c] = data[src + c];
    }
  }
  return sharp(data, { raw: info }).jpeg({ quality: 90, mozjpeg: true });
}

await mkdir(OUT_DIR, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: resolveBrowser(),
  headless: true,
  args: ["--hide-scrollbars", "--no-sandbox", "--disable-setuid-sandbox"],
});

try {
  for (const [id, url] of SITES) {
    if (ONLY && id !== ONLY) continue;
    const page = await browser.newPage();
    await page.setViewport({
      width: WIDTH,
      height: HEIGHT,
      deviceScaleFactor: DPR,
      isMobile: true,
      hasTouch: true,
    });
    await page.setUserAgent(MOBILE_UA);
    await page.setExtraHTTPHeaders({
      "Accept-Language": "es-AR,es;q=0.9,en;q=0.8",
    });

    await page.goto(url, { waitUntil: "networkidle2", timeout: 90_000 });
    await page.evaluate(() => {
      const style = document.createElement("style");
      style.textContent = `
        a[href*="wa.me"],
        a[href*="api.whatsapp.com"],
        [class*="whatsapp" i],
        [id*="whatsapp" i] {
          display: none !important;
        }
      `;
      document.head.appendChild(style);
      window.scrollTo(0, 0);
    });

    const hasBand = await applyMockupSafeArea(page, SAFE_TOP);
    await page.evaluate(() => new Promise((r) => setTimeout(r, 1500)));

    const out = join(OUT_DIR, `${id}-mobile-${VERSION}.jpg`);
    const png = Buffer.from(await page.screenshot({ type: "png" }));
    const image = hasBand
      ? await fillSafeAreaBand(png, SAFE_TOP * DPR)
      : sharp(png).jpeg({ quality: 90, mozjpeg: true });
    await image.toFile(out);

    console.log(`OK ${id} (${hasBand ? "band" : "overlay header"}) -> ${out}`);
    await page.close();
  }
} finally {
  await browser.close();
}
