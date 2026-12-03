import { createContext, useReducer, useEffect, useState, useRef, useCallback, ReactNode } from 'react'
import type { CubeEncoding } from '../types/encoding'
import { DEFAULT_ZHUYIN_ENCODING, DEFAULT_SPEFFZ_ENCODING } from '../types/encoding'
import type { MemoryWordDict } from '../types/memoryWord'
import { DEFAULT_MEMORY_WORDS } from '../types/memoryWord'
import type { FlashcardDeck, Flashcard } from '../types/flashcard'
import { initializeFlashcards } from '../types/flashcard'
import type { FSRSCard } from '../types/fsrs'
import type { DailySession } from '../types/dailySession'
import { initializeFSRSCards } from '../types/fsrsMigration'
import { saveToStorage, loadFromStorage } from '../utils/storage'
import { applyScramble, createSolvedState, type CubeState as CubeStickers } from '../utils/cubeState'
import { analyzeBlindsolve } from '../utils/blindsolve'
import { cloudLoad, cloudUpsertCards, cloudAddSolve, getSyncCode, captureSyncCodeFromUrl } from '../utils/cloud'
import { FSRS } from '../types/fsrs'
import { wrongPairKeys, MAX_SOLVE_ATTEMPTS, type SolveAttempt } from '../utils/blindTrainer'

export type LabelMode = 'all' | 'corners' | 'edges' | 'none'
export type LayoutMode = 'cube-focused' | 'balanced' | 'control-focused'
export type CubeView = '3d' | 'net'

export interface CubeState {
  encoding: CubeEncoding
  labelMode: LabelMode
  layoutMode: LayoutMode
  cubeView: CubeView
  currentScramble: string | null
  cubeStickers: CubeStickers
  memo: { edges: string; corners: string } | null
  memoryWords: MemoryWordDict
  flashcards: FlashcardDeck  // 保留用於向後兼容
  fsrsCards: FSRSCard[]      // 新的 FSRS 系統
  dailySession: DailySession // 每日學習會話
  googleSheetsUrl: string    // Google Sheets 同步 URL
  solveAttempts: SolveAttempt[] // 盲解模擬成績
}

export type CubeAction =
  | { type: 'UPDATE_STICKER'; payload: { type: 'corners' | 'edges'; key: string; label: string } }
  | { type: 'RESET_ENCODING' }
  | { type: 'CYCLE_LABEL_MODE' }
  | { type: 'CYCLE_LAYOUT_MODE' }
  | { type: 'SET_SCRAMBLE'; payload: string }
  | { type: 'UPDATE_MEMORY_WORD'; payload: { key: string; word: string } }
  | { type: 'RESET_MEMORY_WORDS' }
  | { type: 'UPDATE_FLASHCARD'; payload: Flashcard }
  | { type: 'INIT_FLASHCARDS' }
  | { type: 'UPDATE_FSRS_CARD'; payload: FSRSCard }
  | { type: 'UPDATE_DAILY_SESSION'; payload: DailySession }
  | { type: 'INIT_FSRS_CARDS' }
  | { type: 'LOAD_STATE'; payload: CubeState }
  | { type: 'SET_GOOGLE_SHEETS_URL'; payload: string }
  | { type: 'SYNC_MEMORY_WORDS'; payload: MemoryWordDict }
  | { type: 'SET_LABEL_MODE'; payload: LabelMode }
  | { type: 'TOGGLE_CUBE_VIEW' }
  | { type: 'LOAD_CLOUD'; payload: { cards: FSRSCard[]; solves: SolveAttempt[] } }
  | { type: 'ADD_SOLVE_ATTEMPT'; payload: SolveAttempt }

function createDefaultSession(): DailySession {
  const today = new Date().toISOString().split('T')[0]
  return {
    date: today,
    new_cards_today: 0,
    new_cards_limit: 10,
    reviews_completed: 0,
    learning_queue: [],
    introduced_cards: [],
    session_start: Date.now()
  }
}

