# 望月 · 手机祈愿簿（Android 12 / MIUI 14 适配版）

一个**纯本地**的 UIGF / SRGF 祈愿记录查看器，给手机用。导入 JSON 后算总抽数、五星/四星率、各卡池垫数与平均出货、最近五星、月度分布，数据只存在浏览器里，不上传、不联网请求。

> ⚠️ 这不是 moongazer 官方客户端，也不包含它的任何代码。
> moongazer 是 Windows 上的 Tauri 程序，靠本机权限读取游戏数据自动同步；手机上没有这套环境，所以这里改成**手动导入 UIGF 文件**的路线。它**不会**自动抓 authKey、不会读游戏缓存、不会帮你刷新记录。

---

## 文件清单

| 文件 | 用途 |
| --- | --- |
| `望月手机祈愿簿-单文件版.html` | **最快上手**：一个文件，手机文件管理器直接打开就能用 |
| `index.html` + `core.js` / `app.js` / `styles.css` | PWA 完整版主程序 |
| `manifest.webmanifest` | 安装到桌面的清单（竖屏、深色、独立窗口） |
| `sw.js` | 离线缓存，首次加载后断网也能打开 |
| `icons/` | 192 / 512 / maskable 图标，MIUI 桌面不会显示白底方块 |
| `README.md` | 本文 |
| `test-core.mjs` | 格式兼容自测（`node test-core.mjs`） |
| `build-single.py` | 重新生成单文件版（`python3 build-single.py`） |
| `.github/workflows/build-apk-native.yml` | **推荐**：GitHub Actions 编译原生 WebView APK（能接住下载文件） |
| `android-native/` | 原生壳工程：WebView + 下载拦截 + 文件接收 + JS 注入 |
| `android-native/README.md` | 原生壳原理、三条接文件路径、出包步骤 |
| `.github/workflows/build-apk.yml` | 备选：Bubblewrap 编译 TWA APK |
| `android/twa-manifest.json` | TWA 壳配置模板（域名/包名用占位符） |
| `android/README.md` | TWA 方案的 Secrets + CI 出包步骤 |
| `.well-known/assetlinks.json` | TWA 隐藏地址栏用的域名校验模板 |
| `.nojekyll` | 让 GitHub Pages 直出 `.well-known/` |

---

## 三种打开方式

### 方式 A：单文件版（推荐先试这个，零部署）

1. 把 `望月手机祈愿簿-单文件版.html` 传到手机（QQ / 微信文件传输助手 / 数据线都行）。
2. MIUI 文件管理器里点它 → 选择**浏览器**打开（别选「用 WPS 打开」）。
3. 直接就能导入 JSON 算数据。

> 单文件版功能完整，只是**不能装到桌面**、没有离线缓存（不过它本来就是一个本地文件，打开文件本身不需要网络）。

### 方式 B：完整 PWA（能装到桌面、能离线）

PWA 必须跑在 `https://` 或 `localhost` 上，`file://` 装不了。把整个目录传到任意静态托管即可：

- GitHub Pages / Cloudflare Pages / Vercel（把目录原样上传）
- 或电脑上临时起服务，手机连同一 WiFi 访问：
  ```bash
  cd moongazer-mobile
  python3 -m http.server 8080
  # 手机访问 http://电脑IP:8080   —— 注意 http 内网地址部分浏览器不给装，
  # 只用来预览；要安装请用上面的 https 托管
  ```

**Android 12 / MIUI 14 安装步骤：**

1. 用 **Chrome** 打开 https 地址（MIUI 自带浏览器对 PWA 支持参差，优先 Chrome）。
2. 右上角 `⋮` → **安装应用** / **添加到主屏幕**；页面顶部也会出现「安装」按钮，点它更省事。
3. 桌面出现「望月祈愿簿」图标，点开是独立窗口，没有浏览器地址栏。
4. MIUI 14 建议：设置 → 应用设置 → 省电策略 → 把 Chrome 设为**无限制**，避免后台被杀后缓存被清。
5. 首次联网打开过一次后，飞行模式也能进。

> 如果菜单里没有「安装应用」，一般是地址不是 https、或浏览器太旧；换 Chrome 最新版。
> 桌面图标长按 → 应用信息，可以像普通 App 一样管理权限和存储。

### 方式 C：只在电脑上预览
直接双击 `index.html` 也能用（等同方式 A），或跑 `python3 -m http.server`。

---

## 怎么拿到 UIGF JSON

本工具**只吃不抓**，所以先要有导出文件：

