# Google認証設定ガイド

このドキュメントでは、PomoMateアプリでGoogle認証を設定する手順を説明します。

## 前提条件

- Firebase プロジェクトが作成済みであること
- Google Cloud Console へのアクセス権限があること

## 1. Firebase プロジェクトの設定

### 1.1 Firebase Console での設定

1. [Firebase Console](https://console.firebase.google.com/) にアクセス
2. プロジェクトを選択または新規作成
3. 「Authentication」→「Sign-in method」に移動
4. 「Google」プロバイダーを有効化
5. プロジェクト設定から設定ファイルをダウンロード：
   - iOS: `GoogleService-Info.plist`
   - Android: `google-services.json`
   - Web: Firebase設定オブジェクト

### 1.2 Firebase設定の取得

Firebase プロジェクト設定から以下の情報を取得：

```
API Key: your_firebase_api_key
Auth Domain: your_project_id.firebaseapp.com
Project ID: your_project_id
Storage Bucket: your_project_id.appspot.com
Messaging Sender ID: your_messaging_sender_id
App ID: your_firebase_app_id
```

## 2. Google Cloud Console での設定

### 2.1 OAuth 2.0 クライアント ID の作成

1. [Google Cloud Console](https://console.cloud.google.com/) にアクセス
2. Firebase プロジェクトと同じプロジェクトを選択
3. 「APIs & Services」→「Credentials」に移動
4. 「+ CREATE CREDENTIALS」→「OAuth 2.0 Client IDs」を選択

### 2.2 各プラットフォーム用のクライアント ID 作成

#### iOS アプリケーション
- Application type: iOS
- Bundle ID: `com.pomomate.app`
- App Store ID: (オプション)

#### Android アプリケーション
- Application type: Android
- Package name: `com.pomomate.app`
- SHA-1 certificate fingerprint: 開発用証明書のフィンガープリント

#### Web アプリケーション
- Application type: Web application
- Authorized JavaScript origins: 
  - `http://localhost:8081` (開発用)
  - `https://your-domain.com` (本番用)
- Authorized redirect URIs:
  - `http://localhost:8081/auth` (開発用)
  - `https://your-domain.com/auth` (本番用)

## 3. 環境変数の設定

`.env` ファイルを作成し、以下の環境変数を設定：

```env
# Firebase Configuration
EXPO_PUBLIC_FIREBASE_API_KEY=your_firebase_api_key
EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=your_project_id.firebaseapp.com
EXPO_PUBLIC_FIREBASE_PROJECT_ID=your_project_id
EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=your_project_id.appspot.com
EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=your_messaging_sender_id
EXPO_PUBLIC_FIREBASE_APP_ID=your_firebase_app_id

# Google OAuth Configuration
EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID=your_ios_client_id.apps.googleusercontent.com
EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID=your_android_client_id.apps.googleusercontent.com
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=your_web_client_id.apps.googleusercontent.com
```

## 4. 設定ファイルの配置

### 4.1 Android
`google-services.json` をプロジェクトルートに配置

### 4.2 iOS
`GoogleService-Info.plist` をプロジェクトルートに配置

## 5. アプリの設定

### 5.1 app.json の更新

```json
{
  "expo": {
    "scheme": "pomomate",
    "extra": {
      "googleServicesFile": "./google-services.json"
    }
  }
}
```

### 5.2 URL スキームの設定

アプリが認証後のリダイレクトを処理できるよう、URL スキーム `pomomate` が設定されています。

## 6. 開発用証明書のフィンガープリント取得

### Android 開発用
```bash
keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android -keypass android
```

### Expo 開発用
```bash
expo credentials:manager
```

## 7. テスト

1. アプリを起動
2. ログイン画面で「Googleでログイン」ボタンをタップ
3. Google認証フローが正常に動作することを確認

## トラブルシューティング

### よくある問題

1. **「OAuth client not found」エラー**
   - クライアント ID が正しく設定されているか確認
   - Bundle ID / Package name が一致しているか確認

2. **「redirect_uri_mismatch」エラー**
   - リダイレクト URI が Google Cloud Console で設定されているか確認
   - URL スキームが正しく設定されているか確認

3. **Firebase 初期化エラー**
   - 環境変数が正しく設定されているか確認
   - Firebase 設定ファイルが正しく配置されているか確認

### デバッグ方法

1. ブラウザの開発者ツールでネットワークタブを確認
2. Expo CLI のログを確認
3. Firebase Console の Authentication タブでユーザー登録を確認

## セキュリティ考慮事項

1. 本番環境では HTTPS を使用
2. 環境変数ファイル（`.env`）をバージョン管理に含めない
3. クライアント ID は公開情報として扱う（秘匿不要）
4. Firebase Admin SDK キーは厳重に管理

## 参考リンク

- [Firebase Authentication](https://firebase.google.com/docs/auth)
- [Google Sign-In for iOS](https://developers.google.com/identity/sign-in/ios)
- [Google Sign-In for Android](https://developers.google.com/identity/sign-in/android)
- [Expo AuthSession](https://docs.expo.dev/versions/latest/sdk/auth-session/)