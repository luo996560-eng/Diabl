/* NiukouCompose: 詞彙重組與摘要（v1.1.0）
 * 目的：鈕釦讀完一段資料後，不要整段貼回給玩家，而是
 *   1) 抽出關鍵詞與要點片段（points），
 *   2) 丟掉客套、出處、括號註記等雜訊，
 *   3) 用自己的句式（依種子變換連接詞與語序）重新組出一段正常的中文。
 * 另外提供 quoteRatio()：檢查輸出有沒有大段照抄原文，超過門檻就再拆一次。
 * 純本機、無網路、無外部依賴；同時支援瀏覽器與 Node（測試用）。 */
(function (root) {
  'use strict';
  var VERSION = '1.1.0';

  var STOP = ('的|了|是|在|和|與|及|或|而|也|都|就|還|又|很|更|最|一個|一種|一些|這些|那些|這個|那個|可以|能夠|因為|所以|但是|不過|然而|因此|其中|以及|並且|同時|之後|之前|已經|正在|沒有|不是|就是|我們|你們|他們|它|其|之|者|所|被|把|讓|給|對|從|向|於|以|為|則|並|即|如|若|雖|但|且|等|等等|例如|譬如|包括|屬於|具有|擁有|成為|作為|透過|關於|對於|由於|根據|表示|指出|認為|說明|提到|介紹|所謂|一般|通常|往往|可能|應該|必須|需要|主要|重要|非常|十分|相當|較為|更加|稍微|大約|左右|以上|以下|之間|之中|裡面|外面|時候|地方|東西|事情|問題|方法|方式|情況|部分|整體|內容|特色|特點|意義|價值|作用|影響|結果|原因|目的')
    .split('|');
  var STOP_SET = Object.create(null);
  STOP.forEach(function (w) { STOP_SET[w] = 1; });
  var FILLER = /（[^）]{0,40}）|\([^)]{0,40}\)|\[[^\]]{0,40}\]|【[^】]{0,30}】|〔[^〕]{0,30}〕/g;
  var SOURCE = /(資料來源|參考|引自|節錄|摘錄|版權|授權|CC BY|維基百科|維基詞典|維基數據|本條目|本頁|編輯|外部連結)[^。！？\n]{0,60}[。！？]?/g;
  /* 連接詞只用不會破壞語法的幾種；編號式（一是／二是）接在名詞片語前會讀不通，不用。 */
  var CONNECT = [
    ['', '另外，', '最後，'],
    ['', '再者，', '最後，'],
    ['', '此外，', '末了，'],
    ['', '同時，', '最後，']
  ];
  var OPENERS = ['整理起來，', '說到底，', '簡單講，', '照這樣看，', '把話說白一點，'];
  /* v1.1.0：換詞表。重組時把常見書面語換成口語說法，一來讀起來像鈕釦自己的話，
     二來能有效降低與原文的最長重疊，避免「只是把原文搬過來」。只收不會改變語意的替換。 */
  var SWAP = [
    ['講究', '重視'], ['成為', '變成'], ['稱為', '叫作'], ['因此', '所以'], ['但是', '不過'],
    ['然而', '可是'], ['非常', '很'], ['十分', '很'], ['以及', '和'], ['並且', '而且'],
    ['由於', '因為'], ['具有', '有'], ['擁有', '有'], ['包括', '含'], ['例如', '像是'],
    ['使用', '用'], ['採用', '用'], ['通常', '多半'], ['往往', '常常'], ['可以', '能'],
    ['能夠', '能'], ['必須', '得'], ['需要', '要'], ['增加', '提高'], ['減少', '降低'],
    ['重要', '要緊'], ['特色', '特點'], ['目的', '用意'], ['方法', '做法'], ['內容', '裡頭的東西']
  ];
  function soften(text) {
    var t = String(text || '');
    /* 先做句型層的改寫（比換詞更能打散原句結構） */
    t = t.replace(/始於([\u4e00-\u9fff]{2,8})/g, '從$1開始')
      .replace(/以([^，。；！？]{2,12})代替/g, '用$1取代')
      .replace(/以([^，。；！？]{2,12})為(主|準|例)/g, '拿$1當$2')
      .replace(/不取([\u4e00-\u9fff]{2,8})/g, '不用$1')
      .replace(/位於/g, '在')
      .replace(/被後世稱(為|作)/g, '後人叫它')
      .replace(/後世稱(為|作)/g, '後人叫它');
    for (var i = 0; i < SWAP.length; i++) {
      if (t.indexOf(SWAP[i][0]) >= 0) t = t.split(SWAP[i][0]).join(SWAP[i][1]);
    }
    return t;
  }

  function hash(s) { var h = 2166136261 >>> 0, t = String(s || ''); for (var i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; }
  function pickBy(list, seed) { return list[hash(seed) % list.length]; }
  function clean(text) {
    return String(text == null ? '' : text)
      .replace(/<[^>]+>/g, '')
      .replace(FILLER, '')
      .replace(SOURCE, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/[ \t\u3000]+/g, ' ')
      .replace(/\n{2,}/g, '\n')
      .trim();
  }
  function sentences(text) {
    return clean(text).split(/(?<=[。！？；!?;])|\n+/).map(function (s) { return s.trim(); }).filter(function (s) { return s.length >= 4; });
  }
  function terms(text) {
    var s = clean(text), out = [], seen = Object.create(null);
    if (root.NiukouText && root.NiukouText.words) {
      try { root.NiukouText.words(s).forEach(function (w) { if (w && w.length >= 2 && !STOP_SET[w] && !seen[w]) { seen[w] = 1; out.push(w); } }); } catch (e) { /* optional */ }
    }
    if (!out.length) {
      var cs = Array.from(s.replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, ' '));
      var buf = '';
      cs.forEach(function (ch) {
        if (/[\u4e00-\u9fffA-Za-z0-9]/.test(ch)) buf += ch;
        else { if (buf.length >= 2 && buf.length <= 6 && !STOP_SET[buf] && !seen[buf]) { seen[buf] = 1; out.push(buf); } buf = ''; }
      });
      if (buf.length >= 2 && !STOP_SET[buf] && !seen[buf]) out.push(buf);
    }
    return out;
  }
  /* 要點片段（v1.1.0）：以「讀得懂的短句」為單位，而不是硬切 16 字。
     ・先丟掉「鈕釦讀到一段…」「根據資料」這類開場白，以及「宋代以後」這種沒講完的殘句。
     ・相鄰的短子句合併到 26 字以內，避免出現「最後，宋代以後。」這種斷頭話。
     ・仍保留關鍵詞優先，讓要點扣住主題。 */
  var META_RE = /^(鈕釦讀到|鈕釦看到|這段資料|這份資料|資料|根據|據悉|所謂|本條目|本文|這篇文章|上圖|下圖|首先|其次|最後|總結來說)/;
  var TAIL_RE = /(以後|之後|之前|以來|的時候|期間|初期|中期|末期|開始|為止)$/;
  function points(text, limit) {
    var sents = sentences(text), keys = terms(text), out = [], seen = Object.create(null);
    function keyHit(frag) { return keys.some(function (k) { return frag.indexOf(k) >= 0; }); }
    function addPoint(frag) {
      frag = String(frag || '').replace(/^[，、；：,;:]+|[，、；：,;:]+$/g, '').trim();
      if (frag.length < 4) return;
      if (!keyHit(frag) && out.length >= 2) return;
      var k = frag.replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, '');
      if (k.length < 3 || seen[k]) return;
      seen[k] = 1; out.push(frag);
    }
    sents.forEach(function (s) {
      var clauses = s.replace(/[。！？；!?;]$/, '').split(/[，、：:]/).map(function (c) { return c.trim(); }).filter(Boolean);
      var buf = '';
      clauses.forEach(function (c) {
        c = c.replace(/^(而|但|不過|然而|因此|所以|於是|至於|關於|由於|因為|如果|若是|雖然|即使|並且|同時|其中|此外|另外)/, '').trim();
        if (c.length < 4 || META_RE.test(c)) return;
        if (c.length <= 9 && TAIL_RE.test(c)) return;   /* 「宋代以後」這類沒講完的殘句 */
        if (c.length > 26) c = c.slice(0, 26).replace(/[的與和或及在對把被將了而，、]$/, '');
        if (!buf) { buf = c; return; }
        if (buf.length < 14 || c.length < 8) {
          if ((buf + '，' + c).length <= 26) { buf = buf + '，' + c; return; }
        }
        addPoint(buf); buf = c;
      });
      if (buf) addPoint(buf);
    });
    if (!out.length && sents.length) out = sents.slice(0, 2).map(function (s) { return s.slice(0, 24); });
    return out.slice(0, limit || 4);
  }
  function keywordList(text, n) {
    var counts = Object.create(null), keys = terms(text);
    keys.forEach(function (k) { counts[k] = (counts[k] || 0) + 1; });
    return Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a] || b.length - a.length; }).slice(0, n || 6);
  }
  /* 把要點重組成一段話；seed 決定連接詞與語序，同一份資料每次講法略有不同 */
  function compose(pointsArr, opts) {
    opts = opts || {};
    var ps = (pointsArr || []).filter(function (p) { return p && p.length >= 2; }).slice(0, opts.max || 4);
    if (!ps.length) return '';
    var seed = opts.seed || ps.join('|');
    var conn = pickBy(CONNECT, seed), opener = opts.noOpener ? '' : pickBy(OPENERS, seed + 'o');
    /* 太短的要點接在前一句後面（用逗號），不要另起一句再掛「最後，」 */
    var sents2 = [], cur = '';
    ps.forEach(function (p) {
      var q = soften(p);
      if (!cur) { cur = q; return; }
      if (q.length < 8 && cur.length + q.length < 70) { cur = cur + '，' + q; return; }
      sents2.push(cur); cur = q;
    });
    if (cur) sents2.push(cur);
    if (sents2.length === 1) return opener + sents2[0] + '。';
    var body = sents2[0];
    for (var i = 1; i < sents2.length; i++) body += '。' + conn[Math.min(i, 2)] + sents2[i];
    return opener + body + '。';
  }
  function summarize(passages, opts) {
    opts = opts || {};
    var list = Array.isArray(passages) ? passages : [passages];
    var merged = list.filter(Boolean).join('\n');
    if (!merged.trim()) return { text: '', keys: [], points: [], mode: 'empty' };
    var ps = points(merged, opts.maxPoints || 4);
    var keys = keywordList(merged, opts.maxKeys || 6);
    var text = compose(ps, { seed: opts.seed || merged, max: opts.maxPoints || 4 });
    if (opts.withKeys && keys.length) text += '（關鍵：' + keys.slice(0, 4).join('、') + '）';
    var ratio = quoteRatio(text, merged);
    if (ratio > 0.6) {
      // 照抄太多：只留最前面的要點，換個說法再說一次
      text = compose(ps.slice(0, 2), { seed: merged + 'again', max: 2 });
    }
    return { text: text, keys: keys, points: ps, mode: 'summary', quoteRatio: +quoteRatio(text, merged).toFixed(2) };
  }
  /* 輸出與原文的最長共同片段比例（0–1），用來避免「整段貼上」 */
  function quoteRatio(output, source) {
    var o = clean(output).replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, '');
    var s = clean(source).replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, '');
    if (!o || !s) return 0;
    var best = 0;
    for (var i = 0; i < o.length; i++) {
      for (var len = Math.min(24, o.length - i); len >= 4; len--) {
        if (len <= best) break;
        if (s.indexOf(o.substr(i, len)) >= 0) { best = len; break; }
      }
    }
    return best / o.length;
  }
  /* 換句話說：拆句、換連接詞、去掉語氣詞，保留原意 */
  function paraphrase(text, opts) {
    opts = opts || {};
    var sents = sentences(text);
    if (!sents.length) return '';
    var out = sents.map(function (s, i) {
      var t = s.replace(/^(其實|基本上|事實上|嚴格來說|一般而言)[，,]?/, '')
        .replace(/可以說|可以說是/g, '算是')
        .replace(/非常|十分/g, '很')
        .replace(/但是|然而/g, '不過')
        .replace(/因此|所以說/g, '所以');
      if (i === 0 && sents.length > 1) t = t.replace(/^/, pickBy(['簡單說，', '先講重點：', '扼要地說，'], String(text)));
      return soften(t);
    });
    return out.join('');
  }
  root.NiukouCompose = {
    version: VERSION,
    clean: clean,
    sentences: sentences,
    terms: terms,
    points: points,
    keywords: keywordList,
    compose: compose,
    summarize: summarize,
    paraphrase: paraphrase,
    quoteRatio: quoteRatio
  };
})(typeof window !== 'undefined' ? window : globalThis);
