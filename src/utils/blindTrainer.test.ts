import { describe, it, expect } from 'vitest'
import { comparePart, wrongPairKeys, summarizeAttempts, toPairs, type SolveAttempt } from './blindTrainer'

const codes = (s: string) => [...s]

describe('blindTrainer', () => {
  it('奇數個編碼時最後一個單獨成組（parity 那一碼也要被比對到）', () => {
    expect(toPairs(codes('ㄎㄊㄔ'))).toEqual(['ㄎㄊ', 'ㄔ'])
  })

  it('逐對比對，標出錯在哪一對，而不是整串對或錯', () => {
    const r = comparePart(codes('ㄎㄊㄔㄍ'), codes('ㄎㄊㄍㄔ'))
    expect(r.correct).toBe(false)
    expect(r.pairs.map(p => p.correct)).toEqual([true, false])
  })

  it('少打或多打都算錯，避免漏追一段循環也被判成功', () => {
    expect(comparePart(codes('ㄎㄊㄔㄍ'), codes('ㄎㄊ')).correct).toBe(false)
    expect(comparePart(codes('ㄎㄊ'), codes('ㄎㄊㄔㄍ')).correct).toBe(false)
    expect(comparePart([], []).correct).toBe(true)
  })

  it('錯題只回傳完整兩碼的字母對，才能對回字卡加強複習', () => {
    const attempt = {
      edges: comparePart(codes('ㄎㄊㄔ'), codes('ㄎㄏㄕ')),
      corners: comparePart(codes('ㄎㄊ'), codes('ㄎㄏ')),
    }
    expect(wrongPairKeys(attempt)).toEqual(['ㄎㄊ'])
  })

  it('統計：成功率、成功平均時間、最常錯的字母對', () => {
    const make = (ok: boolean, ms: number): SolveAttempt => ({
      id: String(ms), date: 0, scramble: '', durationMs: ms,
      edges: comparePart(codes('ㄎㄊ'), codes(ok ? 'ㄎㄊ' : 'ㄎㄏ')),
      corners: comparePart([], []),
      success: ok,
    })
    const s = summarizeAttempts([make(true, 1000), make(true, 3000), make(false, 500)])
    expect(s.successRate).toBeCloseTo(2 / 3)
    expect(s.avgSuccessMs).toBe(2000)
    expect(s.bestMs).toBe(1000)
    expect(s.topWrong).toEqual([{ key: 'ㄎㄊ', count: 1 }])
  })
})
