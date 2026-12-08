// 統合監視のスナップショットを返す。資格情報はこの関数の中だけで扱い、応答にも含めない。
//
// 取得結果は Netlify Blobs に置いて、取得間隔（既定30分）の間は使い回す。
// FusionSolarの呼び出し回数はAPIアカウント単位で数えられ、ログインは10分に5回が上限のため、
// リクエストごとに取りに行くと、画面を開いた人数ぶんだけ上限に当たる。
// 再ログインで前のトークンが無効になる仕様もあり、同時アクセスでトークンを潰し合う恐れもある。
//
// 取得に失敗した場合もHTTP 200で返し、理由を payload の error に入れる。
// 画面側は「取れなかったこと」を出す必要があるため、通信エラーと取得失敗を区別できるようにしている。

import { getStore } from '@netlify/blobs'
import { configuredSource, refreshIntervalMs } from '../lib/monitoring/config'
import { SourceError, type SourceSnapshot } from '../lib/monitoring/types'

// 1リクエストで問い合わせられる発電所の数。無制限にすると、外から大量に投げられたときに
// FusionSolarの呼び出し回数を使い切られる。
const MAX_SITES = 200

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })

type Cached = { snapshot: SourceSnapshot; error?: string; storedAt: number }

// 取得元はモジュールの外に置いて、温まっているインスタンスの間はトークンのキャッシュを効かせる。
// 環境変数は実行中に変わらないので、1回組み立てれば足りる。
const source = configuredSource()

export default async (request: Request) => {
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405)

  if (!source) {
    // 画面はこれまでどおり模擬データを出す。理由は返さない（UIに出すとデモの注記になるため）。
    return json({ configured: false })
  }

  const siteIds = (new URL(request.url).searchParams.get('siteIds') ?? '').split(',').map(value => value.trim()).filter(Boolean)
  if (siteIds.length === 0) return json({ error: '発電所IDが指定されていません' }, 400)
  if (siteIds.length > MAX_SITES) return json({ error: `一度に指定できる発電所は${MAX_SITES}件までです` }, 400)

  const store = getStore({ name: 'monitoring-snapshot', consistency: 'strong' })
  const key = `snapshot-${source.name}-${[...siteIds].sort().join(',')}`
  const now = new Date()

  // 取得間隔の内側なら、前回の結果をそのまま返す。失敗も同じ間隔だけ覚えて、連続で叩きに行かない。
  const cached = await store.get(key, { type: 'json', consistency: 'strong' }).catch(() => null) as Cached | null
  if (cached && now.getTime() - cached.storedAt < refreshIntervalMs) {
    return json({ configured: true, ...cached.snapshot, ...(cached.error ? { error: cached.error } : {}) })
  }

  try {
    const snapshot = await source.snapshot(siteIds, now)
    await store.setJSON(key, { snapshot, storedAt: now.getTime() } satisfies Cached).catch(() => undefined)
    return json({ configured: true, ...snapshot })
  } catch (error) {
    const message = error instanceof SourceError ? error.message
      : `${source.name}への接続に失敗しました。ネットワークと接続先の設定を確認してください。`
    const snapshot: SourceSnapshot = { source: source.name, fetchedAt: now.toISOString(), statuses: [], warnings: [] }
    await store.setJSON(key, { snapshot, error: message, storedAt: now.getTime() } satisfies Cached).catch(() => undefined)
    return json({ configured: true, ...snapshot, error: message })
  }
}
