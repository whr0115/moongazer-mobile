# 星历（使用 aarch64/ 使用 aarch64 适配版）

一个**从零独立编写**的安卓抽卡记录查看器：原神 / 星穹铁道 / 绝区零三款游戏，UIGF / SRGF 在本地解析，算总抽数、五星/四星率、各卡池垫数与平均出货、最近五星、月度分布。网页、原生 APK 壳、CI 构建脚本全部自行实现，**不包含任何第三方同类项目的代码**。

数据只存在本机：不上传、不经过第三方服务器；需要取数时由用户自己登录官方账号，取到的记录也只留在本机。

顶栏不显示应用名，而是一句**一言**（`v1.hitokoto.cn` 的中文句子），下面一行小字是它的出处；点句子可按服务方要求跳到 `https://hitokoto.cn?uuid=...`。联网时由 APK 原生侧请求接口、只保留含中文的句子，没网则显示本地兜底句，不影响离线使用。

---

## 打开方式

### 主方式：安装 APK

从 [Releases](https://github.com/whr0115/moongazer-mobile/releases/latest) 下载 `moongazer-mobile.apk`，使用 aarch64 允许「未知来源」后直接安装。网页已经打进 APK，完全离线，不用托管、不用配域名。

启动后的流程：

1. **全新安装第一次打开** → 直接进 APK 内嵌的记录站，扫码 / 链接导入 → 导出 UIGF JSON。
2. 导出文件被内嵌页直接拦下，**不落下载目录** → 自动回到祈愿簿并渲染统计。
3. **第二次及以后打开** → 弹窗问「直接查看 / 去取记录」，选「直接查看」就直接看本机已有数据，选「去取记录」再去取数页。
4. 从下载通知、文件管理器「分享 → 星历」递文件进来时**不弹窗**，直接渲染；按系统返回键可随时从取数页回来。

> 每次 CI 构建签名不同（临时签名），覆盖安装会报签名不一致，先卸载旧版；要固定签名在仓库 Secrets 配 `KEYSTORE_BASE64` / `KEYSTORE_PASSWORD` / `KEY_PASSWORD`。

### 备选：PWA / 单文件版

不装 APK 也能用同一份网页代码：

- **PWA**：整个目录放到 `https://` 静态托管（GitHub Pages / Cloudflare Pages 等），用 **Chrome** 打开 → 右上角 ⋮ → 安装应用。首次联网打开后断网也能看；使用 aarch64 建议把 Chrome 省电策略设为「无限制」。
- **单文件版**：把 `星历-单文件版.html` 传到手机，文件管理器点它选**浏览器**打开，零部署直接能用；不能装桌面。

> 单文件版和 PWA 版是两套独立存储，数据不互通，认准一个用；换之前先导出备份。

---

## 怎么拿到 UIGF JSON

导入路线**只吃不抓**，所以先要有导出文件（绝区零也可走下面的米游社战绩同步，不必找文件）：

1. 在任意支持 UIGF 导出的祈愿记录工具里导出 `.json`（原神 / 星铁 / 绝区零都行）。
2. 传到手机；或者直接在手机浏览器里用导出功能，把内容复制下来。
3. 打开本工具 → **导入** → 「选择 JSON 文件」；若 使用 aarch64文件选择器选不动，用「**粘贴文本**」：把 JSON 全文复制进文本框 → 解析并导入。

**使用 aarch64 常见坑：**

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

- 网页侧零外部请求：没有 CDN、没有字体外链、没有统计、没有 API 调用。Service Worker 也只缓存同源文件；APK 的战绩同步只请求米哈游官方域名。
- 数据存在 IndexedDB（兜底 localStorage），只在本浏览器里。
- 「清空本机记录」会删掉全部记录；建议先导出备份。

---

## 已知限制

- 不会抓 authKey、不会读游戏缓存；「自动取数」走的是登录米游社后调官方战绩接口，不是读本机游戏数据。
- 不识别具体是哪一期卡池、哪位 UP，除非你手填名称。
- 导出为 UIGF v4 时，非原神分区按原 `gacha_type` 写回，个别工具可能对 `uigf_gacha_type` 有额外要求。
- 单文件版与 PWA 版存储互相独立。
- iOS 也能用（Safari → 分享 → 添加到主屏幕），但本版优先按 使用 aarch64/ 使用 aarch64 的手势条、安全区域和文件选择器调过。

---

## 二次开发

```bash
node test-core.mjs        # 格式兼容自测
python3 build-single.py   # 改完源码后重新生成单文件版
```

`core.js` 是无 DOM 依赖的纯逻辑层（`parse` / `analyze` / `exportUigf`），`app.js` 只管界面。想接其它数据源，替换导入层即可，统计层不用动。

## 集成版：记录站 → 本页 的两步流程

导入页顶部做了「两步拿到记录」：

1. **① 打开记录站** —— 原生 APK 走内嵌 WebView（首次启动自动进入，之后再启动会弹窗询问「直接查看 / 去取记录」）；PWA / 单文件版回落 `window.open` 新开标签，本页留在后台，不向对方传任何本机数据。
2. **② 接住后返回** —— APK 内导出文件被直接拦下并自动回本页渲染；PWA 则用 `visibilitychange` 检测到从外部标签回来，弹出提示条一键进导入页。

另外接了三条「把内容递进来」的路：

- 选择 JSON 文件（使用 aarch64最稳的主路径）
- 粘贴 JSON 全文
- **Web Share Target（GET）**：`manifest.webmanifest` 里声明了 `share_target`，Android 分享菜单里选「星历」，会把分享的 `text` / `url` / `title` 拼到 `./index.html?text=...`。页面在 `?text=` 以 `{` 或 `[` 开头时直接解析导入，并清掉 query 防重复；其余内容（包括祈愿链接）只放进粘贴框由用户确认，**绝不自动请求、绝不回传授权链接**。

**必须说清的边界**：两个站点不同源，浏览器不允许我方页面读取记录站的下载文件、也不允许把对方页面塞进 iframe；对方也不会主动回调我们。所以「自动获得下载链接再跳回来」做不到，能做到的是「打开 → 导出 → 切回来 → 自动把接文件的入口递到手边」。另外导出物是 **JSON 文件**，不是「下载链接」；祈愿查询链接含授权信息，不要复制回传、不要发人。

文件形式的分享（`multipart/form-data` POST）需要服务端接收，纯静态托管接不住，所以本版用 GET 文本分享 + 文件选择器覆盖。想让「文件管理器 → 分享 JSON → 直接进 APK」，见 `android/README.md` 末尾的 intent-filter 说明。

## 米家三件套：原神 / 星穹铁道 / 绝区零

解析层从一开始就按 UIGF v4 的三分区设计（`hk4e` / `hkrpg` / `nap`），也兼容老 UIGF v2.x/v3.0 与 SRGF v1.0。概览页有「米家三件套」卡片，显示三款游戏各导入了多少抽、多少个五星；点未导入的格子会跳到取数路径说明。

| 游戏 | 分区 / 格式 | 数据从哪来 |
| --- | --- | --- |
| 原神 | `hk4e`、老 UIGF v2.x/v3.0 | 记录站扫码 / 链接导入 → 导出 UIGF，APK 直接接住 |
| 星穹铁道 | `hkrpg`、SRGF v1.0 | 记录站（星铁分析回归后）/ 链接导入 → 导出 UIGF 或 SRGF |
| 绝区零 | `nap`（UIGF v4.0+） | APK 内「米游社战绩同步」一键拉取；电脑导出工具作兜底 |

**为什么记录站里没有绝区零**：取数站目前只做原神与星铁，不提供绝区零的抽卡记录导出；官方「调频统计工具」能按六频道看统计，但**不导出 UIGF 文件**。所以缺的是数据源，不是本工具的解析能力 —— 换个站点不解决这个问题，得换取数链路。

### 米游社一键同步（选游戏，不装 Shizuku 也能用）

导入页点「📡 米游社一键同步（选游戏）」进入原生同步页，可切换**原神 / 星穹铁道 / 绝区零**：

- **原神**：`genAuthKey` 用 SToken 换 Auth Key B（`auth_appid=webview_gacha`）→ 官方 `public-operation-hk4e.mihoyo.com/gacha_info/api/getGachaLog` 逐池（100/200/301/302/400/500）拉全量明细 → UIGF v4 `hk4e` 分区。
- **绝区零**：走下面的战绩接口六频道明细 → UIGF v4 `nap` 分区。
- **星穹铁道**：米游社官方小程序接口只提供**五星列表 / 垫抽 / 池统计**（无每抽明细），且社区早已确认 stoken 生成的 authkey 对星铁无效，所以不假装能一键全量；同步页会明确提示改用「记录站」或 ADB 取数。

> **记录站一直保留**：有人不会 ADB、也不想碰米游社参数，内嵌取数页仍是最省事的一条路；三条路线并存，互不替代。

绝区零战绩接口的链路：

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

### ADB / Shizuku：参数不用手填，崩铁也能一键取全量

同步页现在有「**① 申请 Shizuku 授权**」「**② 自动获取参数**」「**📡 抓抽卡链接取全量记录**」三个按钮。

**参数自动填**（对应同步页原先那三个要手填的框）：

| 参数 | 怎么自动拿到 |
| --- | --- |
| `x-rpc-app_version` | Shizuku 跑 `dumpsys package com.mihoyo.hyperion`，取 `versionName` |
| `x-rpc-device_fp` | 从 WebView 登录态里抽 `DEVICEFP`（截图里本来就有这个值） |
| DS 签名 `salt` | `pm path` 定位米游社 `base.apk` → 借 shell 读出来 → 扫 dex 里的 32 位常量候选 → 用真实请求逐个实测，挑出能过签名的那个 |
| 登录态 Cookie | 从 `CookieManager` 直接读，不用复制粘贴 |

拿到后写回本机配置；有登录态时 salt 会实测校正，版本更新后重新点一次「自动获取参数」即可，不用重编译 APK。

> **明明登录成功、出来却说没登录，再点进去又要重登**：三个原因叠在一起——① 登录 WebView 每次关闭都被置空重建，会话没保住；② 关闭时没 `flush()`，刚写入的会话 Cookie 还没落盘就去读；③「读取登录态」和「自动获取参数」各写了一份域名/token 判定，一边认一边不认；另外再次打开仍强制跳 `#/login` 登录路由，看起来就像"又要重新登录"。现在统一成 `HoyoCookie`：复用同一个 WebView、读取前 flush、跨 9 个常见域取全串，只有含 `stoken`/`ltoken`/`cookie_token`/`login_ticket` 等才算登录态（避免把 `_ga` 这类统计 Cookie 当成登录态存进去）；检测到登录态后再次打开直接跳米游社首页，不再渲染登录表单。
>
> **如实说一层限制**：米游社 Web 登录页通常只给 `ltoken`/`cookie_token`，**不给 `stoken`**（要拿 `login_ticket` 再换一次）。`genAuthKey` 和部分 DS 接口要 stoken，所以 Web 登录态可能仍让接口返回 `retcode=-100`。状态栏会明确写「有 Web 登录态，但没有 stoken」，不会再笼统说"没登录"。不想碰这层就直接走「📡 抓抽卡链接取全量记录」，三游戏都不需要 stoken / Cookie / salt。

> **登录页打不开 / 被挡住**：早期版本把登录 WebView 固定 280dp 塞在滚动布局里，验证码框和登录按钮被裁在可视区外。现在点「🌐 登录米游社（整页）」会开一个整屏对话框，WebView 占满剩余高度、页面自己能滚；底部有「读取登录态并关闭」和「关闭」。UA 也改成了手机 Chrome，避免米游社只渲染半屏。没读到登录态就点开始同步会直接提示先登录，不再抛 `retcode=-100`。

### 诊断日志（不用反复登录试）

同步页首屏「📋 诊断日志」→ 查看 / 复制全部 / 清空。日志写在 App 私有目录 `mg-diagnose.log`，**不联网、不上传**，`stoken`/`ltoken`/`cookie_token`/`authkey` 等的值一律替换成 `***`，Cookie 只记 key 名。

覆盖「登录米游社 → 读取登录态 → ① 申请授权 → ② 自动获取参数 → 保存参数 → 开始同步」每个按钮：
- 登录页每次 `onPageStarted` / `shouldOverrideUrlLoading` / `onPageFinished` 的 URL、HTTP 错误码、读到哪些 Cookie key
- 自动填参每一步 shell 命令（`dumpsys` / `pm path`）的原始结果、扫到几个 salt 候选、每个候选实测的 `retcode`、最终落盘的参数形态
- 开始同步时 `missing()` 结果、每个官方接口的 `retcode` 与 message、异常发生的具体步骤

一次失败复制出来就能定位，不必一天登四五遍米游社（重复登录会触发风控）。

> **自动填好了一串像类名的 salt（例如 `7ReceiveContentConfigurationImpl`）**：旧启发式「32 位 + 大小写 + 必须含数字」既排除了真盐（部分版本 salt 全是字母），又把 dex 里的类名常量当成了盐；实测没通过时还会把首个候选写进配置。现在改成形态判据：大小写切换 ≥6、无 5+ 连续小写、不含 `Impl`/`Configuration`/`Receive` 等类名片段、非纯 hex；**实测没通过的候选一律清空**，不会留在配置里。`x-rpc-app_version` 必须和 salt 同版本，两者对不上签名照样过不了。
>
> **截图里 Cookie 只有 `_MHYUUID` / `DEVICEFP*` / `mi18nLang`**：这些是设备指纹和语言标记，**一个登录 token 都没有**，所以"还没登录态"不是误报。米游社页面能显示个人页，不等于登录 Cookie 写进了 `CookieManager` 可读的域；Web 登录通常也只给 `ltoken`/`cookie_token`，不给 `stoken`，而 `genAuthKey` 和 DS 接口要 stoken。状态栏现在会明确区分这两种情况。

> **显示「自动获取失败」时看这里**：状态栏会写明卡在哪一步（读取版本 / 定位安装包 / 扫描 / 实测）和具体原因。常见三种：
> ① Shizuku 没启动或没授权 → 先装 Shizuku 用无线调试启动，再点「① 申请 Shizuku 授权」；使用 aarch64还要开「USB 调试（安全设置）」。
> ② 手机没装米游社 App → `pm path` 找不到 APK，自然扫不出 salt。
> ③ 米游社客户端加固 / 改了常量存放方式 → 扫不到 32 位候选。
>
> 早期版本是把整个米游社 APK（上百 MB）读进内存再写临时文件解压，容易 OOM / 超时，表现就是笼统的"获取失败"；现在改成借 shell 流式读、边读边解压 dex 扫候选，内存恒定，也不落临时文件。
> **真不想碰这些参数**：直接用「📡 抓抽卡链接取全量记录」，三游戏都不需要 salt / Cookie / 指纹 —— 这才是"完全不用自己填"的那条路。

**ADB 取数**（推荐给崩铁）：借 Shizuku 跑 `logcat` 抓游戏自己生成的 authkey 链接 → 按 `game_biz` 选官方 `getGachaLog` 端点 → 逐频道分页拉全量明细 → 本地组 UIGF v4 → 走现成的 `Inbox` 通道自动渲染。

- 不需要米游社 Cookie、不需要 DS salt / 指纹，绕开了战绩接口那套随版本失效的参数维护
- 三游戏都适用：原神 `public-operation-hk4e`、星铁 `api-takumi.mihoyo.com/common/gacha_record`、绝区零 `public-operation-nap`
- 绝区零官方 API 用 `1001/2001/3001/5001` 这类四位频道号，这里映射回 UIGF 的 `1/2/3/5`
- 取数前会提示去游戏里打开一次「祈愿 / 跃迁 / 调频历史」页并翻一页，让日志里出现链接
- authkey 是游戏生成的只读临时凭据（约 24 小时），只能读抽卡记录；不读游戏私有目录、不注入进程、不改游戏文件

> **Shizuku 不是「申请个权限就完事」**：它是用 ADB / root 起一个带 shell 特权的进程，App 借它跑命令。使用 aarch64 可用无线调试在手机上无电脑启动，但重启后可能要重新配对；使用 aarch64还要开「USB 调试（安全设置）」、通知切「原生样式」、放行后台运行。
> **如实说**：沙盒没有真机，Shizuku 授权、logcat 格式、salt 实测这三段没做过端到端真机验证；命令失败会明确报原因，不会假装成功。官方接口只保留约一年的记录窗口，游戏内界面只显示近 6 个月。

**兜底（不依赖战绩接口）**：在电脑用导出工具（`zzz-signal-search-export`、绝区零工具箱、HoYo.Gacha 等）生成 **UIGF v4 的 `nap` 分区** JSON → 微信/QQ 传到手机 → 用「选择 JSON 文件」或系统「分享 → 星历」递进来。APK 的 `ACTION_VIEW` / `ACTION_SEND` 会直接接住并渲染。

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

1. `ACTION_VIEW` / `ACTION_SEND`：点下载完成通知、或文件管理器「分享 → 星历」，`ContentResolver` 直接读 Uri（**主路径**，无需存储权限）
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
- TWA 方案里点「前往记录站取数」仍会在 Custom Tab / 外部浏览器打开；原生 APK 方案已改为内嵌。

---

本目录代码可自由修改使用；UIGF / SRGF 规范版权归 UIGF-Org，格式说明见 <https://uigf.org>。


## 图标

桌面图标用选中的星盘图案（细线双轨道 + 金色八角星），源图归档在 `design/source.png`。

- PWA：`icons/icon-192.png`、`icon-512.png`、`icon-maskable-512.png`
- Android：`mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher.png` 与 `ic_launcher_round.png`
- 使用 aarch64 自适应：`mipmap-anydpi-v26/ic_launcher.xml`，前景 `ic_launcher_foreground.png`，背景色 `values/colors.xml`

使用 aarch64 会把图标裁成圆形/圆角，所以图案居中且四周留足安全区；maskable 与自适应前景分别缩到 82% / 62%。换配色或重生成：`python3 make-icons.py design/source.png`。


## 版本号

每次**成功出包**自动 +1（失败构建不占号），由 CI 读取上一个 `apk-vN` Release 计算：

- Release tag / 标题：`apk-vN` / `星历 APK · vN`
- APK 文件名：`moongazer-mobile-vN.apk`
- 包内 `versionName` / `versionCode`：均为 `N`，可在系统「应用信息」里核对
- `dist/moongazer-mobile.apk` 始终指向最新一版，方便直链取包

## 诊断日志排错实录（v26 日志 → v27 修复）

- `logcat -c` 成功但 stdout 为空，被旧判定当成「命令无输出」→ ADB 取数第一步就挂。改为**按退出码判定**，允许空输出。
- 已有登录态时打开 `www.miyoushe.com`，实际是「下载APP v2.120.0」宣传页，没有登录表单 → 现在已登录就不再打开登录页。
- Web 登录发的是 `cookie_token_v2`/`ltoken_v2`/`ltmid_v2`/`account_id_v2` 一整套 v2 态，老接口认的是 `cookie_token`/`ltoken`/`ltuid`/`account_id` → 请求侧自动补标准别名。
- 只有原神 `genAuthKey` 硬性要 stoken，之前一刀切把**绝区零**也拦了 → 现在绝区零直接用 v2 态跑，让接口 retcode 说话。


## 时间显示修复（v28）

绝区零战绩接口的 `date` 不是字符串，而是结构化对象：

```json
{"year":2026,"month":1,"day":21,"hour":15,"minute":29,"second":44}
```

旧版用 `optString("date")` 取值，`org.json` 会把对象转成 JSON 文本，再被 `normTime` 截成前 19 字符，于是界面上出现 `{"year":2026,"month`（时间跨度、最近五星、记录列表都是这串）。更要紧的是：**所有记录的 time 变成同一个 19 字符，排序完全失效**，月度分布、保底、平均出五星、最非的一次都会跟着算错。

修复：

- 原生侧 `dateOf()` 用 `optJSONObject("date")` 逐位拼成 `YYYY-MM-DD HH:mm:ss`，字段本身是 UTC+8 语义，不转 Date、不做时区换算；兼容 date 为字符串的旧结构。
- 解析层 `normTime` 兼容结构化对象与残缺 JSON 串，不会再让界面出现 JSON 片段。
- 载入时对已存的旧记录做一次时间清洗；合并导入改为**新数据覆盖同 id 旧记录**，否则坏时间记录会一直压住修好的新记录。
- 时间跨度只显示到日，不再拖一长串时分秒。
- 同步完成写日志：`共 N 条；结构化 date=X；仍无法解析时间=Y`。

⚠️ 装好 v28 后**再点一次「开始同步」**，把完整时间拉回来；之后统计数字会变化，是因为之前排序是乱的，不是数据丢了。


## 导出修复（v29）

旧版「⬇ 导出 UIGF v4」用 `Blob` + `a[download].click()`，在 Android WebView 里**根本不会落盘**：只触发 `DownloadListener` 弹一句提示；万一走了系统下载栈，`DOWNLOAD_COMPLETE` 广播又会被 `DownloadReceiver` 当成待导入数据接回去，形成自产自销 —— 点导出等于什么都没拿到。

现在：

- 网页检测到 `MgBridge.exportFile` 就把 UIGF 文本交给原生壳，用 `MediaStore.Downloads` 写到公共 **下载 / 星历** 目录（使用 aarch64 无需存储权限）；低版本或写入失败时退回 `ACTION_CREATE_DOCUMENT` 让用户自己挑位置。
- 文件名统一以 `星历-` 开头。`DownloadReceiver` 见到该前缀直接跳过；导出通知点开文件时也带自导出标记，`handleIntent` 不会再把它导回应用。
- 内嵌取数页「接住导出」的行为保留，但**同时另存一份真文件**到 下载 / 星历，既能直接渲染也能拿去备份。
- 浏览器 / PWA 版没有原生桥，仍走原来的 blob 下载，不受影响。

导出过程写 `EXPORT` 段诊断日志：文件名、字节数、MediaStore 成功或 SAF 兜底原因。
