/* 战绩同步映射自测：node test-sync.mjs
   模拟 gacha_record 返回项 → 按 HoyoRecordSync 的规则组装 UIGF v4 nap
   → 交给 core.js 解析/分析，验证六频道、星级、保底、去重都能对上。 */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const ctx = vm.createContext({ console });
vm.runInContext(fs.readFileSync(new URL('./core.js', import.meta.url), 'utf8'), ctx);
const MG = ctx.MG;

// 校验原生侧的端点 / 频道 / 映射常量确实按查到的资料写对了
const cfg = fs.readFileSync(new URL('./android-native/app/src/main/java/com/example/moongazer/HoyoConfig.java', import.meta.url), 'utf8');
const sync = fs.readFileSync(new URL('./android-native/app/src/main/java/com/example/moongazer/HoyoRecordSync.java', import.meta.url), 'utf8');
assert.ok(cfg.includes('api-takumi-record.mihoyo.com/event/game_record_zzz/api/zzz/gacha_record'), '战绩端点不符');
assert.ok(cfg.includes('{"1", "2", "3", "5", "102", "103"}'), '六频道枚举不符');
assert.ok(cfg.includes('nap_cn'), 'game_biz 不符');
assert.ok(sync.includes('salt=" + salt + "&t=" + t + "&r=" + r') || sync.includes('"salt=" + salt'), 'DS 算法不符');
assert.ok(sync.includes('case "S": case "5": return "5"') && sync.includes('case "A": case "4": return "4"'), 'S/A/B 与 5/4/3 → rank_type 映射不符');
assert.ok(sync.includes('info.put("version", "v4.0")') && sync.includes('String key = gameBiz.startsWith("nap")') && sync.includes('doc.put(key, arr)'), 'UIGF v4 多游戏分区结构不符');

// 与 HoyoRecordSync.typeOf / rankOf / normTime 等价
const typeOf = t => t.includes('AVATAR') ? '代理人' : t.includes('WEAPON') ? '音擎' : t.includes('BANGBOO') ? '邦布' : t;
const rankOf = r => ({ S: '5', A: '4', B: '3' })[r] || '3';
const normTime = s => { let t = s.replace('T', ' '); if (t.length === 16) t += ':00'; return t.slice(0, 19); };

let seq = 0;
function item(gachaType, rarity, itemType, date) {
  return { id: '900000000000000' + (++seq), gacha_type: gachaType,
    item_id: 'z' + seq, item_name: '信号' + seq, item_type: itemType,
    rarity, date, count: '1' };
}

const raw = [
  item('1', 'S', 'ITEM_TYPE_AVATAR', '2026-01-01 10:00:00'),   // 常驻
  item('2', 'S', 'ITEM_TYPE_AVATAR', '2026-02-01 10:00:00'),   // 独家
  item('3', 'S', 'ITEM_TYPE_WEAPON', '2026-03-01 10:00:00'),   // 音擎
  item('5', 'A', 'ITEM_TYPE_BANGBOO', '2026-04-01 10:00:00'),  // 邦布
  item('102', 'B', 'ITEM_TYPE_AVATAR', '2026-05-01 10:00:00'), // 独家重映
  item('103', 'A', 'ITEM_TYPE_WEAPON', '2026-06-01 10:00:00'), // 音擎回响
  item('2', 'B', 'ITEM_TYPE_AVATAR', '2026-06-02 10:00')       // 分钟精度，应补齐秒
];

const list = raw.map(r => ({
  gacha_type: r.gacha_type, item_id: r.item_id, time: normTime(r.date), id: r.id,
  name: r.item_name, item_type: typeOf(r.item_type),
  rank_type: rankOf(r.rarity), count: '1'
}));

const doc = {
  info: { version: 'v4.0', export_timestamp: 1700000000, export_app: '星历', export_app_version: '1.0.0' },
  nap: [{ uid: '120000001', timezone: 8, lang: 'zh-cn', list }]
};

const p = MG.parse(JSON.stringify(doc));
assert.equal(p.family, 'uigf4');
assert.equal(p.groups.length, 1);
assert.equal(p.groups[0].game, 'nap');
assert.equal(p.records.length, 7);

