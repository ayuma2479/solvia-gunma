import type { VisualCategory, VisualItemDef } from '../types'

// 日常目視点検検査レポート（太陽光発電システム保守点検ガイドライン準拠）の6設備・37項目。
export const visualItems: VisualItemDef[] = [
  { itemId: 'EN-01', category: '周囲環境', title: '地盤崩落、擁壁の倒壊、土砂流入・流出', criterion: '地盤崩落、擁壁の倒壊、土砂の流入・流出がないこと', icon: 'terrain' },
  { itemId: 'EN-02', category: '周囲環境', title: '柵・塀・標識などの損壊や機器の盗難', criterion: '柵・塀・標識に損壊がなく、機器の盗難がないこと', icon: 'fence' },
  { itemId: 'EN-03', category: '周囲環境', title: '入口の施錠', criterion: '入口が確実に施錠されていること', icon: 'lock' },
  { itemId: 'EN-04', category: '周囲環境', title: 'その他特記事項', criterion: '周囲環境に関するその他の特記事項', icon: 'note', defaultResult: '該当なし' },

  { itemId: 'AR-01', category: '太陽電池アレイ・基礎・架台', title: 'モジュール表面の汚れ及び破損', criterion: '著しい汚れ、ガラスの割れ・破損・変色がないこと', icon: 'module' },
  { itemId: 'AR-02', category: '太陽電池アレイ・基礎・架台', title: 'モジュールフレームの破損及び変形', criterion: 'モジュールフレームに破損・変形がないこと', icon: 'frame' },
  { itemId: 'AR-03', category: '太陽電池アレイ・基礎・架台', title: 'モジュール裏面の傷、破損、ジャンクションBOXの不良', criterion: 'バックシートの傷・焦げ・破損、ジャンクションBOXの不良がないこと', icon: 'module-back' },
  { itemId: 'AR-04', category: '太陽電池アレイ・基礎・架台', title: '配線および電線管の損傷・劣化・断線', criterion: '配線・電線管に損傷、劣化、断線、垂れ下がりがないこと', icon: 'cable' },
  { itemId: 'AR-05', category: '太陽電池アレイ・基礎・架台', title: '架台・基礎のひずみ、損傷、ひび、変形、腐食', criterion: '架台・基礎にひずみ、損傷、ひび、変形、腐食がないこと', icon: 'mount' },
  { itemId: 'AR-06', category: '太陽電池アレイ・基礎・架台', title: '基礎架台の沈降・不陸・地際腐食の有無', criterion: '基礎・架台に沈降、不陸、地際腐食がないこと', icon: 'foundation' },
  { itemId: 'AR-07', category: '太陽電池アレイ・基礎・架台', title: '架台固定ボルトの緩み・脱落', criterion: '架台固定ボルト・金具に緩み・脱落がないこと', icon: 'bolt' },
  { itemId: 'AR-08', category: '太陽電池アレイ・基礎・架台', title: '影の影響', criterion: '周囲の樹木・構造物等による発電に影響する影がないこと', icon: 'shade' },
  { itemId: 'AR-09', category: '太陽電池アレイ・基礎・架台', title: '雑草・植生の影響', criterion: '発電や保守に影響する雑草・植生の繁茂がないこと', icon: 'surroundings' },
  { itemId: 'AR-10', category: '太陽電池アレイ・基礎・架台', title: '屋根葺材の破損（屋根設置のみ）', criterion: '屋根葺材に破損・雨漏り跡がないこと（地上設置は該当なし）', icon: 'roof', defaultResult: '該当なし' },
  { itemId: 'AR-11', category: '太陽電池アレイ・基礎・架台', title: 'その他の特記事項', criterion: '太陽電池アレイ・基礎・架台に関するその他の特記事項', icon: 'note', defaultResult: '該当なし' },

  { itemId: 'JB-01', category: '接続箱・集電箱', title: '外箱の腐食・さび・傷及びその他損傷', criterion: '外箱に腐食、さび、傷、その他の損傷がないこと', icon: 'box' },
  { itemId: 'JB-02', category: '接続箱・集電箱', title: '扉の開閉及び施錠', criterion: '扉の開閉に支障がなく、確実に施錠されていること', icon: 'lock' },
  { itemId: 'JB-03', category: '接続箱・集電箱', title: '内部の状態（雨水・害虫・小動物・破損・変形・汚れ等）', criterion: '内部に雨水・害虫・小動物の侵入、破損・変形・汚れがないこと', icon: 'box-inside' },
  { itemId: 'JB-04', category: '接続箱・集電箱', title: '配線・電線管の損傷・腐食・劣化・発熱', criterion: '配線・電線管に損傷、腐食、劣化、発熱がないこと', icon: 'cable' },
  { itemId: 'JB-05', category: '接続箱・集電箱', title: '防水処理（パテ埋め）', criterion: '配線貫通部の防水処理（パテ埋め）に隙間・劣化がないこと', icon: 'seal' },
  { itemId: 'JB-06', category: '接続箱・集電箱', title: '内部機器の脱落・損傷（SPD含む）', criterion: '開閉器・SPD等の内部機器に脱落・損傷・劣化表示がないこと', icon: 'spd' },
  { itemId: 'JB-07', category: '接続箱・集電箱', title: '端子台・ねじの緩み・脱落', criterion: '端子台・ねじに緩み、脱落、変色がないこと', icon: 'terminal' },
  { itemId: 'JB-08', category: '接続箱・集電箱', title: 'その他特記事項', criterion: '接続箱・集電箱に関するその他の特記事項', icon: 'note', defaultResult: '該当なし' },

  { itemId: 'PC-01', category: 'パワコン（接続箱機能付き含）', title: '外箱の腐食・さび・傷及びその他損傷', criterion: '外箱に腐食、さび、傷、その他の損傷がないこと', icon: 'pcs' },
  { itemId: 'PC-02', category: 'パワコン（接続箱機能付き含）', title: '内部の状態（雨水・害虫・小動物・破損・変形・汚れ等）', criterion: '内部に雨水・害虫・小動物の侵入、破損・変形・汚れがないこと', icon: 'box-inside' },
  { itemId: 'PC-03', category: 'パワコン（接続箱機能付き含）', title: '異音・異臭・過熱', criterion: '運転中に異音、異臭、過熱がないこと', icon: 'noise' },
  { itemId: 'PC-04', category: 'パワコン（接続箱機能付き含）', title: '配線・電線管の損傷・腐食・劣化', criterion: '配線・電線管に損傷、腐食、劣化がないこと', icon: 'pcs-wire' },
  { itemId: 'PC-05', category: 'パワコン（接続箱機能付き含）', title: '防水処理（パテ埋め）', criterion: '配線引込部の防水処理（パテ埋め）に隙間・劣化がないこと', icon: 'seal' },
  { itemId: 'PC-06', category: 'パワコン（接続箱機能付き含）', title: '端子台・ねじの緩み・脱落', criterion: '端子台・ねじに緩み、脱落、変色がないこと', icon: 'terminal' },
  { itemId: 'PC-07', category: 'パワコン（接続箱機能付き含）', title: '通気確認（通気孔、換気フィルタなど）', criterion: '通気孔がふさがれておらず、換気フィルタに目詰まりがないこと', icon: 'vent' },
  { itemId: 'PC-08', category: 'パワコン（接続箱機能付き含）', title: '接地線損傷・接続端子の緩み等', criterion: '接地線に損傷がなく、接続端子に緩み・外れがないこと', icon: 'ground' },
  { itemId: 'PC-09', category: 'パワコン（接続箱機能付き含）', title: '表示部の異常表示', criterion: '表示部にエラー・異常表示がないこと', icon: 'display' },
  { itemId: 'PC-10', category: 'パワコン（接続箱機能付き含）', title: '発電状況', criterion: '日射に応じた正常な発電・運転状態であること', icon: 'meter' },
  { itemId: 'PC-11', category: 'パワコン（接続箱機能付き含）', title: 'その他特記事項', criterion: 'パワコンに関するその他の特記事項', icon: 'note', defaultResult: '該当なし' },

  { itemId: 'RM-01', category: '遠隔監視', title: '破損・腐食・さび及びその他損傷', criterion: '遠隔監視装置・収納箱・通信機器に破損・腐食・さびがないこと', icon: 'remote' },
  { itemId: 'RM-02', category: '遠隔監視', title: 'その他特記事項', criterion: '遠隔監視に関するその他の特記事項', icon: 'note', defaultResult: '該当なし' },

  { itemId: 'OT-01', category: 'その他', title: 'その他特記事項', criterion: '発電所全体に関するその他の特記事項', icon: 'note', defaultResult: '該当なし' },
]

export const visualCategories: VisualCategory[] = [
  '周囲環境',
  '太陽電池アレイ・基礎・架台',
  '接続箱・集電箱',
  'パワコン（接続箱機能付き含）',
  '遠隔監視',
  'その他',
]

export const arrayVisualCategory: VisualCategory = '太陽電池アレイ・基礎・架台'

// ご提案文テンプレート・シードの対象になる目視項目
export const visualItemIds = { panelDamage: 'AR-01', boltLoose: 'AR-07', weeds: 'AR-09', spd: 'JB-06' } as const

export const defaultVisualResult = (itemId: string): '○' | '該当なし' =>
  visualItems.find(item => item.itemId === itemId)?.defaultResult ?? '○'
