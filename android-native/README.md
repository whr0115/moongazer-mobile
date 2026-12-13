# 原生 APK：把下载文件直接接住并绘制到网页

**这是推荐方案**，和 `android/`（Bubblewrap TWA 外壳）是两条路。

> 启动流程：**全新安装首次打开 → 直接进 APK 内嵌取数页 → 导出被拦下 → 自动回到祈愿簿并渲染**；
> **第二次及以后 → 弹窗询问「直接查看 / 去取记录」**。从通知或分享带文件进来时直接回主页面渲染，不弹窗。
> 不再有「从浏览器打开」入口；`MgBridge.openExternal` 与实验按钮都已移除。
> UI 里统一称取数页为「记录站」，原名只在网页的「赞助与致谢」卡片中保留。

上一轮说「APK 拿不到下载」只对 TWA 成立：那种壳的页面由 Chrome 渲染，App 只是个 Launcher。
换成**咱自己写的 WebView 壳**之后，WebView、下载事件、文件 Uri 全在 App 进程里，就能做到你说的：

> 打开取数页 → 导出 → 文件被接住（甚至根本不落下载目录）→ 直接推给页面渲染，不用点「选择文件」

## 三条接文件的路（按可靠性排序）

| 路径 | 触发方式 | 说明 |
| --- | --- | --- |
| ① `ACTION_VIEW` / `ACTION_SEND` | 点下载完成通知、文件管理器打开/分享 `.json` | **主路径**。ContentResolver 直接读 Uri，无需存储权限 |
| ② `DOWNLOAD_COMPLETE` 广播 | 系统 DownloadManager 下载完成瞬间 | 自动接住并存进 App 私有 pending，发通知；Chrome 若走自有下载栈则不保证触发 |
| ③ 内嵌 WebView 拦 blob 下载 | **首次启动自动进入取数页**（或点「前往记录站取数」） | **字面意义的「打断」**：hook `a[download].click()`，用 FileReader 把 Blob 读成文本回传，浏览器根本不落文件 |

三条路拿到文本后统一写 `filesDir/pending.json`，网页侧用 `MgBridge.pendingChunk()` **分片**取回（避开 JS↔Java 跨进程大字符串上限），拼好直接走 `ingest()` 渲染，然后切到概览页。

```
导出动作 ──► ①/②/③ 接住文本 ──► pending.json ──► 分片回传 ──► 网页渲染
```

## 主界面就是咱的网页

- 网页直接打进 `assets/www/`，从 `file:///android_asset/www/index.html` 加载 → **完全离线**，不需要 https 托管、不需要 assetlinks、没有地址栏。
- 网页代码只在两处感知壳：`openFXQ()` 优先调 `MgBridge.openExternal/openInternal`，启动时调 `drainPending()`。在普通浏览器里这两个对象不存在，自动回落到原来的 `window.open` + 手动导入，**同一份代码三端通用**。
- `file://` 下 Service Worker 会自动跳过注册（app.js 已判断），localStorage/IndexedDB 由 `setDomStorageEnabled(true)` 兜住。

## 三游戏数据来源

APK 的解析层支持 `hk4e` / `hkrpg` / `nap` 三分区。内嵌取数页只覆盖原神与星铁（取数站目前不导出绝区零）。绝区零有两条路：

- **战绩接口（纯手机端）**：`RecordSyncActivity` 登录米游社拿 Cookie → `HoyoRecordSync` 调 `gacha_record` 六频道分页 → 本地组装 UIGF v4 `nap` → `Inbox.write()` → 复用既有分片渲染通道。`HoyoConfig` 把 DS salt / app_version / device_fp 做成运行时可配置（这些值随米游社版本变化，也是 HoYoGet 停更失效的地方）。
- **`ACTION_VIEW` / `ACTION_SEND`**：接住电脑端导出的 UIGF v4 `nap` 文件，同样自动渲染。

两条路终点都是 `Inbox`，网页侧完全不用改。详见根目录 `README.md` 的「米家三件套」。

## ADB / Shizuku 模块

- `ShizukuShell`：借 Shizuku 的 shell 身份跑只读命令（`pm` / `dumpsys` / `logcat` / `cat`），含授权状态与权限结果监听。
- `HoyoAutoConfig`：自动填 `x-rpc-app_version`（dumpsys）、`x-rpc-device_fp`（登录态 `DEVICEFP`）、DS `salt`（扫米游社 `base.apk` 的 dex 候选 + 真实请求实测）、登录态 Cookie，回写 `HoyoConfig`。
- `HoyoGachaFetch`：logcat 抓 authkey → 三游戏官方 `getGachaLog` 分页 → 组 UIGF v4 → `Inbox`。不需要米游社 Cookie 与 DS 参数，崩铁尤其适合这条。

Manifest 里声明了 `ShizukuProvider`（`api:13.1.5`），`build.gradle` 只新增这一个依赖。详见根目录 `README.md` 的「ADB / Shizuku」小节。

## 启动流程

