import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

type Row = { record_no: number; name: string; email: string; department: string; is_valid: boolean; errors: string[] };
type Summary = { id: number; filename: string; uploaded_at: string; total_count: number; valid_count: number; invalid_count: number };
type Detail = Summary & { records: Row[] };
type Filter = 'all' | 'valid' | 'invalid';

async function request(url: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  try { response = await fetch(url, init); } catch { throw new Error('网络请求未完成，请先查看历史记录确认结果'); }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error?.message || `请求失败（${response.status}），请稍后重试`);
  }
  return response;
}
const message = (err: unknown) => err instanceof Error ? err.message : '操作失败，请稍后重试';

function App() {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [history, setHistory] = useState<Summary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [current, setCurrent] = useState<Detail | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [detailLoading, setDetailLoading] = useState(false);
  async function refreshHistory() {
    setHistoryLoading(true);
    try { const result = await (await request('/api/uploads')).json(); setHistory(result.items); setHistoryError(''); }
    catch (e) { setHistoryError(message(e)); }
    finally { setHistoryLoading(false); }
  }
  useEffect(() => { void refreshHistory(); }, []);
  async function upload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) { setError('请先选择 CSV 文件'); return; }
    setBusy(true); setError('');
    try {
      const body = new FormData(); body.append('file', file);
      const data: Detail = await (await request('/api/uploads', { method: 'POST', body })).json();
      setCurrent(data); setFilter('all'); await refreshHistory();
    } catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }
  async function show(id: number) {
    setDetailLoading(true); setError('');
    try { setCurrent(await (await request(`/api/uploads/${id}`)).json()); setFilter('all'); }
    catch (e) { setError(message(e)); }
    finally { setDetailLoading(false); }
  }
  async function download(kind: 'valid' | 'invalid') {
    if (!current) return;
    try {
      const response = await request(`/api/uploads/${current.id}/${kind}.csv`);
      const href = URL.createObjectURL(await response.blob());
      const link = document.createElement('a'); link.href = href; link.download = `${kind}.csv`; link.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch (e) { setError(message(e)); }
  }
  const visible = current?.records.filter(r => filter === 'all' || (filter === 'valid' ? r.is_valid : !r.is_valid)) || [];
  return <main className="page">
    <header className="hero"><div><p className="eyebrow">DATA QUALITY WORKSPACE</p><h1>CSV 数据校验台</h1><p className="muted">上传人员名单，快速发现问题并导出结果。</p></div><span className="local-badge"><i/> 本地数据 · 安心处理</span></header>
    <section className="card upload-card" aria-labelledby="upload-title">
      <div className="section-heading"><div><div className="section-kicker">01 / UPLOAD</div><h2 id="upload-title">上传名单</h2><p>支持 UTF-8 编码的 CSV 文件，单个文件不超过 10 MB。</p></div></div>
      <form onSubmit={upload} className="upload-form"><label className="file-control"><span className="file-icon">⇧</span><span><strong>{file ? file.name : '选择 CSV 文件'}</strong><small>需要包含 name、email 和 department 列</small></span><input aria-label="选择 CSV 文件" type="file" accept=".csv,text/csv" onChange={e => {setFile(e.target.files?.[0] || null); setError('');}} disabled={busy}/></label><button className="primary" type="submit" disabled={busy}>{busy ? '正在处理…' : '上传并校验'} <span>→</span></button></form>
      {error && <div role="alert" className="alert">{error}</div>}
    </section>
    {current && <section className="card results" aria-labelledby="result-title">
      <div className="section-heading result-heading"><div><div className="section-kicker">02 / RESULTS</div><h2 id="result-title">校验结果 <span className="filename">{current.filename}</span></h2><p>清理后的数据已保存，可在历史记录中随时查看。</p></div><div className="actions"><button onClick={() => void download('valid')}>↓ 下载合格</button><button onClick={() => void download('invalid')}>↓ 下载不合格</button></div></div>
      <div className="stats"><div><span>总记录数</span><strong data-testid="total">{current.total_count}</strong><small>条记录</small></div><div><span>合格</span><strong className="green" data-testid="valid">{current.valid_count}</strong><small>条记录</small></div><div><span>不合格</span><strong className="red" data-testid="invalid">{current.invalid_count}</strong><small>条记录</small></div></div>
      <div className="table-heading"><div><h3>记录明细</h3><p>展示清理后的内容和对应的校验原因</p></div><div className="filters" aria-label="结果筛选">{([['all','全部'],['valid','合格'],['invalid','不合格']] as const).map(([v,label]) => <button key={v} aria-pressed={filter===v} className={filter===v ? 'active' : ''} onClick={() => setFilter(v)}>{label}</button>)}</div></div>
      <div className="table-wrap"><table><thead><tr><th>序号</th><th>姓名</th><th>邮箱</th><th>部门</th><th>结果</th><th>错误原因</th></tr></thead><tbody>{visible.map(r => <tr key={r.record_no}><td className="index">{String(r.record_no).padStart(2,'0')}</td><td>{r.name || '—'}</td><td>{r.email || '—'}</td><td>{r.department || '—'}</td><td><span className={r.is_valid?'pill good':'pill bad'}>{r.is_valid?'合格':'不合格'}</span></td><td>{r.errors.join('；') || '—'}</td></tr>)}</tbody></table>{visible.length===0 && <div className="empty">{current.total_count === 0 ? '文件中没有数据记录' : '当前筛选下没有记录'}</div>}</div>
    </section>}
    <section className="card history" aria-labelledby="history-title"><div className="section-heading"><div><div className="section-kicker">{current ? '03' : '02'} / HISTORY</div><h2 id="history-title">历史记录</h2><p>成功解析的文件会保存在本地，重启后仍可查看。</p></div><button onClick={() => void refreshHistory()} disabled={historyLoading}>↻ 刷新</button></div>
      {historyError && <div role="alert" className="alert">{historyError}</div>}
      {historyLoading ? <div className="empty">正在加载历史记录…</div> : history.length===0 ? <div className="empty">暂无历史记录，上传文件后将在这里显示。</div> : <div className="table-wrap"><table><thead><tr><th>文件名</th><th>上传时间</th><th>总数</th><th>合格</th><th>不合格</th><th></th></tr></thead><tbody>{history.map(item => <tr key={item.id}><td><strong>{item.filename}</strong></td><td>{new Date(item.uploaded_at).toLocaleString()}</td><td>{item.total_count}</td><td>{item.valid_count}</td><td>{item.invalid_count}</td><td><button className="text-button" disabled={detailLoading} onClick={() => void show(item.id)}>查看详情 →</button></td></tr>)}</tbody></table></div>}
    </section><footer>CSV VALIDATION CONSOLE <span>本地数据校验工作台</span></footer>
  </main>;
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
