# AI Slop 南の小島 Gemini 4 Neon (`xrift-world-southern-islet04`)

XRift で動作する、南の国の小さい島をリアルに表現した WebXR ワールドです。

## 制作・評価記録

- **目的**: AI モデルの評価
- **コーディングエージェント名**: Antigravity CLI
- **AI モデル名**: Gemini 4 Neon
- **利用枠消費量**: Google AI Pro プラン週間利用枠 4.68%

### プロンプト

ワールド本体作成時に指示された内容:

```text
/goal https://github.com/usaturn/xrift-world-southern-islet04
下記要件で XRift のワールドとして南の国の小さい島を作成してください。
- 全てリアルな表現を目指す
- 真っ白な雲が浮かぶ青空
- 濡れたところは黒くなる砂浜
- 砂浜にありそうなオブジェクト（リアルなヤシの木、蟹、貝殻やガラス瓶など）
- 打ち寄せては返す波
- 動く要素があるオブジェクトは自然に動かす
- 出来る限り緻密な表現をする
- 十分に時間をかけて、しっかりとした計画をたてる
- こちらから指示はしないので commit、push は自由に実行する
- 途中で止めずに完成させて開発サーバを起動する
```

追加修正指示（初回作成後）:

```text
床が抜けているので、修正して
```

### 作業内容

1. **環境確認・設計計画**: 登録プロジェクトの worktree 作成、依存パッケージ確認、島の地形・波と濡れ砂の数式連携・Blender 造形・PBR テクスチャ・アニメーション構成の設計書作成。
2. **PBR テクスチャ・ハイトマップ・3D アセット・波音生成**:
   - Blender 5.0.1 + NumPy により、16bit RG エンコード島ハイトマップ（`island_height.png`）およびシームレス PBR テクスチャ（珊瑚砂・水面法線・レース状泡・ヤシ樹皮・海岸岩・流木）を生成。
   - Blender 5.0.1 のプロシージャル造形により、3 種のココヤシ（環状樹皮・根張り・ヤシの実・個別 V 字小葉）、関節分離したスナガニ・ヤドカリ、巻貝・ホタテ・キリガイ・タカラガイ・ヒトデ・珊瑚片、コルクと巻紙入りのガラス瓶・シーグラス、海岸岩・流木、海浜草・シダ・グンバイヒルガオ・ハイビスカス、羽根分離の海鳥・熱帯魚を GLB 出力。
   - 波周期に同期したステレオ波音・潮風ループ（`ocean_surf.wav`）を合成。
3. **シェーダー・3D ワールド実装**:
   - Rayleigh/Mie 散乱の青空と自己陰影する真っ白な入道雲・巻雲（`TropicalSky`）および一致した PMREM 環境反射マップ（`pmremEnv.ts`）。
   - 波の打ち上げ／引き波関数と連動して濡れた砂が黒く低粗度・鏡面反射になり、波が引いたあとにゆっくり乾く動的ウェットサンドと浅瀬コースティクス（`IslandTerrain`）。
   - 方向性 Gerstner うねり・浅瀬屈折・打ち上げ／引き波シート・レース状泡・Beer-Lambert 吸収によるエメラルド浅瀬〜コバルトブルーの海（`OceanWaves`）。
   - 貿易風によるヤシの木・海浜植物の階層揺れ、横歩き歩行・波回避・プレイヤー接近反応を行うスナガニと巣穴、`Interactable` なメッセージボトル（3D 手紙表示）、`Grabbable` なガラス瓶・巻貝・ヤシの実、`Seat` 付き流木ベンチ、滑空・羽ばたきする海鳥、浅瀬を泳ぐ熱帯魚、波音再生。
4. **Chromium 実描画ビジュアル検査とブラッシュアップ**:
   - Playwright（Chromium WebGL）で 8 視点および波の打ち上げ／引き波フレームを撮影・目視確認し、2 周のリアリティ改善（青空の彩度と積雲の立体感、暖かい珊瑚砂と黒く光る濡れ砂のコントラスト、波の円環解消、流木木目・巻貝・ヤシの実・グンバイヒルガオ・蟹穴傾斜フィット・ソフト円形潮風パーティクル）と本番用 `public/thumbnail.png` 撮影を実施。
5. **床抜け修正と検証**:
   - `@react-three/rapier` の `visible={false}` スキップと `<Suspense>` 遅延マウントによる床抜けを、`<Suspense>` 外に配置した同期 `<TrimeshCollider>`（`IslandTerrainCollider`）で修正し、Chromium 上の実際の重力環境（8 秒間）で接地を確認。
   - `./scripts/verify.sh`（型検査・ビルド・`xrift check` 全 22 ファイル `APPROVE`）および Gitleaks 秘密検査を通過して commit・push・PR 作成・開発サーバー起動を実施。

