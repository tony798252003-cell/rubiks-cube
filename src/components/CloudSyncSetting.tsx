import { useState } from 'react'
import { useCubeContext } from '../hooks/useCubeContext'
import { getSyncCode, setSyncCode } from '../utils/cloud'

// 雲端同步：輸入同步碼後重新載入，App 會改從 Supabase 讀寫字卡與成績
export function CloudSyncSetting() {
  const { cloud } = useCubeContext()
  const [code, setCode] = useState(getSyncCode() ?? '')

  const status =
    cloud.kind === 'ok' ? `已同步（${new Date(cloud.at).toLocaleTimeString('zh-TW')}）` :
    cloud.kind === 'loading' ? '同步中…' :
    cloud.kind === 'error' ? `同步失敗：${cloud.message}` :
    '還沒設定，字卡只存在這台裝置'

  const save = () => {
    setSyncCode(code || null)
    window.location.reload()
  }

  return (
    <div className="px-6 py-4 mb-3 bg-white/5 border border-white/10 rounded-xl">
      <div className="text-white text-lg font-semibold">雲端同步</div>
      <p className={`text-sm mt-0.5 ${cloud.kind === 'error' ? 'text-rose-300' : 'text-gray-400'}`}>{status}</p>
      <div className="flex gap-2 mt-3">
        <input
          value={code}
          onChange={e => setCode(e.target.value)}
          placeholder="同步碼"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          aria-label="同步碼"
          className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-black/30 border border-white/10 text-white placeholder:text-gray-500 focus:outline-none focus:border-emerald-400"
        />
        <button
          onClick={save}
          className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white font-semibold"
        >
          儲存
        </button>
      </div>
    </div>
  )
}
