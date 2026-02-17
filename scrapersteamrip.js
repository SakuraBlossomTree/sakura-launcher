const fs = require('fs').promises;
const path = require('path');
const LocalStorage = require('node-localstorage').LocalStorage;
const axios = require('axios');
const { JSDOM } = require('jsdom');

const localStorage = new LocalStorage('./scratch');

const downloadedGamesPath      = path.resolve(__dirname, '../../private/library/downloaded_games.json');
const infoDownloadedGamesFilePath = path.resolve(__dirname, '../../private/library/info_downloaded_games.json');
const locallyInstalledGamesPath  = path.resolve(__dirname, '../../private/library/locally_installed_games.json');
const allGamesData               = path.resolve(__dirname, 'games.json');

// ────────────────────────────────────────────────
// Platform detection
// ────────────────────────────────────────────────
const isWindows = process.platform === 'win32';

function drawBox(message) {
  const length = message.length + 4;
  const border = "*".repeat(length);
  console.log(border);
  console.log(`* ${message} *`);
  console.log(border);
}

console.log("Platform:", process.platform);
console.log("isWindows:", isWindows);
console.log("");

if (isWindows) {
  drawBox("Windows platform detected.");
} else {
  drawBox("Mac/Linux platform detected.\nThis app is not supported on Mac/Linux for now.");
}
console.log("");

// ────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────
const isFileNotEmpty = async (filePaths) => {
  try {
    for (const fp of filePaths) {
      const stats = await fs.stat(fp);
      if (stats.size === 0) return false;
    }
    return true;
  } catch {
    return false;
  }
};

const shouldRunFunction = () => {
  const stored = localStorage.getItem('lastExecutionTimestamp');
  const now = Date.now();

  if (!stored || now - parseInt(stored, 10) >= 60 * 60 * 1000) { // 1 hour
    localStorage.setItem('lastExecutionTimestamp', now.toString());
    console.log("Scraping allowed (cooldown passed).");
    return true;
  }

  const remaining = (60 * 60 * 1000) - (now - parseInt(stored, 10));
  const h = Math.floor(remaining / 3600000);
  const m = Math.floor((remaining % 3600000) / 60000);
  const s = Math.floor((remaining % 60000) / 1000);
  console.log(`Cooldown active. Remaining: ${h}h ${m}m ${s}s`);
  return false;
};

class Game {
  constructor(title, url, thumbnail = '', description = '', downloads = []) {
    this.title = title;
    this.url = url;
    this.thumbnail = thumbnail;
    this.description = description;
    this.downloads = downloads; // [{ host, url, label }]
  }
}

async function fetchPage(url) {
  try {
    const { data } = await axios.get(url, {
      timeout: 20000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'
      }
    });
    return data;
  } catch (err) {
    console.error(`Fetch failed: ${url} → ${err.message}`);
    return null;
  }
}

