/* ADB / Shizuku 链路常量自测：node test-adb.mjs
   不连真机，检查原生侧的端点、卡池表、映射与自动填参逻辑是否互相自洽。 */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const J = f => fs.readFileSync(new URL('./android-native/app/src/main/java/com/example/moongazer/' + f, import.meta.url), 'utf8');
const cfg = J('HoyoConfig.java'), fetch = J('HoyoGachaFetch.java'), auto = J('HoyoAutoConfig.java'), shell = J('ShizukuShell.java');
const ctx = vm.createContext({ console });
vm.runInContext(fs.readFileSync(new URL('./core.js', import.meta.url), 'utf8'), ctx);
const MG = ctx.MG;

// 1. 三游戏官方端点（查证过的国服 getGachaLog）
for (const [biz, url] of [
  ['hk4e_cn', 'https://public-operation-hk4e.mihoyo.com/gacha_info/api/getGachaLog'],
  ['hkrpg_cn', 'https://api-takumi.mihoyo.com/common/gacha_record/api/getGachaLog'],
  ['nap_cn', 'https://public-operation-nap.mihoyo.com/common/gacha_record/api/getGachaLog']
]) assert.ok(new RegExp(`\\{"${biz}",\\s+"${url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`).test(cfg), '端点不符: ' + biz);
assert.ok(cfg.includes('com.mihoyo.hyperion'), '米游社包名不符');
assert.ok(cfg.includes('{"hkrpg_cn", "1,2,11,12"}'), '星铁卡池表不符');

// 2. UIGF 频道号 ↔ 绝区零 API 四位号 的映射
const apiType = t => ({ '1': '1001', '2': '2001', '3': '3001', '5': '5001' })[t] || t;
const uigfType = t => ({ '1001': '1', '2001': '2', '3001': '3', '5001': '5' })[t] || t;
assert.ok(fetch.includes('case "2": return "2001"') && fetch.includes('case "2001": return "2"'), 'nap 频道映射不符');
for (const t of ['1', '2', '3', '5']) assert.equal(uigfType(apiType(t)), t);

// 3. 自动填参三项都要覆盖到
assert.ok(auto.includes('dumpsys", "package') && auto.includes('pickVersion'), 'app_version 自动获取缺失');
assert.ok(auto.includes('DEVICEFP') && auto.includes('x-rpc-device_fp'), 'device_fp 自动获取缺失');
assert.ok(auto.includes('saltCandidates') && auto.includes('verifySalt'), 'salt 扫描/实测缺失');
assert.ok(shell.includes('Shizuku.newProcess') && shell.includes('checkSelfPermission'), 'Shizuku 调用缺失');
assert.ok(auto.includes('HoyoConfig.save(ctx, salt, version, fp, cookie)'), '自动回写缺失');

// 4. 模拟 ADB 拉回来的明细组 UIGF，确认 core.js 能正确分析（数字 rank_type 不被吃掉）
const pools = { hk4e_cn: ['301', '302', '200'], hkrpg_cn: ['1', '11', '12'], nap_cn: apiType };
function build(game, types, rank) {
  const list = types.map((t, i) => ({
    gacha_type: game === 'nap_cn' ? uigfType(t) : t,
    item_id: 'x' + i, time: '2026-01-0' + (i + 1) + ' 10:00:00', id: '900' + i,
    name: '测试' + i, item_type: '角色', rank_type: rank, count: '1'
  }));
  return { info: { version: 'v4.0' }, [game.replace('_cn', '')]: [{ uid: '100000001', timezone: 8, lang: 'zh-cn', list }] };
}
for (const [game, types] of [['hk4e_cn', ['301', '302']], ['hkrpg_cn', ['1', '11']], ['nap_cn', ['1001', '2001']]]) {
  const p = MG.parse(JSON.stringify(build(game, types, '5')));
  assert.equal(p.family, 'uigf4');
  assert.equal(p.records.length, types.length);
  assert.equal(MG.analyze(p.records, '').r5, types.length, game + ' 五星判定丢失');
}
const nap = MG.parse(JSON.stringify(build('nap_cn', ['1001', '2001', '3001', '5001'], '4')));
const a = MG.analyze(nap.records, '');
assert.equal(a.pools.length, 4);
assert.equal(a.pools.find(x => x.key === '2').label, '独家频段');
assert.equal(MG.pityCap(a.pools.find(x => x.key === '3')), 80);
assert.equal(a.r4, 4, '数字 rank_type 应被当四星');