const a = MG.analyze(p.records, '');
assert.equal(a.pools.length, 6, '六频道保底必须独立');
const pool = k => a.pools.find(x => x.key === k);
assert.equal(pool('1').label, '常驻频段');
assert.equal(pool('2').label, '独家频段');
assert.equal(pool('3').label, '音擎频段');
assert.equal(pool('5').label, '邦布频段');
assert.equal(pool('102').label, '独家重映');
assert.equal(pool('103').label, '音擎回响');
assert.equal(pool('2').isLimited, true);
assert.equal(pool('5').isLimited, false);
assert.equal(MG.pityCap(pool('3')), 80);
assert.equal(MG.pityCap(pool('103')), 80);
assert.equal(MG.pityCap(pool('2')), 90);

// S→5 / A→4 / B→3 与 UIGF 的 rank_type 语义一致
assert.equal(p.records.filter(r => r.rank === '5').length, 3);
assert.equal(p.records.filter(r => r.rank === '4').length, 2);
assert.equal(p.records.filter(r => r.rank === '3').length, 2);
assert.equal(p.records.find(r => r.gachaType === '5').itemType, '邦布');
assert.equal(p.records[6].time, '2026-06-02 10:00:00', '分钟精度应补齐为 UIGF 要求的 19 位');

// 分页边界重复 id 应被 buildUigf 去重（这里验证解析层同样不吃重复）
const dup = JSON.parse(JSON.stringify(doc));
dup.nap[0].list.push(dup.nap[0].list[0]);
assert.equal(MG.parse(JSON.stringify(dup)).records.length, 7, '重复 id 应被去重');

console.log('✅ 战绩同步映射通过：端点/DS/六频道常量 · S/A/B→5/4/3 · 时间格式 · 保底与限定判定 · 去重');

// ---- 结构化 date 与残缺 JSON 时间：界面不该再出现 {"year":2026,"month ----
{
  assert.equal(MG.normTime({ year: 2026, month: 1, day: 21, hour: 15, minute: 29, second: 44 }),
    '2026-01-21 15:29:44', '结构化 date 未拼成标准时间');
  assert.equal(MG.normTime({ year: 2026, month: 12, day: 3 }),
    '2026-12-03 00:00:00', '缺时分秒应补 0');
  assert.equal(MG.normTime('2026-01-21 15:29:44'), '2026-01-21 15:29:44', '正常字符串被误改');
  const broken = '{"year":2026,"month';   // 旧版 normTime 截断后的残串
  assert.ok(!String(MG.normTime(broken)).startsWith('{'), '残缺 JSON 仍原样显示');
  assert.equal(MG.normTime(broken), '2026-01-01 00:00:00', '残缺 JSON 未按年兜底');

  // Java 侧必须改用 optJSONObject("date")，不能再 optString 后截断
  assert.ok(sync.includes('optJSONObject("date")'), '原生侧未解析结构化 date');
  assert.ok(sync.includes('o.put("time", dateOf(r))'), '原生侧未用 dateOf');
  assert.ok(!sync.includes('o.put("time", normTime(r.optString("date"'), '旧的截断写法仍存在');

  // 走一遍完整 parse→analyze：月度 key、时间跨度、最近五星都不该带 JSON 片段
  const list = [
    { id: '1', gacha_type: '1', item_id: '101', item_name: 'A', item_type: 'ITEM_TYPE_AVATAR',
      rarity: 'S', date: { year: 2026, month: 1, day: 21, hour: 15, minute: 29, second: 44 } },
    { id: '2', gacha_type: '2', item_id: '102', item_name: 'B', item_type: 'ITEM_TYPE_WEAPON',
      rarity: 'A', date: { year: 2026, month: 2, day: 3, hour: 9, minute: 5, second: 1 } }
  ].map(r => ({ ...r, time: MG.normTime(r.date),
                 rank_type: r.rarity === 'S' ? '5' : r.rarity === 'A' ? '4' : '3' }));
  const doc = { info: { version: 'v4.0' }, nap: [{ uid: '48090787', timezone: 8, lang: 'zh-cn', list }] };
  const parsed = MG.parse(JSON.stringify(doc));
  const an = MG.analyze(parsed.records);
  assert.equal(an.first, '2026-01-21 15:29:44', 'first 时间不对');
  assert.equal(an.last, '2026-02-03 09:05:01', 'last 时间不对');
  assert.equal(an.months.map(m => m.key).join(','), '2026-02,2026-01', '月度 key 不对');
  assert.ok(!JSON.stringify(an).includes('{"year"'), '分析结果里仍含 JSON 片段');
  assert.equal(an.fiveStars[0].time, '2026-01-21 15:29:44', '最近五星时间不对');
  console.log('✅ 结构化 date / 残缺 JSON 兜底 / 月度与时间跨度显示校验通过');
}
