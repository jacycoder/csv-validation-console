import { useMemo, useState } from 'react'
import { date, Detail, message, request } from './api'
import { Icon } from './Icon'

const PAGE_SIZE = 20
const filters = [
  ['all', '全部', 'total'],
  ['valid', '合格', 'valid'],
  ['invalid', '不合格', 'invalid']
] as const

type Filter = typeof filters[number][0]

export function Results({detail}: {detail: Detail}) {
  const [filter, setFilter] = useState<Filter>('all')
  const [page, setPage] = useState(1)
  const [error, setError] = useState('')
  const [downloading, setDownloading] = useState('')
  const counts = {total: detail.total_count, valid: detail.valid_count, invalid: detail.invalid_count}
  const filtered = useMemo(() => filter === 'all' ? detail.records
    : detail.records.filter(row => row.is_valid === (filter === 'valid')), [filter, detail])
  const start = (page - 1) * PAGE_SIZE
  const visible = filtered.slice(start, start + PAGE_SIZE)
  const pages = Math.ceil(filtered.length / PAGE_SIZE)

  async function download(kind: 'valid' | 'invalid') {
    setDownloading(kind)
    setError('')
    try {
      const response = await request('/' + detail.id + '/' + kind + '.csv')
      const href = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = href
      link.download = kind + '.csv'
      link.click()
      setTimeout(() => URL.revokeObjectURL(href), 1000)
    } catch (e) {
      setError(message(e))
    } finally {
      setDownloading('')
    }
  }

  return <section className="results" aria-labelledby="result-title">
    <div className="bar result-heading">
      <div>
        <h2 id="result-title" className="file"><Icon name="sheet"/>{detail.filename}</h2>
        <small>{date(detail.uploaded_at)}</small>
      </div>
      <div className="actions">
        {(['valid', 'invalid'] as const).map(kind =>
          <button key={kind} disabled={!!downloading} onClick={() => void download(kind)}>
            <Icon name="download"/>{downloading === kind ? '下载中…' : kind === 'valid' ? '下载合格' : '下载不合格'}
          </button>)}
      </div>
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="filters" role="group" aria-label="结果筛选">
      {filters.map(([value, label, count]) =>
        <button key={value} aria-label={label} aria-pressed={filter === value}
          aria-describedby={'count-' + count} onClick={() => { setPage(1); setFilter(value) }}>
          {label}<span id={'count-' + count} data-testid={count}>{counts[count]}</span>
        </button>)}
    </div>
    {visible.length ? <div className="scroll" key={filter + page}>
      <table aria-label="校验明细">
        <thead><tr><th>序号</th><th>姓名</th><th>邮箱</th><th>部门</th><th>结果</th><th>错误原因</th></tr></thead>
        <tbody>{visible.map(row => <tr key={row.record_no}>
          <td>{row.record_no}</td><td>{row.name || '—'}</td><td>{row.email || '—'}</td><td>{row.department || '—'}</td>
          <td><span className={row.is_valid ? 'status good' : 'status bad'}>
            <Icon name={row.is_valid ? 'check' : 'close'}/>{row.is_valid ? '合格' : '不合格'}
          </span></td>
          <td className={row.is_valid ? 'muted' : 'bad'}>{row.errors.join('；') || '—'}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="empty">{detail.total_count ? '此筛选条件下没有记录' : '文件中没有数据记录'}</p>}
    {pages > 1 && <nav className="pager" aria-label="明细分页">
      <span aria-live="polite">{start + 1}–{start + visible.length} / {filtered.length} 条</span>
      <button aria-label="上一页" disabled={page === 1} onClick={() => setPage(page - 1)}><Icon name="prev"/></button>
      <select aria-label="跳至页码" value={page} onChange={e => setPage(Number(e.target.value))}>
        {Array.from({length: pages}, (_, i) => <option key={i} value={i + 1}>第 {i + 1} 页</option>)}
      </select>
      <button aria-label="下一页" disabled={page === pages} onClick={() => setPage(page + 1)}><Icon name="next"/></button>
    </nav>}
  </section>
}