console.log('✅ ADB 链路通过：三游戏官方端点 / nap 频道映射 / 自动填参三项 / Shizuku 调用 / 数字 rank_type 兼容');

// ---- salt 形态判据：类名不能当盐，真盐不能因「无数字」被排除 ----
{
  const CLASS_WORDS = ['Impl','Configuration','Content','Activity','Manager','Provider','Service','Fragment','Application','Context','Listener','Adapter','Callback','Builder','Factory','Helper','Utils','Client','Handler','Receiver','Receive','Preference','Resource','Drawable','Inflater','Compat','Delegate','Observer','Registry','Controller','Repository','ViewModel','Lifecycle','Intent','Bundle','Parcel','Thread','Task'];
  const looks = (s) => {
    if (!s || s.length !== 32 || !/^[A-Za-z0-9]{32}$/.test(s)) return false;
    let upper=false, lower=false, switches=0, runLower=0, maxRunLower=0, prev='';
    for (let i=0;i<s.length;i++){
      const c=s[i], cu=/[A-Z]/.test(c), cl=/[a-z]/.test(c);
      if (cu){upper=true;runLower=0;} else if(cl){lower=true;runLower++;maxRunLower=Math.max(maxRunLower,runLower);} else if(/[0-9]/.test(c)){runLower=0;} else return false;
      if (i>0){const pu=/[A-Z]/.test(prev), pl=/[a-z]/.test(prev); if((cu&&pl)||(cl&&pu)) switches++;}
      prev=c;
    }
    if(!upper||!lower) return false;
    if(maxRunLower>=5||switches<6) return false;
    for(const w of CLASS_WORDS) if(s.includes(w)) return false;
    return !/^[0-9a-fA-F]+$/.test(s);
  };
  assert.equal(looks('7ReceiveContentConfigurationImpl'), false, '类名误判成 salt');
  assert.equal(looks('GuODIETRPuJxpiUQoZairQxHtmzZKYFl'), true, '纯字母真盐被误排除');
  assert.equal(looks('ACDpsiiEFSqqLiEpzXMuXNsLNqGkrIQc'), true, '纯字母真盐被误排除(2)');
  assert.equal(looks('xV8v4Qu54lUKrEYFZkJhB8cuOh9Asafs'), true, '带数字真盐被误排除');
  assert.equal(looks('t0qEgfub6cvueAPgR5m9aQWWVciEer7v'), true, '带数字真盐被误排除(2)');
  console.log('✅ salt 形态判据：类名被挡、四类真盐保留');
}

// ---- Java 源码静态扫描：不合法字符字面量（先剥离字符串再扫） ----
{
  const fs = await import('node:fs');
  const dir = 'android-native/app/src/main/java/com/example/moongazer';
  let bad = 0;
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.java'))) {
    const t = fs.readFileSync(`${dir}/${f}`, 'utf8');
    // 去掉双引号字符串与注释，只留下字符字面量
    const stripped = t.replace(/"(?:\\.|[^"\\])*"/g, '""')
                      .replace(/\/\*[\s\S]*?\*\//g, '')
                      .replace(/\/\/[^\n]*/g, '');
    for (const m of stripped.matchAll(/'([^'\\\n]|\\.)*'/g)) {
      const body = m[0].slice(1, -1);
      if (body.length > 1 && !/^\\.$/.test(body)) {
        console.error(`❌ ${f} 可疑字符字面量 ${m[0]}`); bad++;
      }
    }
  }
  assert.equal(bad, 0, 'Java 存在不合法字符字面量');
  console.log('✅ Java 字符字面量扫描通过');
}

