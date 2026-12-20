# ZMK Dual-Trackball Studio

40キー分割キーボード＋デュアルトラックボール向けの、ZMKファームウェア用キーマップ設定Webツールです。

## 使い方

- **Web版**: GitHub Pages で公開しているページを Chrome / Edge で開きます。USB接続は Web Serial、Bluetooth接続は Web Bluetooth を使います。
- **ローカル版（Windows）**: `start.bat` を実行すると `http://127.0.0.1:3456` で起動し、Windowsネイティブの Bluetooth 中継やファームウェア連携も使えます。

## 開発

```
npm test        # テスト
npm run build   # src/ からスタンドアロンの index.html を生成
npm start       # ローカルサーバー起動
```

`main` ブランチに push すると GitHub Actions がビルドして GitHub Pages に公開します。
