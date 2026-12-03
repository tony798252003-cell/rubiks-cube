// 盲解模擬：比對使用者追蹤出的編碼與正確編碼，並統計成績

export type MemoPart = 'edges' | 'corners'

export interface PairResult {
  expected: string // 正確字母對（奇數尾巴時只有一個字）
  actual: string   // 使用者輸入的字母對（缺少時為空字串）
  correct: boolean
}

export interface PartResult {
  pairs: PairResult[]
  correct: boolean
}

export interface SolveAttempt {
  id: string
  date: number        // 開始時間（ms）
  scramble: string
  durationMs: number  // 從開始到送出
  edges: PartResult
  corners: PartResult
  success: boolean
}

export function splitCodes(memo: string): string[] {
  return memo.split(' ').filter(c => c.length > 0)
}

export function toPairs(codes: string[]): string[] {
  const pairs: string[] = []
  for (let i = 0; i < codes.length; i += 2) {
    pairs.push(codes.slice(i, i + 2).join(''))
  }
  return pairs
}

// 逐對比對：以正確答案的字母對為準，使用者多打的部分也列為錯誤
export function comparePart(expectedCodes: string[], actualCodes: string[]): PartResult {
  const expected = toPairs(expectedCodes)
  const actual = toPairs(actualCodes)
  const length = Math.max(expected.length, actual.length)
  const pairs: PairResult[] = []
  for (let i = 0; i < length; i++) {
    const e = expected[i] ?? ''
    const a = actual[i] ?? ''
    pairs.push({ expected: e, actual: a, correct: e === a })
  }
  return { pairs, correct: pairs.every(p => p.correct) }
}

// 錯掉的字母對（只算正確答案裡有的、而且是完整兩碼的，才能對應到字卡）
export function wrongPairKeys(attempt: Pick<SolveAttempt, 'edges' | 'corners'>): string[] {
  const keys = [...attempt.edges.pairs, ...attempt.corners.pairs]
    .filter(p => !p.correct && [...p.expected].length === 2)
    .map(p => p.expected)
  return [...new Set(keys)]
}

export interface AttemptSummary {
  total: number
  successRate: number           // 0~1
  avgSuccessMs: number | null   // 成功那幾次的平均時間
  bestMs: number | null
  pairAccuracy: number          // 0~1，所有字母對的正確率
  topWrong: Array<{ key: string; count: number }>
}

export function summarizeAttempts(attempts: SolveAttempt[], topN = 5): AttemptSummary {
  const successes = attempts.filter(a => a.success)
  const times = successes.map(a => a.durationMs)
  let pairTotal = 0
  let pairCorrect = 0
  const wrong: Record<string, number> = {}
  for (const a of attempts) {
    for (const p of [...a.edges.pairs, ...a.corners.pairs]) {
      if (!p.expected) continue
      pairTotal++
      if (p.correct) pairCorrect++
    }
    for (const key of wrongPairKeys(a)) wrong[key] = (wrong[key] ?? 0) + 1
  }
  return {
    total: attempts.length,
    successRate: attempts.length ? successes.length / attempts.length : 0,
    avgSuccessMs: times.length ? times.reduce((s, t) => s + t, 0) / times.length : null,
    bestMs: times.length ? Math.min(...times) : null,
    pairAccuracy: pairTotal ? pairCorrect / pairTotal : 0,
    topWrong: Object.entries(wrong)
      .map(([key, count]) => ({ key, count }))
      .sort((x, y) => y.count - x.count)
      .slice(0, topN),
  }
}

export function formatDuration(ms: number): string {
  const totalSec = ms / 1000
  const min = Math.floor(totalSec / 60)
  const sec = totalSec - min * 60
  return min > 0 ? `${min}:${sec.toFixed(1).padStart(4, '0')}` : `${sec.toFixed(1)}s`
}

export const MAX_SOLVE_ATTEMPTS = 300
