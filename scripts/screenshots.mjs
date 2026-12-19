#!/usr/bin/env node
/**
 * Captures README / store-listing screenshots of the real extension running in
 * Chromium against a local X-like demo page with a mocked api.x.com.
 *
 * Usage: npm run screenshots
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const extDir = path.join(root, '.output', 'chrome-mv3');
const outDir = path.join(root, 'docs', 'screenshots');
const storeDir = path.join(outDir, 'store');
const demoHtml = fs.readFileSync(path.join(here, 'demo-page.html'), 'utf8');

const HANDLES = {
  mayachen: { id: '1001', name: 'Maya Chen' },
  devonbuilds: { id: '1002', name: 'Devon Park' },
  priyacodes: { id: '1003', name: 'Priya Nair' },
  samrivera: { id: '1004', name: 'Sam Rivera' },
};

if (!fs.existsSync(path.join(extDir, 'manifest.json'))) {
  console.error('✖ Missing build output. Run "npm run build" first.');
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(storeDir, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'qb-shots-'));

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function launch() {
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    colorScheme: 'dark',
    locale: 'en-US',
    args: [
      `--disable-extensions-except=${extDir}`,
      `--load-extension=${extDir}`,
      '--lang=en-US',
      '--no-first-run',
      '--no-default-browser-check',
    ],
  });

  await context.route('https://x.com/**', async (route) => {
    if (new URL(route.request().url()).pathname === '/favicon.ico') {
      await route.fulfill({ status: 204 });
      return;
    }
    await route.fulfill({
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' },
      body: demoHtml,
    });
  });

  await context.route('https://api.x.com/**', async (route) => {
    const request = route.request();
    const cors = {
      'access-control-allow-origin': 'https://x.com',
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers':
        'authorization,x-csrf-token,content-type,x-twitter-auth-type,x-twitter-active-user',
      'access-control-allow-methods': 'GET,POST,OPTIONS',
    };
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    const url = new URL(request.url());
    const json = (payload) =>
      route.fulfill({
        status: 200,
        headers: { ...cors, 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });

    if (
      url.pathname.endsWith('/blocks/create.json') ||
      url.pathname.endsWith('/blocks/destroy.json')
    ) {
      const id = new URLSearchParams(request.postData() ?? '').get('user_id') ?? '';
      await json({ id_str: id, screen_name: 'mock' });
      return;
    }
    if (url.pathname.endsWith('/blocks/ids.json')) {
      await json({ ids: [] });
      return;
    }
    if (url.pathname.endsWith('/blocks/list.json')) {
      await json({ users: [], next_cursor_str: '0' });
      return;
    }
    if (url.pathname.endsWith('/search/typeahead.json')) {
      const query = (url.searchParams.get('q') ?? '').toLowerCase();
      const user = HANDLES[query];
      await json({ users: user ? [{ screen_name: query, id_str: user.id, name: user.name }] : [] });
      return;
    }
    await json({ data: { items: [] } });
  });

  return context;
}

async function waitForButtons(page) {
  await page.waitForFunction(
    () => {
      const button = document.querySelector('[data-qb-btn]');
      return Boolean(button) && button.getAttribute('data-state') === 'idle';
    },
    null,
    { timeout: 20000 },
  );
  await sleep(400);
}

async function main() {
  const context = await launch();
  let exitCode = 0;
  try {
    let [worker] = context.serviceWorkers();
    if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 15000 });
    const extensionId = new URL(worker.url()).host;

    const page = await context.newPage();

    // 1. Timeline: hovered quick-block button.
    await page.goto('https://x.com/home', { waitUntil: 'domcontentloaded' });
    await waitForButtons(page);
    await page.hover('[data-qb-btn]');
    await sleep(300);
    await page.screenshot({ path: path.join(outDir, '01-timeline.png') });

    const firstArticle = await page.locator('article').first().boundingBox();
    if (firstArticle) {
      await page.screenshot({
        path: path.join(outDir, '02-quick-block.png'),
        clip: {
          x: Math.max(0, firstArticle.x - 1),
          y: Math.max(0, firstArticle.y - 1),
          width: firstArticle.width + 2,
          height: firstArticle.height + 2,
        },
      });
    }

    // 2. Block the first post -> undo toast.
    await page.locator('[data-qb-btn]').first().click();
    await page.waitForFunction(
      () =>
        document
          .querySelector('#qb-toast-host')
          ?.shadowRoot?.querySelector('.msg')
          ?.textContent?.includes('mayachen'),
      null,
      { timeout: 15000 },
    );
    await sleep(500);
    await page.screenshot({ path: path.join(outDir, '03-undo-toast.png') });

    // Block two more so the popup/log screenshots show a few entries.
    for (const handle of ['devonbuilds', 'priyacodes']) {
      await page.locator(`article[data-handle="${handle}"] [data-qb-btn]`).click();
      await page.waitForFunction(
        (name) =>
          document
            .querySelector('#qb-toast-host')
            ?.shadowRoot?.querySelector('.msg')
            ?.textContent?.includes(name),
        handle,
        { timeout: 15000 },
      );
      await sleep(500);
    }

    // 3. Thread menu with the injected bulk entry.
    await page.goto('https://x.com/mayachen/status/1001', { waitUntil: 'domcontentloaded' });
    await waitForButtons(page);
    await page.locator('article .more-btn').first().click();
    await page.waitForSelector('[data-qb-bulk-item]', { timeout: 5000 });
    await sleep(300);
    await page.screenshot({ path: path.join(outDir, '04-thread-block-menu.png') });

    const menuBox = await page.locator('.x-menu').boundingBox();
    const threadArticle = await page.locator('article').first().boundingBox();
    if (menuBox && threadArticle) {
      const x = Math.max(0, Math.min(menuBox.x, threadArticle.x) - 8);
      const y = Math.max(0, threadArticle.y - 8);
      const right = Math.min(1280, Math.max(menuBox.x + menuBox.width, threadArticle.x + threadArticle.width) + 8);
      const bottom = Math.min(800, Math.max(menuBox.y + menuBox.height, threadArticle.y + threadArticle.height) + 8);
      await page.screenshot({
        path: path.join(outDir, '04-thread-block-menu-closeup.png'),
        clip: { x, y, width: right - x, height: bottom - y },
      });
    }

    // 4. Bulk confirmation panel.
    await page.locator('[data-qb-bulk-item]').click();
    await page.waitForSelector('.qb-panel', { timeout: 5000 });
    await sleep(400);
    await page.screenshot({ path: path.join(outDir, '05-bulk-confirm.png') });

    // 5. Settings page.
    const options = await context.newPage();
    await options.setViewportSize({ width: 1280, height: 800 });
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    await options.waitForSelector('.card', { timeout: 10000 });
    await sleep(500);
    await options.screenshot({ path: path.join(outDir, '06-settings.png'), fullPage: true });
    await options.screenshot({ path: path.join(storeDir, '05-settings.png') });
    await options.evaluate(() =>
      document.querySelectorAll('.card')[3]?.scrollIntoView({ block: 'start' }),
    );
    await sleep(300);
    await options.screenshot({ path: path.join(storeDir, '06-recent-blocks.png') });

    // 6. Popup.
    const popup = await context.newPage();
    await popup.setViewportSize({ width: 320, height: 220 });
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await popup.waitForSelector('.status.ok', { timeout: 10000 });
    await sleep(300);
    const popupSize = await popup.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      height: document.body.scrollHeight,
    }));
    await popup.setViewportSize(popupSize);
    await popup.screenshot({ path: path.join(outDir, '07-popup.png') });

    for (const [from, to] of [
      ['01-timeline.png', '01-one-click.png'],
      ['03-undo-toast.png', '02-undo.png'],
      ['04-thread-block-menu.png', '03-thread-menu.png'],
      ['05-bulk-confirm.png', '04-bulk-confirm.png'],
    ]) {
      fs.copyFileSync(path.join(outDir, from), path.join(storeDir, to));
    }

    console.log(`✔ Screenshots written to ${path.relative(root, outDir)}`);
  } catch (error) {
    exitCode = 1;
    console.error('✖ Screenshot run failed:', error);
  } finally {
    await context.close().catch(() => {});
    fs.rmSync(profile, { recursive: true, force: true });
  }
  process.exit(exitCode);
}

await main();
