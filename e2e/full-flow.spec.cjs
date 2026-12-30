const { test, expect } = require('../frontend/node_modules/@playwright/test');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const root = path.resolve(__dirname, '..');
let server; let dir;
async function startBackend() {
  await new Promise((resolve, reject) => { const probe = net.createServer(); probe.once('error', () => reject(new Error('Port 18080 is in use; stop the other service before running integration tests'))); probe.listen(18080, '127.0.0.1', () => probe.close(resolve)); });
  server = spawn('java', ['-jar', path.join(root, 'backend/target/csv-validation-console-1.0.0.jar'), '--server.port=18080', '--spring.profiles.active=test', '--server.address=127.0.0.1', '--spring.datasource.url=jdbc:sqlite:' + path.join(dir,'test.db')], { env: {...process.env, CSV_DB_URL:`jdbc:sqlite:${path.join(dir,'test.db')}`}, stdio: 'ignore' });
  for (let i=0; i<150; i++) { if (server.exitCode !== null) throw new Error(`Backend exited: ${server.exitCode}`); try { const res = await fetch('http://127.0.0.1:18080/api/uploads'); if (res.ok) return; } catch {} await new Promise(r => setTimeout(r,200)); }
  throw new Error('Backend did not start');
}
async function stopBackend() {
  if (server && server.exitCode === null) { server.kill('SIGTERM'); await new Promise(resolve => server.once('exit', resolve)); }
}
test.beforeAll(async () => { dir = fs.mkdtempSync(path.join(os.tmpdir(),'csv-e2e-')); await startBackend(); });
test.afterAll(async () => { await stopBackend(); if (dir) fs.rmSync(dir, {recursive:true,force:true}); });
test('真实页面完成上传、筛选、下载、重启及历史恢复', async ({page}) => {
  await page.goto('/');
  await page.getByLabel('选择 CSV 文件').setInputFiles(path.join(root,'samples/sample.csv'));
  await page.getByRole('button',{name:'上传并校验'}).click();
  await expect(page.getByTestId('total')).toHaveText('6');
  await expect(page.getByTestId('valid')).toHaveText('3');
  await expect(page.getByTestId('invalid')).toHaveText('3');
  const details = page.locator('section.results tbody tr');
  await expect(details).toHaveCount(6);
  await expect(details.nth(2)).toContainText('邮箱重复');
  await expect(details.nth(3)).toContainText('姓名不能为空');
  await expect(details.nth(4)).toContainText('邮箱格式不正确');
  await expect(details.nth(5)).toContainText('孙七,实习');
  await page.getByRole('button',{name:'合格',exact:true}).click(); await expect(details).toHaveCount(3);
  await page.getByRole('button',{name:'不合格',exact:true}).click(); await expect(details).toHaveCount(3);
  const [valid] = await Promise.all([page.waitForEvent('download'), page.getByRole('button',{name:'下载合格'}).click()]);
  const [invalid] = await Promise.all([page.waitForEvent('download'), page.getByRole('button',{name:'下载不合格'}).click()]);
  expect(valid.suggestedFilename()).toBe('valid.csv'); expect(invalid.suggestedFilename()).toBe('invalid.csv');
  const validText = fs.readFileSync(await valid.path(),'utf8'); const invalidText = fs.readFileSync(await invalid.path(),'utf8');
  expect(validText).toContain('name,email,department'); expect(validText).toContain('"孙七,实习"');
  expect(invalidText).toContain('record_no,name,email,department,error_reasons'); expect(invalidText).toContain('邮箱重复');
  await page.reload(); await page.getByRole('button',{name:'查看详情'}).first().click();
  await expect(page.getByTestId('total')).toHaveText('6');
  await stopBackend(); await startBackend(); await page.reload();
  await page.getByRole('button',{name:'查看详情'}).first().click(); await expect(page.getByTestId('valid')).toHaveText('3');
  const [afterRestart] = await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'下载不合格'}).click()]);
  expect(fs.readFileSync(await afterRestart.path(),'utf8')).toBe(invalidText);
});
test('页面提示文件错误，仅有表头的文件可保存并导出', async ({page}) => {
  await page.goto('/');
  await page.getByLabel('选择 CSV 文件').setInputFiles(path.join(root,'samples/missing-column.csv'));
  await page.getByRole('button',{name:'上传并校验'}).click();
  await expect(page.getByRole('alert')).toContainText('department');
  await page.getByLabel('选择 CSV 文件').setInputFiles(path.join(root,'samples/header-only.csv'));
  await page.getByRole('button',{name:'上传并校验'}).click();
  await expect(page.getByTestId('total')).toHaveText('0'); await expect(page.getByText('文件中没有数据记录')).toBeVisible();
  const [result] = await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'下载合格'}).click()]);
  expect(fs.readFileSync(await result.path(),'utf8')).toBe('\uFEFFname,email,department\r\n');
});