1. 在任意支持 UIGF 导出的祈愿记录工具里导出 `.json`（原神 / 星铁 / 绝区零都行）。
2. 传到手机；或者直接在手机浏览器里用导出功能，把内容复制下来。
3. 打开本工具 → **导入** → 「选择 JSON 文件」；若 MIUI 文件选择器选不动，用「**粘贴文本**」：把 JSON 全文复制进文本框 → 解析并导入。

**MIUI 14 常见坑：**

| 现象 | 处理 |
| --- | --- |
| 点「选择文件」没反应 / 找不到 .json | 文件管理器常忽略 `accept`，这里已放宽到全部类型；仍不行就用粘贴文本 |
| 提示解析失败 | 确认是完整 JSON（开头 `{` 或 `[`），不是网页另存为的 HTML |
| 装到桌面后数据没了 | 单文件版和 PWA 版是**两个独立存储**，数据不互通；认准一个用，或先导出备份 |
| 清了浏览器数据后记录消失 | 数据存在浏览器本地，清理前先「导出 UIGF v4」备份 |

重复导入会按记录 `id` 自动合并去重，不会把抽数算成双份。

---

## 支持的格式

| 格式 | 识别方式 | 说明 |
| --- | --- | --- |
| UIGF v2.0 / v2.1 / v2.2 / v2.3 | `info.uigf_version` | 根级 `list`，原神单账号 |
| UIGF v3.0 | `info.uigf_version` | 带 `uigf_gacha_type` |
| SRGF v1.0 | `info.srgf_version` | 星铁旧格式，根级 `list` |
| UIGF v4.0 ~ v4.2 | `info.version` | `hk4e` / `hkrpg` / `nap` 分区，多游戏多 UID |
| 裸记录数组 | 顶层就是数组 | 按原神处理，会给出提示 |

多账号 / 多游戏在「概览」顶部用胶囊切换。「导出」统一再导出成 UIGF v4，方便导回别的工具。

---

## 计算口径（防误读）

- **时间**：按 UIGF 规范要求，`time` 原样当字符串排序和展示，**不转 Date、不做时区换算**，避免手机时区和服务器时区错位。
- **卡池归并**：老格式里 `gacha_type = 400`（角色活动祈愿·2）与 `301` 共用保底，统计时并到 `301`；v3+ 优先用 `uigf_gacha_type`。
- **垫数**：自该卡池最近一次五星之后的抽数。五星硬保底按 90 抽、武器/光锥池按 80 抽显示进度条，四星按 10 抽。
- **UP 命中**：需要你手填本期 UP 名称，只对**最近一次五星**做名称匹配。不联网查卡池，跨版本请自己判断。
- **综合运气**：拿平均抽数跟角色池约 62 抽的综合期望比一比，**纯娱乐**，不是概率模型。
- 未知卡池类型会显示成「卡池 xxx」，不硬编中文名，避免误导。

---

## 隐私

- 零外部请求：没有 CDN、没有字体外链、没有统计、没有 API 调用。Service Worker 也只缓存同源文件。
- 数据存在 IndexedDB（兜底 localStorage），只在本浏览器里。
- 「清空本机记录」会删掉全部记录；建议先导出备份。

---

## 已知限制

- 不会自动同步、不会抓 authKey、不会读游戏缓存 —— 这是手机端路线和 Windows 端最大的差别。
- 不识别具体是哪一期卡池、哪位 UP，除非你手填名称。
- 导出为 UIGF v4 时，非原神分区按原 `gacha_type` 写回，个别工具可能对 `uigf_gacha_type` 有额外要求。
- 单文件版与 PWA 版存储互相独立。
- iOS 也能用（Safari → 分享 → 添加到主屏幕），但本版优先按 Android 12 / MIUI 14 的手势条、安全区域和文件选择器调过。

---

## 二次开发

```bash
node test-core.mjs        # 格式兼容自测
python3 build-single.py   # 改完源码后重新生成单文件版
```

`core.js` 是无 DOM 依赖的纯逻辑层（`parse` / `analyze` / `exportUigf`），`app.js` 只管界面。想接其它数据源，替换导入层即可，统计层不用动。

## 集成版：非小酋 → 本页 的两步流程

导入页顶部做了「两步拿到记录」：

1. **① 打开记录站** —— 原生 APK 走内嵌 WebView（首次启动自动进入，之后再启动会弹窗询问「直接查看 / 去取记录」）；PWA / 单文件版回落 `window.open` 新开标签，本页留在后台，不向对方传任何本机数据。
2. **② 接住后返回** —— APK 内导出文件被直接拦下并自动回本页渲染；PWA 则用 `visibilitychange` 检测到从外部标签回来，弹出提示条一键进导入页。

