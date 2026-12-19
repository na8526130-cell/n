# Cloudflare Worker 中継サーバー（個人利用向け）

このフォルダの `worker.js` をご自身の Cloudflare アカウントにデプロイして、アプリ内の **「Worker」設定画面** に URL を貼り付けると、その Worker 経由で M3U8 の取得・解析・再生テストを行えます。

## デプロイ手順（ダッシュボードのみ）
1. [Cloudflare Dashboard](https://dash.cloudflare.com/) にログインし、**Workers & Pages** → **Create** → **Create Worker** を開きます。
2. 任意の名前（例: `abema-stream-relay`）を付けてデプロイします。
3. **Edit code** を開き、`worker.js` の内容をそのまま貼り付けて **Save and deploy** します。
4. 必要に応じて **Settings → Variables** に `ALLOWED_ORIGIN`（このアプリのURL）を設定します。
5. 発行された `https://<名前>.<サブドメイン>.workers.dev` を、アプリ内の「Worker」設定に貼り付けて「接続テスト」を実行します。

## CLI（Wrangler）でデプロイする場合
```bash
cd cloudflare-worker
npx wrangler deploy
```

## 注意事項
- **許可ドメイン制限**: `abema.tv` および ABEMA 配信 CDN（`*.akamaized.net` / `*.abema-tv.com`）の HTTPS URL のみを中継します（オープンプロキシではありません）。
- **DRM / ライセンス保護について**: `#EXT-X-KEY` の独自ライセンスキー（`abematv-license://`）の復号・回避や認証トークンの偽造は行いません。暗号化保護された本編は ABEMA 公式プレイヤー等からご視聴ください。
- Cloudflare Workers の無料枠には日次リクエスト上限があります。URL を不特定多数へ共有しないでください。
