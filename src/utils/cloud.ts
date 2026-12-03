// 雲端同步（Supabase 專案 home-shared，schema cube_trainer）
// 不用登入：每台裝置輸入一次同步碼，存在 localStorage；資料表只能透過帶同步碼的 cube_* 函式存取。
// anon key 本來就會出現在前端程式裡，權限靠資料庫函式檢查同步碼。
import type { FSRSCard } from '../types/fsrs'
import type { SolveAttempt } from './blindTrainer'

const SUPABASE_URL = 'https://vvxqmiilqaujkfhhirmz.supabase.co'
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ2eHFtaWlscWF1amtmaGhpcm16Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE1NDM3OTksImV4cCI6MjEwNzExOTc5OX0.ESBEUcwof34InVEgx0A96Wx3noMuHVWj4ycxvdatpBQ'
const SYNC_CODE_KEY = 'cubeSyncCode'

export function getSyncCode(): string | null {
  return localStorage.getItem(SYNC_CODE_KEY)
}

export function setSyncCode(code: string | null): void {
  if (code) localStorage.setItem(SYNC_CODE_KEY, code.trim())
  else localStorage.removeItem(SYNC_CODE_KEY)
}

// 網址帶 ?sync=xxxx 時存起來並從網址拿掉，方便第一次在手機設定
export function captureSyncCodeFromUrl(): void {
  const url = new URL(window.location.href)
  const code = url.searchParams.get('sync')
  if (!code) return
  setSyncCode(code)
  url.searchParams.delete('sync')
  window.history.replaceState(null, '', url.toString())
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const code = getSyncCode()
  if (!code) throw new Error('沒有同步碼')
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ code, ...args }),
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.message === 'invalid sync code' ? '同步碼不對' : `雲端同步失敗（${res.status}）`)
  }
  const text = await res.text()
  return (text ? JSON.parse(text) : null) as T
}

export interface CloudData {
  cards: FSRSCard[]
  solves: SolveAttempt[]
}

export async function cloudLoad(): Promise<CloudData> {
  const data = await rpc<{ cards: any[]; solves: SolveAttempt[] }>('cube_load', {})
  return {
    cards: data.cards.map(c => ({ ...c, due: new Date(c.due), last_review: new Date(c.last_review) })),
    solves: data.solves,
  }
}

export function cloudUpsertCards(cards: FSRSCard[]): Promise<void> {
  return rpc('cube_upsert_cards', { cards })
}

export function cloudAddReview(key: string, rating: number, timeMs: number | null): Promise<void> {
  return rpc('cube_add_review', { key, rating, time_ms: timeMs })
}

export function cloudAddSolve(attempt: SolveAttempt): Promise<void> {
  return rpc('cube_add_solve', { attempt })
}
