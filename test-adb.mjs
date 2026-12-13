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
