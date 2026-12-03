import { describe, it, expect } from 'vitest'
import { mergeCardsWithWords } from './CubeContext'
import { FSRS } from '../types/fsrs'

describe('mergeCardsWithWords', () => {
  it('同步記憶字時保留複習進度（以前每次開 App 都被重建成新卡）', () => {
    const card = { ...new FSRS().create_card('ㄎㄊ', 'ㄎ', 'ㄊ', '卡通'), state: 'review' as const, reps: 30, stability: 50 }
    const [merged] = mergeCardsWithWords([card], { 'ㄎㄊ': '卡通/可疼' })
    expect(merged.word).toBe('卡通/可疼')
    expect(merged.reps).toBe(30)
    expect(merged.state).toBe('review')
  })

  it('沒變的卡維持同一個物件，雲端同步才不會整副重送', () => {
    const card = new FSRS().create_card('ㄎㄊ', 'ㄎ', 'ㄊ', '卡通')
    const merged = mergeCardsWithWords([card], { 'ㄎㄊ': '卡通', 'ㄅㄅ': '筆' })
    expect(merged[0]).toBe(card)
    expect(merged.map(c => c.id)).toEqual(['ㄎㄊ', 'ㄅㄅ'])
  })
})
