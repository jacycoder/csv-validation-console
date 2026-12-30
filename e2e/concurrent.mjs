// Use an isolated test service. Successful uploads are retained in its database.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

const origin = process.env.CSV_TEST_ORIGIN
assert(origin, 'Set CSV_TEST_ORIGIN to an isolated test server')
const base = new URL('/api/uploads', origin).href
const run = randomUUID().slice(0, 8)
const ids = new Set()

async function get(path) {
  const response = await fetch(base + path)
  assert.equal(response.status, 200)
  return response
}

async function verifyBatch(index) {
  const key = run + '-' + index
  const data = Array.from({ length: 1000 }, (_, n) =>
    key + ',' + (n % 5 === 4 ? 'invalid' : n + '@example.com') + ',研发')
  const form = new FormData()
  form.append('file', new Blob(['name,email,department\n' + data.join('\n')]), key + '.csv')
  const response = await fetch(base, { method: 'POST', body: form })
  assert.equal(response.status, 201)
  const batch = await response.json()
  assert.equal(batch.filename, key + '.csv')
  assert.equal(batch.valid_count, 800)
  assert.equal(batch.invalid_count, 200)
  ids.add(batch.id)
  const path = '/' + batch.id
  const detail = await (await get(path)).json()
  assert.deepEqual(detail, batch)
  assert.equal(detail.records.length, 1000)
  detail.records.forEach((row, n) => {
    assert.equal(row.name, key)
    assert.equal(row.record_no, n + 1)
    assert.equal(row.is_valid, n % 5 !== 4)
  })
  for (const kind of ['valid', 'invalid']) {
    const text = await (await get(path + '/' + kind + '.csv')).text()
    const rows = text.trimEnd().split('\r\n').slice(1)
    assert.equal(rows.length, kind === 'valid' ? 800 : 200)
    assert(rows.every(line => line.includes(key + ',')))
  }
}

await Promise.all(Array.from({length: 8}, (_, i) => verifyBatch(i)))
assert.equal(ids.size, 8)
const { items } = await (await get('?limit=8')).json()
assert.deepEqual(new Set(items.map(item => item.id)), ids)
console.log('8 concurrent uploads, 8000 restored records and 16 CSV exports verified')
