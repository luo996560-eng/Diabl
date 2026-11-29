// Usage: node tools/build-mythic-masters.mjs [--check]
// data/mythic-masters-zh-Hant.json 是唯一資料來源，core/mythic-masters.js 由它產生。
// --check 只比對產物是否同步（CI 用），不同步時 exit 1。
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'data/mythic-masters-zh-Hant.json');
const out = path.join(root, 'core/mythic-masters.js');
const check = process.argv.includes('--check');

const data = JSON.parse(await readFile(src, 'utf8'));
const masters = (data.masters || []).map((m) => ({
  name: m.name,
  side: m.side,
  era: m.era,
  desc: m.desc,
  tier: '神品',
  mythic: true,
  female: ['女媧', '秦良玉', '玉嬌龍', '金鑲玉'].indexOf(m.name) >= 0,
  weapon: m.weapon,
  skills: m.skills,
  story: m.story,
  rival: m.rival,
  mission: m.mission,
}));

const body = '/* 神話師父資料 v' + (data.version || '1.0.0') + '：由 data/mythic-masters-zh-Hant.json 產生，請勿手改。\n' +
  ' * 36 位神話師父（三皇五帝到明末清初），每人專屬兵器、三階功法、故事線、宿敵與師門任務。\n' +
  ' * 名稱、兵器與 180 門功法皆全域唯一，並與原有 27 位師父零重複。 */\n' +
  'var MYTHIC_MASTERS = ' + JSON.stringify(masters) + ';\n' +
  'var MYTHIC_MASTERS_META = { version: ' + JSON.stringify(data.version || '1.0.0') + ', count: ' + masters.length + ' };\n' +
  "if (typeof window !== 'undefined') { window.MYTHIC_MASTERS = MYTHIC_MASTERS; window.MYTHIC_MASTERS_META = MYTHIC_MASTERS_META; }\n";

let current = '';
try { current = await readFile(out, 'utf8'); } catch (e) { /* not built yet */ }
if (check) {
  if (current !== body) { console.error('core/mythic-masters.js 與 data/mythic-masters-zh-Hant.json 不同步，請執行 node tools/build-mythic-masters.mjs'); process.exit(1); }
  console.log('mythic masters 已同步：' + masters.length + ' 位');
} else {
  await writeFile(out, body);
  console.log('寫入 core/mythic-masters.js：' + masters.length + ' 位、' + body.length + ' bytes');
}