另外接了三条「把内容递进来」的路：

- 选择 JSON 文件（MIUI 最稳的主路径）
- 粘贴 JSON 全文
- **Web Share Target（GET）**：`manifest.webmanifest` 里声明了 `share_target`，Android 分享菜单里选「望月祈愿簿」，会把分享的 `text` / `url` / `title` 拼到 `./index.html?text=...`。页面在 `?text=` 以 `{` 或 `[` 开头时直接解析导入，并清掉 query 防重复；其余内容（包括祈愿链接）只放进粘贴框由用户确认，**绝不自动请求、绝不回传授权链接**。

**必须说清的边界**：两个站点不同源，浏览器不允许我方页面读取非小酋的下载文件、也不允许把对方页面塞进 iframe；非小酋也不会主动回调我们。所以「自动获得下载链接再跳回来」做不到，能做到的是「打开 → 导出 → 切回来 → 自动把接文件的入口递到手边」。另外导出物是 **JSON 文件**，不是「下载链接」；祈愿查询链接含授权信息，不要复制回传、不要发人。

文件形式的分享（`multipart/form-data` POST）需要服务端接收，纯静态托管接不住，所以本版用 GET 文本分享 + 文件选择器覆盖。想让「文件管理器 → 分享 JSON → 直接进 APK」，见 `android/README.md` 末尾的 intent-filter 说明。

## 米家三件套：原神 / 星穹铁道 / 绝区零

解析层从一开始就按 UIGF v4 的三分区设计（`hk4e` / `hkrpg` / `nap`），也兼容老 UIGF v2.x/v3.0 与 SRGF v1.0。概览页有「米家三件套」卡片，显示三款游戏各导入了多少抽、多少个五星；点未导入的格子会跳到取数路径说明。

| 游戏 | 分区 / 格式 | 数据从哪来 |
| --- | --- | --- |
| 原神 | `hk4e`、老 UIGF v2.x/v3.0 | 记录站扫码 / 链接导入 → 导出 UIGF，APK 直接接住 |
| 星穹铁道 | `hkrpg`、SRGF v1.0 | 记录站（星铁分析回归后）/ 链接导入 → 导出 UIGF 或 SRGF |
| 绝区零 | `nap`（UIGF v4.0+） | APK 内「米游社战绩同步」一键拉取；电脑导出工具作兜底 |

**为什么记录站里没有绝区零**：取数站目前只做原神与星铁，不提供绝区零的抽卡记录导出；官方「调频统计工具」能按六频道看统计，但**不导出 UIGF 文件**。所以缺的是数据源，不是本工具的解析能力 —— 换个站点不解决这个问题，得换取数链路。

### 纯手机端：米游社战绩接口

导入页点「📡 从米游社同步绝区零」进入原生同步页：

1. 内嵌 WebView 登录米游社（扫码 / 短信），点「读取当前登录态 Cookie」
2. 填 DS 签名参数（salt / `x-rpc-app_version` / `x-rpc-device_fp`）
3. 点「开始同步」→ `getUserGameRolesByCookie` 查 `nap_cn` 角色 → 逐频道分页请求
   `event/game_record_zzz/api/zzz/gacha_record`（`1/2/3/5/102/103`）
4. 本地把 `rarity S/A/B` 映射成 UIGF `rank_type 5/4/3`，组装 **UIGF v4 `nap` 分区**
5. 写进 `Inbox` → 自动回主页面分片拉回并渲染（复用已有的接文件通道）

只请求米哈游官方域名；登录态只存在 App 私有配置里，不经过任何第三方服务器，也不读密码框内容。

> **关于 HoYoGet**：它并不是「登录账号直接读数据」，而是拿米游社登录态去换一个 24 小时有效的 authkey 抽卡链接（也提供 ADB / 云游戏 / Shizuku 等获取方式）。停更后失效的是 DS 签名 salt、`x-rpc-app_version`、设备指纹与登录设备验证的**接口适配**，不是米哈游对这个 App 的专门封杀。所以参数做成运行时可配置、失效时改一处即可，不必重新编译 APK —— 这正是把 HoYoGet 打倒的那个维护问题。
>
> 风险如实说：需要有效的登录态与匹配的 DS 参数；接口随米游社客户端版本变动；账号侧存在风控/设备验证的不确定性。沙盒里没有真实账号与凭证，**没有做过端到端真机验证**，参数不对时同步页会明确报 retcode 与原因，不会假装成功。

