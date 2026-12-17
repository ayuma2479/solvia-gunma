// 統合監視の取得元をひとつにまとめる。状態は3つだけ。
//
//   1. 接続情報が未設定／Functionsに繋がらない
//        src/mock/monitoring.ts のデータを、これまでどおりそのまま出す。
//        取得元の名前も警告も出さない（AGENTS.md「デモの前提」：UI内に「デモ」「モック」等の注記を入れない）。
//   2. 接続できて取得できた
//        実データを出す。返ってこなかった発電所は「取得なし」にして、模擬データは混ぜない。
//   3. 接続情報はあるが取得に失敗した
//        全発電所を「取得なし」にし、理由を画面に出す。模擬データで埋めない。
//
// 2と3で模擬データを使わないのは、実運用で架空のアラームから不具合案件が作られるのを防ぐため。

import { useEffect, useState } from 'react'
import { monitoringSnapshot } from '../mock/monitoring'
import type { MonitoringRemoteSite, MonitoringSnapshot, MonitoringStatus, Site } from '../types'

// 取得間隔。FusionSolarの呼び出し回数が30分あたりの上限で数えられるため、これより短くしない。
const REFRESH_MS = 30 * 60 * 1000

export function demoSnapshot(sites: Site[], now: Date): MonitoringSnapshot {
  return { source: null, live: false, fetchedAt: now.toISOString(), statuses: monitoringSnapshot(sites, now), warnings: [], unavailableSiteIds: [] }
}

// 取得できなかった発電所。「アラーム無し」ではなく「分からない」なので、画面側で区別して出す。
const unavailable = (siteId: string): MonitoringStatus => ({ siteId, outputKw: null, level: '正常', alert: null, alertAt: null })

type Payload = {
  configured?: boolean
  source?: string
  fetchedAt?: string
  sites?: MonitoringRemoteSite[]
  statuses?: MonitoringStatus[]
  warnings?: string[]
  error?: string
}

export async function fetchSnapshot(sites: Site[], now: Date, load: typeof fetch = fetch): Promise<MonitoringSnapshot> {
  const siteIds = sites.map(site => site.siteId)
  let payload: Payload
  try {
    const response = await load(`/.netlify/functions/monitoring?siteIds=${siteIds.join(',')}`)
    if (!response.ok) throw new Error(String(response.status))
    payload = await response.json() as Payload
  } catch {
    // Functionsに繋がらない（npm run dev / preview、オフライン）。デモとしては正常な経路。
    return demoSnapshot(sites, now)
  }

  if (!payload.configured) return demoSnapshot(sites, now)

  const source = payload.source ?? '遠隔監視システム'
  const fetchedAt = payload.fetchedAt ?? now.toISOString()

  if (payload.error) {
    return { source, live: true, fetchedAt, statuses: siteIds.map(unavailable), warnings: [payload.error], unavailableSiteIds: siteIds }
  }

  const received = new Map((payload.statuses ?? []).map(status => [status.siteId, status]))
  if (Array.isArray(payload.sites)) {
    const remoteIds = payload.sites.map(site => site.siteId)
    return {
      source,
      live: true,
      fetchedAt,
      remoteSites: payload.sites,
      statuses: remoteIds.map(id => received.get(id) ?? unavailable(id)),
      warnings: payload.warnings ?? [],
      unavailableSiteIds: remoteIds.filter(id => !received.has(id)),
    }
  }
  return {
    source,
    live: true,
    fetchedAt,
    statuses: siteIds.map(siteId => received.get(siteId) ?? unavailable(siteId)),
    warnings: payload.warnings ?? [],
    unavailableSiteIds: siteIds.filter(siteId => !received.has(siteId)),
  }
}

// 初回描画は模擬データのまま。取得できたら差し替える。
export function useMonitoring(sites: Site[], now: Date): MonitoringSnapshot {
  const [snapshot, setSnapshot] = useState(() => demoSnapshot(sites, now))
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