// ---- v2 Web 登录态归一化：追加标准别名，不删原名 ----
{
  const effective = (cookie) => {
    const kv = new Map();
    for (const part of cookie.split(';')) {
      const s = part.trim(); if (!s) continue;
      const i = s.indexOf('='); if (i > 0 && !kv.has(s.slice(0, i))) kv.set(s.slice(0, i), s.slice(i + 1));
    }
    const alias = (from, to) => { const v = kv.get(from); if (v && !kv.has(to)) kv.set(to, v); };
    alias('cookie_token_v2', 'cookie_token'); alias('ltoken_v2', 'ltoken');
    alias('ltmid_v2', 'ltuid'); alias('account_mid_v2', 'ltuid'); alias('account_id_v2', 'account_id');
    return [...kv].map(([k, v]) => `${k}=${v}; `).join('').trim();
  };
  const raw = '_MHYUUID=u1; DEVICEFP=fp1; cookie_token_v2=CV2; account_mid_v2=M2; '
            + 'account_id_v2=A2; ltoken_v2=L2; ltmid_v2=T2; account_id=A1; ltuid=U1; '
            + 'MIHOYO_LOGIN_PLATFORM_LIFECYCLE_ID=x';
  const out = effective(raw);
  for (const k of ['cookie_token_v2=', 'ltoken_v2=', 'ltmid_v2=', 'account_id_v2=', 'DEVICEFP='])
    assert.ok(out.includes(k), '原名被删: ' + k);
  for (const k of ['cookie_token=CV2', 'ltoken=L2'])
    assert.ok(out.includes(k), '缺别名: ' + k);
  assert.ok(out.includes('account_id=A1'), '已有 account_id 被误覆盖');
  assert.ok(!out.includes('account_id=A2'), '不该用 account_id_v2 覆盖已有 account_id');
  assert.ok(out.includes('ltuid=U1'), '已有 ltuid 被覆盖');
  assert.ok(!out.includes('ltuid=T2'), '不该用 ltmid_v2 覆盖已有 ltuid');
  console.log('✅ v2 登录态别名归一化：原名保留、别名补齐、不覆盖已有键');
}

// ---- 导出链路：真的写文件，且不会被自己接回去 ----
{
  const fs = await import('node:fs');
  const main = fs.readFileSync('android-native/app/src/main/java/com/example/moongazer/MainActivity.java', 'utf8');
  const recv = fs.readFileSync('android-native/app/src/main/java/com/example/moongazer/DownloadReceiver.java', 'utf8');
  const app = fs.readFileSync('app.js', 'utf8');

  assert.ok(main.includes('void exportFile(String text, String name)'), '缺 exportFile 桥');
  assert.ok(main.includes('MediaStore.Downloads.EXTERNAL_CONTENT_URI'), '未走 MediaStore 公共下载目录');
  assert.ok(main.includes('DIRECTORY_DOWNLOADS + "/星历"'), '导出目录不是 下载/星历');
  assert.ok(main.includes('EXPORT_REQ'), '缺 SAF 兜底');
  assert.ok(main.includes('SELF_EXPORT_FLAG'), '缺自导出标记');
  assert.ok(main.includes('saveExport(text, "接住-"'), 'pushDone 未另存文件');
  assert.ok(recv.includes('name.startsWith("星历-")'), 'DownloadReceiver 未忽略自导出文件');
  assert.ok(app.includes('MgBridge.exportFile(txt, name)'), '网页导出未走原生桥');
  // 网页侧在非 APK 环境仍保留 blob 下载
  assert.ok(app.includes('URL.createObjectURL(blob)'), '浏览器/PWA 的导出被误删');
  // 前缀必须一致，否则接收侧拦不住
  const prefix = /EXPORT_PREFIX = "([^"]+)"/.exec(main)[1];
  assert.equal(prefix, '星历-', '前缀与 DownloadReceiver 判定不一致');
  console.log('✅ 导出链路：原生写文件 / SAF 兜底 / 自导出不接回 / 浏览器仍可下载');
}
