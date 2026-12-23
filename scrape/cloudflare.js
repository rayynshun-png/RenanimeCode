import os from 'os';
import axios from 'axios';
import fs from 'fs';
import path from 'path';

// Pakai puppeteer biasa. Kalau hanya puppeteer-core yang ada, Chrome harus ditunjuk lewat
// PUPPETEER_EXECUTABLE_PATH / CHROME_PATH atau ditemukan di lokasi umum.
let puppeteer;
let isCore = false;
try {
  puppeteer = (await import('puppeteer')).default;
} catch (_) {
  try {
    puppeteer = (await import('puppeteer-core')).default;
    isCore = true;
  } catch (e) {
    throw new Error("Cannot find module 'puppeteer'. Jalankan: npm i puppeteer");
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Cloudflare Session Cache Manager
 * Menyimpan cookie cf_clearance & User-Agent agar bypass berikutnya instan.
 */
class CloudflareSessionCache {
  constructor() {
    this.cacheDir = path.resolve(process.cwd(), '.cache');
    this.cacheFile = path.join(this.cacheDir, 'cf_sessions.json');
    this.sessions = this.loadCache();
  }

  loadCache() {
    if (fs.existsSync(this.cacheFile)) {
      try {
        return JSON.parse(fs.readFileSync(this.cacheFile, 'utf8'));
      } catch (_) {}
    }
    return {};
  }

  saveCache() {
    try {
      if (!fs.existsSync(this.cacheDir)) fs.mkdirSync(this.cacheDir, { recursive: true });
      fs.writeFileSync(this.cacheFile, JSON.stringify(this.sessions, null, 2), 'utf8');
    } catch (_) {}
  }

  getHost(url) {
    try {
      return new URL(url).hostname;
    } catch (_) {
      return url;
    }
  }

  get(url) {
    const host = this.getHost(url);
    const session = this.sessions[host];
    if (!session) return null;

    // Default TTL: 30 menit
    const maxAge = session.maxAge || 30 * 60 * 1000;
    if (Date.now() - session.timestamp > maxAge) {
      delete this.sessions[host];
      this.saveCache();
      return null;
    }
    return session;
  }

  set(url, data) {
    const host = this.getHost(url);
    this.sessions[host] = {
      ...data,
      timestamp: Date.now(),
    };
    this.saveCache();
  }

  clear(url) {
    const host = this.getHost(url);
    if (this.sessions[host]) {
      delete this.sessions[host];
      this.saveCache();
    }
  }
}

const sessionCache = new CloudflareSessionCache();

const BROWSER_ARGS = [
  '--no-sandbox',
  '--disable-setuid-sandbox',
  '--disable-dev-shm-usage',
  '--disable-gpu',
  '--disable-infobars',
  '--disable-blink-features=AutomationControlled',
  '--window-size=1366,768',
  '--lang=id-ID',
  '--mute-audio',
];

function scanDownloadedChrome() {
  const roots = [
    path.join(process.cwd(), 'chrome'),
    path.join(process.cwd(), '.cache', 'puppeteer', 'chrome'),
    path.join(os.homedir(), '.cache', 'puppeteer', 'chrome'),
  ];
  const bins = [
    'chrome-linux64/chrome',
    'chrome-linux/chrome',
    'chrome-win64/chrome.exe',
    'chrome-win32/chrome.exe',
    'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
    'chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  ];
  for (const root of roots) {
    let versions = [];
    try { versions = fs.readdirSync(root).sort().reverse(); } catch (_) { continue; }
    for (const version of versions) {
      for (const bin of bins) {
        const file = path.join(root, version, bin);
        try { if (fs.existsSync(file)) return file; } catch (_) {}
      }
    }
  }
  return null;
}

function findChrome() {
  const candidates = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.CHROME_PATH,
    scanDownloadedChrome(),
    '/usr/bin/google-chrome-stable',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
    '/data/data/com.termux/files/usr/bin/chromium-browser',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean);

  for (const file of candidates) {
    try {
      if (fs.existsSync(file)) return file;
    } catch (_) {}
  }
  return null;
}

async function launchBrowser(options = {}) {
  const base = {
    headless: options.headless !== undefined ? options.headless : true,
    args: BROWSER_ARGS,
    defaultViewport: { width: 1366, height: 768 },
    ignoreDefaultArgs: ['--enable-automation'],
  };

  const exe = findChrome();
  const tries = [];

  if (isCore) {
    if (!exe) {
      throw new Error('Chrome tidak ditemukan. Jalankan: npm i puppeteer, atau set PUPPETEER_EXECUTABLE_PATH');
    }
    tries.push({ ...base, executablePath: exe });
  } else {
    tries.push(base);
    if (exe) tries.push({ ...base, executablePath: exe });
  }

  let lastError;
  for (const launchOptions of tries) {
    try {
      return await puppeteer.launch(launchOptions);
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError;
}

async function closeBrowser(browser) {
  if (!browser) return;
  try {
    await browser.close();
  } catch (_) {
    try {
      const proc = browser.process && browser.process();
      if (proc) proc.kill('SIGKILL');
    } catch (_) {}
  }
}

// Penyamaran dasar agar tidak terbaca sebagai headless/otomasi
async function prepare(page, browser) {
  let version = '135.0.0.0';
  try {
    const raw = await browser.version();
    const m = String(raw).match(/(\d+\.\d+\.\d+\.\d+)/);
    if (m) version = m[1];
  } catch (_) {}

  const platform = process.platform === 'win32'
    ? 'Windows NT 10.0; Win64; x64'
    : process.platform === 'darwin'
      ? 'Macintosh; Intel Mac OS X 10_15_7'
      : 'X11; Linux x86_64';

  const userAgent = 'Mozilla/5.0 (' + platform + ') AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + version + ' Safari/537.36';

  await page.setUserAgent(userAgent);
  await page.setExtraHTTPHeaders({ 'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7' });
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    Object.defineProperty(navigator, 'languages', { get: () => ['id-ID', 'id', 'en-US', 'en'] });
    Object.defineProperty(navigator, 'plugins', { get: () => [1, 2, 3, 4, 5] });
    window.chrome = window.chrome || { runtime: {} };
  });

  return userAgent;
}

async function getCookies(page, browser) {
  if (typeof page.cookies === 'function') return page.cookies();
  return browser.cookies();
}

/**
 * Klik checkbox Turnstile: cari iframe Cloudflare, atau container seukuran widget
 */
async function clickTurnstile(page) {
  try {
    const frames = await page.$$('iframe[src*="challenges.cloudflare.com"], iframe[src*="turnstile"]');
    for (const handle of frames) {
      const box = await handle.boundingBox();
      if (box && box.width > 50 && box.height > 30) {
        await page.mouse.click(box.x + 30, box.y + box.height / 2, { delay: 80 + Math.random() * 80 });
        await sleep(1500);
        return true;
      }
    }

    const containers = await page.$$('.cf-turnstile, #turnstile-wrapper, div[id^="cf-chl-widget"], #challenge-stage > div');
    for (const handle of containers) {
      const box = await handle.boundingBox();
      if (box && box.width > 50 && box.width < 500 && box.height > 30) {
        await page.mouse.click(box.x + 30, box.y + box.height / 2, { delay: 80 + Math.random() * 80 });
        await sleep(1500);
        return true;
      }
    }
  } catch (_) {}
  return false;
}

/**
 * Simulasi interaksi kursor & scroll menyerupai manusia asli
 */
async function simulateHumanBehavior(page) {
  try {
    const viewport = page.viewport() || { width: 1280, height: 800 };
    const width = viewport.width || 1280;
    const height = viewport.height || 800;

    let currentX = Math.floor(Math.random() * (width / 2)) + 100;
    let currentY = Math.floor(Math.random() * (height / 2)) + 100;
    await page.mouse.move(currentX, currentY);

    const moves = Math.floor(Math.random() * 3) + 2;
    for (let m = 0; m < moves; m++) {
      const targetX = Math.floor(Math.random() * (width - 150)) + 50;
      const targetY = Math.floor(Math.random() * (height - 150)) + 50;

      const steps = 12;
      const cpX = (currentX + targetX) / 2 + (Math.random() - 0.5) * 100;
      const cpY = (currentY + targetY) / 2 + (Math.random() - 0.5) * 100;

      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const x = Math.round((1 - t) * (1 - t) * currentX + 2 * (1 - t) * t * cpX + t * t * targetX);
        const y = Math.round((1 - t) * (1 - t) * currentY + 2 * (1 - t) * t * cpY + t * t * targetY);
        await page.mouse.move(x, y);
        await sleep(15 + Math.random() * 10);
      }
      currentX = targetX;
      currentY = targetY;
      await sleep(100 + Math.random() * 150);
    }

    await page.evaluate(() => {
      window.scrollBy({ top: 150 + Math.random() * 200, behavior: 'smooth' });
    });
    await sleep(300);
    await page.evaluate(() => {
      window.scrollBy({ top: -100, behavior: 'smooth' });
    });
  } catch (_) {}
}

/**
 * Deteksi & selesaikan Cloudflare challenge (5-second shield / Turnstile checkbox)
 */
async function solveTurnstileInteractive(page, maxWaitMs = 15000) {
  const startTime = Date.now();

  while (Date.now() - startTime < maxWaitMs) {
    let isChallenged = false;
    try {
      isChallenged = await page.evaluate(() => {
        const title = document.title || '';
        const body = document.body ? document.body.innerText : '';
        return (
          title.includes('Just a moment...') ||
          title.includes('Attention Required!') ||
          body.includes('Checking your browser before accessing') ||
          body.includes('Verify you are human') ||
          body.includes('Verifying you are human') ||
          body.includes('cloudflare-static')
        );
      });
    } catch (_) {
      // halaman sedang navigasi setelah challenge lolos
      await sleep(1000);
      continue;
    }

    if (!isChallenged) return true;

    await simulateHumanBehavior(page);
    await clickTurnstile(page);
    await sleep(1000);
  }

  return false;
}

/**
 * Ambil token cf-turnstile-response langsung dari target URL
 * @returns {Promise<{ token: string, cookies: Array, cookieString: string, userAgent: string }>}
 */
async function solveTurnstileToken(targetUrl, options = {}) {
  const timeout = options.timeout || 30000;

  let browser;

  try {
    browser = await launchBrowser(options);
    const page = await browser.newPage();
    const userAgent = await prepare(page, browser);

    await page.goto(targetUrl, {
      waitUntil: 'domcontentloaded',
      timeout,
    });

    let token = null;
    const startTime = Date.now();

    if (options.action) {
      // Render Turnstile eksplisit dengan action tertentu
      token = await page.evaluate(async (opt) => {
        return new Promise((resolve) => {
          const interval = setInterval(() => {
            if (window.turnstile && typeof window.turnstile.render === 'function') {
              clearInterval(interval);
              try {
                const el = document.createElement('div');
                document.body.appendChild(el);
                window.turnstile.render(el, {
                  sitekey: opt.sitekey || '0x4AAAAAAEblEtc8TZDfKLYg',
                  action: opt.action,
                  cdata: opt.cdata || undefined,
                  callback: (t) => resolve(t),
                  'error-callback': () => resolve(null),
                });
              } catch (_) {
                resolve(null);
              }
            }
          }, 250);

          setTimeout(() => {
            clearInterval(interval);
            resolve(null);
          }, opt.timeout || 25000);
        });
      }, {
        sitekey: options.sitekey || '0x4AAAAAAEblEtc8TZDfKLYg',
        action: options.action,
        cdata: options.cdata || options.deviceId,
        timeout: Math.max(5000, timeout - 5000),
      });
    }

    while (!token && Date.now() - startTime < timeout) {
      token = await page.evaluate(() => {
        if (window.ImageFree && window.ImageFree.turnstileToken) {
          return window.ImageFree.turnstileToken;
        }
        if (window.turnstile && typeof window.turnstile.getResponse === 'function') {
          try {
            const resp = window.turnstile.getResponse();
            if (resp) return resp;
          } catch (_) {}
        }
        const input = document.querySelector('input[name="cf-turnstile-response"]');
        if (input && input.value) return input.value;
        return null;
      });

      if (token) break;

      await clickTurnstile(page);
      await sleep(500);
    }

    if (!token) {
      throw new Error('Gagal mendapatkan token Turnstile dari ' + targetUrl + ' dalam batas waktu.');
    }

    const cookies = await getCookies(page, browser);
    const cookieString = cookies.map((c) => c.name + '=' + c.value).join('; ');

    return { token, cookies, cookieString, userAgent };
  } finally {
    await closeBrowser(browser);
  }
}

/**
 * Universal Cloudflare challenge & Turnstile solver (puppeteer)
 * @returns {Promise<{ html: string, cookies: Array, cookieString: string, cfClearance: string, userAgent: string, turnstileToken?: string, url: string }>}
 */
async function bypassCloudflare(targetUrl, options = {}) {
  const cached = sessionCache.get(targetUrl);
  if (cached && !options.forceFresh) {
    if (cached.url === targetUrl && cached.html && !cached.html.includes('Just a moment...')) {
      return cached;
    }

    // Pakai cookie clearance tersimpan untuk request instan lewat Axios
    try {
      const res = await axios.get(targetUrl, {
        headers: {
          'User-Agent': cached.userAgent || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
          'Cookie': cached.cookieString || '',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
        },
        timeout: 10000,
        validateStatus: () => true,
      });

      if (res.status === 200 && res.data && typeof res.data === 'string' && !res.data.includes('Just a moment...')) {
        return {
          ...cached,
          url: targetUrl,
          html: res.data,
        };
      }
    } catch (_) {}
  }

  let browser;

  try {
    browser = await launchBrowser(options);
    const page = await browser.newPage();
    const userAgent = await prepare(page, browser);

    await page.goto(targetUrl, {
      waitUntil: 'domcontentloaded',
      timeout: options.timeout || 35000,
    });

    await solveTurnstileInteractive(page, 20000);

    const cookies = await getCookies(page, browser);
    const cfClearanceCookie = cookies.find((c) => c.name === 'cf_clearance');
    const html = await page.content();
    const cookieString = cookies.map((c) => c.name + '=' + c.value).join('; ');

    const turnstileToken = await page.evaluate(() => {
      const input = document.querySelector('input[name="cf-turnstile-response"]');
      return input ? input.value : null;
    }).catch(() => null);

    const sessionData = {
      html,
      cookies,
      cookieString,
      cfClearance: cfClearanceCookie ? cfClearanceCookie.value : null,
      turnstileToken,
      userAgent,
      url: targetUrl,
    };

    if (sessionData.cfClearance || !html.includes('Just a moment...')) {
      sessionCache.set(targetUrl, sessionData);
    }

    return sessionData;
  } finally {
    await closeBrowser(browser);
  }
}

export {
  CloudflareSessionCache,
  sessionCache,
  bypassCloudflare,
  bypassCloudflare as solveCloudflare,
  solveTurnstileToken,
};
