import React from 'react';

// 🌟 今後バージョンアップする時は、この配列の一番上に1ブロック追加するだけで
// ホーム画面の「Ver表記」と「最終更新日」も自動で最新に切り替わります！
export const CHANGELOG_DATA = [

  {
    version: 'Ver.2.2.0',
    date: '2026/11/22',
    summary: 'データ同期の大幅高速化 ＆ ホーム画面のコックピット化・イベント連携',
    details: [
      'GAS側にGzip圧縮キャッシュと読み込み対象シート・範囲の最適化を導入し、データ同期を20秒超から約1〜2秒へ短縮',
      'シート編集（onEdit）・公式イベント定期取得・ToDo転記と連動したキャッシュ自動更新を実装（ヘッダー更新ボタンで強制再読込にも対応）',
      'PC表示時のホーム画面を横2カラムのコックピットレイアウトへ刷新（スマホ表示は従来の縦1列を維持）',
      'ホーム上部の統計カードおよびメニュー一覧に「7日以内のイベント」件数バッジを追加',
      '右カラムに「期限が近いToDo・イベント」の統合ピックアップを実装（開催中＆未完了の7日以内を全表示、10件未満時は期限の短い順に最大10件表示）',
    ],
  },

  {
    version: 'Ver.2.1.0',
    date: '2026/11/21',
    summary: '「イベント予定」のToDo進捗連携・完了グレーアウト表示を実装',
    details: [
      'イベント予定とToDoの進捗連携に対応し、紐づくToDoがあるイベントに「📋 ToDo」「📋 対応中」バッジを表示',
      '連携中のToDoが完了したイベントは「✅ 完了」バッジ＆グレー表示に切り替え、各カテゴリの最下部へ自動移動',
      'フィルターバーに「✅ 完了を隠す」を追加し、完了済みイベントを一括非表示にできるよう改善',
      'イベント詳細モーダル内でも連携中のToDo（No.・ステータス・タスク名）を確認可能に',
    ],
  },
  {
    version: 'Ver.2.0.1',
    date: '2026/11/20',
    summary: '「イベント予定」の全期間検索・コラボ専用枠・並び順・UIを改善',
    details: [
      'イベント予定に「全期間キーワード検索」＆「開催週へ」ジャンプ機能を追加し、過去〜未来のイベント履歴を一発検索可能に',
      'イベント予定のデフォルト並び順を「終了日時が早い順（締切が近い順）」に変更し、長期開催イベントを下部に配置',
      '「コラボ」専用カテゴリ（マスタードイエロー表示）を追加し、コラボ非開催期間中は枠を自動非表示化',
      '定期イベント「天魔の孤城」の開催期間を毎月1日 00:00〜末日 23:59 の実態に合わせて補正',
      'ガントチャートを1画面に収まる高さへ調整し、細身ダークスクロールバー化および不要なフローティングボタンを整理',
    ],
  },
  {
    version: 'Ver.2.0.0',
    date: '2026/11/19',
    summary: '「イベント予定」カレンダー（公式自動取得・定期イベ・ToDo連携）を新設',
    details: [
      'モンスト公式サイトからイベント・ガチャ・キャンペーンを6時間おきに自動取得する仕組みを構築',
      '0〜12時 / 12〜24時の半日分割ガントチャート（週表示・月表示）と、スマホ向けの日表示を実装',
      '追憶の書庫（金卵2倍 / ポイント消費0）の日替わり属性5色表示に対応',
      '「予定」シートの定期イベ自動補完（公式発表分との重複除外）、未完了ToDoの📋期限表示、日表示時の日別記録（Ⅰ〜Ⅴ）連携を実装',
    ],
  },
  {
    version: 'Ver.1.1.0',
    date: '2026/11/17',
    summary: '「日別記録」ページを追加＆ホーム画面に今日の予定を表示',
    details: [
      '「日別記録」タブを新設（今日の記録ピックアップ・モンストの日判定＆絞り込み・グループ別色分けに対応）',
      '最初は今日から前後2週間分を表示し、「もっと過去を見る」ボタンや全期間検索で過去履歴を閲覧可能に',
      'ホーム画面に今日のやることを一覧表示するセクションを追加',
    ],
  },
  {
    version: 'Ver.1.0.0',
    date: '2026/11/15',
    summary: '管理ボードを公開',
    details: [
      'ホーム画面（メインメニュー）および左スライドメニュー（☰）を実装',
      'ToDo・キャラ・厳選・編成・オーブの全5シート連携機能を公開',
    ],
  },
];

export default function ChangelogTab() {
  return (
    <div className="changelog-wrapper">
      <div className="changelog-header-box">
        <h2 className="changelog-page-title">🕒 変更履歴</h2>
        <p className="changelog-page-sub">
          モンスト管理ボードのアップデート・機能追加の履歴です。
        </p>
      </div>

      <div className="changelog-list">
        {CHANGELOG_DATA.map((item, idx) => {
          const isV2 = /^Ver\.2\./.test(item.version);
          return (
            <div
              key={item.version}
              className={`changelog-card ${idx === 0 ? 'latest' : ''} ${
                isV2 ? 'ver-v2' : ''
              }`}
            >
              <div className="changelog-card-top">
                <div className="changelog-ver-group">
                  <span
                    className={`changelog-ver-badge ${isV2 ? 'ver-v2' : ''}`}
                  >
                    {item.version}
                  </span>
                  {idx === 0 && (
                    <span
                      className={`changelog-latest-tag ${isV2 ? 'ver-v2' : ''}`}
                    >
                      LATEST
                    </span>
                  )}
                </div>
                <span className="changelog-date">{item.date}</span>
              </div>

              <div className="changelog-summary">{item.summary}</div>

              {item.details && item.details.length > 0 && (
                <ul className="changelog-details">
                  {item.details.map((text, i) => (
                    <li key={i}>{text}</li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}