const defaultState: CubeState = {
  encoding: DEFAULT_ZHUYIN_ENCODING,
  labelMode: 'all',
  layoutMode: 'balanced',
  cubeView: 'net',
  currentScramble: null,
  cubeStickers: createSolvedState(),
  memo: null,
  memoryWords: DEFAULT_MEMORY_WORDS,
  flashcards: initializeFlashcards(DEFAULT_MEMORY_WORDS),
  fsrsCards: initializeFSRSCards(DEFAULT_MEMORY_WORDS),
  dailySession: createDefaultSession(),
  googleSheetsUrl: 'https://script.google.com/macros/s/AKfycby5xwJfK_jKXw32Xo44mpwwaX7VG0BzD5APsi5PQPZHbkGh5OlyRWJxTEV__YMB_-5R/exec',
  solveAttempts: [],
}

function getInitialState(): CubeState {
  // loadFromStorage 是異步的，但 useReducer 的 init 必須是同步的
  // 所以這裡先返回默認狀態，然後在 CubeProvider 中異步加載
  return defaultState
}

function cubeReducer(state: CubeState, action: CubeAction): CubeState {
  switch (action.type) {
    case 'UPDATE_STICKER': {
      const { type, key, label } = action.payload
      return {
        ...state,
        encoding: {
          ...state.encoding,
          [type]: { ...state.encoding[type], [key]: label },
        },
      }
    }
    case 'RESET_ENCODING': {
      const isSpeffz = Object.values(state.encoding.corners).some(v => /^[A-X]$/.test(v))
      return {
        ...state,
        encoding: isSpeffz ? DEFAULT_SPEFFZ_ENCODING : DEFAULT_ZHUYIN_ENCODING
      }
    }
    case 'CYCLE_LABEL_MODE': {
      const modes: LabelMode[] = ['all', 'corners', 'edges', 'none']
      const idx = modes.indexOf(state.labelMode)
      return { ...state, labelMode: modes[(idx + 1) % modes.length] }
    }
    case 'CYCLE_LAYOUT_MODE': {
      const modes: LayoutMode[] = ['cube-focused', 'balanced', 'control-focused']
      const idx = modes.indexOf(state.layoutMode)
      return { ...state, layoutMode: modes[(idx + 1) % modes.length] }
    }
    case 'SET_SCRAMBLE': {
      const stickers = applyScramble(action.payload)
      const memo = analyzeBlindsolve(stickers, state.encoding)
      return {
        ...state,
        currentScramble: action.payload,
        cubeStickers: stickers,
        memo,
      }
    }
    case 'UPDATE_MEMORY_WORD': {
      const { key, word } = action.payload
      const updatedMemoryWords = {
        ...state.memoryWords,
        [key]: word,
      }

      // 當更新記憶字時，同時更新對應的記憶卡
      const updatedFlashcards = { ...state.flashcards }
      if (updatedFlashcards[key]) {
        updatedFlashcards[key] = {
          ...updatedFlashcards[key],
          word: word,
        }
      } else if (word && word !== '未定') {
        // 如果是新增記憶字，創建新的記憶卡
        const now = Date.now()
        const code1 = key[0]
        const code2 = key[1]
        updatedFlashcards[key] = {
          id: key,
          code1,
          code2,
          word,
          nextReviewDate: now,
          interval: 0,
          reviewCount: 0,
          lastReviewed: 0,
        }
      }

      return {
        ...state,
        memoryWords: updatedMemoryWords,
        flashcards: updatedFlashcards,
        fsrsCards: mergeCardsWithWords(state.fsrsCards, { [key]: word }),
      }
    }
    case 'RESET_MEMORY_WORDS':
      return {
        ...state,
        memoryWords: DEFAULT_MEMORY_WORDS,
        flashcards: initializeFlashcards(DEFAULT_MEMORY_WORDS),
      }
    case 'UPDATE_FLASHCARD': {
      const updatedCard = action.payload
      return {
        ...state,
        flashcards: {
          ...state.flashcards,
          [updatedCard.id]: updatedCard,
        },
      }
    }
    case 'INIT_FLASHCARDS':
      return {
        ...state,
        flashcards: initializeFlashcards(state.memoryWords),
      }
    case 'UPDATE_FSRS_CARD': {
      const updatedCard = action.payload
      const updatedCards = state.fsrsCards.map(card =>
        card.id === updatedCard.id ? updatedCard : card
      )
      return {
        ...state,
        fsrsCards: updatedCards,
      }
    }
    case 'UPDATE_DAILY_SESSION':
      return {
        ...state,
        dailySession: action.payload,
      }
    case 'INIT_FSRS_CARDS':
      return {
        ...state,
        fsrsCards: initializeFSRSCards(state.memoryWords),
        dailySession: createDefaultSession(),
      }
    case 'LOAD_STATE': {
      return action.payload
    }
    case 'SET_GOOGLE_SHEETS_URL':
      return {
        ...state,
        googleSheetsUrl: action.payload,
      }
    case 'SYNC_MEMORY_WORDS': {
      const syncedWords = action.payload
      // 合併同步的記憶字（保留本地未在 Google Sheets 中的記憶字）
      const mergedWords = {
        ...state.memoryWords,
        ...syncedWords,
      }
      return {
        ...state,
        memoryWords: mergedWords,
        flashcards: initializeFlashcards(mergedWords),
        // 只更新字、補上新字母對，保留既有的複習進度
        fsrsCards: mergeCardsWithWords(state.fsrsCards, syncedWords),
      }
    }
    case 'LOAD_CLOUD': {
      const { cards, solves } = action.payload
      const words: MemoryWordDict = {}
      for (const c of cards) words[c.id] = c.word
      const cloudIds = new Set(solves.map(s => s.id))
      const localOnly = state.solveAttempts.filter(s => !cloudIds.has(s.id))
      return {
        ...state,
        fsrsCards: cards.length > 0 ? cards : state.fsrsCards,
        memoryWords: { ...state.memoryWords, ...words },
        solveAttempts: [...solves, ...localOnly].sort((a, b) => a.date - b.date).slice(-MAX_SOLVE_ATTEMPTS),
      }
    }
    case 'TOGGLE_CUBE_VIEW':
      return { ...state, cubeView: state.cubeView === 'net' ? '3d' : 'net' }
    case 'SET_LABEL_MODE':
      return { ...state, labelMode: action.payload }
    case 'ADD_SOLVE_ATTEMPT': {
      // 模擬時追錯的字母對，當作字卡答「再來一次」，讓它盡快回到複習
      const wrong = new Set(wrongPairKeys(action.payload))
      const now = new Date()
      const fsrs = new FSRS()
      const fsrsCards = state.fsrsCards.map(card =>
        wrong.has(card.id) && card.state !== 'new' ? fsrs.repeat(card, now).again.card : card
      )
      return {
        ...state,
        fsrsCards,
        solveAttempts: [...state.solveAttempts, action.payload].slice(-MAX_SOLVE_ATTEMPTS),
      }
    }
    default:
      return state
  }
}

