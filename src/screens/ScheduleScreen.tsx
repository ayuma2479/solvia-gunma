import { ClipboardCheck, Plus, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { InspectionStatusChip, ReportReviewStatusChip } from '../components/ui'
import { toDateString } from '../logic/dates'
import { formatDateTime, formatMonth, formatQuantity, formatShortDate } from '../logic/format'
import { findingCount, previousInspection } from '../logic/history'
import { reportProgress } from '../logic/reportWorkflow'
import type { Area, Inspection, ReportReview, Site } from '../types'

type Row = { inspection: Inspection; site: Site; previous?: Inspection }
export type NewInspectionInput = { siteId: string; scheduledOn: string; inspector: string; kind: '定期点検' | '駆けつけ点検'; owner?: string }

// 今月の点検をエリアごとにまとめる（近い発電所を同じ日にまとめて回る運用に合わせる）。エリアは訪問日の早い順。
export function ScheduleScreen({ sites, inspections, reviews, onOpenReview, onOpen, onReset, onCreate }: { sites: Site[]; inspections: Inspection[]; reviews: ReportReview[]; onOpenReview: (reviewId: string) => void; onOpen: (inspectionId: string) => void; onReset: () => void; onCreate?: (input: NewInspectionInput) => void }) {
  const today = useMemo(() => new Date(), [])
  const todayStr = useMemo(() => toDateString(today), [today])
  const [adding, setAdding] = useState(false)
  const [siteId, setSiteId] = useState(sites[0]?.siteId ?? '')
  const [scheduledOn, setScheduledOn] = useState(todayStr)
  const [inspector, setInspector] = useState('点検担当')
  const [kind, setKind] = useState<'定期点検' | '駆けつけ点検'>('定期点検')
  const [owner, setOwner] = useState('')

  useEffect(() => {
    if (!sites.some(site => site.siteId === siteId)) setSiteId(sites[0]?.siteId ?? '')
  }, [sites, siteId])

  const groups = useMemo(() => {
    const month = todayStr.slice(0, 7)
    const rows: Row[] = inspections.filter(inspection => inspection.scheduledOn.startsWith(month) || (inspection.scheduledOn < month && inspection.status !== '完了')).flatMap(inspection => {
      const site = sites.find(item => item.siteId === inspection.siteId)
      return site ? [{ inspection, site, previous: previousInspection(inspections, inspection) }] : []
    })
    const byArea = new Map<Area, Row[]>()
    for (const row of [...rows].sort((a, b) => a.inspection.scheduledOn.localeCompare(b.inspection.scheduledOn) || a.site.name.localeCompare(b.site.name, 'ja'))) byArea.set(row.site.area, [...(byArea.get(row.site.area) ?? []), row])
    return [...byArea.entries()].map(([area, items]) => ({ area, items, dates: [...new Set(items.map(item => item.inspection.scheduledOn))] }))
  }, [sites, inspections, todayStr])
  // 来月以降の予定（点検を完了すると1年後の予定がここに加わる）
  const upcoming = useMemo(() => {
    const monthEnd = toDateString(new Date(today.getFullYear(), today.getMonth() + 1, 0))
    return inspections.filter(inspection => inspection.scheduledOn > monthEnd).sort((a, b) => a.scheduledOn.localeCompare(b.scheduledOn)).flatMap(inspection => {
      const site = sites.find(item => item.siteId === inspection.siteId)
      return site ? [{ inspection, site }] : []
    })
  }, [sites, inspections, today])
  const all = groups.flatMap(group => group.items)
  const count = (statuses: Inspection['status'][]) => all.filter(row => statuses.includes(row.inspection.status)).length

  return <div className="page" data-testid="schedule-screen">
    <div className="page-heading">
      <div><h1>点検予定</h1><p>{formatMonth(today)}時点の定期・駆けつけ点検をエリアごとに確認します。</p></div>
      <div className="heading-actions">
        {onCreate && sites.length > 0 && <button className="button button-primary" onClick={() => setAdding(!adding)} data-testid="add-inspection-toggle"><Plus />点検予定を作成</button>}
        <button className="button button-secondary" onClick={onReset} data-testid="reset-data"><RotateCcw />初期状態に戻す</button>
      </div>
    </div>

    {adding && onCreate && <section className="panel" data-testid="create-inspection-panel">
      <header className="panel-header"><h2>新規点検予定の登録</h2></header>
      <form className="repair-form" onSubmit={event => {
        event.preventDefault()
        if (!siteId || !scheduledOn || !inspector.trim()) return
        onCreate({ siteId, scheduledOn, inspector: inspector.trim(), kind, ...(owner.trim() ? { owner: owner.trim() } : {}) })
        setOwner('')
        setAdding(false)
      }}>
        <label className="review-input"><span>発電所</span><select value={siteId} onChange={event => setSiteId(event.target.value)} data-testid="create-inspection-site">{sites.map(site => <option key={site.siteId} value={site.siteId}>{site.name}（{formatQuantity(site.capacityKw, 'kW', 1)}）</option>)}</select></label>
        <label className="review-input"><span>点検種別</span><select value={kind} onChange={event => setKind(event.target.value as '定期点検' | '駆けつけ点検')}><option value="定期点検">定期点検</option><option value="駆けつけ点検">駆けつけ点検</option></select></label>
        <label className="review-input"><span>点検予定日</span><input required type="date" value={scheduledOn} onChange={event => setScheduledOn(event.target.value)} data-testid="create-inspection-date" /></label>
        <label className="review-input"><span>点検担当者</span><input required value={inspector} onChange={event => setInspector(event.target.value)} data-testid="create-inspection-inspector" /></label>
        <label className="review-input"><span>お客様名（任意・報告書の宛名）</span><input value={owner} onChange={event => setOwner(event.target.value)} placeholder="後から報告書画面でも編集できます" /></label>
        <div className="heading-actions">
          <button type="submit" className="button button-primary" disabled={!siteId || !scheduledOn || !inspector.trim()} data-testid="create-inspection-submit">予定を登録する</button>
          <button type="button" className="button button-secondary" onClick={() => setAdding(false)}>キャンセル</button>
        </div>
      </form>
    </section>}

    {all.length || upcoming.length ? <>
      <section className="summary-strip schedule-summary" aria-label="今月の点検の状況">
        <div><span>今月の点検</span><strong>{all.length}</strong></div>
        <div><span>未依頼</span><strong>{count(['未依頼'])}</strong></div>
        <div><span>依頼済み・点検中</span><strong>{count(['依頼済み', '点検中'])}</strong></div>
        <div><span>報告書の作成・確認中</span><strong>{count(['提出済み', '報告書作成済み'])}</strong></div>
        <div><span>完了</span><strong>{count(['完了'])}</strong></div>
      </section>
      {groups.map(group => <section className="panel schedule-group" key={group.area} data-testid="schedule-area">
        <header className="panel-header"><h2>{group.area}</h2><span className="panel-count">{group.dates.map(date => formatShortDate(date, today)).join('・')}</span><span className="panel-count">{group.items.length}件</span></header>
        <div className="schedule-table-scroll"><table className="data-table">
          <thead><tr><th>点検日</th><th>発電所</th><th className="numeric">容量</th><th>前回点検</th><th>前回の指摘</th><th>点検の状態</th><th>報告書チェック</th></tr></thead>
          <tbody>{group.items.map(({ inspection, site, previous }) => {
            const findings = findingCount(previous)
            const review = reviews.find(item => item.inspection.inspectionId === inspection.inspectionId)
            const progress = reportProgress(inspection, site, review)
            return <tr key={inspection.inspectionId} data-testid="schedule-row">
              <td className="numeric-cell">{formatShortDate(inspection.scheduledOn, today)}</td>
              <td><button className="link-button" onClick={() => onOpen(inspection.inspectionId)} data-testid={`open-${site.siteId}`}>{site.name}</button><small>{inspection.kind === '駆けつけ点検' ? '駆けつけ点検 · ' : ''}{site.address.replace('群馬県', '')}</small></td>
              <td className="numeric">{formatQuantity(site.capacityKw, 'kW', 1)}</td>
              <td className="numeric-cell">{previous ? formatShortDate(previous.inspectedOn ?? previous.scheduledOn, today) : <span className="text-muted">初回</span>}</td>
              <td>{findings ? <span className="text-caution">あり（{findings}件）</span> : <span className="text-muted">なし</span>}</td>
              <td><InspectionStatusChip status={inspection.status} /></td>
              <td data-testid="schedule-report-status">{progress ? <>{review ? <button className="report-status-link" onClick={() => onOpenReview(review.reviewId)} aria-label={`${site.name}の報告書チェックを開く`}><ReportReviewStatusChip status={progress} /></button> : <ReportReviewStatusChip status={progress} />}{progress === '承認済み' && review?.reviewedAt && <small>{review.reviewedBy}<br />{formatDateTime(review.reviewedAt)}</small>}{progress === '差し戻し' && <small>報告書の修正が必要</small>}</> : <span className="text-muted">—</span>}</td>
            </tr>
          })}</tbody>
        </table></div>
      </section>)}
      {upcoming.length > 0 && <section className="panel schedule-group schedule-upcoming" data-testid="schedule-upcoming">
        <header className="panel-header"><h2>来月以降の予定</h2><span className="panel-count">{upcoming.length}件</span></header>
        <div className="schedule-table-scroll"><table className="data-table">
          <thead><tr><th>予定日</th><th>発電所</th><th className="numeric">容量</th><th>エリア</th><th>前回点検</th><th>ステータス</th></tr></thead>
          <tbody>{upcoming.map(({ inspection, site }) => {
            const previous = previousInspection(inspections, inspection)
            return <tr key={inspection.inspectionId} data-testid="upcoming-row">
              <td className="numeric-cell">{formatShortDate(inspection.scheduledOn, today)}</td>
              <td><button className="link-button" onClick={() => onOpen(inspection.inspectionId)}>{site.name}</button>{inspection.kind === '駆けつけ点検' && <small>駆けつけ点検</small>}</td>
              <td className="numeric">{formatQuantity(site.capacityKw, 'kW', 1)}</td>
              <td>{site.area}</td>
              <td className="numeric-cell">{previous ? formatShortDate(previous.inspectedOn ?? previous.scheduledOn, today) : '—'}</td>
              <td><InspectionStatusChip status={inspection.status} /></td>
            </tr>
          })}</tbody>
        </table></div>
      </section>}
    </> : <section className="panel empty-state" data-testid="schedule-empty">
      <ClipboardCheck size={28} />
      <strong>今月の点検予定はありません</strong>
      <span>{onCreate && sites.length > 0 ? '右上の「点検予定を作成」から、発電所と予定日を選んで点検を開始できます。' : '来月以降の予定は台帳からも確認できます。'}</span>
    </section>}
  </div>
}
