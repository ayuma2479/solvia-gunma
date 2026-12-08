// 取得元の切り替えと、取れなかったときの見せ方を確認する。
// 「取れていない」ことを隠して模擬データを実データのように見せない、という一点を守る。

import { describe, expect, it } from 'vitest'
import { createSeed } from '../mock/seed'
import { fetchSnapshot } from './monitoringService'

const now = new Date('2026-12-08T09:00:00.000Z')
const sites = createSeed(now).sites
const json = (body: unknown) => async () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

describe('fetchSnapshot', () => {
  it('Functionsに繋がらないときは模擬データを出し、実データだとは言わない', async () => {
    const snapshot = await fetchSnapshot(sites, now, async () => { throw new Error('offline') })
    expect(snapshot.live).toBe(false)
    expect(snapshot.source).toBe('デモ用の模擬データ')
    expect(snapshot.statuses).toHaveLength(sites.length)
  })

  it('接続情報が未設定のときは、その理由を画面に出す', async () => {
    const snapshot = await fetchSnapshot(sites, now, json({ configured: false, reason: '遠隔監視システムの接続情報が設定されていません。デモ用の模擬データを表示しています。' }))
    expect(snapshot.live).toBe(false)
    expect(snapshot.warnings).toEqual(['遠隔監視システムの接続情報が設定されていません。デモ用の模擬データを表示しています。'])
  })

  it('取得できた発電所だけ差し替え、返ってこなかった分は模擬データのまま残す', async () => {
    const fallbackFor = (siteId: string) => sites.findIndex(site => site.siteId === siteId)
    const snapshot = await fetchSnapshot(sites, now, json({
      configured: true,
      source: 'FusionSolar',
      fetchedAt: '2026-12-08T09:00:30.000Z',
      statuses: [{ siteId: 'S-05', outputKw: null, level: '要対応', alert: 'PCS停止', alertAt: '2026-12-08T08:18:00.000Z' }],
      warnings: ['FusionSolarの発電所一覧に見つかりません：S-08'],
    }))

    expect(snapshot.live).toBe(true)
    expect(snapshot.source).toBe('FusionSolar')
    expect(snapshot.fetchedAt).toBe('2026-12-08T09:00:30.000Z')
    expect(snapshot.statuses).toHaveLength(sites.length)
    expect(snapshot.statuses[fallbackFor('S-05')]).toEqual({ siteId: 'S-05', outputKw: null, level: '要対応', alert: 'PCS停止', alertAt: '2026-12-08T08:18:00.000Z' })
    // 取得対象外だった発電所は模擬データの値が残る
    expect(snapshot.statuses[fallbackFor('S-01')].siteId).toBe('S-01')
    expect(snapshot.warnings).toEqual(['FusionSolarの発電所一覧に見つかりません：S-08'])
  })

  it('取得に失敗したときは、模擬データであることと理由の両方を出す', async () => {
    const snapshot = await fetchSnapshot(sites, now, json({
      configured: true,
      source: 'FusionSolar',
      statuses: [],
      warnings: [],
      error: 'FusionSolarの認証に失敗しました。APIユーザー名・パスワードを確認してください。',
    }))

    expect(snapshot.live).toBe(false)
    expect(snapshot.source).toContain('取得できず、模擬データを表示')
    expect(snapshot.warnings).toEqual(['FusionSolarの認証に失敗しました。APIユーザー名・パスワードを確認してください。'])
    expect(snapshot.statuses).toHaveLength(sites.length)
  })
})