export function mergeCardsWithWords(cards: FSRSCard[], words: MemoryWordDict): FSRSCard[] {
  const fsrs = new FSRS()
  const byId = new Map(cards.map(c => [c.id, c]))
  for (const [key, word] of Object.entries(words)) {
    if (!word || word === '未定' || [...key].length !== 2) continue
    const existing = byId.get(key)
    if (existing) {
      if (existing.word !== word) byId.set(key, { ...existing, word })
    } else {
      byId.set(key, fsrs.create_card(key, key[0], key[1], word))
    }
  }
  return [...byId.values()]
}

export type CloudStatus =
  | { kind: 'off' }
  | { kind: 'loading' }
  | { kind: 'ok'; at: number }
  | { kind: 'error'; message: string }

interface CubeContextValue {
  state: CubeState
  dispatch: React.Dispatch<CubeAction>
  cloud: CloudStatus
}

export const CubeContext = createContext<CubeContextValue | undefined>(undefined)

export function CubeProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(cubeReducer, undefined, getInitialState)
  const [isLoaded, setIsLoaded] = useState(false)
  const [cloud, setCloud] = useState<CloudStatus>({ kind: 'off' })
  const [cloudReady, setCloudReady] = useState(false)
  const pushedCards = useRef<Map<string, FSRSCard>>(new Map())
  const pushedSolves = useRef<Set<string>>(new Set())

  // 初次加載時從存儲讀取數據
  useEffect(() => {
    loadFromStorage().then(loaded => {
      if (loaded) {
        // 使用 LOAD_STATE action 來正確更新狀態
        dispatch({ type: 'LOAD_STATE', payload: loaded })
      }
      setIsLoaded(true)
    })
  }, [])

  // 雲端（Supabase）為字卡與成績的正本：本機載入後再拉雲端覆蓋
  // Google Sheets 不再自動同步（2026-12-03 改以 Anki 匯入的記憶字為準）
  useEffect(() => {
    if (!isLoaded) return
    captureSyncCodeFromUrl()
    if (!getSyncCode()) return
    setCloud({ kind: 'loading' })
    cloudLoad()
      .then(data => {
        pushedCards.current = new Map(data.cards.map(c => [c.id, c]))
        pushedSolves.current = new Set(data.solves.map(s => s.id))
        dispatch({ type: 'LOAD_CLOUD', payload: data })
        setCloudReady(true)
        setCloud({ kind: 'ok', at: Date.now() })
      })
      .catch((e: Error) => setCloud({ kind: 'error', message: e.message }))
  }, [isLoaded])

  // 只把有變動的字卡和新成績寫回雲端；失敗的留著，下次變動或恢復連線時再送
  const flushCloud = useCallback(() => {
    if (!cloudReady) return
    const changed = state.fsrsCards.filter(c => pushedCards.current.get(c.id) !== c)
    const newSolves = state.solveAttempts.filter(s => !pushedSolves.current.has(s.id))
    if (changed.length === 0 && newSolves.length === 0) return
    const jobs: Promise<void>[] = []
    if (changed.length > 0) {
      jobs.push(cloudUpsertCards(changed).then(() => {
        for (const c of changed) pushedCards.current.set(c.id, c)
      }))
    }
    for (const s of newSolves) {
      jobs.push(cloudAddSolve(s).then(() => { pushedSolves.current.add(s.id) }))
    }
    Promise.all(jobs)
      .then(() => setCloud({ kind: 'ok', at: Date.now() }))
      .catch((e: Error) => setCloud({ kind: 'error', message: e.message }))
  }, [cloudReady, state.fsrsCards, state.solveAttempts])

  useEffect(() => { flushCloud() }, [flushCloud])

  useEffect(() => {
    window.addEventListener('online', flushCloud)
    return () => window.removeEventListener('online', flushCloud)
  }, [flushCloud])

  // 保存狀態變更（使用 debounce 優化性能，並立即保存關鍵更新）
  useEffect(() => {
    if (!isLoaded) return

    // 立即保存到 storage
    saveToStorage(state)
  }, [state, isLoaded])

  // 在頁面卸載前保存數據
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (isLoaded) {
        // 使用 sendBeacon 或 同步保存確保數據被保存
        saveToStorage(state)
      }
    }

    const handleVisibilityChange = () => {
      if (document.hidden && isLoaded) {
        // 當頁面隱藏時（切換到其他 tab 或最小化）立即保存
        saveToStorage(state)
      }
    }

    window.addEventListener('beforeunload', handleBeforeUnload)
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [state, isLoaded])

  return (
    <CubeContext.Provider value={{ state, dispatch, cloud }}>
      {children}
    </CubeContext.Provider>
  )
}
