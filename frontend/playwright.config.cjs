const { defineConfig } = require('@playwright/test');
const fs = require('fs');
const chrome = process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '');
module.exports = defineConfig({
  testDir: '../e2e', testMatch: '*.spec.cjs', timeout: 60000, workers: 1, reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:15173', headless: true, launchOptions: chrome && fs.existsSync(chrome) ? { executablePath: chrome } : {} },
  webServer: { command: 'npm run dev -- --host 127.0.0.1 --port 15173 --strictPort', url: 'http://127.0.0.1:15173', reuseExistingServer: false, timeout: 30000, env: { ...process.env, API_TARGET: 'http://127.0.0.1:18080' } }
});
