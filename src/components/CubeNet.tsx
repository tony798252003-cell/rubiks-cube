import { useCubeContext } from '../hooks/useCubeContext'
import { FACE_COLOR_HEX } from '../utils/cubeState'

// 標準展開圖：U 在上，L F R B 在中間一排，D 在下
// cubeStickers 依 U R F D L B 排，每面 9 格已是展開圖的列優先順序
const FACES: Array<{ name: string; base: number; col: number; row: number }> = [
  { name: 'U', base: 0, col: 1, row: 0 },
  { name: 'L', base: 36, col: 0, row: 1 },
  { name: 'F', base: 18, col: 1, row: 1 },
  { name: 'R', base: 9, col: 2, row: 1 },
  { name: 'B', base: 45, col: 3, row: 1 },
  { name: 'D', base: 27, col: 1, row: 2 },
]

// Buffer 貼紙：邊塊 UR（U 5、R 10）、角塊 UBL（U 0、L 36、B 47）
const BUFFER_STICKERS = new Set([5, 10, 0, 36, 47])

export default function CubeNet() {
  const { state } = useCubeContext()

  return (
    <div className="w-full h-full flex items-center justify-center px-3 pt-20 pb-16">
      <div
        className="grid gap-1 w-full max-w-[560px]"
        style={{ gridTemplateColumns: 'repeat(4, 1fr)', gridTemplateRows: 'repeat(3, auto)' }}
        role="img"
        aria-label="魔術方塊展開圖"
      >
        {FACES.map(face => (
          <div
            key={face.name}
            className="grid grid-cols-3 gap-[2px] aspect-square"
            style={{ gridColumn: face.col + 1, gridRow: face.row + 1 }}
          >
            {Array.from({ length: 9 }, (_, i) => {
              const idx = face.base + i
              return (
                <div
                  key={i}
                  className="rounded-[3px] flex items-center justify-center"
                  style={{ backgroundColor: FACE_COLOR_HEX[state.cubeStickers[idx]] }}
                >
                  {i === 4 && (
                    <span className="text-[10px] font-semibold text-black/50">{face.name}</span>
                  )}
                  {BUFFER_STICKERS.has(idx) && (
                    <span className="w-1.5 h-1.5 rounded-full bg-black/60" title="Buffer" />
                  )}
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
