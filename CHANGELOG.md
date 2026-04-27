# CHANGELOG

## v1.0.0 (2026-04-27)

### 完成
- 食べログ検索結果ページからNotionデータベースへの一括転記Chrome拡張（Manifest V3）を初回リリース
- 全5ファイル構成: manifest.json / popup.html / popup.js / content.js / background.js

### 実装内容
- Chrome拡張 Manifest V3 構成（activeTab + scripting + storage）
- popup.html: 転記タブ・設定タブ切り替えUI、進捗バー表示
- popup.js: API Key / DB ID 保存（chrome.storage.sync）、DB疎通テスト、転記開始・進捗受信
- content.js: 食べログDOMから6項目（店舗名・ジャンル・予算夜昼・最寄駅・URL）を抽出
- background.js: Notion API POST（350ms遅延・429リトライ1回）、popup逐次通知

### セレクタ確定（Claude in Chrome で実DOM検証済み）

| 項目 | セレクタ |
|------|---------|
| 店舗カードROOT | `.list-rst` |
| 店舗名 | `.list-rst__rst-name-target` |
| ジャンル・最寄駅 | `.list-rst__area-genre`（`/`で分割: 前半=駅、後半=ジャンル） |
| 予算（夜） | `li:has(.c-rating-v3__time--dinner) .c-rating-v3__val` |
| 予算（昼） | `li:has(.c-rating-v3__time--lunch) .c-rating-v3__val` |
| 食べログURL | `a.list-rst__rst-name-target` |

### 予算正規化ルール
- `～`で分割して下限値を取得、5段階に正規化（〜3000 / 3000-5000 / 5000-10000 / 10000-20000 / 20000〜）
