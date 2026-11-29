/* NiukouKnowledge: 遊戲知識圖譜（v1.0.0）
 * 把遊戲裡真正存在的資料（63 位師父、5 套套裝、功法、詞庫）整理成可查詢的實體，
 * 回答「誰的兵器是什麼」「這套裝三件有什麼」「有幾位神話師父」這類問題。
 * 回答一律經過 NiukouCompose 重組，不是把資料表整段貼出來。
 * 資料在呼叫時才讀取（core 腳本比遊戲主檔先載入，屆時 MASTERS 還不存在）。 */
(function (root) {
  'use strict';
  var VERSION = '1.0.0';
  var cache = { key: '', index: null };

  function masters() { return Array.isArray(root.MASTERS) ? root.MASTERS : []; }
  function sets() { return (root.EQUIPMENT_SETS && typeof root.EQUIPMENT_SETS === 'object') ? root.EQUIPMENT_SETS : {}; }
  function C() { return root.NiukouCompose || null; }
  function composeText(points, seed) {
    var c = C();
    if (c) { var r = c.compose(points, { seed: seed || points.join('|') }); if (r) return r; }
    return points.join('；') + '。';
  }
  function tierRank(t) { return ({ '凡品': 1, '良品': 2, '上品': 3, '絕品': 4, '神品': 5 })[t] || 0; }

  function build() {
    var ms = masters(), key = ms.length + ':' + Object.keys(sets()).length;
    if (cache.key === key && cache.index) return cache.index;
    var byName = Object.create(null), byWeapon = Object.create(null), bySkill = Object.create(null), byEra = Object.create(null);
    ms.forEach(function (m) {
      if (!m || !m.name) return;
      byName[m.name] = m;
      if (m.weapon && m.weapon.name) byWeapon[m.weapon.name] = m;
      ['記名', '親傳', '關門'].forEach(function (rk) {
        (m.skills && m.skills[rk] || []).forEach(function (s) { if (s && s.name) bySkill[s.name] = { master: m, rank: rk, skill: s }; });
      });
      if (m.era) byEra[m.era] = (byEra[m.era] || 0) + 1;
    });
    cache = { key: key, index: { byName: byName, byWeapon: byWeapon, bySkill: bySkill, byEra: byEra } };
    return cache.index;
  }

  function findSet(name) {
    var S = sets();
    if (S[name]) return { id: name, set: S[name] };
    var keys = Object.keys(S);
    for (var i = 0; i < keys.length; i++) {
      var s = S[keys[i]];
      if (s && (s.name === name || (s.label && s.label === name))) return { id: keys[i], set: s };
    }
    return null;
  }
  function setPoints(s) {
    var out = [];
    if (s.bonus2) out.push('兩件：' + s.bonus2);
    if (s.bonus3) out.push('三件：' + s.bonus3);
    if (s.bonus5) out.push('五件：' + s.bonus5);
    if (s.special5) out.push('五件特效：' + s.special5);
    return out;
  }
  function masterPoints(m, depth) {
    var out = [];
    out.push(m.name + '（' + (m.side || '') + (m.era ? '・' + m.era : '') + '・' + (m.tier || '') + '）');
    if (m.desc) out.push(m.desc);
    if (m.weapon && m.weapon.name) out.push('專屬兵器是' + m.weapon.name + '（' + (m.weapon.tier || '') + '）');
    var sk = [];
    ['記名', '親傳', '關門'].forEach(function (rk) { (m.skills && m.skills[rk] || []).forEach(function (s) { sk.push(s.name); }); });
    if (sk.length) out.push('門下功法有' + sk.slice(0, 5).join('、') + (sk.length > 5 ? '等' + sk.length + '門' : ''));
    if (depth && m.rival) out.push('宿敵是' + m.rival);
    if (depth && m.mission) out.push('師門任務是「' + m.mission.name + '」');
    return out;
  }

  /* 回傳 { text, confident, kind, entity, hops } 或 null */
  function query(question) {
    var q = String(question || '').replace(/\s+/g, '');
    if (!q) return null;
    var idx = build(), ms = masters(), S = sets();

    // 1) 數量題
    var mCount = q.match(/(?:有)?(?:幾|多少)(?:位|個|名)?(師父|宗師|神話師父|套裝|功法|兵器)/);
    if (mCount) {
      var what = mCount[1];
      if (/師父|宗師/.test(what)) {
        var mythic = ms.filter(function (m) { return m.mythic; }).length;
        return { confident: true, kind: 'count', text: composeText(['目前共有 ' + ms.length + ' 位師父', '其中 ' + mythic + ' 位是三皇五帝到明末清初的神話師父', '其餘 ' + (ms.length - mythic) + ' 位是武俠宗師'], q), hops: ['masters'] };
      }
      if (what === '套裝') return { confident: true, kind: 'count', text: composeText(['共有 ' + Object.keys(S).length + ' 套套裝', '每套都有兩件、三件、五件的加成'], q), hops: ['sets'] };
      if (what === '功法') { var n = Object.keys(idx.bySkill).length; return { confident: true, kind: 'count', text: composeText(['師父傳下的功法共 ' + n + ' 門', '依記名、親傳、關門三階分授'], q), hops: ['skills'] }; }
    }

    // 2) 某位師父的屬性
    var mm = q.match(/([\u4e00-\u9fff]{2,5})(?:的)?(兵器|武器|專屬兵器|功法|絕學|故事|宿敵|任務|師門任務|年代|來歷|陣營)/);
    if (mm) {
      var nm = String(mm[1]).replace(/的$/, '');
      var m = idx.byName[nm] || idx.byName[String(mm[1])] || null;
      if (!m) { for (var cut = 1; cut < nm.length - 1; cut++) { if (idx.byName[nm.slice(cut)]) { m = idx.byName[nm.slice(cut)]; break; } } }
      if (m) {
        var attr = mm[2];
        if (/兵器|武器/.test(attr) && m.weapon) return { confident: true, kind: 'master-weapon', entity: m.name, text: composeText([m.name + '的專屬兵器是' + m.weapon.name, '品階為' + (m.weapon.tier || '未載') + '，' + (m.weapon.slot || '主手') + '裝備'], q), hops: ['master', 'weapon'] };
        if (/功法|絕學/.test(attr)) return { confident: true, kind: 'master-skills', entity: m.name, text: composeText(masterPoints(m, true).filter(function (p) { return /功法|門下/.test(p); }).concat([m.name + '的功法分記名、親傳、關門三階，越往後越強']), q), hops: ['master', 'skills'] };
        if (/宿敵/.test(attr) && m.rival) return { confident: true, kind: 'master-rival', entity: m.name, text: composeText([m.name + '的宿敵是' + m.rival, '兩人的舊帳會在師門事件裡找上你'], q), hops: ['master', 'rival'] };
        if (/任務/.test(attr) && m.mission) return { confident: true, kind: 'master-mission', entity: m.name, text: composeText(['師門任務叫「' + m.mission.name + '」', m.mission.desc, '要對付的是' + m.mission.enemy], q), hops: ['master', 'mission'] };
        if (/故事/.test(attr) && m.story && m.story.length) return { confident: true, kind: 'master-story', entity: m.name, text: composeText(['拜入' + m.name + '門下後會走三段專屬故事', m.story[0]], q), hops: ['master', 'story'] };
        if (/年代|來歷/.test(attr)) return { confident: true, kind: 'master-era', entity: m.name, text: composeText([m.name + '屬' + (m.era || '江湖') + '人物', m.desc || ''], q), hops: ['master'] };
        if (/陣營/.test(attr)) return { confident: true, kind: 'master-side', entity: m.name, text: composeText([m.name + '是' + (m.side || '中立') + '宗師', /正道/.test(m.side || '') ? '俠氣高時比較容易遇見' : '魔性高時比較容易遇見'], q), hops: ['master'] };
        return { confident: true, kind: 'master', entity: m.name, text: composeText(masterPoints(m, true), q), hops: ['master'] };
      }
    }

    // 3) 兵器／功法反查主人
    var w = q.match(/([\u4e00-\u9fff]{2,8})(?:是)?(?:誰的|哪位|那個師父|哪個師父)/);
    if (w) {
      var owner = idx.byWeapon[w[1]] || (idx.bySkill[w[1]] && idx.bySkill[w[1]].master) || null;
      if (owner) return { confident: true, kind: 'reverse', entity: owner.name, text: composeText([w[1] + '是' + owner.name + '的', '在' + (owner.side || '') + '一脈'], q), hops: ['weapon', 'master'] };
    }

    // 4) 套裝加成
    var st = q.match(/([\u4e00-\u9fff]{2,8})?套裝/);
    if (st) {
      var name = st[1] || '';
      var hit = name ? findSet(name) : null;
      if (!hit) {
        // 沒指名：列出所有套裝與三件效果
        var list = Object.keys(S).map(function (k) { return (S[k].name || k) + '（' + (S[k].bonus3 || '三件效果未載') + '）'; });
        return { confident: true, kind: 'sets', text: composeText(['目前有 ' + list.length + ' 套套裝', list.slice(0, 4).join('、'), '點裝備欄的套裝就能看到兩件、三件、五件的加成'], q), hops: ['sets'] };
      }
      var pts = setPoints(hit.set);
      return { confident: true, kind: 'set', entity: hit.set.name || hit.id, text: composeText(pts.length ? pts : ['這套套裝目前沒有登記加成'], q), hops: ['set'] };
    }

    // 5) 套裝排行
    if (/最強|最好|推薦|哪一套/.test(q) && /套裝/.test(q)) {
      var ranked = Object.keys(S).map(function (k) { return { k: k, s: S[k], score: tierRank(S[k].tier) * 10 + (S[k].bonus5 ? 3 : 0) + (S[k].bonus3 ? 2 : 0) }; })
        .sort(function (a, b) { return b.score - a.score; });
      if (ranked.length) return { confident: true, kind: 'set-rank', text: composeText(['依加成完整度排，' + (ranked[0].s.name || ranked[0].k) + '最值得先湊', ranked[0].s.bonus5 || ranked[0].s.bonus3 || '五件效果最強'], q), hops: ['sets', 'rank'] };
    }

    // 6) 依年代找神話師父
    var era = q.match(/(上古|夏商|商周|春秋|戰國|秦|漢|三國|魏晉|南北朝|隋|唐|五代|宋|元|明|明末|清)/);
    if (era && /師父|宗師|神話/.test(q)) {
      var list2 = ms.filter(function (m) { return m.mythic && String(m.era || '').indexOf(era[1]) >= 0; }).map(function (m) { return m.name; });
      if (list2.length) return { confident: true, kind: 'era', text: composeText([era[1] + '的神話師父有 ' + list2.length + ' 位', list2.slice(0, 6).join('、') + (list2.length > 6 ? ' 等' : '')], q), hops: ['era'] };
    }
    return null;
  }

  function search(term) {
    var idx = build(), t = String(term || '');
    var out = [];
    Object.keys(idx.byName).forEach(function (n) { if (n.indexOf(t) >= 0) out.push({ type: 'master', name: n }); });
    Object.keys(idx.byWeapon).forEach(function (n) { if (n.indexOf(t) >= 0) out.push({ type: 'weapon', name: n, master: idx.byWeapon[n].name }); });
    Object.keys(idx.bySkill).forEach(function (n) { if (n.indexOf(t) >= 0) out.push({ type: 'skill', name: n, master: idx.bySkill[n].master.name, rank: idx.bySkill[n].rank }); });
    return out.slice(0, 10);
  }
  function stats() {
    var idx = build();
    return { masters: Object.keys(idx.byName).length, weapons: Object.keys(idx.byWeapon).length, skills: Object.keys(idx.bySkill).length, sets: Object.keys(sets()).length, eras: Object.keys(idx.byEra).length };
  }
  root.NiukouKnowledge = { version: VERSION, query: query, search: search, stats: stats };
})(typeof window !== 'undefined' ? window : globalThis);
