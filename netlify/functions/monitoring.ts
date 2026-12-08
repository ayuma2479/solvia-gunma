// 統合監視のスナップショットを返す。資格情報はこの関数の中だけで扱い、応答にも含めない。
//
// 取得に失敗した場合もHTTP 200で返し、理由を payload の error に入れる。
// 画面側は「取れなかったこと」を出す必要があるため、通信エラーと取得失敗を区別できるようにしている。

import { configuredSource, refreshIntervalMs } from '../lib/monitoring/config'
import { SourceError } from '../lib/monitoring/types'

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })

export default async (request: Request) => {
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405)

  const source = configuredSource()
  if (!source) {
    return json({
      configured: false,
      reason: '遠隔監視システムの接続情報が設定されていません。デモ用の模擬データを表示しています。',
      refreshIntervalMs,
    })
  }

  const siteIds = (new URL(request.url).searchParams.get('siteIds') ?? '').split(',').map(value => value.trim()).filter(Boolean)
  if (siteIds.length === 0) return json({ error: '発電所IDが指定されていません' }, 400)

  const now = new Date()
  try {
    const snapshot = await source.snapshot(siteIds, now)
    return json({ configured: true, refreshIntervalMs, ...snapshot })
  } catch (error) {
    const message = error instanceof SourceError ? error.message
      : `${source.name}への接続に失敗しました。ネットワークと接続先の設定を確認してください。`
    return json({
      configured: true,
      source: source.name,
      fetchedAt: now.toISOString(),
      statuses: [],
      warnings: [],
      error: message,
      refreshIntervalMs,
    })
  }
}
