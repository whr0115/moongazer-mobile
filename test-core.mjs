/* core.js 逻辑自测：node test-core.mjs */
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const ctx = vm.createContext({ console });
vm.runInContext(fs.readFileSync(new URL('./core.js', import.meta.url), 'utf8'), ctx);
const MG = ctx.MG;
assert.ok(MG, 'MG 未挂载');

function rec(i, rank, type = '301', time) {
  return {
    gacha_type: type, item_id: 'item' + i, count: '1',
    time: time || `2024-01-${String((i % 28) + 1).padStart(2, '0')} 10:${String(i % 60).padStart(2, '0')}:00`,
    name: rank === '5' ? '测试五星' : rank === '4' ? '测试四星' : '三星武器',
    item_type: rank === '3' ? '武器' : '角色', rank_type: rank,
    // id 必须是字符串：UIGF 的 id 是 19 位，直接用数字相加会超出 2^53 丢精度
    id: '1700000000000000' + String(i).padStart(3, '0')
  };
}

// 1. UIGF v2.2（无 uigf_gacha_type，400 应与 301 合并保底）
const v22 = {
  info: { uid: '100000001', lang: 'zh-cn', export_time: '2024-02-01 00:00:00', export_app: '测试工具', uigf_version: 'v2.2' },
  list: [rec(1,'5','301','2024-01-01 10:00:00'), rec(2,'3'), rec(3,'4','400'), rec(4,'3'), rec(5,'3'), rec(6,'5','301'), rec(7,'3')]
};
let p = MG.parse(JSON.stringify(v22));
assert.equal(p.version, 'v2.2');
assert.equal(p.family, 'legacy');
assert.equal(p.records.length, 7);
assert.equal(p.groups.length, 1);
assert.equal(p.groups[0].game, 'hk4e');
let a = MG.analyze(p.records, '');
assert.equal(a.r5, 2);
assert.equal(a.pools.length, 1, 'gacha_type 400 应归并到 301 同一卡池');
assert.equal(a.pools[0].key, '301');
assert.equal(a.pools[0].pity5, 1, '最近五星后已垫 1 抽');
assert.equal(a.pools[0].five.length, 2);
assert.equal(a.pools[0].five[1].gap, 5);

// 2. UIGF v3.0（带 uigf_gacha_type）
const v30 = {
  info: { uid: '100000001', uigf_version: 'v3.0' },
  list: [Object.assign(rec(1,'5','400'), { uigf_gacha_type: '301' }),
         Object.assign(rec(2,'4','301'), { uigf_gacha_type: '301' })]
};
p = MG.parse(v30);
assert.equal(p.version, 'v3.0');
assert.equal(MG.poolKeyOf(p.records[0]), '301');

// 3. UIGF v4.0 多游戏多 UID
const v40 = {
  info: { export_timestamp: 1700000000, export_app: 'X', export_app_version: '1', version: 'v4.0' },
  hk4e: [
    { uid: '100000001', timezone: 8, lang: 'zh-cn', list: [rec(1,'5'), rec(2,'3')] },
    { uid: '100000002', timezone: 8, lang: 'zh-cn', list: [rec(3,'4')] }
  ],
  hkrpg: [{ uid: '800000001', timezone: 8, lang: 'zh-cn',
    list: [{ gacha_id:'2003', gacha_type:'11', item_id:'x', time:'2024-03-01 10:00:00', name:'流萤', item_type:'角色', rank_type:'5', id:'9001' }] }],
  nap: [{ uid: '120000001', timezone: 8, lang: 'zh-cn',
    list: [{ gacha_id:'3001', gacha_type:'3', item_id:'y', time:'2024-03-02 10:00:00', name:'艾莲', item_type:'角色', rank_type:'5', id:'9002' }] }]
};
p = MG.parse(v40);
assert.equal(p.version, 'v4.0');
assert.equal(p.family, 'uigf4');
assert.equal(p.records.length, 5);
assert.equal(p.groups.length, 4, '原神2个UID + 星铁 + 绝区零 = 4 组');
assert.ok(p.groups.some(g => g.game === 'hkrpg'));
assert.ok(p.groups.some(g => g.game === 'nap'));
a = MG.analyze(p.groups.find(g => g.game === 'hkrpg').records, '流萤');
assert.equal(a.upResult.hit, true);

// 4. SRGF v1.0
const srgf = {
  info: { uid: '800000001', lang: 'zh-cn', region_time_zone: 8, srgf_version: 'v1.0' },
  list: [{ gacha_id:'2003', gacha_type:'11', item_id:'x', time:'2023-05-07 10:47:00', name:'希儿', item_type:'角色', rank_type:'5', id:'1683425160001357994' }]
};
p = MG.parse(srgf);
assert.equal(p.family, 'srgf');
assert.equal(p.groups[0].game, 'hkrpg');
assert.equal(p.records[0].timezone, 8);

// 5. 裸数组 + 乱序 + 重复 id 去重
const bare = [rec(3,'4','301','2024-01-03 10:00:00'), rec(1,'5','301','2024-01-01 10:00:00'),
              rec(2,'3','301','2024-01-02 10:00:00'), rec(1,'5','301','2024-01-01 10:00:00')];
p = MG.parse(bare);
assert.equal(p.records.length, 3, '重复 id 应被去重');
assert.equal(p.records[0].time, '2024-01-01 10:00:00', '应按时间字符串升序，不转 Date');
assert.ok(p.warnings.length > 0);

// 6. 导出 UIGF v4 后回读，记录数不丢
const out = MG.exportUigf(p.records, p);
const round = MG.parse(out);
assert.equal(round.records.length, 3);
assert.equal(round.family, 'uigf4');
const outDoc = JSON.parse(out);
assert.ok(outDoc.hk4e && outDoc.hk4e[0].list[0].uigf_gacha_type);

// 7. 空文件必须给出可读错误而非崩溃成 undefined
assert.throws(() => MG.parse({ info: {}, hk4e: [] }), /没找到祈愿记录/);

console.log('✅ 全部 7 组断言通过：v2.2 / v3.0 / v4.0 多游戏多UID / SRGF / 裸数组 / 去重排序 / 导出回读');
