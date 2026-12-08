// 統合監視の取得元をひとつにまとめる。
//
// 接続情報が設定されていれば netlify/functions/monitoring から実データを取り、
// 設定が無いときと取得に失敗したときは、これまでどおり src/mock/monitoring.ts の模擬データを出す。
// どちらを見ているのかは画面に出すので、ここで隠さずに返す。

import { useEffect, useState } from 'react'
import { monitoringSnapshot } from '../mock/monitoring'
import type { MonitoringSnapshot, MonitoringStatus, Site } from '../types'

const DEMO_SOURCE = 'デモ用の模擬データ'
// 取得間隔。FusionSolarの呼び出し回数が30分あたりの上限で数えられるため、これより短くしない。
const REFRESH_MS = 30 * 60 * 1000

export function mockSnapshot(sites: Site[], now: Date, note?: string): MonitoringSnapshot {
  return {
    source: DEMO_SOURCE,
    live: false,
    fetchedAt: now.toISOString(),
    statuses: monitoringSnapshot(sites, now),
    warnings: note ? [note] : [],
  }
}

type Payload = {
  configured?: boolean
  reason?: string
  source?: string
  fetchedAt?: string
  statuses?: MonitoringStatus[]
  warnings?: string[]
  error?: string
  refreshIntervalMs?: number
}

// 取得できたものだけを採用し、返ってこなかった発電所は模擬データのまま残す。
// 一部だけ取れた状態を「全部取れた」ようには見せない。
function merge(base: MonitoringStatus[], incoming: MonitoringStatus[]): MonitoringStatus[] {
  const byId = new Map(incoming.map(status => [status.siteId, status]))
  return base.map(status => byId.get(status.siteId) ?? status)
}

export async function fetchSnapshot(sites: Site[], now: Date, load: typeof fetch = fetch): Promise<MonitoringSnapshot> {
  const fallback = mockSnapshot(sites, now)
  let payload: Payload
  try {
    const response = await load(`/.netlify/functions/monitoring?siteIds=${sites.map(site => site.siteId).join(',')}`)
    if (!response.ok) throw new Error(String(response.status))
    payload = await response.json() as Payload
  } catch {
    // Functionsに繋がらない状態（npm run dev / preview、オフライン）。デモとしては正常な経路なので、
    // 接続情報が設定されていないときと同じ扱いにする。
    return fallback
  }

  if (!payload.configured) {
    return { ...fallback, warnings: payload.reason ? [payload.reason] : [] }
  }

  const source = payload.source ?? '遠隔監視システム'
  if (payload.error) {
    return { ...fallback, source: `${source}（取得できず、模擬データを表示）`, warnings: [payload.error] }
  }

  return {
    source,
    live: true,
    fetchedAt: payload.fetchedAt ?? now.toISOString(),
    statuses: merge(fallback.statuses, payload.statuses ?? []),
    warnings: payload.warnings ?? [],
  }
}

// 初回描画は模擬データのまま。取得できたら差し替える。
export function useMonitoring(sites: Site[], now: Date): MonitoringSnapshot {
  const [snapshot, setSnapshot] = useState(() => mockSnapshot(sites, now))
  // sites 配列は再描画のたびに参照が変わりうる。対象の発電所が変わったときだけ取り直す。
  const key = sites.map(site => site.siteId).join(',')

  useEffect(() => {
    let cancelled = false
    const apply = () => { void fetchSnapshot(sites, new Date()).then(next => { if (!cancelled) setSnapshot(next) }) }
    apply()
    const timer = setInterval(apply, REFRESH_MS)
    return () => { cancelled = true; clearInterval(timer) }
  }, [key])

  return snapshot
}
