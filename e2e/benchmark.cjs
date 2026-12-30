const root = process.cwd(),
  { chromium } = require(root + '/frontend/node_modules/playwright'),
  fs = require('fs'),
  { spawn } = require('child_process');
const dir = fs.mkdtempSync(require('os').tmpdir() + '/csvbench-');
const api = 'http://127.0.0.1:18083/api/uploads',
  ui = 'http://127.0.0.1:15177';
const data = Buffer.from(
  'name,email,department\n' +
    Array.from(
      { length: 1000 },
      (_, i) => '用户' + i + ',' + (i % 5 === 4 ? 'invalid' : 'user' + (1000 + i) + '@example.com') + ',研发',
    ).join('\n'),
);
const start = (cmd, args, cwd) =>
  spawn(cmd, args, {
    cwd,
    env: { ...process.env, CSV_DB_URL: 'jdbc:sqlite:' + dir + '/db', API_TARGET: 'http://127.0.0.1:18083' },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
const children = [];
function launch() {
  children.push(
    start(
      'java',
      [
        '-jar',
        'target/csv-validation-console-1.0.0.jar',
        '--server.port=18083',
        '--spring.profiles.active=test',
        '--spring.datasource.url=jdbc:sqlite:' + dir + '/db',
        '--server.address=127.0.0.1',
      ],
      'backend',
    ),
    start(
      'node',
      ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--strictPort', '--port', '15177'],
      'frontend',
    ),
  );
}
let browser;
async function main() {
  for (const port of [18083, 15177]) {
    await new Promise((resolve, reject) => {
      const probe = require('node:net').createServer();
      probe.once('error', reject);
      probe.listen(port, '127.0.0.1', () => probe.close(resolve));
    });
  }
  launch();
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (children.some((child) => child.exitCode !== null)) throw Error('Test service stopped');
    try {
      if ((await fetch(api)).ok && (await fetch(ui + '/api/uploads')).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  if (!ready) throw Error('Test service failed to start');
  const times = {};
  function log(key, value) {
    (times[key] ??= []).push(value);
  }
  for (let i = 0; i < 25; i++) {
    let form = new FormData();
    form.append('file', new Blob([data]), 'bench.csv');
    let id;
    for (let key of ['upload', 'detail', 'invalid.csv', 'valid.csv']) {
      const t = performance.now();
      let res = await fetch(
        key === 'upload' ? api : api + '/' + id + (key === 'detail' ? '' : '/' + key),
        key === 'upload' ? { method: 'POST', body: form } : {},
      );
      let buf = await res.text();
      if (!res.ok) throw Error(buf.slice(0, 100));
      if (i >= 5) log(key, performance.now() - t);
      if (key === 'upload') {
        const obj = JSON.parse(buf);
        id = obj.id;
        if (obj.valid_count !== 800) throw Error('bad count');
      }
    }
  }
  const chrome = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome } : {});
  const p = await browser.newPage({ viewport: { width: 1280, height: 850 } });
  p.setDefaultTimeout(5000);
  for (let i = 0; i < 9; i++) {
    await p.goto(ui);
    await p.locator('.history tbody button').first().waitFor();
    await p
      .locator('input[type=file]')
      .setInputFiles({ name: 'bench.csv', mimeType: 'text/csv', buffer: data });
    for (let action of ['uploadUI', 'invalidUI', 'allUI', 'detailUI']) {
      if (action === 'detailUI') {
        await p.reload();
        await p.locator('.history tbody button').first().waitFor();
      }
      const val = await p.evaluate(async (a) => {
        const btn = document.querySelector(
          {
            uploadUI: 'button.primary',
            invalidUI: '.filters button:last-child',
            allUI: '.filters button:first-child',
            detailUI: '.history tbody button',
          }[a],
        );
        await new Promise(requestAnimationFrame);
        const t = performance.now();
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            observer.disconnect();
            reject(Error('No results for ' + a));
          }, 5000);
          const check = () => {
            const table = document.querySelector('.results tbody');
            if (
              !table ||
              !table.rows.length ||
              (a === 'invalidUI' && !table.rows[0].textContent.includes('不合格')) ||
              (a === 'allUI' && table.rows[0].textContent.includes('不合格'))
            )
              return;
            table.getBoundingClientRect();
            clearTimeout(timer);
            observer.disconnect();
            resolve([performance.now() - t, table.rows.length]);
          };
          const observer = new MutationObserver(check);
          observer.observe(document.body, { childList: true, subtree: true, attributes: true });
          btn.click();
        });
      }, action);
      if (i > 0) log(action, val[0]);
      if (!i) console.log(action, val);
    }
  }
  for (const [key, vs] of Object.entries(times)) {
    vs.sort((a, b) => a - b);
    console.log(
      key,
      'median',
      ((vs[vs.length / 2 - 1] + vs[vs.length / 2]) / 2).toFixed(2),
      'min/max',
      vs[0].toFixed(2),
      vs.at(-1).toFixed(2),
    );
  }
}
main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (browser) await browser.close();
    await Promise.all(
      children.map(
        (c) =>
          new Promise((resolve) => {
            if (!c.pid || c.exitCode !== null || c.signalCode !== null) return resolve();
            c.once('exit', resolve);
            c.kill();
          }),
      ),
    );
    fs.rmSync(dir, { recursive: true, force: true });
  });
