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
  server = spawn('java', ['-jar', path.join(root, 'backend/target/csv-validation-console-1.0.0.jar'), '--server.port=18080'], { env: {...process.env, CSV_DB_URL:`jdbc:sqlite:${path.join(dir,'test.db')}`}, stdio: 'ignore' });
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
  const [valid] = await Promise.all([page.waitForEvent('download'), page.getByRole('button',{name:'↓ 下载合格'}).click()]);
  const [invalid] = await Promise.all([page.waitForEvent('download'), page.getByRole('button',{name:'↓ 下载不合格'}).click()]);
  expect(valid.suggestedFilename()).toBe('valid.csv'); expect(invalid.suggestedFilename()).toBe('invalid.csv');
  const validText = fs.readFileSync(await valid.path(),'utf8'); const invalidText = fs.readFileSync(await invalid.path(),'utf8');
  expect(validText).toContain('name,email,department'); expect(validText).toContain('"孙七,实习"');
  expect(invalidText).toContain('record_no,name,email,department,error_reasons'); expect(invalidText).toContain('邮箱重复');
  await page.reload(); await page.getByRole('button',{name:'查看详情'}).first().click();
  await expect(page.getByTestId('total')).toHaveText('6');
  await stopBackend(); await startBackend(); await page.reload();
  await page.getByRole('button',{name:'查看详情'}).first().click(); await expect(page.getByTestId('valid')).toHaveText('3');
  const [afterRestart] = await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'↓ 下载不合格'}).click()]);
  expect(fs.readFileSync(await afterRestart.path(),'utf8')).toBe(invalidText);
});
test('页面提示文件错误，空表头文件可成功保存并导出', async ({page}) => {
  await page.goto('/');
  await page.getByLabel('选择 CSV 文件').setInputFiles(path.join(root,'samples/missing-column.csv'));
  await page.getByRole('button',{name:'上传并校验'}).click();
  await expect(page.getByRole('alert')).toContainText('department');
  await page.getByLabel('选择 CSV 文件').setInputFiles(path.join(root,'samples/header-only.csv'));
  await page.getByRole('button',{name:'上传并校验'}).click();
  await expect(page.getByTestId('total')).toHaveText('0'); await expect(page.getByText('文件中没有数据记录')).toBeVisible();
  const [result] = await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'↓ 下载合格'}).click()]);
  expect(fs.readFileSync(await result.path(),'utf8')).toBe('\uFEFFname,email,department\r\n');
});

test('超过上传大小限制时页面显示失败原因', async ({page}) => {
  await page.goto('/');
  await page.getByLabel('选择 CSV 文件').setInputFiles({name:'large.csv',mimeType:'text/csv',buffer:Buffer.alloc(11 * 1024 * 1024, 65)});
  await page.getByRole('button',{name:'上传并校验'}).click();
  await expect(page.getByRole('alert')).toContainText('10 MB');
});
