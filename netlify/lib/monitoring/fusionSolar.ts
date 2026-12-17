// FusionSolar（Huawei SmartPVMS）Northbound API のアダプタ。
//
// 呼び出しの仕様は社内手順書「FusionSolar APIアカウント発行手順」（2026-11-26）に合わせている。
//   ログイン     POST /thirdData/login        userName / systemCode → レスポンスヘッダー XSRF-TOKEN（有効期限30分）
//   発電所一覧   POST /thirdData/stations     pageNo（1ページ最大100件）
//   発生中アラーム POST /thirdData/getAlarmList stationCodes / beginTime / endTime（ミリ秒）
//
// 呼び出し回数はAPIアカウント単位で制限される。アラーム取得は30分に「発電所数÷100（切り上げ）」回程度のため、
// 取得間隔は30分を既定にする。秒単位の即時性は前提にしない。

import { SourceError, type MonitoringLevel, type MonitoringSource, type SourceSite, type SourceSnapshot, type SourceStatus } from './types'

export interface FusionSolarConfig {
  // 管理システムのドメイン（例 https://intl.fusionsolar.huawei.com）。末尾のスラッシュは付けても付けなくてもよい。
  baseUrl: string
  userName: string
  systemCode: string
  // SOLVIAの発電所ID → FusionSolarの plantCode。発電所一覧に出てこないIDは取得できないものとして警告に出す。
  siteMap: Record<string, string>
  // アラームを遡る時間。未指定なら7日。
  lookbackHours?: number
}

// 1回のアラーム取得で渡せる stationCodes の件数。発電所一覧の1ページ上限に合わせる。
const CHUNK = 100
// アラームを遡って取得する時間。
// getAlarmList の beginTime/endTime が「発生時刻で絞る」仕様の場合、これより前に出て
// まだ続いているアラーム（週末から止まりっぱなしのPCSなど）が落ちる。
// 実アカウントでの疎通確認時に、発生時刻で絞るのか期間内に発生中のものを返すのかを確かめるまで、
// 既定を長めの7日にし、環境変数で変えられるようにしておく。
const DEFAULT_LOOKBACK_HOURS = 24 * 7
// XSRF-TOKEN の有効期限は30分。期限ぎりぎりでの失敗を避けて短めに使い回す。
const TOKEN_TTL_MS = 25 * 60 * 1000

type Json = Record<string, unknown>
type FetchLike = (input: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<Response>

const record = (value: unknown): Json | null => (value && typeof value === 'object' && !Array.isArray(value) ? value as Json : null)
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const num = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value)
  return null
}

// 手順書の「うまくいかないとき」に対応する。failCode はログインにも各APIにも返る。
function describeFailure(failCode: number | null, message: string): SourceError {
  if (failCode === 20400) return new SourceError('FusionSolarの認証に失敗しました。APIユーザー名（userName）とシステムコード（systemCode）を確認してください。')
  if (failCode === 407) return new SourceError('FusionSolarの呼び出し回数の上限を超えました。取得間隔をあけて再実行します。', true)
  if (failCode === 429) return new SourceError('FusionSolar側が混み合っています。1分以上あけて再実行します。', true)
  if (failCode === 305 || failCode === 401) return new SourceError('FusionSolarのセッションが切れました。再ログインします。', true)
  const suffix = message ? `（${message}）` : failCode === null ? '' : `（failCode: ${failCode}）`
  return new SourceError(`FusionSolarの呼び出しに失敗しました${suffix}`)
}

// アラームの重大度。FusionSolarの lev は 1=重大 2=重要 3=軽微 4=警告。
const levelOf = (lev: number | null): MonitoringLevel => (lev === 1 || lev === 2 ? '要対応' : '要確認')

type StationRow = { plantCode: string; name: string; address: string; capacityKw: number; gridConnectedOn?: string }
type StationKpi = { dayKwh: number | null; monthKwh: number | null; healthState: number | null }

// 所在地や発電所名から市区町村（または都道府県）を抜き出す。
export function extractArea(name: string, address: string): string {
  const withoutPref = address.replace(/^(?:北海道|(?:東京|京都|大阪)[都府]|.{2,3}県)/, '')
  const fromAddr = withoutPref.match(/^(?:[^市区町村]+?郡)?([^0-9\s]+?[市区町村])/)
  if (fromAddr?.[1]) return fromAddr[1]
  const fromName = name.match(/^(?:北海道|(?:東京|京都|大阪)[都府]|.{2,3}県)?(?:[^市区町村\d\s]+?郡)?([^\d\s、,]+?[市区町村])/)
  if (fromName?.[1]) return fromName[1]
  const pref = address.match(/^(北海道|(?:東京|京都|大阪)[都府]|.{2,3}県)/)
  if (pref?.[1]) return pref[1]
  return 'その他'
}

