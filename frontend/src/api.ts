export type Row = {
  record_no: number
  name: string
  email: string
  department: string
  is_valid: boolean
  errors: string[]
}

export type Summary = {
  id: number
  filename: string
  uploaded_at: string
  total_count: number
  valid_count: number
  invalid_count: number
}

export type Detail = Summary & { records: Row[] }
export type HistoryPage = { items: Summary[], has_more: boolean }

export async function request(path: string, init?: RequestInit) {
  let response: Response
  try {
    response = await fetch('/api/uploads' + path, init)
  } catch (e) {
    if (init?.signal?.aborted) throw e
    throw new Error(init?.method === 'POST'
      ? '连接中断，请先查看历史记录，确认是否已保存。'
      : '无法连接服务，请稍后重试。')
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    throw new Error(data?.error?.message || '请求失败，请稍后重试。')
  }
  return response
}

export function message(e: unknown) {
  return e instanceof Error ? e.message : '操作失败，请稍后重试。'
}

const format = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
})

export function date(iso: string) {
  return format.format(new Date(iso))
}
