import { useEffect, useMemo, useRef, useState } from 'react'
import { useCubeContext } from '../hooks/useCubeContext'
import { generateScramble } from '../utils/scramble'
import { ZHUYIN_SYMBOLS } from '../hooks/usePronunciationPractice'
import type { LabelMode } from '../context/CubeContext'
import {
  comparePart, splitCodes, summarizeAttempts, formatDuration,
  type MemoPart, type SolveAttempt, type PartResult,
} from '../utils/blindTrainer'

type Phase = 'idle' | 'memo' | 'result'

const PART_LABEL: Record<MemoPart, string> = { edges: '邊塊', corners: '角塊' }

function keypadSymbols(values: Record<string, string>): string[] {
  const set = new Set(Object.values(values).filter(v => v))
  const order = (s: string) => {
    const i = ZHUYIN_SYMBOLS.indexOf(s)
    return i === -1 ? 999 : i
  }
  return [...set].sort((a, b) => order(a) - order(b) || a.localeCompare(b))
}

export default function BlindSimulation({ header }: { header?: React.ReactNode }) {
  const { state, dispatch } = useCubeContext()
  const [phase, setPhase] = useState<Phase>('idle')
  const [part, setPart] = useState<MemoPart>('edges')
  const [input, setInput] = useState<Record<MemoPart, string[]>>({ edges: [], corners: [] })
  const [startedAt, setStartedAt] = useState(0)
  const [now, setNow] = useState(0)
  const [lastAttempt, setLastAttempt] = useState<SolveAttempt | null>(null)
  const savedLabelMode = useRef<LabelMode>('all')

  useEffect(() => {
    if (phase !== 'memo') return
    const timer = setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(timer)
  }, [phase])

  const keys = useMemo(
    () => keypadSymbols(part === 'edges' ? state.encoding.edges : state.encoding.corners),
    [part, state.encoding],
  )
  const summary = useMemo(() => summarizeAttempts(state.solveAttempts), [state.solveAttempts])

  const start = () => {
    savedLabelMode.current = state.labelMode
    dispatch({ type: 'SET_LABEL_MODE', payload: 'none' })
    dispatch({ type: 'SET_SCRAMBLE', payload: generateScramble() })
    setInput({ edges: [], corners: [] })
    setPart('edges')
    const t = Date.now()
    setStartedAt(t)
    setNow(t)
    setPhase('memo')
  }

  const finish = (save: boolean) => {
    dispatch({ type: 'SET_LABEL_MODE', payload: savedLabelMode.current })
    if (!save || !state.memo || !state.currentScramble) {
      setPhase('idle')
      return
    }
    const edges = comparePart(splitCodes(state.memo.edges), input.edges)
    const corners = comparePart(splitCodes(state.memo.corners), input.corners)
    const attempt: SolveAttempt = {
      id: `${startedAt}`,
      date: startedAt,
      scramble: state.currentScramble,
      durationMs: Date.now() - startedAt,
      edges,
      corners,
      success: edges.correct && corners.correct,
    }
    dispatch({ type: 'ADD_SOLVE_ATTEMPT', payload: attempt })
    setLastAttempt(attempt)
    setPhase('result')
  }

  const press = (code: string) => setInput(prev => ({ ...prev, [part]: [...prev[part], code] }))
  const backspace = () => setInput(prev => ({ ...prev, [part]: prev[part].slice(0, -1) }))

  const wordOf = (pair: string) => ([...pair].length === 2 ? state.memoryWords[pair] : undefined)

  if (phase === 'memo') {
    return (
      <div className="flex flex-col gap-2 p-2 lg:p-3">
        <div className="flex items-center gap-2">
        <div className="flex-1 grid grid-cols-2 gap-1 p-1 bg-black/30 rounded-xl" role="tablist" aria-label="輸入哪一種塊">
          {(['edges', 'corners'] as MemoPart[]).map(p => (
            <button
              key={p}
              role="tab"
              aria-selected={part === p}
              onClick={() => setPart(p)}
              className={`py-2 rounded-lg text-sm font-semibold transition-colors ${
                part === p ? 'bg-white/15 text-white' : 'text-gray-400 hover:text-gray-200'
              }`}
            >
              {PART_LABEL[p]}（{input[p].length}）
            </button>
          ))}
        </div>
          <span className="text-white text-2xl font-bold tabular-nums w-20 text-right" aria-label="記憶時間">
            {formatDuration(now - startedAt)}
          </span>
        </div>

        <div className="min-h-[2.75rem] bg-black/30 rounded-xl px-3 py-2 flex flex-wrap gap-x-3 gap-y-1 items-center border border-white/5">
          {input[part].length === 0 ? (
            <span className="text-gray-500 text-sm">還沒輸入{PART_LABEL[part]}編碼</span>
          ) : (
            splitPairs(input[part]).map((pair, i) => (
              <span key={i} className="text-white text-lg tracking-wide">{pair}</span>
            ))
          )}
        </div>

        <div className="grid grid-cols-6 gap-1.5">
          {keys.map(k => (
            <button
              key={k}
              onClick={() => press(k)}
              className="h-11 rounded-lg bg-white/10 hover:bg-white/20 active:bg-white/25 active:scale-[0.96] text-white text-lg font-semibold transition-[background-color,transform] duration-100"
            >
              {k}
            </button>
          ))}
          <button
            onClick={backspace}
            aria-label="刪除一碼"
            className="h-11 rounded-lg bg-white/5 hover:bg-white/15 active:scale-[0.96] text-gray-200 text-lg transition-[background-color,transform] duration-100"
          >
            ⌫
          </button>
        </div>

        <div className="grid grid-cols-[1fr_2fr] gap-2 mt-1">
          <button
            onClick={() => finish(false)}
            className="py-3 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 text-sm font-semibold"
          >
            放棄
          </button>
          <button
            onClick={() => finish(true)}
            className="py-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-semibold"
          >
            送出，對答案
          </button>
        </div>
      </div>
    )
  }

  if (phase === 'result' && lastAttempt) {
    return (
      <>
      {header}
      <div className="flex flex-col gap-2 p-2 lg:p-3">
        <div className={`rounded-xl p-3 ${lastAttempt.success ? 'bg-emerald-500/15' : 'bg-rose-500/15'}`}>
          <div className="flex items-baseline justify-between">
            <h3 className={`text-lg font-bold ${lastAttempt.success ? 'text-emerald-300' : 'text-rose-300'}`}>
              {lastAttempt.success ? '全部正確' : `錯 ${countWrong(lastAttempt)} 對`}
            </h3>
            <span className="text-white text-xl font-bold tabular-nums">{formatDuration(lastAttempt.durationMs)}</span>
          </div>
          {!lastAttempt.success && (
            <p className="text-gray-300 text-xs mt-1">錯的字母對已排進字卡，很快會再出現</p>
          )}
        </div>

        <PartReview title="邊塊" result={lastAttempt.edges} wordOf={wordOf} />
        <PartReview title="角塊" result={lastAttempt.corners} wordOf={wordOf} />

        <p className="text-gray-500 text-xs font-mono break-all">{lastAttempt.scramble}</p>

        <button
          onClick={start}
          className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white font-semibold"
        >
          下一題
        </button>
        <button onClick={() => setPhase('idle')} className="text-gray-400 text-sm py-1 hover:text-gray-200">
          看成績
        </button>
      </div>
      </>
    )
  }

  return (
    <>
    {header}
    <div className="flex flex-col gap-2 p-2 lg:p-3">
      <button
        onClick={start}
        className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white font-semibold shadow-lg"
      >
        開始模擬
      </button>
      <p className="text-gray-400 text-xs px-1">
        按下後打亂方塊、藏起編碼並開始計時。看展開圖自己追蹤，輸入完送出就會逐對對答案。
      </p>

      {summary.total > 0 ? (
        <div className="bg-black/30 rounded-xl p-3 border border-white/5">
          <dl className="grid grid-cols-2 gap-y-2 text-sm">
            <Stat label="練習次數" value={`${summary.total}`} />
            <Stat label="全對率" value={`${Math.round(summary.successRate * 100)}%`} />
            <Stat label="全對平均" value={summary.avgSuccessMs ? formatDuration(summary.avgSuccessMs) : '—'} />
            <Stat label="最快" value={summary.bestMs ? formatDuration(summary.bestMs) : '—'} />
            <Stat label="字母對正確率" value={`${Math.round(summary.pairAccuracy * 100)}%`} />
          </dl>
          {summary.topWrong.length > 0 && (
            <div className="mt-3">
              <h4 className="text-gray-400 text-xs mb-1">最常錯的字母對</h4>
              <ul className="flex flex-wrap gap-1.5">
                {summary.topWrong.map(w => (
                  <li key={w.key} className="px-2 py-1 rounded-lg bg-rose-500/15 text-rose-200 text-sm">
                    {w.key} {wordOf(w.key) ?? ''} ×{w.count}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <p className="text-gray-500 text-sm text-center py-6">還沒有成績，做完第一題就會開始統計</p>
      )}
    </div>
    </>
  )
}

function splitPairs(codes: string[]): string[] {
  const pairs: string[] = []
  for (let i = 0; i < codes.length; i += 2) pairs.push(codes.slice(i, i + 2).join(''))
  return pairs
}

function countWrong(a: SolveAttempt): number {
  return [...a.edges.pairs, ...a.corners.pairs].filter(p => !p.correct).length
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-gray-400 text-xs">{label}</dt>
      <dd className="text-white font-semibold tabular-nums">{value}</dd>
    </div>
  )
}

function PartReview({ title, result, wordOf }: {
  title: string
  result: PartResult
  wordOf: (pair: string) => string | undefined
}) {
  return (
    <div className="bg-black/30 rounded-xl p-3 border border-white/5">
      <h4 className="text-gray-400 text-xs mb-2">{title}</h4>
      {result.pairs.length === 0 ? (
        <p className="text-gray-500 text-sm">已還原，不用記</p>
      ) : (
        <ol className="flex flex-wrap gap-1.5">
          {result.pairs.map((p, i) => (
            <li
              key={i}
              className={`px-2 py-1 rounded-lg text-sm ${p.correct ? 'bg-emerald-500/15 text-emerald-200' : 'bg-rose-500/20 text-rose-100'}`}
            >
              {p.correct ? (
                <>{p.expected} <span className="opacity-70">{wordOf(p.expected) ?? ''}</span></>
              ) : !p.actual ? (
                <><span className="opacity-70">漏打</span> {p.expected} <span className="opacity-70">{wordOf(p.expected) ?? ''}</span></>
              ) : !p.expected ? (
                <><span className="opacity-70">多打</span> {p.actual}</>
              ) : (
                <>
                  <span className="line-through opacity-60">{p.actual}</span>
                  {' → '}
                  {p.expected} <span className="opacity-70">{wordOf(p.expected) ?? ''}</span>
                </>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