### 成果物

- **ワールド・ユーティリティ**:
  - `src/World.tsx`, `src/constants.ts`, `src/utils/islandMath.ts`, `src/utils/pmremEnv.ts`, `xrift.json`
- **3D コンポーネント**:
  - `src/components/TropicalSky/index.tsx`（青空・真っ白な雲）
  - `src/components/IslandTerrain/index.tsx`（地形メッシュ・同期 `TrimeshCollider`・動的ウェットサンド・コースティクス）
  - `src/components/OceanWaves/index.tsx`（打ち寄せては返す波・レース状泡・浅瀬透過）
  - `src/components/PalmGrove/index.tsx`（3 種ココヤシ・貿易風揺れ・ヤシの実・落ち葉）
  - `src/components/CoastalRocks/index.tsx`（潮位濡れ表現付き火山・珊瑚岩場）
  - `src/components/BeachFlora/index.tsx`（海浜草・シダ・グンバイヒルガオ・ハイビスカス）
  - `src/components/AnimatedCrabs/index.tsx`（可動スナガニ 6 匹・巣穴と砂団子・ヤドカリ 3 匹）
  - `src/components/BeachTreasures/index.tsx`（貝殻・ヒトデ・珊瑚・物理透過ガラス瓶・メッセージボトル・浮遊瓶・シーグラス・流木ベンチ）
  - `src/components/LivingAtmosphere/index.tsx`（羽ばたく海鳥・浅瀬の熱帯魚・潮風パーティクル）
  - `src/components/OceanAmbience/index.tsx`（ステレオ波音・潮風）
- **アセット (`public/`)**:
  - GLB モデル 10 点（`palm_tall.glb`, `palm_curved.glb`, `palm_young.glb`, `crab.glb`, `hermit_crab.glb`, `shells.glb`, `bottles.glb`, `beach_props.glb`, `flora.glb`, `wildlife.glb`）
  - PBR テクスチャ・ハイトマップ 12 点（`island_height.png`, `sand_*.{jpg,png}`, `water_normal.png`, `foam_mask.png`, `bark_*.{jpg,png}`, `rock_*.{jpg,png}`, `driftwood_*.{jpg,png}`）
  - 音声・サムネイル（`ocean_surf.wav`, `thumbnail.png`）

### 作業時間と内訳

- **初回ワールド作成 合計**: 約 40 分 11 秒（`2026-12-17 12:12:00` 〜 `12:52:11 +09:00`）
  1. 環境確認・worktree 準備・設計計画作成: 約 3 分（`12:12` 〜 `12:15`）
  2. PBR テクスチャ・ハイトマップ生成 ＆ Blender 5.0.1 による GLB 造形: 約 5 分（`12:15` 〜 `12:20`）
  3. 各コンポーネント実装・波音生成・初回ビルド／`xrift check`: 約 7 分（`12:20` 〜 `12:27`）
  4. Playwright（Chromium WebGL）8 視点目視検査・リアリティ改善 2 周・サムネイル撮影: 約 23 分（`12:27` 〜 `12:50`）
  5. コミット・`./scripts/verify.sh`・秘密検査・push・PR 作成・開発サーバー起動: 約 2 分（`12:50` 〜 `12:52`）
- **追加修正（床抜け修正・接地テスト・再検証・push・再起動）**: 約 4 分（`2026-12-17 13:28:15` 〜 `13:32:00 +09:00`）

---

## テンプレート原本の案内（XRift World Template）

XRiftで動作するWebXRワールドを作成するための公式テンプレートです。

## 概要

このテンプレートは、XRift CLIで新しいワールドプロジェクトを作成する際に使用されます。React Three Fiber、Rapier物理エンジン、Three.jsを使用した3Dワールドの基本構成がセットアップ済みで、すぐに開発を始められます。

## このテンプレートに含まれる機能

- **React Three Fiber**: Reactコンポーネントとして3Dシーンを構築
- **Rapier物理エンジン**: リアルな物理演算（衝突判定、重力など）
- **Three.js**: WebGLベースの3Dグラフィックス
- **Module Federation**: XRiftプラットフォームでの動的読み込み対応（`three/addons` を shared 依存として利用可能）
- **TypeScript**: 型安全な開発環境
- **サンプルワールド**: 物理演算やオブジェクト配置の実装例

## 使い方

### 1. XRift CLIをインストール

```bash
npm install -g @xrift/cli
```

### 2. XRiftにログイン

```bash
xrift login
```

### 3. 新しいワールドプロジェクトを作成

```bash
xrift create world my-world
```

