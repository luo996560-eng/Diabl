import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './support/game-harness.mjs';

const boot = async () => {
  const { sb } = await makeGame();
  sb.newGame();
  sb.confirmChar('男');
  sb.finishNameAndTalent();
  sb.chooseTalent(0);
  return { sb };
};

test('詞彙重組：抽出要點、重組句子，且不整段照抄', async () => {
  const { sb } = await makeGame();
  const C = sb.NiukouCompose;
  assert.ok(C, '重組模組應載入');
  const src = '水墨寫意的畫法始於唐代，以墨色的濃淡代替色彩，講究留白與氣韻。宋代以後，文人以書入畫，題跋與印章成為畫面的一部分。到了明清，人物與山水各自成派，刀劍器物也講究與衣冠相稱，不取異邦形制。';
  const out = C.summarize(src, { maxPoints: 3, seed: 'test' });
  assert.ok(out.text.length >= 12, out.text);
  assert.ok(out.points.length >= 1);
  assert.ok(out.quoteRatio <= 0.75, '與原文重疊過高：' + out.quoteRatio + ' ' + out.text);
  assert.ok(!out.text.includes('。宋'), '不應連續照抄原句');
  const p2 = C.paraphrase('其實這是非常重要的一件事，但是很多人不在意。');
  assert.ok(p2.length > 5);
  assert.ok(!p2.startsWith('其實'));
});

test('知識圖譜：查得到師父兵器、套裝加成與數量', async () => {
  const { sb } = await boot();
  const K = sb.NiukouKnowledge;
  const w = K.query('黃帝的兵器是什麼');
  assert.ok(w && w.confident, '應查得到兵器');
  assert.ok(w.text.includes('軒轅劍'), w.text);
  const s = K.query('不屈套裝三件效果');
  assert.ok(s && s.confident, '應查得到套裝');
  const c = K.query('有幾位師父');
  assert.ok(c && c.confident && /63/.test(c.text), c && c.text);
  const st = K.stats();
  assert.equal(st.masters, 63);
  assert.ok(st.skills >= 315, '功法數應含神話 180 門');
});

test('推理：比大小、算數字、套規則、排先後', async () => {
  const { sb } = await boot();
  const R = sb.NiukouReason;
  const state = { martial: 40, inner: 25, hp: 30, maxHp: 100, stress: 85, money: 20, age: 20, righteous: 10, demonic: 12 };
  const cmp = R.analyze('我武力還是內力高', { state });
  assert.ok(cmp && /武力/.test(cmp.text), cmp && cmp.text);
  const math = R.analyze('銀兩 300 買劍花 120 還剩多少', { state });
  assert.ok(math && /180/.test(math.text), math && math.text);
  const rule = R.analyze('壓力滿了會怎樣', { state });
  assert.ok(rule && /50/.test(rule.text), rule && rule.text);
  const plan = R.analyze('我現在該做什麼', { state });
  assert.ok(plan && plan.steps.length >= 1, plan && plan.text);
  assert.ok(/氣血|壓力/.test(plan.text));
});

test('問答會走知識與推理，並附推理步驟', async () => {
  const { sb } = await boot();
  const a = sb.NiukouGuide.ask('黃帝的兵器是什麼', { state: { martial: 10 } });
  assert.equal(a.domain, 'knowledge');
  assert.ok(a.text.includes('軒轅劍'), a.text);
  const b = sb.NiukouGuide.ask('壓力滿了會怎樣', { state: { stress: 99, hp: 50, maxHp: 100 } });
  assert.equal(b.domain, 'reason');
  assert.ok(Array.isArray(b.steps) && b.steps.length >= 1, '應有推理步驟');
});

test('練習場面板包含推理與重組區塊', async () => {
  const { sb } = await boot();
  const html = sb.NiukouLabUI.panel();
  assert.ok(html.includes('推理與詞彙重組'), '應有推理面板');
  assert.ok(html.includes('nkLabReason'), '應有推理按鈕');
  assert.ok(html.includes('nkLabComposeDemo'), '應有重組示範');
});