async function scrapeSearchPage(searchTerm) {
  const start = Date.now();
  const games = [];

  if (!searchTerm) {
    console.log("No search term provided.");
    return [];
  }

  const searchUrl = `https://steamrip.com/?s=${encodeURIComponent(searchTerm)}`;

  console.log("Scraping search:", searchUrl);

  const html = await fetchPage(searchUrl);
  if (!html) return [];

  const dom = new JSDOM(html);
  const doc = dom.window.document;

  // Main game cards
  const cards = doc.querySelectorAll('.container-wrapper.post-element.tie-standard');

  for (const card of cards) {
    const titleEl = card.querySelector('.thumb-title a, .the-post-title a');
    const linkEl  = card.querySelector('.all-over-thumb-link');
    const thumbEl = card.querySelector('.slide.lazyload');

    if (!titleEl || !linkEl) continue;

    const gameTitle = titleEl.textContent.trim();
    let gameUrl = linkEl.getAttribute('href') || '';
    if (gameUrl && !gameUrl.startsWith('http')) {
      gameUrl = new URL(gameUrl, 'https://steamrip.com').href;
    }

    const thumbnail = thumbEl?.getAttribute('data-back') ||
                      thumbEl?.getAttribute('data-back-webp') || '';

    const excerpt = card.querySelector('.entry-content p, .the-excerpt')?.textContent.trim() || '';

    games.push(new Game(gameTitle, gameUrl, thumbnail, excerpt));
  }

  console.log(`Found ${games.length} game entries on search page`);

  // ────────────────────────────────
  // Fetch download links from each detail page
  // ────────────────────────────────
  for (const game of games) {
    console.log(`→ Fetching details: ${game.title} (${game.url})`);

    const detailHtml = await fetchPage(game.url);
    if (!detailHtml) continue;

    const detailDom = new JSDOM(detailHtml);
    const detailDoc = detailDom.window.document;

    const downloadLinks = [];

    // Common download link patterns on steamrip
    const anchors = detailDoc.querySelectorAll(
      'a[href*="filecrypt.cc"], a[href*="gofile"], a[href*="buzzheavier"], ' +
      'a[href*="1fichier"], a[href*="mega.nz"], a[href*="datanodes"], ' +
      'a[href*="megadb"], a[href*="pixeldrain"], a[href*="megaDB"]'
    );

    anchors.forEach(a => {
      let href = a.getAttribute('href')?.trim();
      if (!href) return;

      let fullUrl = href;

      // Fix protocol-relative URLs (//example.com/...)
      if (href.startsWith('//')) {
        fullUrl = 'https:' + href;
      }
      // Already full URL
      else if (href.startsWith('http://') || href.startsWith('https://')) {
        fullUrl = href;
      }
      // Relative path (unlikely for external hosts)
      else if (href.startsWith('/')) {
        fullUrl = 'https://steamrip.com' + href;
      }
      else {
        console.warn(`Unusual href skipped: ${href}`);
        return;
      }

      try {
        const parsed = new URL(fullUrl);
        const label = (a.textContent?.trim() || a.getAttribute('title') || 'Download')
          .replace(/\s+/g, ' ')
          .replace(/[\n\r]+/g, ' ')
          .trim();

        downloadLinks.push({
          host: parsed.hostname,
          url: fullUrl,
          label: label || 'Download'
        });
      } catch (err) {
        console.warn(`Invalid URL after fix: ${fullUrl} → ${err.message}`);
      }
    });

    game.downloads = downloadLinks;

    if (downloadLinks.length === 0) {
      console.warn(`⚠️ No download links found for: ${game.title}`);
    } else {
      console.log(`   → Found ${downloadLinks.length} download link(s)`);
    }

    // Better description from full page
    const content = detailDoc.querySelector('.entry-content');
    if (content) {
      game.description = content.textContent.trim().slice(0, 500) +
                         (content.textContent.length > 500 ? '...' : '');
    }
  }

  if (games.length === 0) {
    console.log("No valid games extracted → skipping JSON write");
    return;
  }

  const json = JSON.stringify(games, null, 2);
  await fs.writeFile(allGamesData, json, 'utf-8');

  const duration = Date.now() - start;
  console.log(`\nSaved ${games.length} games to ${allGamesData} (${duration} ms)`);
}

// ────────────────────────────────────────────────
// Main
// ────────────────────────────────────────────────
async function runScraper(searchTerm = "") {
  try {

    if (searchTerm && searchTerm.trim() !== "") {
      console.log("Running direct search for:", searchTerm);
      await scrapeSearchPage(searchTerm);
      return;
    }

    const filesToCheck = [
      allGamesData,
      downloadedGamesPath,
      infoDownloadedGamesFilePath,
      locallyInstalledGamesPath
    ];

    const filesExistAndNonEmpty = await isFileNotEmpty(filesToCheck);

    if (filesExistAndNonEmpty) {
      if (shouldRunFunction()) {
        await scrapeSearchPage(searchTerm);
      } else {
        console.log("Skipped scraping due to cooldown.");
      }
    } else {
      console.log("Some data files missing/empty → running full scrape.");
      await scrapeSearchPage(searchTerm);
    }

  } catch (err) {
    console.error("Main error:", err);
  }
}


module.exports = runScraper;