**兜底（不依赖战绩接口）**：在电脑用导出工具（`zzz-signal-search-export`、绝区零工具箱、HoYo.Gacha 等）生成 **UIGF v4 的 `nap` 分区** JSON → 微信/QQ 传到手机 → 用「选择 JSON 文件」或系统「分享 → 望月祈愿簿」递进来。APK 的 `ACTION_VIEW` / `ACTION_SEND` 会直接接住并渲染。

绝区零频道规则（各频道保底独立，不共用计数）：

| gacha_type | 频道 | 五星硬保底 |
| --- | --- | --- |
| `1` | 常驻频段 | 90 |
| `2` | 独家频段 | 90 |
| `3` | 音擎频段 | 80 |
| `5` | 邦布频段 | 80 |
| `102` / `103` | 独家重映 / 音擎回响 | 90 / 80 |

> `102`/`103` 是 2.5 版本后官方 API 新增的复刻频道，UIGF v4.2 标准只列了 `1/2/3/5`，但部分导出工具会直接写这两个值，这里一并识别，避免被显示成「卡池 102」。
> 点「载入演示数据」会生成三游戏 UIGF v4 的 690 条记录，可先看一遍三件套齐了是什么样。

## 原生 APK：把下载文件直接接住并绘制到网页

**这是推荐方案**，见 `android-native/README.md`。和 TWA 外壳的区别很关键：

- TWA 的页面由 **Chrome 进程**渲染，App 只是个 Launcher → 摸不到下载事件，上一轮说的「做不到」只在这个前提下成立。
- 原生壳是**咱自己的 WebView + 咱自己的进程** → 下载事件、文件 Uri、JS 注入全在手里的。

三条接文件的路：

1. `ACTION_VIEW` / `ACTION_SEND`：点下载完成通知、或文件管理器「分享 → 望月祈愿簿」，`ContentResolver` 直接读 Uri（**主路径**，无需存储权限）
2. `DOWNLOAD_COMPLETE` 广播：系统下载完成瞬间自动接住，存进 App 私有 pending 并发通知
3. 内嵌 WebView hook `a[download].click()`：用 FileReader 把 Blob 读成文本回传，**浏览器根本不落文件**，这就是字面意义的「打断下载」

拿到文本后统一写 `pending.json`，网页侧用 `MgBridge.pendingChunk()` 分片取回（避开跨进程大字符串上限），拼好直接 `ingest()` 渲染并切到概览页。网页代码只多了 `openFXQ()` 走桥 + 启动时 `drainPending()`，普通浏览器里对象不存在会自动回落，**同一份代码三端通用**。

网页直接打进 `assets/www/`，从 `file://` 加载 → 完全离线、不需要 https 托管、不需要 assetlinks、本来就没地址栏。

> 边界：路径 ③ 依赖对方页面用 `a.click()` 导出，实测可行，现在是 APK 首次启动的默认取数路径；① ② 作为兜底。只放行 `feixiaoqiu.com`，`pushChunk` 仅在内部模式接受，防外部页面伪造；「从浏览器打开」入口已移除。
> 应用内统一把取数页称作「记录站」，原名写在导入页的「赞助与致谢」卡片里，不出现在按钮、弹窗与提示中。

## 自建仓库与 CI 出 APK

**推荐** Actions → `构建原生 APK（可接住下载文件）`；`android-native/README.md` 有完整步骤。
备选 TWA 方案见 `android/README.md`。共同要点：

- **不需要也不应该把 GitHub token 交给任何人**。把本目录 `git init` → push 到你自己的仓库即可；CI 用的是仓库 Secrets（`APP_HOST` / `KEYSTORE_BASE64` / `KEYSTORE_PASSWORD` / `KEY_PASSWORD`），构建过程不接触你的账号凭据。
- 顺序：先把 PWA 部署到 https → 配好 4 个 Secrets → Actions 手动触发 → 下载 `app-release-signed.apk` 和 `assetlinks.json` → 把 assetlinks 放到站点 `/.well-known/` 才会隐藏地址栏。
- APK 是 TWA 外壳，里面不打包网页；改网页直接 push 静态托管即可，不用重新出包。
- TWA 方案里点「去非小酋」仍会在 Custom Tab / 外部浏览器打开；原生 APK 方案已改为内嵌。

---

本目录代码可自由修改使用；UIGF / SRGF 规范版权归 UIGF-Org，格式说明见 <https://uigf.org>。
