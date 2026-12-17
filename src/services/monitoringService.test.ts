// 取得元の切り替えと、取れなかったときの見せ方を確認する。守りたいのは2点。
//   - 模擬データを、実データのように見せない
//   - 実データで動いているときに、模擬データのアラームを混ぜない（架空の不具合案件が作られるのを防ぐ）

import { describe, expect, it } from 'vitest'
import { createSeed } from '../mock/seed'
import { fetchSnapshot } from './monitoringService'

const now = new Date('2026-12-08T09:00:00.000Z')
const sites = createSeed(now).sites
const siteIds = sites.map(site => site.siteId)
const json = (body: unknown) => async () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
const at = (siteId: string) => siteIds.indexOf(siteId)

describe('fetchSnapshot', () => {
  it('Functionsに繋がらないときは、これまでどおり模擬データを出す。取得元も警告も出さない', async () => {
    const snapshot = await fetchSnapshot(sites, now, async () => { throw new Error('offline') })
    expect(snapshot.live).toBe(false)
    // AGENTS.md「デモの前提」：UI内に「デモ」「モック」等の注記を入れない。source が null なら画面に出ない。
    expect(snapshot.source).toBeNull()
    expect(snapshot.warnings).toEqual([])
    expect(snapshot.unavailableSiteIds).toEqual([])
    expect(snapshot.statuses).toHaveLength(sites.length)
  })

  it('接続情報が未設定のときも、模擬データのまま注記を出さない', async () => {
    const snapshot = await fetchSnapshot(sites, now, json({ configured: false }))
    expect(snapshot.live).toBe(false)
    expect(snapshot.source).toBeNull()
    expect(snapshot.warnings).toEqual([])
  })

  it('取得できたときは実データを出し、返ってこなかった発電所に模擬データを混ぜない', async () => {
    const snapshot = await fetchSnapshot(sites, now, json({
      configured: true,
      source: 'FusionSolar',
      fetchedAt: '2026-12-08T09:00:30.000Z',
      statuses: [{ siteId: 'S-05', outputKw: null, level: '要対応', alert: 'PCS停止', alertAt: '2026-12-08T08:18:00.000Z' }],
      warnings: ['FusionSolarの発電所IDが未設定です：S-08'],
    }))

    expect(snapshot.live).toBe(true)
    expect(snapshot.source).toBe('FusionSolar')
    expect(snapshot.fetchedAt).toBe('2026-12-08T09:00:30.000Z')
    expect(snapshot.statuses[at('S-05')]).toEqual({ siteId: 'S-05', outputKw: null, level: '要対応', alert: 'PCS停止', alertAt: '2026-12-08T08:18:00.000Z' })

    // 返ってこなかった発電所は「取得なし」。模擬データの S-08 のアラームが残っていないことを確かめる。
    expect(snapshot.unavailableSiteIds).toEqual(siteIds.filter(siteId => siteId !== 'S-05'))
    expect(snapshot.statuses[at('S-08')]).toEqual({ siteId: 'S-08', outputKw: null, level: '正常', alert: null, alertAt: null })
    expect(snapshot.statuses.filter(status => status.alert !== null)).toHaveLength(1)
  })

  it('取得に失敗したときは全部を取得なしにし、模擬データで埋めない', async () => {
    const snapshot = await fetchSnapshot(sites, now, json({
      configured: true,
      source: 'FusionSolar',
      statuses: [],
      warnings: [],
      error: 'FusionSolarの認証に失敗しました。APIユーザー名（userName）とシステムコード（systemCode）を確認してください。',
    }))

    expect(snapshot.live).toBe(true)
    expect(snapshot.warnings).toEqual(['FusionSolarの認証に失敗しました。APIユーザー名（userName）とシステムコード（systemCode）を確認してください。'])
    expect(snapshot.unavailableSiteIds).toEqual(siteIds)
    expect(snapshot.statuses.every(status => status.alert === null && status.outputKw === null)).toBe(true)
  })

  it('取得元が発電所一覧（sites）を返したときは、その一覧と状態をそのまま使う', async () => {
    const remote = [{ siteId: 'NE=1', name: '高崎市 発電所A', area: '高崎市', address: '群馬県高崎市', capacityKw: 49.5, monitoringSystem: 'FusionSolar' }]
    const snapshot = await fetchSnapshot(sites, now, json({
      configured: true,
      source: 'FusionSolar',
      fetchedAt: '2026-12-08T09:00:30.000Z',
      sites: remote,
      statuses: [{ siteId: 'NE=1', outputKw: null, level: '正常', alert: null, alertAt: null }],
      warnings: [],
    }))
    expect(snapshot.live).toBe(true)
    expect(snapshot.remoteSites).toEqual(remote)
    expect(snapshot.statuses).toEqual([{ siteId: 'NE=1', outputKw: null, level: '正常', alert: null, alertAt: null }])
    expect(snapshot.unavailableSiteIds).toEqual([])
  })
})
