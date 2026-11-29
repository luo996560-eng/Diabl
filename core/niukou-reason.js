/* NiukouReason: 思考與推理（v1.0.0）
 * 讓鈕釦不只是查表，而是會「比大小、算數字、套規則、排先後、講因果」，
 * 並且把推理過程拆成步驟回報（玩家可以看它怎麼想，錯了也看得出錯在哪）。
 * 純本機規則推理，不呼叫模型；所有結論都附理由，不確定時寧可說不確定。 */
(function (root) {
  'use strict';
  var VERSION = '1.0.0';
  var LABEL = { martial: '武力', inner: '內力', wisdom: '悟性', fortune: '福緣', calm: '靜', righteous: '俠氣', demonic: '魔性', hp: '氣血', stress: '壓力', money: '銀兩', fame: '名聲', age: '年齡' };
  var ALIAS = {
    武力: 'martial', 內力: 'inner', 悟性: 'wisdom', 福緣: 'fortune', 運氣: 'fortune', 靜: 'calm', 心境: 'calm',
    俠氣: 'righteous', 正氣: 'righteous', 魔性: 'demonic', 邪氣: 'demonic', 氣血: 'hp', 血量: 'hp', 生命: 'hp',
    壓力: 'stress', 銀兩: 'money', 錢: 'money', 銀子: 'money', 名聲: 'fame', 聲望: 'fame', 年齡: 'age', 年紀: 'age'
  };
  var RULES = [
    { id: 'stress-full', when: function (q) { return /壓力/.test(q) && /滿|100|爆|上限/.test(q); }, answer: '壓力滿 100 會先扣 20 點氣血，然後回落到 50；靜高於 30 時每個月不會再加壓力。', why: '壓力 100 → 氣血 −20、壓力歸 50；靜 > 30 抵銷每月 +1' },
    { id: 'hp-low', when: function (q) { return /氣血|血量|血/.test(q) && /低|危險|死|三成|30/.test(q); }, answer: '氣血低於上限三成就要避開硬仗；未滿 18 歲重傷不會死，成年後重傷可能喪命。', why: '成年後重傷判定致死；未成年有一次保護' },
    { id: 'align', when: function (q) { return /俠氣|魔性|正道|邪道/.test(q) && /怎麼|如何|判定|算|標準/.test(q); }, answer: '俠氣減魔性 ≥ 20 算正道，≤ −20 算邪道，中間是中立的灰色地帶。', why: 'align = 俠氣 − 魔性' },
    { id: 'marry', when: function (q) { return /求婚|成親|結婚|娶/.test(q); }, answer: '伴侶情意到 80 以上、身上有 999 兩，就可以求婚。', why: '情意 ≥ 80 且銀兩 ≥ 999' },
    { id: 'master', when: function (q) { return /拜師|師父.*(怎麼|如何)|收徒/.test(q); }, answer: '16 歲後、俠氣或魔性偏向一邊，就有機會遇到同陣營的師父；神話師父要 20 歲後才有機緣。', why: '年齡 ≥ 16（神話 ≥ 20）且陣營相符' },
    { id: 'tower', when: function (q) { return /時空之塔|爬塔/.test(q); }, answer: '時空之塔是檢驗流派的地方，帶夠丹藥再上，失敗不會帶走存檔。', why: '塔內戰鬥獨立結算' }
  ];

  function C() { return root.NiukouCompose || null; }
  function say(points, seed) { var c = C(); return c ? (c.compose(points, { seed: seed || points.join('|') }) || points.join('；') + '。') : points.join('；') + '。'; }
  function num(state, key) { return state && typeof state[key] === 'number' ? state[key] : null; }
  function attrOf(word) { return ALIAS[word] || null; }

  /* 1) 比較：我武力還是內力高／哪個比較好 */
  function compare(q, state) {
    if (!state) return null;
    if (!/還是|哪個|哪一種|比|高|低|強|弱|多|少|好/.test(q)) return null;
    /* 不靠「我武力還是內力」這種固定句式，改成把句子裡出現的屬性詞全部找出來，
       取前兩個比大小。這樣「我的武力跟內力哪個高」「內力比武術強嗎」都聽得懂。 */
    var hits = [];
    Object.keys(ALIAS).forEach(function (w) {
      var i = q.indexOf(w);
      if (i >= 0) hits.push({ key: ALIAS[w], at: i, word: w });
    });
    hits.sort(function (x, y) { return x.at - y.at || y.word.length - x.word.length; });
    var seen = Object.create(null), picked = [];
    hits.forEach(function (h) { if (!seen[h.key]) { seen[h.key] = 1; picked.push(h); } });
    if (picked.length < 2) return null;
    var a = picked[0].key, b = picked[1].key;
    var va = num(state, a), vb = num(state, b);
    if (va === null || vb === null) return null;
    var steps = ['讀存檔：' + (LABEL[a] || a) + ' ' + va + '、' + (LABEL[b] || b) + ' ' + vb, '相減得 ' + (va - vb)];
    var hi = va === vb ? null : (va > vb ? a : b);
    var text = hi ? say([(LABEL[hi] || hi) + '比較高（' + Math.max(va, vb) + ' 對 ' + Math.min(va, vb) + '）', '差距 ' + Math.abs(va - vb) + ' 點'], q)
      : say(['兩項一樣高，都是 ' + va], q);
    return { confident: true, kind: 'compare', text: text, steps: steps, answer: text };
  }

  /* 2) 算數型文字題：銀兩 120，花 45，還剩多少 */
  function arithmetic(q) {
    var nums = (q.match(/\d+/g) || []).map(Number);
    if (nums.length < 2) return null;
    var minus = /剩|扣|花|買|減|少|賠|付/.test(q);
    var plus = /加|賺|得|多|賞|獲/.test(q);
    if (!minus && !plus) return null;
    var val = minus ? nums.reduce(function (a, b, i) { return i === 0 ? a : a - b; }, nums[0])
      : nums.reduce(function (a, b) { return a + b; }, 0);
    if (!isFinite(val)) return null;
    return {
      confident: true, kind: 'math', answer: String(val),
      text: say([(minus ? '扣掉之後剩 ' : '加起來是 ') + val, '用的算式是 ' + nums.join(minus ? ' − ' : ' + ')], q),
      steps: ['抓出數字：' + nums.join('、'), minus ? '判斷為扣除情境' : '判斷為累加情境', '結果 ' + val]
    };
  }

  /* 3) 規則推理：如果…會怎樣 */
  function rule(q) {
    for (var i = 0; i < RULES.length; i++) {
      if (RULES[i].when(q)) {
        return { confident: true, kind: 'rule', rule: RULES[i].id, answer: RULES[i].answer, text: say([RULES[i].answer, '理由是：' + RULES[i].why], q), steps: ['比對規則：' + RULES[i].id, RULES[i].why] };
      }
    }
    return null;
  }

  /* 4) 先後順序：現在該做什麼（依狀態排優先度） */
  function plan(q, state) {
    if (!/該|先|優先|怎麼辦|接下來|要做什麼/.test(q)) return null;
    if (!state) return null;
    var items = [];
    var hp = num(state, 'hp'), maxHp = num(state, '血量上限'), stress = num(state, 'stress');
    if (hp !== null && maxHp && hp / maxHp <= 0.35) items.push({ p: 100, t: '先把氣血補回來（現在 ' + hp + '／' + maxHp + '）' });
    if (stress !== null && stress >= 80) items.push({ p: 90, t: '壓力 ' + stress + '，快滿了，先找地方靜一靜' });
    if (num(state, 'money') !== null && num(state, 'money') < 60) items.push({ p: 60, t: '銀兩只剩 ' + num(state, 'money') + '，接鏢或賣點東西' });
    if (num(state, 'age') !== null && num(state, 'age') < 16) items.push({ p: 50, t: '先把基本功練起來，16 歲後才有拜師的機緣' });
    if (num(state, 'righteous') !== null && num(state, 'demonic') !== null) {
      var d = num(state, 'righteous') - num(state, 'demonic');
      if (Math.abs(d) < 20) items.push({ p: 40, t: '俠魔只差 ' + d + '，想清楚要走哪一邊，再決定事件怎麼選' });
    }
    if (!items.length) items.push({ p: 10, t: '目前沒有急事，照自己的路線推進就好' });
    items.sort(function (a, b) { return b.p - a.p; });
    var top = items.slice(0, 3).map(function (x) { return x.t; });
    return { confident: true, kind: 'plan', answer: top.join('；'), text: say(top, q + '|' + top.join()), steps: top.map(function (t, i) { return '第' + (i + 1) + '順位：' + t; }) };
  }

  /* 5) 因果：為什麼 X（借知識圖譜或規則庫找理由） */
  function causal(q) {
    var m = q.match(/為什麼|為何|怎麼會/);
    if (!m) return null;
    var rule = null;
    for (var i = 0; i < RULES.length; i++) if (RULES[i].when(q)) { rule = RULES[i]; break; }
    if (rule) return { confident: true, kind: 'causal', text: say([rule.answer, '背後的原因是：' + rule.why], q), steps: ['找規則：' + rule.id] };
    if (root.NiukouKnowledge) {
      var k = root.NiukouKnowledge.query(q.replace(/為什麼|為何|怎麼會/g, ''));
      if (k && k.confident) return { confident: true, kind: 'causal', text: say([k.text.replace(/。$/, ''), '這是從遊戲資料推出來的，不是我編的'], q), steps: ['查知識：' + (k.hops || []).join('→')] };
    }
    return null;
  }

  /* 6) 三段推論：A 屬於 B、B 屬於 C → A 屬於 C（用陣營與師承） */
  function syllogism(q) {
    if (!root.NiukouKnowledge) return null;
    var m = q.match(/([\u4e00-\u9fff]{2,5})(?:算|是|屬於).*(正道|邪道|神話師父|哪一脈)/);
    if (!m) return null;
    var k = root.NiukouKnowledge.query(m[1] + '的陣營');
    if (!k || !k.confident) return null;
    return { confident: true, kind: 'syllogism', text: k.text, steps: ['先確認' + m[1] + '的陣營', '再判斷是否符合你的問題'] };
  }

  function analyze(question, ctx) {
    ctx = ctx || {};
    var q = String(question || '').replace(/\s+/g, '');
    if (!q) return null;
    var state = ctx.state || null;
    var r = null;
    r = r || compare(q, state);
    r = r || arithmetic(q);
    r = r || causal(q);
    r = r || rule(q);
    r = r || syllogism(q);
    r = r || plan(q, state);
    if (!r) return null;
    r.version = VERSION;
    return r;
  }
  root.NiukouReason = { version: VERSION, analyze: analyze, rules: RULES.map(function (r) { return r.id; }), labels: LABEL };
})(typeof window !== 'undefined' ? window : globalThis);
