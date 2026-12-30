import { useEffect, useState } from 'react'
import { date, HistoryPage, request, message } from './api'
import { Icon } from './Icon'

const PAGE_SIZE = 10

export function History({open, disabled}: {open: (id: number) => void, disabled: boolean}) {
  const [cursors, setCursors] = useState<number[]>([])
  const before = cursors.at(-1)
  const [revision, refresh] = useState(0)
  const [data, setData] = useState<HistoryPage>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setLoading(true)
    setError('')
    request('?limit=' + PAGE_SIZE + (before ? '&before=' + before : ''), { signal })
      .then(res => res.json())
      .then(page => { if (!signal.aborted) setData(page) })
      .catch(e => { if (!signal.aborted) setError(message(e)) })
      .finally(() => { if (!signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [before, revision])

  return <section className="history" aria-labelledby="history-title" aria-busy={loading}>
    <div className="bar">
      <h2 id="history-title">历史记录</h2>
      <button className="link" disabled={loading || disabled} onClick={() => {
        setCursors([])
        refresh(n => n + 1)
      }}><Icon name="refresh"/>刷新</button>
    </div>
    {error ? <p role="alert">{error}</p>
      : !data?.items.length ? <p className="empty">{loading ? '正在加载…' : '暂无校验记录'}</p>
      : <>
        <table aria-label="历史记录">
          <thead><tr>
            <th>文件名</th><th>上传时间</th><th>总数</th><th>合格</th><th>不合格</th><th>操作</th>
          </tr></thead>
          <tbody>{data.items.map(item => <tr key={item.id}>
            <td><span className="file"><Icon name="sheet"/>{item.filename}</span></td>
            <td>{date(item.uploaded_at)}</td>
            <td data-label="总数">{item.total_count}</td>
            <td data-label="合格">{item.valid_count}</td>
            <td data-label="不合格" className={item.invalid_count ? 'bad' : ''}>{item.invalid_count}</td>
            <td><button className="link" onClick={() => open(item.id)} disabled={disabled || loading}>查看详情<Icon name="next"/></button></td>
          </tr>)}</tbody>
        </table>
        {(cursors.length > 0 || data.has_more) && <nav className="pager" aria-label="历史分页">
          <button aria-label="上一页" disabled={disabled || loading || !before}
            onClick={() => setCursors(cursors.slice(0, -1))}><Icon name="prev"/></button>
          第 {1 + cursors.length} 页
          <button aria-label="下一页" disabled={disabled || loading || !data.has_more}
            onClick={() => setCursors([...cursors, data.items.at(-1)!.id])}><Icon name="next"/></button>
        </nav>}
      </>}
  </section>
}
