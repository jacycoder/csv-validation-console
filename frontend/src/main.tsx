import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Detail, message, request } from './api'
import { Icon } from './Icon'
import { History } from './History'
import { Results } from './Results'
import './style.css'

function App() {
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [current, setCurrent] = useState<Detail | null>(null)
  const [history, setHistory] = useState(true)
  const [dragging, setDragging] = useState(false)

  function select(files: FileList | null) {
    if (!files?.length || busy) return
    const candidate = files[0]
    let reason = ''
    if (files.length !== 1) reason = '请一次选择一个文件。'
    else if (!candidate.size) reason = '文件为空，请选择有表头的 CSV 文件。'
    else if (candidate.size > 10 * 1024 * 1024) reason = '文件超过 10 MB，请拆分后上传。'
    setError(reason)
    setFile(reason ? null : candidate)
  }

  async function load(id?: number) {
    if (busy || (!id && !file)) return
    setBusy(id ? '正在读取记录…' : '正在校验…')
    setError('')
    try {
      let response
      if (id) {
        response = await request('/' + id)
      } else {
        const body = new FormData()
        body.append('file', file!)
        response = await request('', {method: 'POST', body})
        setFile(null)
      }
      const result: Detail = await response.json()
      setCurrent(result)
      setHistory(false)
      window.scrollTo(0, 0)
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy('')
    }
  }

  return <main>
    <header className="bar">
      <h1><span className="logo"><Icon name="sheet"/></span>CSV 数据校验台</h1>
      <div className="actions">
        <a className="link" href="/template.csv" download="人员名单模板.csv"><Icon name="download"/>下载模板</a>
        {current && <button disabled={!!busy} onClick={() => {setHistory(!history); setError('')}}>
          <Icon name={history ? 'back' : 'history'}/>{history ? '返回结果' : '历史记录'}
        </button>}
      </div>
    </header>
    <form onSubmit={e => {e.preventDefault(); void load()}}
      onDragOver={e => {e.preventDefault(); if (!busy) setDragging(true)}}
      onDragLeave={e => {if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false)}}
      onDrop={e => {e.preventDefault(); setDragging(false); select(e.dataTransfer.files)}}
      className={dragging ? 'dragging' : ''}>
      <label className="picker">
        <Icon name={file ? 'sheet' : 'upload'}/>
        <span><strong>{file ? file.name : '选择 CSV 文件或拖放到此处'}</strong>
          <small>{file ? '点击更换文件' : 'UTF-8 编码，最大 10 MB'}</small></span>
        <input aria-label="选择 CSV 文件" type="file" accept=".csv,text/csv" disabled={!!busy}
          onChange={e => {select(e.target.files); e.target.value = ''}}/>
      </label>
      <button className="primary" type="submit" disabled={!file || !!busy}>
        {busy || '上传并校验'}
      </button>
    </form>
    {error && <p role="alert">{error}</p>}
    <div role="status" className="sr-only">{busy || (current && !history
      ? current.filename + '，共 ' + current.total_count + ' 条，不合格 ' + current.invalid_count + ' 条' : '')}</div>
    {current && !history ? <Results key={current.id} detail={current}/>
      : <History open={id => void load(id)} disabled={!!busy}/>}
  </main>
}

createRoot(document.getElementById('root')!).render(<App/>)