test('超过上传大小限制时页面显示失败原因', async ({page}) => {
  await page.goto('/');
  const uploads = [];
  page.on('request', request => { if (request.method() === 'POST') uploads.push(request.url()); });
  await page.getByLabel('选择 CSV 文件').setInputFiles({name:'large.csv',mimeType:'text/csv',buffer:Buffer.alloc(11 * 1024 * 1024, 65)});
  await expect(page.getByRole('button',{name:'上传并校验'})).toBeDisabled();
  await expect(page.getByRole('alert')).toContainText('10 MB');
  expect(uploads).toHaveLength(0);
  const response = await page.request.post('/api/uploads', {multipart:{file:{
    name:'large.csv',mimeType:'text/csv',buffer:Buffer.alloc(11 * 1024 * 1024, 65)
  }}});
  expect(response.status()).toBe(413);
  expect((await response.json()).error.code).toBe('FILE_TOO_LARGE');
});

test('千行名单跨页筛选，导出包含所有页，失败后保留结果', async ({ page }) => {
  await page.goto('/');
  const data = Array.from({length:1000}, (_, i) => '成员' + (i+1) + ',' + (i%5 === 4 ? 'bad' : i + '@example.com') + ',研发');
  const input = page.getByLabel('选择 CSV 文件');
  const submit = page.getByRole('button', {name:'上传并校验'});
  await input.setInputFiles({name:'千行名单.csv', mimeType:'text/csv', buffer:Buffer.from('name,email,department\n' + data.join('\n'))});
  await submit.click();
  await expect(page.getByTestId('total')).toHaveText('1000');
  await expect(page.getByTestId('valid')).toHaveText('800');
  await expect(page.getByTestId('invalid')).toHaveText('200');
  const rows = page.locator('.results tbody tr');
  await expect(rows).toHaveCount(20);
  await page.getByLabel('跳至页码').selectOption('50');
  await expect(rows.last()).toContainText('成员1000');
  await page.getByRole('button',{name:'不合格',exact:true}).click();
  await expect(rows.first()).toContainText('成员5');
  await page.getByRole('button',{name:'下一页'}).click();
  await expect(rows.first()).toContainText('成员105');
  const [download] = await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'下载不合格'}).click()]);
  const exported = fs.readFileSync(await download.path(),'utf8').trimEnd().split('\r\n');
  expect(exported).toHaveLength(201);
  expect(exported.at(-1)).toContain('1000,成员1000,');
  await input.setInputFiles(path.join(root,'samples/missing-column.csv'));
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('department');
  await expect(rows.first()).toContainText('成员105');
  await page.getByRole('button',{name:'历史记录'}).click();
  await expect(page.locator('.history tbody tr').first()).toContainText('千行名单.csv');
});

test('窄屏可查看历史分页和详情，页面不横向溢出', async ({page}) => {
  await page.setViewportSize({width:375,height:812});
  await page.emulateMedia({reducedMotion:'reduce'});
  for(let i=0;i<11;i++) {
    const response = await page.request.post('/api/uploads',{multipart:{file:{
      name:'mobile-'+i+'.csv',mimeType:'text/csv',buffer:fs.readFileSync(path.join(root,'samples/sample.csv'))
    }}});
    expect(response.status()).toBe(201);
  }
  await page.goto('/');
  await expect(page.locator('.history tbody tr')).toHaveCount(10);
  await page.getByRole('button',{name:'下一页'}).click();
  await expect(page.locator('.history tbody tr').first()).toContainText('mobile-0.csv');
  await page.getByRole('button',{name:'查看详情'}).first().click();
  await expect(page.getByTestId('total')).toHaveText('6');
  for(const width of [375, 740, 860, 1280]) {
    await page.setViewportSize({width,height:width===740?375:850});
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(page.getByText('邮箱重复')).toBeAttached();
  }
});
