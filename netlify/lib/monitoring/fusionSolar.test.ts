// 架空の資格情報とスタブ応答で、ログイン → 発電所一覧 → アラーム取得までの契約を確認する。
// 実際のFusionSolarへは接続しない。実アカウントでの疎通は資格情報の受領後に別途行う。

import { describe, expect, it } from 'vitest'
import { FusionSolarSource, extractArea, parseSiteMap, type FusionSolarConfig } from './fusionSolar'
import { SourceError } from './types'

const config: FusionSolarConfig = {
  baseUrl: 'https://demo.fusionsolar.example/',
  userName: 'kauelu_api_demo',
  systemCode: 'demo-system-code-0000',
  siteMap: { 'S-05': 'NE=DEMO05', 'S-08': 'NE=DEMO08' },
}

const now = new Date('2026-12-08T09:00:00.000Z')
const ok = (body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json', ...headers } })

type Call = { url: string; body: unknown; token?: string }

// 既定の筋書き：S-05 に重大アラーム1件、S-08 は復旧済みのみ。
function stub(overrides: { login?: () => Response; stations?: () => Response; alarms?: () => Response; kpis?: () => Response } = {}) {
  const calls: Call[] = []
  const fetchImpl = async (url: string, init?: { headers?: Record<string, string>; body?: string }) => {
    calls.push({ url, body: init?.body ? JSON.parse(init.body) : null, token: init?.headers?.['XSRF-TOKEN'] })
    if (url.endsWith('/thirdData/login')) {
      return overrides.login?.() ?? ok({ success: true, failCode: 0 }, { 'XSRF-TOKEN': 'token-1' })
    }
    if (url.endsWith('/thirdData/stations')) {
      return overrides.stations?.() ?? ok({ success: true, data: { list: [{ plantCode: 'NE=DEMO05' }, { plantCode: 'NE=DEMO08' }], pageCount: 1 } })
    }
    if (url.endsWith('/thirdData/getAlarmList')) {
      return overrides.alarms?.() ?? ok({
        success: true,
        data: [
          { stationCode: 'NE=DEMO05', alarmName: 'PCS-4 停止（系統過電圧）', lev: 1, status: 1, raiseTime: Date.parse('2026-12-08T08:18:00.000Z') },
          { stationCode: 'NE=DEMO08', alarmName: '復旧済みの通信断', lev: 3, status: 2, raiseTime: Date.parse('2026-12-07T10:00:00.000Z') },
        ],
      })
    }
    if (url.endsWith('/thirdData/getStationRealKpi')) {
      return overrides.kpis?.() ?? ok({
        success: true,
        data: [
          { stationCode: 'NE=DEMO05', dataItemMap: { day_power: 12.4, month_power: 1850.5, real_health_state: 2 } },
          { stationCode: 'NE=DEMO08', dataItemMap: { day_power: 34.8, month_power: 2410.2, real_health_state: 3 } },
        ],
      })
    }
    throw new Error('想定外の呼び出し: ' + url)
  }
  return { calls, fetchImpl }
}

describe('FusionSolarSource', () => {
  it('ログインから共通形式のスナップショットまで通る', async () => {
    const { calls, fetchImpl } = stub()
    const snapshot = await new FusionSolarSource(config, fetchImpl).snapshot(['S-05', 'S-08'], now)

    expect(snapshot.source).toBe('FusionSolar')
    expect(snapshot.fetchedAt).toBe(now.toISOString())
    expect(snapshot.statuses).toEqual([
      { siteId: 'S-05', outputKw: null, dayKwh: 12.4, monthKwh: 1850.5, level: '要対応', alert: 'PCS-4 停止（系統過電圧）', alertAt: '2026-12-08T08:18:00.000Z' },
      { siteId: 'S-08', outputKw: null, dayKwh: 34.8, monthKwh: 2410.2, level: '正常', alert: null, alertAt: null },
    ])

    // 手順書どおりのパラメータ名で呼ぶ（username / password は誤り）。
    expect(calls[0].url).toBe('https://demo.fusionsolar.example/thirdData/login')
    expect(calls[0].body).toEqual({ userName: 'kauelu_api_demo', systemCode: 'demo-system-code-0000' })
    // 以降の呼び出しにはヘッダーでトークンを付ける。
    expect(calls[1].token).toBe('token-1')
    expect(calls[2].body).toMatchObject({ stationCodes: 'NE=DEMO05,NE=DEMO08' })
  })

  it('瞬時出力は取得せず null にする。常に出る警告は足さない', async () => {
    const { fetchImpl } = stub()
    const snapshot = await new FusionSolarSource(config, fetchImpl).snapshot(['S-05'], now)
    expect(snapshot.statuses.every(status => status.outputKw === null)).toBe(true)
    // 毎回出る警告は読み飛ばされ、本当の失敗が埋もれる。仕様としての「取れない」は出力欄の「—」で伝える。
    expect(snapshot.warnings).toEqual([])
  })

  it('アラームを遡る期間は既定7日。環境変数で変えられる', async () => {
    const { calls, fetchImpl } = stub()
    await new FusionSolarSource(config, fetchImpl).snapshot(['S-05'], now)
    const body = calls.find(call => call.url.endsWith('/thirdData/getAlarmList'))!.body as { beginTime: number; endTime: number }
    expect(body.endTime - body.beginTime).toBe(7 * 24 * 60 * 60 * 1000)

    const { calls: shortCalls, fetchImpl: shortFetch } = stub()
    await new FusionSolarSource({ ...config, lookbackHours: 48 }, shortFetch).snapshot(['S-05'], now)
    const shortBody = shortCalls.find(call => call.url.endsWith('/thirdData/getAlarmList'))!.body as { beginTime: number; endTime: number }
    expect(shortBody.endTime - shortBody.beginTime).toBe(48 * 60 * 60 * 1000)
  })

  it('復旧済み（status 2）のアラームは候補にしない', async () => {
    const { fetchImpl } = stub()
    const snapshot = await new FusionSolarSource(config, fetchImpl).snapshot(['S-08'], now)
    expect(snapshot.statuses).toEqual([{ siteId: 'S-08', outputKw: null, dayKwh: 34.8, monthKwh: 2410.2, level: '正常', alert: null, alertAt: null }])
  })

  it('同じ発電所に複数あるときは重いアラームを採る', async () => {
    const { fetchImpl } = stub({
      alarms: () => ok({
        success: true,
        data: [
          { stationCode: 'NE=DEMO05', alarmName: '軽微な通信断', lev: 4, status: 1, raiseTime: Date.parse('2026-12-08T08:50:00.000Z') },
          { stationCode: 'NE=DEMO05', alarmName: 'PCS停止', lev: 1, status: 1, raiseTime: Date.parse('2026-12-08T08:10:00.000Z') },
        ],
      }),
    })
    const snapshot = await new FusionSolarSource(config, fetchImpl).snapshot(['S-05'], now)
    expect(snapshot.statuses[0]).toMatchObject({ level: '要対応', alert: 'PCS停止' })
  })

  it('対応付けの無い発電所と、一覧に無い発電所を警告に出す', async () => {
    const { fetchImpl } = stub({ stations: () => ok({ success: true, data: { list: [{ plantCode: 'NE=DEMO05' }], pageCount: 1 } }) })
    const source = new FusionSolarSource(config, fetchImpl)
    const snapshot = await source.snapshot(['S-05', 'S-08', 'S-01'], now)

    expect(snapshot.warnings).toContain('FusionSolarの発電所IDが未設定です：S-01')
    expect(snapshot.warnings).toContain('FusionSolarの発電所一覧に見つかりません：S-08')
    expect(snapshot.statuses.map(status => status.siteId)).toEqual(['S-05'])
  })

  it('認証失敗は原因が分かる日本語で返す', async () => {
    const { fetchImpl } = stub({ login: () => ok({ success: false, failCode: 20400 }) })
    await expect(new FusionSolarSource(config, fetchImpl).snapshot(['S-05'], now))
      .rejects.toThrow('FusionSolarの認証に失敗しました。APIユーザー名（userName）とシステムコード（systemCode）を確認してください。')
  })

  it('呼び出し上限の超過は再実行できるものとして扱う', async () => {
    const { fetchImpl } = stub({ alarms: () => ok({ success: false, failCode: 407 }) })
    const error = await new FusionSolarSource(config, fetchImpl).snapshot(['S-05'], now).catch(value => value)
    expect(error).toBeInstanceOf(SourceError)
    expect((error as SourceError).retryable).toBe(true)
    expect((error as SourceError).message).toContain('呼び出し回数の上限')
  })

  it('セッション切れのときは一度だけ再ログインして続ける', async () => {
    let alarmCalls = 0
    const { calls, fetchImpl } = stub({
      alarms: () => {
        alarmCalls += 1
        return alarmCalls === 1
          ? ok({ success: false, failCode: 305 })
          : ok({ success: true, data: [{ stationCode: 'NE=DEMO05', alarmName: '通信断', lev: 2, status: 1, raiseTime: Date.parse('2026-12-08T08:30:00.000Z') }] })
      },
    })
    const snapshot = await new FusionSolarSource(config, fetchImpl).snapshot(['S-05'], now)

    expect(snapshot.statuses[0]).toMatchObject({ level: '要対応', alert: '通信断' })
    expect(calls.filter(call => call.url.endsWith('/thirdData/login'))).toHaveLength(2)
  })

  it('トークンは有効な間だけ使い回す', async () => {
    const { calls, fetchImpl } = stub()
    const source = new FusionSolarSource(config, fetchImpl)
    await source.snapshot(['S-05'], now)
    await source.snapshot(['S-05'], new Date(now.getTime() + 10 * 60 * 1000))
    expect(calls.filter(call => call.url.endsWith('/thirdData/login'))).toHaveLength(1)

    // 有効期限（30分）を過ぎたら取り直す。
    await source.snapshot(['S-05'], new Date(now.getTime() + 31 * 60 * 1000))
    expect(calls.filter(call => call.url.endsWith('/thirdData/login'))).toHaveLength(2)
  })

  it('対応付け（siteMap）が未指定のときは、APIアカウントに紐づく全発電所とアラームを取り込む', async () => {
    const { calls, fetchImpl } = stub({
      stations: () => ok({
        success: true,
        data: {
          list: [
            { plantCode: 'NE=DEMO05', plantName: '高崎市 第5発電所', plantAddress: '群馬県高崎市新保町', capacity: 49.5, gridConnectionDate: '2021-11-24T18:02:19+09:00' },
            { plantCode: 'NE=DEMO08', plantName: '甘楽発電所', plantAddress: '日本', capacity: 49, gridConnectionDate: '2020-11-18T00:00:00+09:00' },
          ],
          pageCount: 1,
        },
      }),
    })
    const snapshot = await new FusionSolarSource({ ...config, siteMap: {} }, fetchImpl).snapshot(['S-05'], now)
    expect(calls).toHaveLength(4)
    expect(snapshot.warnings).toEqual([])
    expect(snapshot.sites).toEqual([
      { siteId: 'NE=DEMO05', name: '高崎市 第5発電所', area: '高崎市', address: '群馬県高崎市新保町', capacityKw: 49.5, gridConnectedOn: '2021-11-24', monitoringSystem: 'FusionSolar' },
      { siteId: 'NE=DEMO08', name: '甘楽発電所', area: 'その他', address: '所在地未登録', capacityKw: 49, gridConnectedOn: '2020-11-18', monitoringSystem: 'FusionSolar' },
    ])
    expect(snapshot.statuses).toEqual([
      { siteId: 'NE=DEMO05', outputKw: null, dayKwh: 12.4, monthKwh: 1850.5, level: '要対応', alert: 'PCS-4 停止（系統過電圧）', alertAt: '2026-12-08T08:18:00.000Z' },
      { siteId: 'NE=DEMO08', outputKw: null, dayKwh: 34.8, monthKwh: 2410.2, level: '正常', alert: null, alertAt: null },
    ])
  })

  it('siteMap があり対象発電所が1件も紐付いていないときはAPIを呼ばない', async () => {
    const { calls, fetchImpl } = stub()
    const snapshot = await new FusionSolarSource(config, fetchImpl).snapshot(['S-01'], now)
    expect(calls).toHaveLength(0)
    expect(snapshot.statuses).toEqual([])
    expect(snapshot.warnings).toContain('FusionSolarの発電所IDが未設定です：S-01')
  })
})

describe('extractArea', () => {
  it('住所・発電所名から市区町村や都道府県を抜き出す', () => {
    expect(extractArea('A発電所', '群馬県伊勢崎市境上武士')).toBe('伊勢崎市')
    expect(extractArea('伊勢崎市 第2発電所', '群馬県')).toBe('伊勢崎市')
    expect(extractArea('新里町新川発電所', '日本')).toBe('新里町')
    expect(extractArea('B発電所', '群馬県')).toBe('群馬県')
    expect(extractArea('C発電所', '日本')).toBe('その他')
  })
})

describe('parseSiteMap', () => {
  it('plantCode に含まれる = を壊さずに読む', () => {
    expect(parseSiteMap('S-01=NE=1234, S-02=NE=5678')).toEqual({ 'S-01': 'NE=1234', 'S-02': 'NE=5678' })
  })

  it('空や壊れた指定は読み飛ばす', () => {
    expect(parseSiteMap('')).toEqual({})
    expect(parseSiteMap('S-01, =NE=1, S-02=NE=2')).toEqual({ 'S-02': 'NE=2' })
  })
})
