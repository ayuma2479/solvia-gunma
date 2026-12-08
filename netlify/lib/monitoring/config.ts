// 環境変数から取得元を組み立てる。資格情報はここから先（サーバー側）だけで扱い、フロントへは渡さない。
// 未設定のときは null を返し、画面はこれまでどおりデモ用の模擬データを使う。

import { FusionSolarSource, parseSiteMap } from './fusionSolar'
import type { MonitoringSource } from './types'

// @types/node は package-lock.json に無い（vite / vitest のオプショナルな依存）。
// AGENTS.md のとおり依存は増やさず、使う分だけここで宣言する。
declare const process: { env: Record<string, string | undefined> }

const env = (key: string) => (process.env[key] ?? '').trim()
const positiveInt = (value: string) => (/^\d+$/.test(value) && Number(value) > 0 ? Number(value) : undefined)

export function configuredSource(): MonitoringSource | null {
  const baseUrl = env('FUSIONSOLAR_BASE_URL')
  const userName = env('FUSIONSOLAR_USERNAME')
  const systemCode = env('FUSIONSOLAR_SYSTEM_CODE')
  if (!baseUrl || !userName || !systemCode) return null
  return new FusionSolarSource({
    baseUrl, userName, systemCode,
    siteMap: parseSiteMap(env('FUSIONSOLAR_SITE_MAP')),
    lookbackHours: positiveInt(env('FUSIONSOLAR_ALARM_LOOKBACK_HOURS')),
  })
}

// 取得間隔の既定。FusionSolarのアラーム取得が30分あたりの上限で数えられるため、これより短くしない。
export const refreshIntervalMs = 30 * 60 * 1000