export class FusionSolarSource implements MonitoringSource {
  readonly name = 'FusionSolar'
  private readonly baseUrl: string
  private token: { value: string; expiresAt: number } | null = null

  constructor(private readonly config: FusionSolarConfig, private readonly fetchImpl: FetchLike = fetch) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, '')
  }

  private async login(now: Date): Promise<string> {
    const response = await this.fetchImpl(`${this.baseUrl}/thirdData/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userName: this.config.userName, systemCode: this.config.systemCode }),
    })
    // 手順書どおり、トークンは本文ではなくレスポンスヘッダーに入る。
    const value = response.headers.get('XSRF-TOKEN') ?? response.headers.get('xsrf-token')
    const body = record(await response.json().catch(() => null))
    if (!value || body?.success !== true) throw describeFailure(num(body?.failCode), text(body?.message))
    this.token = { value, expiresAt: now.getTime() + TOKEN_TTL_MS }
    return value
  }

  private async token_(now: Date): Promise<string> {
    if (this.token && this.token.expiresAt > now.getTime()) return this.token.value
    return this.login(now)
  }

  // 認証切れだけは一度だけ再ログインして通す。それ以外は呼び出し元へ返す。
  private async call(path: string, payload: Json, now: Date, retried = false): Promise<Json> {
    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'XSRF-TOKEN': await this.token_(now) },
      body: JSON.stringify(payload),
    })
    const body = record(await response.json().catch(() => null))
    if (body?.success === true) return body
    const failure = describeFailure(num(body?.failCode), text(body?.message))
    if (!retried && failure.retryable && num(body?.failCode) !== 407 && num(body?.failCode) !== 429) {
      this.token = null
      return this.call(path, payload, now, true)
    }
    throw failure
  }

  // 発電所一覧。1ページ最大100件。
  private async stations(now: Date): Promise<StationRow[]> {
    const found: StationRow[] = []
    const seen = new Set<string>()
    for (let pageNo = 1; pageNo <= 50; pageNo += 1) {
      const body = await this.call('/thirdData/stations', { pageNo }, now)
      const data = record(body.data)
      const rows = list(data?.list)
      for (const raw of rows) {
        const row = record(raw)
        const plantCode = text(row?.plantCode)
        if (!plantCode || seen.has(plantCode)) continue
        seen.add(plantCode)
        const rawDate = text(row?.gridConnectionDate)
        const dateMatch = rawDate.match(/^\d{4}-\d{2}-\d{2}/)
        found.push({
          plantCode,
          name: text(row?.plantName) || plantCode,
          address: text(row?.plantAddress),
          capacityKw: num(row?.capacity) ?? 0,
          ...(dateMatch ? { gridConnectedOn: dateMatch[0] } : {}),
        })
      }
      const pageCount = num(data?.pageCount) ?? 1
      if (rows.length === 0 || pageNo >= pageCount) break
    }
    return found
  }

  private async alarms(codes: string[], now: Date): Promise<Map<string, SourceStatus>> {
    const found = new Map<string, SourceStatus>()
    for (let index = 0; index < codes.length; index += CHUNK) {
      const chunk = codes.slice(index, index + CHUNK)
      const lookbackMs = (this.config.lookbackHours ?? DEFAULT_LOOKBACK_HOURS) * 60 * 60 * 1000
      const body = await this.call('/thirdData/getAlarmList', {
        stationCodes: chunk.join(','),
        beginTime: now.getTime() - lookbackMs,
        endTime: now.getTime(),
        language: 'ja_JP',
      }, now)
      for (const row of list(body.data)) {
        const alarm = record(row)
        if (!alarm) continue
        // status 2 は復旧済み。発生中のものだけを候補にする。
        if (num(alarm.status) === 2) continue
        const code = text(alarm.stationCode)
        const raisedMs = num(alarm.raiseTime)
        const entry: SourceStatus = {
          siteId: code,
          outputKw: null,
          level: levelOf(num(alarm.lev)),
          alert: text(alarm.alarmName) || '名称不明のアラーム',
          alertAt: raisedMs === null ? null : new Date(raisedMs).toISOString(),
        }
        const previous = found.get(code)
        // 同じ発電所に複数出ているときは、重い方を、同じ重さなら新しい方を採る。
        if (!previous
          || (previous.level === '要確認' && entry.level === '要対応')
          || (previous.level === entry.level && (entry.alertAt ?? '') > (previous.alertAt ?? ''))) {
          found.set(code, entry)
        }
      }
    }
    return found
  }

  // 発電所ごとのリアルタイム発電量（当日・当月kWh）と稼働状態（1=通信断, 2=故障, 3=正常）。
  private async realKpis(codes: string[], now: Date): Promise<Map<string, StationKpi>> {
    const found = new Map<string, StationKpi>()
    for (let index = 0; index < codes.length; index += CHUNK) {
      const chunk = codes.slice(index, index + CHUNK)
      const body = await this.call('/thirdData/getStationRealKpi', { stationCodes: chunk.join(',') }, now)
      for (const raw of list(body.data)) {
        const row = record(raw)
        const code = text(row?.stationCode)
        const map = record(row?.dataItemMap)
        if (!code || !map) continue
        found.set(code, {
          dayKwh: num(map.day_power),
          monthKwh: num(map.month_power),
          healthState: num(map.real_health_state),
        })
      }
    }
    return found
  }

  private buildStatus(siteId: string, code: string, byCode: Map<string, SourceStatus>, kpis: Map<string, StationKpi>): SourceStatus {
    const alarm = byCode.get(code)
    const kpi = kpis.get(code)
    const power = kpi ? { dayKwh: kpi.dayKwh, monthKwh: kpi.monthKwh } : {}
    if (alarm) return { ...alarm, ...power, siteId }
    if (kpi?.healthState === 2) return { siteId, outputKw: null, ...power, level: '要対応', alert: '設備異常（FusionSolar状態検知）', alertAt: null }
    if (kpi?.healthState === 1) return { siteId, outputKw: null, ...power, level: '要確認', alert: '通信断（FusionSolar状態検知）', alertAt: null }
    return { siteId, outputKw: null, ...power, level: '正常', alert: null, alertAt: null }
  }

  async snapshot(siteIds: string[], now: Date): Promise<SourceSnapshot> {
    const warnings: string[] = []
    const hasSiteMap = Object.keys(this.config.siteMap).length > 0

    // FUSIONSOLAR_SITE_MAP が未指定のときは、APIアカウントに紐づく全発電所をそのまま一覧として返す。
    if (!hasSiteMap) {
      const plants = await this.stations(now)
      const codes = plants.map(plant => plant.plantCode)
      const byCode = codes.length > 0 ? await this.alarms(codes, now) : new Map<string, SourceStatus>()
      const kpis = codes.length > 0 ? await this.realKpis(codes, now) : new Map<string, StationKpi>()
      const sites: SourceSite[] = plants.map(plant => ({
        siteId: plant.plantCode,
        name: plant.name,
        area: extractArea(plant.name, plant.address),
        address: plant.address && plant.address !== '日本' ? plant.address : '所在地未登録',
        capacityKw: plant.capacityKw,
        ...(plant.gridConnectedOn ? { gridConnectedOn: plant.gridConnectedOn } : {}),
        monitoringSystem: this.name,
      }))
      const statuses = plants.map<SourceStatus>(plant => this.buildStatus(plant.plantCode, plant.plantCode, byCode, kpis))
      return { source: this.name, fetchedAt: now.toISOString(), sites, statuses, warnings }
    }

    const mapped = siteIds.filter(siteId => this.config.siteMap[siteId])
    const unmapped = siteIds.filter(siteId => !this.config.siteMap[siteId])
    if (unmapped.length) warnings.push(`FusionSolarの発電所IDが未設定です：${unmapped.join('、')}`)

    if (mapped.length === 0) {
      return { source: this.name, fetchedAt: now.toISOString(), statuses: [], warnings }
    }

    const known = new Set((await this.stations(now)).map(plant => plant.plantCode))
    const live = mapped.filter(siteId => known.has(this.config.siteMap[siteId]))
    const missing = mapped.filter(siteId => !known.has(this.config.siteMap[siteId]))
    if (missing.length) warnings.push(`FusionSolarの発電所一覧に見つかりません：${missing.join('、')}`)

    const liveCodes = live.map(siteId => this.config.siteMap[siteId])
    const byCode = liveCodes.length > 0 ? await this.alarms(liveCodes, now) : new Map<string, SourceStatus>()
    const kpis = liveCodes.length > 0 ? await this.realKpis(liveCodes, now) : new Map<string, StationKpi>()
    const statuses = live.map<SourceStatus>(siteId => this.buildStatus(siteId, this.config.siteMap[siteId], byCode, kpis))

    return { source: this.name, fetchedAt: now.toISOString(), statuses, warnings }
  }
}

// 環境変数の siteMap は "S-01=NE=1234,S-02=NE=5678" の形で渡す。plantCode 自体に = を含みうるので最初の = だけで区切る。
export function parseSiteMap(raw: string): Record<string, string> {
  const map: Record<string, string> = {}
  for (const pair of raw.split(',')) {
    const trimmed = pair.trim()
    if (!trimmed) continue
    const at = trimmed.indexOf('=')
    if (at <= 0) continue
    const siteId = trimmed.slice(0, at).trim()
    const plantCode = trimmed.slice(at + 1).trim()
    if (siteId && plantCode) map[siteId] = plantCode
  }
  return map
}
