// MOCK: 「デモ入力」ボタンで一括入力するシナリオ値（SDD 6.4）。
// アレイB 1段目5列目のモジュール割れから浸水し、その段を担当するPCS-2 回路2の絶縁抵抗が0.3MΩまで低下した、という筋書き。
import { defaultVisualResult } from '../config/visualItems'
import { judgeMeasurements, measurementKey } from '../logic/judge'
import type { Finding, Inspection, InspectionPhoto, Site } from '../types'
import { sampleMeasurementRaws, seededRandom } from './seed'
import { scenarioPhotoUrl } from './scenarioPhoto'
export { scenarioPhotoUrl } from './scenarioPhoto'

export const scenarioCircuitId = 'PCS-2/回路2'
export const scenarioPanel = { arrayId: 'B', row: 1, col: 5 }
const insulationKey = measurementKey('DC絶縁抵抗', 'PCS-2', scenarioCircuitId)

export const scenarioPhotoId = (inspectionId: string) => `PH-${inspectionId}-PANEL`
export const scenarioPhotos = (inspectionId: string): InspectionPhoto[] => [{ photoId: scenarioPhotoId(inspectionId), inspectionItemId: 'AR-01', equipmentId: `${scenarioPanel.arrayId}-${scenarioPanel.row}-${scenarioPanel.col}`, photoType: 'モジュール表面ガラスの割れ', takenAt: new Date().toISOString(), url: scenarioPhotoUrl }]

export function applyScenario(inspection: Inspection, site: Site, previous?: Pick<Inspection, 'measurements'>): Inspection {
  const weather = inspection.weather ?? '晴れ'
  const allCircuits = site.pcs.flatMap(pcs => pcs.circuits.map(circuit => ({ pcsId: pcs.pcsId, circuit })))
  const defaultTarget = allCircuits.find(item => item.circuit.circuitId === scenarioCircuitId)
    ?? allCircuits[Math.min(3, Math.max(0, allCircuits.length - 1))]
  const targetPcsId = defaultTarget?.pcsId ?? 'PCS-1'
  const targetCircuitId = defaultTarget?.circuit.circuitId ?? scenarioCircuitId
  const targetArray = site.arrays.find(item => item.arrayId === (defaultTarget?.circuit.arrayId ?? scenarioPanel.arrayId)) ?? site.arrays[0]
  const targetRow = defaultTarget?.circuit.rows[0] ?? 1
  const targetCol = targetArray ? Math.min(scenarioPanel.col, targetArray.cols) : 1
  const targetKey = measurementKey('DC絶縁抵抗', targetPcsId, targetCircuitId)
  const targetArrayLabel = targetArray?.label ?? `アレイ${scenarioPanel.arrayId}`

  const raws = sampleMeasurementRaws(site, seededRandom(`scenario-${site.siteId}`), { [targetKey]: '0.3' })
  const photoId = scenarioPhotoId(inspection.inspectionId)
  const commentText = `${targetArrayLabel} ${targetRow}段目${targetCol}列目のモジュール表面ガラスに割れ`
  const visual = inspection.visual.map(entry => entry.itemId === 'AR-01'
    ? { ...entry, result: '×' as const, comment: commentText, photoIds: [photoId] }
    : { ...entry, result: entry.result ?? defaultVisualResult(entry.itemId) })
  const panels = [{ row: targetRow, col: targetCol }]
  const arrayId = targetArray?.arrayId ?? scenarioPanel.arrayId
  const findings: Finding[] = [
    { findingId: `F-${inspection.inspectionId}-PANEL`, source: 'visual', refKey: 'AR-01', arrayId, panels, circuitId: targetCircuitId, comment: 'モジュール表面ガラスの割れ（雨水が入りやすい状態）', photoIds: [photoId] },
    { findingId: `F-${inspection.inspectionId}-INSULATION`, source: 'measurement', refKey: targetKey, arrayId, panels, circuitId: targetCircuitId, comment: '回路の切り分けで、割れたモジュールの系統に低下を確認', photoIds: [photoId] },
  ]
  // 先に手入力された欄は残す（デモ当日、数値を2〜3個打ってもらってから残りを埋めるため）。筋書きの欄だけは上書きする。
  const measurements = judgeMeasurements(inspection.measurements.map(entry => ({ ...entry, raw: entry.key === targetKey ? raws[entry.key] : entry.raw || raws[entry.key] })), site, weather, previous?.measurements)
  return { ...inspection, weather, visual, measurements, findings: [...inspection.findings.filter(finding => !findings.some(item => item.refKey === finding.refKey)), ...findings] }
}