### 4. 開発サーバーを起動

```bash
cd my-world
npm install
npm run dev
```

ブラウザで http://localhost:5173 を開くと、一人称視点でワールドを確認できます。

| 操作 | キー |
|------|------|
| 視点操作 | 画面クリックでマウスロック → マウス移動 |
| 移動 | W / A / S / D |
| 上昇 / 下降 | E・Space / Q |
| インタラクト | 照準を合わせてクリック |
| マウスロック解除 | ESC |

### 5. ビルド

```bash
npm run build
```

## 開発コマンド

```bash
# 開発サーバー起動（ホットリロード有効）
npm run dev

# プロダクションビルド
npm run build

# ビルド結果のプレビュー
npm run preview

# TypeScript型チェック
npm run typecheck
```

## 物理設定（physics）

xrift.jsonの`world.physics`セクションでワールドの物理動作をカスタマイズできます。

| 設定 | 型 | デフォルト | 説明 |
|------|-----|---------|------|
| `gravity` | number | 9.81 | 重力の強さ |
| `allowInfiniteJump` | boolean | true | 無限ジャンプを許可するか |
| `allowFly` | boolean | true | 浮遊モード（フライモード）を許可するか |
| `respawnThreshold` | number | -10 | この高さ（Y 座標）を下回るとスポーン地点へ戻す。スポーン地点より低くする |

### 例：アスレチックワールド（無限ジャンプ禁止）

```json
{
  "world": {
    "physics": {
      "allowInfiniteJump": false
    }
  }
}
```

### 例：低重力ワールド

```json
{
  "world": {
    "physics": {
      "gravity": 3.0
    }
  }
}
```

## AI Agent Skills

AIコーディングエージェントを使ってワールドを制作する場合、以下のコマンドでXRiftワールド制作に必要な情報をエージェントに取り込めます。

```bash
npx skills add WebXR-JP/xrift-skills
```

対応エージェント: Claude Code, Cursor, Copilot, Codex 等（40以上）

## ドキュメント

ワールド開発の詳細（アセットの読み込み、SpawnPoint、Interactable、useInstanceStateなど）については、公式ドキュメントをご覧ください。

**[docs.xrift.net](https://docs.xrift.net)**

## 関連リンク

- [xrift-world-components](https://github.com/WebXR-JP/xrift-world-components) - ワールド開発用コンポーネントライブラリ
- [xrift-cli](https://github.com/WebXR-JP/xrift-cli) - XRift CLI
- [XRift](https://xrift.net) - XRiftプラットフォーム

## サポート

- Issues: [GitHub Issues](https://github.com/WebXR-JP/xrift-world-template/issues)

## ライセンス

MIT

## agent-workspace での開発

このリポジトリは [usaturn/agent-workspace](https://github.com/usaturn/agent-workspace) の `repo-create` の `xrift-world` profile で、XRift の公式テンプレートから作りました。ここより上はテンプレートの README のままです。開発は agent-workspace の登録プロジェクトとして行い、登録後は agent-workspace の `.agents/projects/xrift-world-southern-islet04.md` の規則を、このリポジトリの `AGENTS.md`・`CLAUDE.md` より優先します。

- リポジトリ: `usaturn/xrift-world-southern-islet04`。XRift のプロジェクト名（`package.json` など）: `xrift-world-southern-islet04`（XRift CLI は小文字の英数字とハイフンの名前しか受け付けないため、リポジトリ名から作りました）
- テンプレートと版: `scripts/template-assets.json` の `template` と `cli`
- 検証入口: `./scripts/verify.sh`（空白の検査、テンプレートの資産の確認、依存の導入、型チェック、`dist/` を消してからのビルド、`xrift check`。警告も失敗にする）。npm への接続が必要で、XRift の認証は不要
- 開発サーバー: `npm ci` の後に `npm run dev`。表示された `Local:` の URL を開き、Ctrl-C で止める

### テンプレートの資産（画像など）

初回 commit はテキストのファイルだけなので、テンプレートの画像などのバイナリは入っていません。一覧は `scripts/template-assets.json` の `assets` にあり、揃うまで検証入口は失敗します。作成後に次の手順で足します。

1. `node scripts/template-assets.mjs restore` を実行する（同じ版のテンプレートを一時ディレクトリに生成し、内容が一覧と一致するものだけを写す。既にあるファイルは変えない）
2. 写したファイルを commit する
3. `./scripts/verify.sh` が通ることを確かめてから、通常の PR で取り込む

資産は差し替えてかまいません。検証入口は、一覧のパスがあり `HEAD` に commit されていることだけを確かめます。パスを変えるときは `scripts/template-assets.json` の `assets` も直します。
