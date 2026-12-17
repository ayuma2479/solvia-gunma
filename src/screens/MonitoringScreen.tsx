import { useMemo, useState } from 'react'
import { formatNumber, formatQuantity, formatShortDate, formatTime } from '../logic/format'
import { useMonitoring } from '../services/monitoringService'
import type { Inspection, MonitoringRemoteSite, MonitoringSnapshot, MonitoringStatus, RepairCase, Site } from '../types'

type SiteState = '要対応' | '要確認' | '修繕対応中' | '正常' | '取得なし'
const stateOrder: SiteState[] = ['要対応', '要確認', '修繕対応中', '取得なし', '正常']
// 集計に出すのは運用上の状態だけ。取得なしは件数ではなく、カードと警告欄で伝える。
const summaryStates: SiteState[] = ['要対応', '要確認', '修繕対応中', '正常']
const stateTone: Record<SiteState, string> = { 要対応: 'red', 要確認: 'amber', 修繕対応中: 'blue', 正常: 'green', 取得なし: 'grey' }
const areaOrder = ['渋川市', '前橋市', '高崎市', '伊勢崎市', '沼田市']
const areaRank = (area: string) => {
  const index = areaOrder.indexOf(area)
  return index === -1 ? areaOrder.length : index
}

export function MonitoringScreen({ sites, inspections, repairCases, snapshot: externalSnapshot, onOpenKarte, onRegisterIncident }: { sites: Site[]; inspections: Inspection[]; repairCases: RepairCase[]; snapshot?: MonitoringSnapshot; onOpenKarte: (siteId: string, remoteSite?: MonitoringRemoteSite) => void; onRegisterIncident: (monitor: MonitoringStatus, remoteSite?: MonitoringRemoteSite) => void }) {
  const now = useMemo(() => new Date(), [])
  const fallback = useMonitoring(externalSnapshot ? [] : sites, now)
  const snapshot = externalSnapshot ?? fallback
  const displaySites: (Site | MonitoringRemoteSite)[] = snapshot.remoteSites ?? sites
  const rows = useMemo(() => {
    return displaySites.map(site => {
      const monitor = snapshot.statuses.find(item => item.siteId === site.siteId) ?? { siteId: site.siteId, outputKw: null, level: '正常' as const, alert: null, alertAt: null }
      const openRepair = repairCases.find(item => item.siteId === site.siteId && item.status !== '完了')
      const unavailable = snapshot.unavailableSiteIds.includes(site.siteId)
      const state: SiteState = unavailable ? '取得なし' : monitor.level !== '正常' ? monitor.level : openRepair ? '修繕対応中' : '正常'
      const next = inspections.filter(item => item.siteId === site.siteId && item.status !== '完了').sort((a, b) => a.scheduledOn.localeCompare(b.scheduledOn))[0]
      const remote = snapshot.remoteSites ? site as MonitoringRemoteSite : undefined
      return { site, remote, monitor, openRepair, state, next }
    }).sort((a, b) => stateOrder.indexOf(a.state) - stateOrder.indexOf(b.state) || areaRank(a.site.area) - areaRank(b.site.area) || a.site.area.localeCompare(b.site.area, 'ja') || a.site.name.localeCompare(b.site.name, 'ja'))
  }, [displaySites, inspections, repairCases, snapshot])
  const [query, setQuery] = useState('')
  const [attentionOnly, setAttentionOnly] = useState(false)
  const search = query.trim().normalize('NFKC').toLowerCase()
  const visible = rows.filter(({ site, state }) => `${site.name} ${site.area} ${site.address} ${site.monitoringSystem}`.normalize('NFKC').toLowerCase().includes(search) && (!attentionOnly || state === '要対応' || state === '要確認'))
  const count = (state: SiteState) => rows.filter(row => row.state === state).length

  return <div className="page" data-testid="monitoring-screen">
    <div className="page-heading"><div><h1>統合監視</h1><p>監視システムをまたいで、発電所の状態と対応中の案件をまとめて確認します。</p></div><span className="page-meta" data-testid="monitoring-source">{snapshot.source ? `${snapshot.source} · ` : ''}{formatTime(snapshot.fetchedAt)} 取得</span></div>
    {snapshot.warnings.length > 0 && <div className="panel alert-fail" role="status" data-testid="monitoring-warnings">
      <strong>取得できていない情報があります</strong>
      <ul>{snapshot.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
    </div>}
    <section className="summary-strip monitoring-metrics" aria-label="発電所の状態">
      {summaryStates.map(state => <div key={state} className={state === '要対応' && count(state) ? 'is-alert' : ''}><span>{state === '正常' ? '正常稼働' : state}</span><strong>{count(state)}{state === '正常' && <small> / {summaryStates.reduce((total, item) => total + count(item), 0)}</small>}</strong></div>)}
    </section>
    <section aria-label="発電所一覧">
      <div className="monitoring-heading"><h2>発電所</h2><span className="text-muted">{formatNumber(visible.length)}件を表示</span></div>
      <div className="monitoring-filters"><label className="monitoring-search"><span>発電所を検索</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="発電所名・所在地・監視システム" /></label><button className={`button button-${attentionOnly ? 'primary' : 'secondary'}`} aria-pressed={attentionOnly} onClick={() => setAttentionOnly(!attentionOnly)}>要確認・要対応のみ</button></div>
      <div className="monitoring-grid">{visible.map(({ site, remote, monitor, openRepair, state, next }) => <article className="panel monitoring-card" key={site.siteId} data-testid="monitoring-row" data-state={state}>
        <div className="monitoring-card-top"><span>{site.area}</span><span className={`status status-${stateTone[state]}`}><i />{state}</span></div>
        <h3>{site.name}</h3><p className="text-muted">{site.monitoringSystem}</p>
        <div className="monitoring-output"><span>{monitor.outputKw === null && monitor.dayKwh != null ? '本日発電量 / 容量' : '現在出力 / 容量'}</span><strong>{monitor.outputKw !== null ? formatNumber(monitor.outputKw, 1) : monitor.dayKwh != null ? formatQuantity(monitor.dayKwh, 'kWh', 1) : '—'} / {formatQuantity(site.capacityKw, 'kW', 1)}</strong></div>
        <div className="monitoring-alert">{state === '取得なし' ? <span className="text-muted">状態を取得できていません</span> : monitor.alert ? <><span className={state === '要対応' ? 'text-fail' : ''}>{monitor.alert}</span>{monitor.alertAt && <small>{formatTime(monitor.alertAt)} 受信</small>}</> : openRepair ? <><span>{openRepair.title}</span><small>修繕：{openRepair.status}</small></> : <><span className="text-muted">アラームなし</span>{monitor.monthKwh != null && <small>今月発電量：{formatQuantity(monitor.monthKwh, 'kWh', 1)}</small>}</>}</div>
        <p className="monitoring-next">次回点検：{next ? <>{formatShortDate(next.scheduledOn, now)} · {next.status}</> : '予定なし'}</p>
        {monitor.alert && <button className="button button-primary" onClick={() => onRegisterIncident(monitor, remote)}>不具合対応台帳へ</button>}<button className="button button-secondary" onClick={() => onOpenKarte(site.siteId, remote)}>発電所カルテ</button>
      </article>)}</div>
      {!visible.length && <div className="panel empty-state" role="status">該当する発電所がありません。検索条件を変更してください。</div>}
    </section>
  </div>
}
