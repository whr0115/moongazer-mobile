# 用 CI 把 PWA 编译成 APK

这一步把 `moongazer-mobile/` 这个 PWA 用 **Bubblewrap / Trusted Web Activity** 包成 Android APK。
APK 里**不打包网页内容**，它只是个全屏外壳，启动时加载你部署在 https 上的 PWA。

## 顺序不能反

1. 先把整个 `moongazer-mobile/` 部署到 **https 静态托管**（GitHub Pages / Cloudflare Pages 都行），确认 `https://域名/manifest.webmanifest` 能打开。
   - 仓库根的 `.nojekyll` 是给 GitHub Pages 用的，保证 `/.well-known/assetlinks.json` 能被直出，不被 Jekyll 吃掉。
2. 再跑 CI。Bubblewrap 要去拉线上 manifest，站点没上线会构建失败。

## 一次性准备（在本地做，别交给 CI）

```bash
# 1. 生成签名密钥（请自己保管，别提交进仓库）
keytool -genkeypair -v -keystore android.keystore -alias mg \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass '换成你的密码' -keypass '换成你的密码' \
  -dname "CN=Moongazer, O=Personal, C=CN"

# 2. 转成单行 base64
base64 -w0 android.keystore > keystore.base64.txt     # Linux / macOS
# macOS 用：base64 -i android.keystore -o keystore.base64.txt
```

把 `android/twa-manifest.json` 里的 `packageId` 改成你自己的包名（**一旦发布就不能改**），例如 `com.yourname.moongazer`；同时改 `.well-known/assetlinks.json` 里的 `package_name` 保持一致。

在 GitHub 仓库 → Settings → Secrets and variables → Actions，加 4 个 Secrets：

| Secret | 值 |
| --- | --- |
| `APP_HOST` | 纯域名，不带 `https://`，如 `yourname.github.io` |
| `KEYSTORE_BASE64` | `keystore.base64.txt` 的内容 |
| `KEYSTORE_PASSWORD` | 上面设的 storepass |
| `KEY_PASSWORD` | 上面设的 keypass |

> ⚠️ **不要**把 GitHub token、keystore、密码发给任何人或任何 AI。CI 用的是仓库 Secrets，构建过程不需要你交出账号凭据。

## 跑构建

Actions → **构建 Android APK (TWA)** → Run workflow → 填版本名/版本号（每次 +1）→ 下载 artifact：

- `app-release-signed.apk` —— 直接装手机（MIUI 需允许「未知来源」）
- `app-release-bundle.aab` —— 上架 Google Play 用
- `assetlinks.json` —— **必须**放到站点 `https://域名/.well-known/assetlinks.json`，纯 JSON、https、无重定向、不套前端路由
- `fingerprint.txt` —— 签名 SHA256，留档

assetlinks 没配或指纹不对，TWA 会退化成带地址栏的 Custom Tab，这是最常见的问题。用 `adb shell dumpsys package d` 看域名状态是不是 `verified` 可自检。

## 关于「两个网页集成到 APP」

- APK 的主界面就是我们的 PWA（全屏、无地址栏）。
- 点「打开 feixiaoqiu.com」会在 **Custom Tab / 外部浏览器**里打开非小酋；它不在我们的源下，TWA 不会把它包进来，也不可能让对方把下载文件自动推回来。
- 用户在那边导出 JSON 后**切回 APK**，页面会自动弹「回来啦？选刚下载的 JSON 就能导入」的提示条，点一下就到导入页。这就是浏览器安全模型下能做到的最顺的闭环。
- 想让「文件管理器 → 分享 JSON → 直接进 APK」，需要给 Bubblewrap 生成的 `AndroidManifest.xml` 加 `ACTION_VIEW` / `ACTION_SEND` 的 intent-filter，且 `bubblewrap update` 会覆盖它，得在 CI 的 update 与 build 之间 patch。本模板没开这项，保持构建稳定；PWA 侧已支持 **GET 方式的文本分享**（把 JSON 全文当文本分享进来会自动解析）。

## 版本升级

改完网页直接 push 到静态托管即可，**不用重新出 APK**（壳里没内容）。只有改包名、图标、签名、版本号时才需要重跑 CI。

参考：Bubblewrap `twa-manifest.json` 走非交互路径（`update` → `build`），`build --skipPwaValidation` 跳过重复校验。
