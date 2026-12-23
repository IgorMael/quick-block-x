import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const extSource = path.join(root, '.output', 'chrome-mv3');
const extDir = path.join(root, '.output', 'e2e-ext');
const fixture = fs.readFileSync(path.join(here, 'fixture.html'), 'utf8');

const calls = [];
let failures = 0;

function check(name, condition, detail) {
  if (condition) {
    console.log(`PASS  ${name}`);
  } else {
    failures += 1;
    console.log(`FAIL  ${name}${detail ? ` → ${detail}` : ''}`);
  }
}

function buildTestExtension() {
  fs.rmSync(extDir, { recursive: true, force: true });
  fs.cpSync(extSource, extDir, { recursive: true });
  const manifestPath = path.join(extDir, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const local = ['http://127.0.0.1/*', 'http://localhost/*'];
  for (const script of manifest.content_scripts) {
    script.matches = [...new Set([...script.matches, ...local])];
  }
  manifest.host_permissions = [...new Set([...(manifest.host_permissions ?? []), ...local])];
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
}

async function startServer() {
  const server = http.createServer((request, response) => {
    if (request.url === '/favicon.ico') {
      response.writeHead(204);
      response.end();
      return;
    }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(fixture);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server;
}

async function launch(headless, origin) {
  const profile = path.join(os.tmpdir(), `qb-e2e-${Date.now()}-${headless ? 'h' : 'g'}`);
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless,
    args: [
      `--disable-extensions-except=${extDir}`,
      `--load-extension=${extDir}`,
      '--no-first-run',
      '--no-default-browser-check',
    ],
  });

  await context.route('https://api.x.com/**', async (route) => {
    const request = route.request();
    const cors = {
      'access-control-allow-origin': origin,
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers':
        'authorization,x-csrf-token,content-type,x-client-transaction-id,x-twitter-auth-type,x-twitter-active-user',
      'access-control-allow-methods': 'GET,POST,OPTIONS',
    };
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }

    const url = new URL(request.url());
    calls.push({
      path: url.pathname,
      method: request.method(),
      body: request.postData() ?? '',
    });
    const json = (payload, status = 200) =>
      route.fulfill({
        status,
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
      const users = [
        { screen_name: 'IDF', id_str: '18576537', name: 'Israel Defense Forces' },
        { screen_name: 'other', id_str: '42', name: 'Other Person' },
      ].filter((user) => user.screen_name.toLowerCase() === query);
      await json({ users });
      return;
    }
    // Flow responses intentionally carry no users: the extension must resolve
    // handles through typeahead instead of the response cache.
    await json({ data: { items: [] } });
  });

  return context;
}

async function readToast(page) {
  return page.evaluate(() => {
    const root = document.querySelector('#qb-toast-host')?.shadowRoot;
    return {
      text: root?.querySelector('.msg')?.textContent ?? '',
      hidden: root?.querySelector('.toast')?.hasAttribute('hidden') ?? true,
      undoVisible: !(root?.querySelector('.undo')?.hasAttribute('hidden') ?? true),
    };
  });
}

async function scenario(context, origin) {
  const page = await context.newPage();
  page.on('pageerror', (error) => console.log('[pageerror]', error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') console.log('[console.error]', message.text());
  });

  await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-qb-btn]', { timeout: 15000 });

  await page.waitForFunction(
    () => document.querySelector('[data-qb-btn]')?.getAttribute('data-state') !== 'disabled',
    null,
    { timeout: 15000 },
  );
  check('button is injected and enabled after auth capture', true);

  const articlesBefore = await page.evaluate(() => document.querySelectorAll('article').length);
  check('fixture rendered two articles', articlesBefore === 2, `got ${articlesBefore}`);

  const buttonCount = await page.evaluate(() => document.querySelectorAll('[data-qb-btn]').length);
  check(
    'button is injected on bars with and without role="group"',
    buttonCount === 2,
    `got ${buttonCount}`,
  );

  // Simulate X re-rendering the action bar: our button must come back fast.
  await page.evaluate(() =>
    document.querySelector('article')?.querySelector('[data-qb-slot]')?.remove(),
  );
  const restoreStart = Date.now();
  await page.waitForFunction(
    () => Boolean(document.querySelector('article')?.querySelector('[data-qb-slot]')),
    null,
    { timeout: 3000 },
  );
  const restoreMs = Date.now() - restoreStart;
  check('button returns within one frame after a re-render drops it', restoreMs < 400, `${restoreMs}ms`);

  await page.click('[data-qb-btn]');
  await page.waitForFunction(
    () => {
      const root = document.querySelector('#qb-toast-host')?.shadowRoot;
      return (root?.querySelector('.msg')?.textContent ?? '').includes('IDF');
    },
    null,
    { timeout: 15000 },
  );

  const createCall = calls.find(
    (call) => call.path.endsWith('/blocks/create.json') && call.body.includes('18576537'),
  );
  check('block hit the API with the resolved user id', Boolean(createCall));
  check(
    'handle was resolved through typeahead without opening UI',
    calls.some((call) => call.path.endsWith('/search/typeahead.json')),
  );

  const hidden = await page.evaluate(
    () => getComputedStyle(document.querySelector('article')).display === 'none',
  );
  check('blocked author article was hidden', hidden);

  const noDialog = await page.evaluate(
    () =>
      !document.querySelector('[data-slot="xds-menu-content"]') &&
      !document.querySelector('[data-slot="xds-modal-surface"]'),
  );
  check('no X menu or confirmation dialog was opened', noDialog);

  const toast = await readToast(page);
  check('undo toast is visible', !toast.hidden && toast.undoVisible, JSON.stringify(toast));

  const toastTopBefore = await page.evaluate(
    () =>
      document
        .querySelector('#qb-toast-host')
        ?.shadowRoot?.querySelector('.toast')
        ?.getBoundingClientRect().top ?? null,
  );
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.waitForTimeout(250);
  const toastTopAfter = await page.evaluate(
    () =>
      document
        .querySelector('#qb-toast-host')
        ?.shadowRoot?.querySelector('.toast')
        ?.getBoundingClientRect().top ?? null,
  );
  await page.evaluate(() => window.scrollTo(0, 0));
  check(
    'toast stays fixed to the viewport while scrolling',
    toastTopBefore !== null && toastTopAfter !== null && Math.abs(toastTopBefore - toastTopAfter) < 2,
    `${toastTopBefore} -> ${toastTopAfter}`,
  );

  await page.evaluate(() => {
    document.querySelector('#qb-toast-host')?.shadowRoot?.querySelector('.undo')?.click();
  });
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector('article')).display !== 'none',
    null,
    { timeout: 15000 },
  );
  check(
    'undo unblocked and restored the article',
    calls.some(
      (call) => call.path.endsWith('/blocks/destroy.json') && call.body.includes('18576537'),
    ),
  );

  await page.goto(`${origin}/IDF/status/111`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => document.querySelector('[data-qb-btn]')?.getAttribute('data-state') !== 'disabled',
    null,
    { timeout: 15000 },
  );
  await page.click('article button[aria-label="More"]');
  await page.waitForSelector('[data-qb-bulk-item]', { timeout: 5000 });

  const bulkItem = await page.evaluate(() => {
    const item = document.querySelector('[data-qb-bulk-item]');
    return { text: (item?.textContent ?? '').trim(), noPill: !document.querySelector('.qb-bulk-btn') };
  });
  check(
    'bulk item is injected inside the post menu',
    /\b2\b/.test(bulkItem.text) && /bloquear|block/i.test(bulkItem.text),
    bulkItem.text,
  );
  check('floating bulk pill is gone', bulkItem.noPill);

  await page.click('[data-qb-bulk-item]');
  await page.waitForSelector('.qb-panel .qb-primary', { timeout: 5000 });
  await page.click('.qb-panel .qb-primary');
  await page.waitForFunction(() => !document.querySelector('.qb-progress'), null, {
    timeout: 40000,
  });

  const bulkIds = new Set(
    calls
      .filter((call) => call.path.endsWith('/blocks/create.json'))
      .map((call) => new URLSearchParams(call.body).get('user_id')),
  );
  check(
    'bulk blocked both thread authors',
    bulkIds.has('18576537') && bulkIds.has('42'),
    [...bulkIds].join(','),
  );

  await page.close();
}

async function main() {
  buildTestExtension();
  const server = await startServer();
  const port = server.address().port;
  const origin = `http://127.0.0.1:${port}`;

  let context = null;
  try {
    try {
      context = await launch(true, origin);
      await scenario(context, origin);
    } catch (error) {
      console.log(`headless attempt failed: ${error.message}`);
      if (context) await context.close().catch(() => {});
      context = await launch(false, origin);
      await scenario(context, origin);
    }
  } catch (error) {
    failures += 1;
    console.log('E2E crashed:', error.message);
    console.log('API calls seen:', JSON.stringify(calls, null, 2));
  } finally {
    if (context) await context.close().catch(() => {});
    await new Promise((resolve) => server.close(resolve));
  }

  console.log(failures === 0 ? '\nE2E: all checks passed' : `\nE2E: ${failures} failure(s)`);
  process.exit(failures === 0 ? 0 : 1);
}

await main();
