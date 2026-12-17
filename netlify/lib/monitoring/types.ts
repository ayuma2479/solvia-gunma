// 遠隔監視システムから取り込むときの共通形式。
// GEF O&M業務支援システム 開発要件メモ（2026-12-07）A「遠隔監視・異常判断」の方針に合わせ、
// 取得元をアダプタとして切り離す。API仕様が変わっても、この契約の実装を差し替えるだけで済むようにする。

export type MonitoringLevel = '要対応' | '要確認' | '正常'

// 発電所1件の状態。src/types.ts の MonitoringStatus と同じ形にする。
export interface SourceStatus {
  siteId: string
  // 瞬時出力(kW)。取得元が返さないときは null にして画面に「—」を出す。0では埋めない（停止と見分けがつかなくなる）。
  outputKw: number | null
  // 当日・当月の積算発電量(kWh)。発電所単位のリアルタイムKPIで取得できる場合に入れる。
  dayKwh?: number | null
  monthKwh?: number | null
  level: MonitoringLevel
  alert: string | null
  alertAt: string | null
}

// 取得元から発電所一覧ごと取り込むときの基本情報（FUSIONSOLAR_SITE_MAP 未指定時など）。
export interface SourceSite {
  siteId: string
  name: string
  area: string
  address: string
  capacityKw: number
  gridConnectedOn?: string
  monitoringSystem: string
}

export interface SourceSnapshot {
  // 取得元の名前。どこから来た値かを画面に出すために使う。
  source: string
  // 取得時刻(ISO8601)。遅延が分かるよう画面に出す。
  fetchedAt: string
  statuses: SourceStatus[]
  // 取得元から発電所一覧を直接取り込んだ場合の発電所メタデータ。
  sites?: SourceSite[]
  // 取得できなかったもの・欠けているものを日本語で入れる。隠さずに画面へ出す。
  warnings: string[]
}

export interface MonitoringSource {
  readonly name: string
  // siteIds は SOLVIA 側の発電所ID。取得元のIDへの対応付けはアダプタが持つ。
  snapshot(siteIds: string[], now: Date): Promise<SourceSnapshot>
}

// 取得元の呼び出しが失敗したことを表す。理由はそのまま画面に出すので日本語で書く。
export class SourceError extends Error {
  constructor(message: string, readonly retryable = false) {
    super(message)
    this.name = 'SourceError'
  }
}
