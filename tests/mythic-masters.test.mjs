import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { makeGame } from './support/game-harness.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(await readFile(path.join(root, 'data/mythic-masters-zh-Hant.json'), 'utf8'));
const masters = data.masters;

test('神話師父共 36 位，正邪各半', () => {
  assert.equal(masters.length, 36);
  assert.equal(masters.filter((m) => m.side === '正道').length, 18);
  assert.equal(masters.filter((m) => m.side === '邪道').length, 18);
  masters.forEach((m) => {
    assert.ok(m.name && m.era && m.desc, m.name);
    assert.equal(m.story.length, 3, m.name + ' 應有三段故事');
    assert.ok(m.weapon && m.weapon.name, m.name + ' 缺少專屬兵器');
    ['記名', '親傳', '關門'].forEach((rk) => assert.ok(Array.isArray(m.skills[rk]) && m.skills[rk].length >= 1, m.name + ' ' + rk));
    assert.ok(m.mission && m.mission.name && m.mission.enemy, m.name + ' 缺少師門任務');
  });
});

test('名稱、兵器、功法都全域唯一，且不含日本兵器', () => {
  const names = new Set(), weapons = new Set(), skills = new Set(), effects = new Set();
  const japanese = /太刀|武士刀|打刀|脇差|肋差|忍者|手裏劍|苦無|村正|菊一文字|正宗刀|日本刀|和刀|刀鞘.*日本/;
  masters.forEach((m) => {
    assert.ok(!names.has(m.name), '重複名稱：' + m.name);
    names.add(m.name);
    assert.ok(!weapons.has(m.weapon.name), '重複兵器：' + m.weapon.name);
    weapons.add(m.weapon.name);
    assert.ok(!japanese.test(m.weapon.name), '疑似日本兵器：' + m.weapon.name);
    ['記名', '親傳', '關門'].forEach((rk) => {
      m.skills[rk].forEach((sk) => {
        assert.ok(!skills.has(sk.name), '重複功法：' + sk.name);
        skills.add(sk.name);
        const sig = sk.key + ':' + sk.val;
        assert.ok(!effects.has(sig), '特性數值重複：' + sk.name + ' ' + sig);
        effects.add(sig);
      });
    });
  });
  assert.equal(skills.size, 180);
});

test('三十六位神話師父已併入師父池，總數 63 且標記為神品神話', async () => {
  const { sb } = await makeGame();
  assert.equal(sb.MASTERS.length, 63);
  const mythic = sb.MASTERS.filter((m) => m.mythic);
  assert.equal(mythic.length, 36);
  mythic.forEach((m) => assert.equal(m.tier, '神品', m.name));
  assert.equal(sb.findMaster('黃帝').mythic, true);
  assert.equal(sb.findMaster('張三丰').mythic, undefined);
});

test('神話師父的水墨肖像分男女，女性不會拿到男性圖', async () => {
  const { sb } = await makeGame();
  const femaleIds = sb.InkArt.counts.wife;
  assert.equal(femaleIds, 68);
  ['女媧', '秦良玉', '玉嬌龍', '金鑲玉'].forEach((n) => {
    const html = sb.masterPortraitHTML(n, true);
    assert.match(html, /wife\/w\d{3}\.webp/, n);
    assert.equal(sb.InkArt.isFemaleWifeImage(/wife\/w\d{3}\.webp/.exec(html)[0]), true, n);
  });
  const maleHtml = sb.masterPortraitHTML('黃帝', true);
  assert.equal(sb.InkArt.isFemaleWifeImage(/wife\/w\d{3}\.webp/.exec(maleHtml)[0]), false);
});

test('拜神話師父會推演專屬故事線，並可接到師門任務', async () => {
  const { sb } = await makeGame();
  sb.newGame();
  sb.confirmChar('男');
  sb.finishNameAndTalent();
  sb.chooseTalent(0);
  sb.skipFirstLifeMaster();
  const m = sb.findMaster('黃帝');
  sb.S.master = { name: m.name, side: m.side, rank: 0, tier: m.tier, metMonth: 0, skills: [], weapon: null };
  sb.S.age = 18;
  const events = sb.buildMythicMasterEvents();
  assert.ok(events.length >= 1);
  const story = events.find((e) => /^my_story_/.test(e.id));
  assert.ok(story, '應有專屬故事事件');
  assert.ok(story.t.includes(m.story[0].slice(0, 12)), '事件文字應取自該師父的故事');
  story.o[0].f(sb.S);
  assert.equal(sb.S._mythic.arc, 1);
  sb.S.age = 20;
  const next = sb.buildMythicMasterEvents();
  const mission = next.find((e) => /^my_mission_/.test(e.id));
  assert.ok(mission, '應有師門任務事件');
  assert.ok(mission.t.includes(m.mission.name));
  mission.o[0].f(sb.S);
  assert.ok(sb.S._mythic.lastMission !== null);
});

test('神話師父之間的因果事件可產生，且不重複', async () => {
  const { sb } = await makeGame();
  sb.newGame();
  sb.confirmChar('男');
  sb.finishNameAndTalent();
  sb.chooseTalent(0);
  sb.S.age = 30;
  let found = null;
  for (let i = 0; i < 40 && !found; i++) {
    const list = sb.buildMythicFeudEvents();
    if (list.length) found = list[0];
  }
  assert.ok(found, '應能產生神話因果事件');
  assert.match(found.id, /^mf_/);
  assert.ok(found.o.length >= 3);
  found.o[0].f(sb.S);
  assert.equal(sb.S._mythic.feuds, 1);
});
