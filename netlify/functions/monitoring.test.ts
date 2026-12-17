// 取得結果のキャッシュを確認する。ここが効かないと、統合監視を開いた人数ぶんだけ
// FusionSolarのログイン（10分に5回が上限）を叩くことになる。
//
// Netlify Blobs と fetch を差し替えて、関数 → config → アダプタ → Blobs の経路を通しで動かす。

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const store = { get: vi.fn(), setJSON: vi.fn() }
vi.mock('@netlify/blobs', () => ({ getStore: () => store }))

const siteIds = ['S-01', 'S-05']
const url = (ids = siteIds) => `https://example.test/.netlify/functions/monitoring?siteIds=${ids.join(',')}`

const ok = (body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json', ...headers } })

// S-05 に発生中のアラーム1件。S-01 は紐付けていない。
function stubFusionSolar() {
  const calls: string[] = []
  const fetchImpl = vi.fn(async (input: string) => {
    calls.push(input)
    if (input.endsWith('/thirdData/login')) return ok({ success: true, failCode: 0 }, { 'XSRF-TOKEN': 'token-1' })
    if (input.endsWith('/thirdData/stations')) return ok({ success: true, data: { list: [{ plantCode: 'NE=DEMO05' }], pageCount: 1 } })
    if (input.endsWith('/thirdData/getAlarmList')) {
      return ok({ success: true, data: [{ stationCode: 'NE=DEMO05', alarmName: 'PCS停止', lev: 1, status: 1, raiseTime: Date.now() - 600_000 }] })
    }
    if (input.endsWith('/thirdData/getStationRealKpi')) {
      return ok({ success: true, data: [{ stationCode: 'NE=DEMO05', dataItemMap: { day_power: 15.2, month_power: 1920.4, real_health_state: 2 } }] })
    }
    throw new Error('想定外の呼び出し: ' + input)
  })
  vi.stubGlobal('fetch', fetchImpl)
  return { calls, fetchImpl }
}

function configure() {
  vi.stubEnv('FUSIONSOLAR_BASE_URL', 'https://demo.fusionsolar.example')
  vi.stubEnv('FUSIONSOLAR_USERNAME', 'kauelu_api_demo')
  vi.stubEnv('FUSIONSOLAR_SYSTEM_CODE', 'demo-system-code-0000')
  vi.stubEnv('FUSIONSOLAR_SITE_MAP', 'S-05=NE=DEMO05')
}

// 取得元はモジュールの読み込み時に組み立てられるので、環境変数を決めてから読み込む。
async function handler() {
  vi.resetModules()
  return (await import('./monitoring')).default
}

beforeEach(() => {
  store.get.mockReset().mockResolvedValue(null)
  store.setJSON.mockReset().mockResolvedValue(undefined)
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

describe('monitoring function', () => {
  it('接続情報が未設定なら configured:false だけを返し、理由は返さない', async () => {
    const body = await (await handler())(new Request(url())).then(response => response.json())
    // 理由を返すと画面に出てしまい、AGENTS.md「デモの前提」に反する。
    expect(body).toEqual({ configured: false })
    expect(store.get).not.toHaveBeenCalled()
  })

  it('初回は取得しに行き、結果を保存する', async () => {
    configure()
    const { fetchImpl } = stubFusionSolar()
    const body = await (await handler())(new Request(url())).then(response => response.json())

    expect(body.configured).toBe(true)
    expect(body.source).toBe('FusionSolar')
    expect(body.statuses).toEqual([{ siteId: 'S-05', outputKw: null, dayKwh: 15.2, monthKwh: 1920.4, level: '要対応', alert: 'PCS停止', alertAt: expect.any(String) }])
    expect(body.warnings).toContain('FusionSolarの発電所IDが未設定です：S-01')
    expect(fetchImpl).toHaveBeenCalled()

    const [key, saved] = store.setJSON.mock.calls[0]
    expect(key).toContain('FusionSolar')
    expect(saved.snapshot.source).toBe('FusionSolar')
    expect(saved.storedAt).toBeTypeOf('number')
  })

  it('取得間隔の内側ならキャッシュを返し、FusionSolarを叩かない', async () => {
    configure()
    const { fetchImpl } = stubFusionSolar()
    store.get.mockResolvedValue({
      snapshot: { source: 'FusionSolar', fetchedAt: '2026-12-08T09:00:00.000Z', statuses: [], warnings: [] },
      storedAt: Date.now() - 60_000,
    })

    const body = await (await handler())(new Request(url())).then(response => response.json())

    expect(body).toMatchObject({ configured: true, source: 'FusionSolar', fetchedAt: '2026-12-08T09:00:00.000Z' })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(store.setJSON).not.toHaveBeenCalled()
  })

  it('取得間隔を過ぎていたら取り直す', async () => {
    configure()
    const { fetchImpl } = stubFusionSolar()
    store.get.mockResolvedValue({
      snapshot: { source: 'FusionSolar', fetchedAt: '2026-12-08T08:00:00.000Z', statuses: [], warnings: [] },
      storedAt: Date.now() - 31 * 60 * 1000,
    })

    await (await handler())(new Request(url()))
    expect(fetchImpl).toHaveBeenCalled()
    expect(store.setJSON).toHaveBeenCalled()
  })

  it('同じ発電所なら順番が違ってもキャッシュを共有する', async () => {
    configure()
    stubFusionSolar()
    await (await handler())(new Request(url(['S-01', 'S-05'])))
    const firstKey = store.setJSON.mock.calls[0][0]

    store.setJSON.mockClear()
    stubFusionSolar()
    await (await handler())(new Request(url(['S-05', 'S-01'])))
    expect(store.setJSON.mock.calls[0][0]).toBe(firstKey)
  })

  it('失敗も覚えて、取得間隔の内側では叩き直さない', async () => {
    configure()
    vi.stubGlobal('fetch', vi.fn(async () => ok({ success: false, failCode: 20400 })))
    const body = await (await handler())(new Request(url())).then(response => response.json())

    expect(body.configured).toBe(true)
    expect(body.error).toContain('FusionSolarの認証に失敗しました')
    expect(body.statuses).toEqual([])

    const saved = store.setJSON.mock.calls[0][1]
    expect(saved.error).toContain('FusionSolarの認証に失敗しました')

    // 保存された失敗は、次のリクエストでそのまま返る（連続で叩かない）。
    store.get.mockResolvedValue({ ...saved, storedAt: Date.now() - 60_000 })
    const retryFetch = vi.fn()
    vi.stubGlobal('fetch', retryFetch)
    const second = await (await handler())(new Request(url())).then(response => response.json())
    expect(second.error).toContain('FusionSolarの認証に失敗しました')
    expect(retryFetch).not.toHaveBeenCalled()
  })

  it('Blobsが読めなくても取得は続ける', async () => {
    configure()
    const { fetchImpl } = stubFusionSolar()
    store.get.mockRejectedValue(new Error('blobs down'))
    store.setJSON.mockRejectedValue(new Error('blobs down'))

    const response = await (await handler())(new Request(url()))
    expect(response.status).toBe(200)
    expect((await response.json()).statuses).toHaveLength(1)
    expect(fetchImpl).toHaveBeenCalled()
  })

  it('発電所IDの指定がない・多すぎるときは断る', async () => {
    configure()
    stubFusionSolar()
    const run = await handler()

    expect((await run(new Request('https://example.test/.netlify/functions/monitoring'))).status).toBe(400)
    const many = Array.from({ length: 201 }, (_, index) => `S-${index}`)
    expect((await run(new Request(url(many)))).status).toBe(400)
  })

  it('GET以外は受け付けない', async () => {
    const response = await (await handler())(new Request(url(), { method: 'POST' }))
    expect(response.status).toBe(405)
  })
})