`onCreate` 里：先 `handleIntent()` 接住系统递来的文件 → 读 `SharedPreferences` 的 `launched` / `has_data`：

| 情形 | 去向 |
| --- | --- |
| 重建，或带文件 / 有 pending | 直接加载本地主页面渲染 |
| `!launched && !has_data`（首次） | `openInternalHome()` 内嵌加载取数页 |
| 其余（第二次及以后） | `showLaunchChoice()` 弹窗：「直接查看」/「去取记录」 |

网页 `ingest()` 成功后调 `MgBridge.onDataReady()` 写 `has_data`，供后续启动判断。
`pushDone()` 收到导出文本 → 写 pending → `backToLocal()` → 本地页 `onPageFinished` 触发 `drainToWeb()` → 网页分片取回并渲染。
从通知 / 分享带文件启动、或取数页主文档加载失败时，都会优先回主页面，不会卡在空白页；弹窗在接住文件时自动 dismiss。按系统返回键可随时回祈愿簿。

## 深度集成模式（③）的边界，先说清

内嵌打开 `feixiaoqiu.com` 是在**咱的 WebView** 里跑第三方页面：

- 已实现 `onShowFileChooser`，对方页面若要从相册选扫码截图能正常弹文件选择。
- 拦下载靠 hook `URL.createObjectURL` + `HTMLAnchorElement.prototype.click`，前提是对方导出时调 `a.click()`。若对方改成 `dispatchEvent(new MouseEvent('click'))`、或用服务端直出 JSON 链接，hook 会漏 → 此时 `DownloadListener` 会提示走 ①，不会假装成功。
- 第三方站点可能对非 Chrome 的 WebView 有兼容/风控差异；实测非小酋在 APK 内打开可行，所以现在**这是唯一且默认的取数路径**，主页面里也不再放行任何外链到系统浏览器。
- 只放行 `feixiaoqiu.com`：`openInternal()` 在原生侧做了 host 白名单，`pushChunk/pushDone` 只在内嵌模式接受，避免外部页面借桥伪造数据。

## 出包步骤

1. 本地生成签名密钥（**别提交进仓库**）：
   ```bash
   keytool -genkeypair -v -keystore android.keystore -alias mg \
     -keyalg RSA -keysize 2048 -validity 10000 \
     -storepass '你的密码' -keypass '你的密码' \
     -dname "CN=Moongazer, O=Personal, C=CN"
   base64 -w0 android.keystore > keystore.base64.txt   # macOS: base64 -i ... -o ...
   ```
2. 仓库 → Settings → Secrets and variables → Actions，加：
   `KEYSTORE_BASE64`、`KEYSTORE_PASSWORD`、`KEY_PASSWORD`，可选 `APP_ID`（自定义 applicationId，如 `com.yourname.moongazer`）。
3. Actions → **构建原生 APK（可接住下载文件）** → Run workflow → 下载 artifact 里的 `望月祈愿簿.apk`。
4. MIUI 14 安装：允许「未知来源」。首次打开会要通知权限（不给也行，只是没有「已接住」提醒）。

> 依然**不需要把 GitHub token 交给任何人**：CI 只用仓库 Secrets。

## 装完之后怎么用

- 默认流程：**首次打开 APK 就是记录站** → 扫码/链接导入 → 导出 UIGF JSON → 文件被直接拦下 → **自动回到祈愿簿并渲染好**，全程不出 APK。
- 手动补充：从下载通知点开、或文件管理器「分享 → 望月祈愿簿」，也会直接启动/切回并渲染。
- 自动补充：走系统 DownloadManager 时，下载完成广播会接住并发通知。

## 和 TWA 方案怎么选

| | 原生壳（本目录） | TWA（`android/`） |
| --- | --- | --- |
| 网页放哪 | 打进 APK，离线 | 线上 https，需托管 |
| 地址栏 | 本来就没有 | 要 assetlinks 校验才隐藏 |
| 接下载文件 | ✅ 原生能力 | ❌ Chrome 进程里拿不到 |
| 登录态 | 内嵌 WebView 独立（实测可用） | 与 Chrome 共用 |
| 改网页 | 要重新出 APK | push 静态托管即可 |
| 上架 Play | 普通 APK/AAB | TWA 标准路径 |

想「改网页不用重新出包」就用 TWA；想「咱的 APK 直接把文件接住」就用原生壳。**两者共用同一套网页代码**，不冲突。

## 已知限制

- ③ 依赖对方页面用 `a.click()` 导出；实测非小酋可行，①②仍作为兜底保留。
- `POST` 形式的二进制文件分享静态网页接不住，这里全部走 `content://` Uri 读文本。
- Android 13+ 不给通知权限时，只是没有提醒，接文件功能照常。
- 沙盒里没有 Android SDK，**没法真机编译验证**；工程按 AGP 8.5.2 + Gradle 8.7 + JDK 17 写，CI 上会用 `gradle assembleRelease` → `zipalign` → `apksigner` 出包并 `apksigner verify` 自检。
