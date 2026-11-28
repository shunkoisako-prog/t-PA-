// 臨床計算ツール：画面（各シートを1画面ずつ）
'use strict';
const VER = 'ver20261128';

/* ---------- 共通 ---------- */
const LS = {
  get(k, d) { try { const v = localStorage.getItem('cct:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('cct:' + k, JSON.stringify(v)); } catch (e) { /* 保存不可 */ } },
  del(k) { try { localStorage.removeItem('cct:' + k); } catch (e) { /* noop */ } },
};
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) { if (c == null || c === false) continue; e.append(c instanceof Node ? c : document.createTextNode(c)); }
  return e;
}
const toNum = v => {
  if (v == null) return null;
  const s = String(v).trim().replace(/[０-９．－]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/[,，]/g, '');
  if (s === '') return null; const n = Number(s); return Number.isFinite(n) ? n : null;
};
const fmt = (x, max = 3) => typeof x === 'number' ? (Number.isFinite(x) ? x.toLocaleString('ja-JP', {maximumFractionDigits: max}) : '') : (x ?? '');
const STATE = {};
const st = id => (STATE[id] ||= {});
let current = null;
const rerender = () => route();

function band(kind, title) {
  const tag = {in: '✎ 入力', out: '◎ 計算結果', set: '⚙ 設定'}[kind];
  return el('div', {class: 'band b-' + kind}, el('span', {class: 'tag'}, tag), title ? el('span', {class: 'bt'}, title) : null);
}
const card = (...k) => el('section', {class: 'card'}, ...k);
const sub = t => el('div', {class: 'sub'}, t);
const note = t => el('p', {class: 'note'}, t);

function fNum(s, k, label, unit, up, ph) {
  const i = el('input', {class: 'in', type: 'text', inputmode: 'decimal', autocomplete: 'off', enterkeyhint: 'next', value: s[k] ?? '', placeholder: ph || '', 'aria-label': label,
    oninput: e => { s[k] = e.target.value; up(); }});
  return el('label', {class: 'row'}, el('span', {class: 'lb'}, label), el('span', {class: 'iw'}, i, unit ? el('span', {class: 'u'}, unit) : null));
}
function fSeg(s, k, label, opts, up) {
  const w = el('div', {class: 'seg', role: 'group', 'aria-label': label});
  const draw = () => {
    w.replaceChildren(...opts.map(o => el('button', {type: 'button', class: s[k] === o ? 'on' : '', 'aria-pressed': String(s[k] === o),
      onclick: () => { s[k] = s[k] === o ? '' : o; draw(); up(); }}, o)));
  };
  draw();
  return el('div', {class: 'row' + (opts.length > 2 ? ' wrapseg' : '')}, el('span', {class: 'lb'}, label), w);
}
function sel(s, k, opts, up, ph = '選択してください') {
  return el('select', {class: 'in', 'aria-label': ph, onchange: e => { s[k] = e.target.value; up(); }},
    el('option', {value: ''}, ph), ...opts.map(o => el('option', {value: o, selected: s[k] === o}, o)));
}
function fSel(s, k, label, opts, up, ph) {
  return el('label', {class: 'row'}, el('span', {class: 'lb'}, label), el('span', {class: 'iw'}, sel(s, k, opts, up, ph)));
}
function fDate(s, k, label, up, type = 'date') {
  return el('label', {class: 'row'}, el('span', {class: 'lb'}, label), el('span', {class: 'iw'},
    el('input', {class: 'in', type, value: s[k] ?? '', oninput: e => { s[k] = e.target.value; up(); }})));
}
// 結果1行：{l:項目, v:値, u:単位, i:判定, f:計算式, w:警告}
function res(rows) {
  return rows.map(r => {
    if (r.h) return `<div class="rh">${esc(r.h)}</div>`;
    const empty = r.v === '' || r.v == null;
    const val = empty ? '<span class="na">—</span>' : `${esc(typeof r.v === 'number' ? fmt(r.v, r.d ?? 3) : r.v)}${r.u ? `<small>${esc(r.u)}</small>` : ''}`;
    const warn = r.w || (typeof r.i === 'string' && /⚠|延長|高リスク|開大|不足|過剰|重症|中等症|可能性|合併|高Ca|低Ca|アシデミア|アルカレミア|腎性|腎前性|示唆/.test(r.i) && !/開大なし|AG正常|正常範囲/.test(r.i));
    return `<div class="res${r.big ? ' big' : ''}"><div class="rl">${esc(r.l)}</div><div class="rv${typeof r.v === 'string' && r.v.length > 14 ? ' txt' : ''}">${val}</div>` +
      (r.i ? `<div class="ri${warn ? ' w' : ''}">${esc(r.i)}</div>` : '') + (r.f ? `<div class="rf">${esc(r.f)}</div>` : '') + '</div>';
  }).join('');
}
const outBox = () => el('div', {class: 'out'});

// 設定（数値）— 端末に保存
function setBlock(id, spec, up, title = '係数・判定基準（通常は変更不要）', ...extra) {
  const saved = LS.get('set:' + id, {});
  const s = {}; for (const [k, , d] of spec) s[k] = Number.isFinite(saved[k]) ? saved[k] : d;
  const d = el('details', {class: 'set'}, el('summary', {}, band('set', title)));
  const body = el('div', {class: 'setbody'});
  for (const [k, label, def, unit] of spec) {
    body.append(el('label', {class: 'row'}, el('span', {class: 'lb'}, label), el('span', {class: 'iw'},
      el('input', {class: 'in sin', type: 'text', inputmode: 'decimal', value: String(s[k]),
        oninput: e => { const n = toNum(e.target.value); s[k] = n == null ? def : n; const sv = LS.get('set:' + id, {}); sv[k] = n == null ? undefined : n; LS.set('set:' + id, sv); up(); }}),
      unit ? el('span', {class: 'u'}, unit) : null)));
  }
  if (spec.length) body.append(el('button', {class: 'btn ghost', type: 'button', onclick: () => { LS.del('set:' + id); rerender(); }}, '既定値に戻す'));
  body.append(...extra);
  d.append(body);
  return {el: d, s};
}
function table(head, rows) {
  return el('div', {class: 'tw'}, el('table', {class: 'tbl'}, el('thead', {}, el('tr', {}, ...head.map(h => el('th', {}, h)))),
    el('tbody', {}, ...rows.map(r => el('tr', {}, ...r.map(c => el('td', {}, c == null ? '' : typeof c === 'number' ? fmt(c, 3) : c)))))));
}
function clearBtn(id, extra) {
  return el('button', {class: 'btn ghost clear', type: 'button', onclick: () => { STATE[id] = {}; if (extra) extra(); rerender(); }}, '入力をクリア');
}

/* ---------- 1. 一般 ---------- */
function tGeneral(root) {
  const id = 'general', s = st(id); let out;
  const up = () => {
    const v = {}; for (const k of ['age', 'ht', 'wt', 'cr', 'cys', 'alb', 'ca', 'na', 'glu', 'bun', 'osm', 'kadd', 'ast', 'alt', 'plt', 'hr', 'qt', 'sbp', 'dbp']) v[k] = toNum(s[k]);
    v.sex = s.sex; v.fluid = s.fluid;
    const o = calcGeneral(v, S, FLUIDS);
    out.innerHTML = res([
      {h: '腎機能・体格'},
      {l: 'CCr（Cockcroft-Gault）', v: o.ccr, u: 'mL/分', i: '実体重で計算', f: '(140−年齢)×体重 ÷(72×Cr)［女性×0.85］'},
      {l: 'eGFRcreat', v: o.egfr, u: 'mL/分/1.73m²', i: o.egfrStage, f: '194×Cr^−1.094×年齢^−0.287［女性×0.739］'},
      {l: 'eGFRcreat（体表面積未補正）', v: o.egfrAbs, u: 'mL/分', i: '薬物投与量の調整に使用', f: 'eGFR × BSA ÷ 1.73'},
      {l: 'eGFRcys', v: o.egfrcys, u: 'mL/分/1.73m²', i: '筋肉量の影響を受けにくい', f: '104×CysC^−1.019×0.996^年齢［女性×0.929］−8'},
      {l: '体表面積（BSA）', v: o.bsa, u: 'm²', f: 'DuBois式'},
      {l: 'BMI', v: o.bmi, u: 'kg/m²', i: o.bmiJ, f: '体重 ÷ 身長(m)²'},
      {l: '理想体重（BMI 22）', v: o.ibw, u: 'kg', f: '22 × 身長(m)²'},
      {h: '電解質・浸透圧・水'},
      {l: '補正Ca', v: o.cca, u: 'mg/dL', i: o.ccaJ, f: `Alb<${S.caAlb}のとき Ca ＋（4 − Alb）`},
      {l: '補正Na（高血糖時）', v: o.cna, u: 'mEq/L', f: `Na ＋ ${S.naCoef}×(血糖−100)/100`},
      {l: '計算血漿浸透圧', v: o.osmc, u: 'mOsm/kg', f: '2×Na ＋ 血糖/18 ＋ BUN/2.8'},
      {l: '浸透圧ギャップ', v: o.gap, u: 'mOsm/kg', i: o.gapJ, f: '実測 − 計算'},
      {l: '体内総水分量（TBW）', v: o.tbw, u: 'L', f: '体重 × 係数（性別・年齢）'},
      {l: '自由水欠乏量（高Na血症）', v: o.fwd, u: typeof o.fwd === 'number' ? 'L' : '', f: 'TBW ×（Na/140 − 1）'},
      {l: '輸液1 Lあたりの予測Na変化', v: o.am, u: 'mEq/L', i: 'Adrogué-Madias', f: '(輸液Na＋K − 血清Na)÷(TBW＋1)'},
      {h: '肝・心電図・血圧'},
      {l: 'FIB-4 index', v: o.fib4, i: o.fib4J, f: '年齢×AST ÷(血小板[10⁹/L]×√ALT)'},
      {l: 'QTc（Bazett）', v: o.qtcB, u: 'ms', i: o.qtcBJ, f: 'QT ÷ √RR'},
      {l: 'QTc（Fridericia）', v: o.qtcF, u: 'ms', i: o.qtcFJ, f: 'QT ÷ ∛RR（頻脈時はこちらが妥当）'},
      {l: '平均血圧（MAP）', v: o.map, u: 'mmHg', f: '拡張期 ＋（収縮期−拡張期）/3'},
    ]) + '<p class="note">※ 輸液1 Lあたりの予測Na変化：K添加分は「輸液に加えるK」を加算。実際の変化は尿量・尿電解質で大きく変わるため、頻回の採血で確認。</p><p class="note">※ FIB-4は65歳以上で低リスクの閾値を2.0とする提案あり。eGFRは日本人のGFR推算式（日本腎臓学会）。</p>';
  };
  const set = setBlock(id, [
    ['tbwM', 'TBW係数：男性 65歳未満', 0.6], ['tbwF', 'TBW係数：女性 65歳未満', 0.5], ['tbwM65', 'TBW係数：男性 65歳以上', 0.5], ['tbwF65', 'TBW係数：女性 65歳以上', 0.45],
    ['naCoef', '補正Na：血糖100 mg/dLあたり（Katz 1.6／Hillier 2.4）', 1.6], ['caAlb', '補正Ca：Payne式を適用するAlb（未満）', 4, 'g/dL'], ['gap', '浸透圧ギャップ：開大とする値（超）', 10],
    ['fibLo', 'FIB-4：低リスク（未満）', 1.3], ['fibHi', 'FIB-4：高リスク（超）', 2.67], ['qtM', 'QTc延長：男性（超）', 450, 'ms'], ['qtF', 'QTc延長：女性（超）', 460, 'ms'], ['qtHi', 'QTc 高リスク（超）', 500, 'ms'],
  ], () => up(), '係数・判定基準（通常は変更不要）', sub('輸液の組成（Adrogué-Madias用）'), table(['輸液', 'Na', 'K', '備考'], FLUIDS));
  const S = set.s;
  out = outBox();
  root.append(
    card(band('in', '患者情報・検査値（必要な項目だけで可）'),
      sub('基本'), fNum(s, 'age', '年齢', '歳', up), fSeg(s, 'sex', '性別', ['男', '女'], up), fNum(s, 'ht', '身長', 'cm', up), fNum(s, 'wt', '体重', 'kg', up),
      sub('腎機能'), fNum(s, 'cr', '血清Cr', 'mg/dL', up), fNum(s, 'cys', 'シスタチンC', 'mg/L', up),
      sub('電解質・浸透圧'), fNum(s, 'alb', 'Alb', 'g/dL', up), fNum(s, 'ca', 'Ca', 'mg/dL', up), fNum(s, 'na', 'Na', 'mEq/L', up), fNum(s, 'glu', '血糖', 'mg/dL', up), fNum(s, 'bun', 'BUN', 'mg/dL', up), fNum(s, 'osm', '実測血漿浸透圧', 'mOsm/kg', up),
      sub('Na補正の予測（Adrogué-Madias）'), fSel(s, 'fluid', '輸液の種類', FLUIDS.map(f => f[0]), up), fNum(s, 'kadd', '輸液に加えるK（任意）', 'mEq/L', up),
      sub('肝線維化（FIB-4）'), fNum(s, 'ast', 'AST', 'U/L', up), fNum(s, 'alt', 'ALT', 'U/L', up), fNum(s, 'plt', '血小板', '万/μL', up),
      sub('心電図・血圧'), fNum(s, 'hr', '心拍数', '/分', up), fNum(s, 'qt', 'QT時間', 'ms', up), fNum(s, 'sbp', '収縮期血圧', 'mmHg', up), fNum(s, 'dbp', '拡張期血圧', 'mmHg', up),
      clearBtn(id)),
    card(band('out', '計算結果'), out),
    set.el);
  up();
}

/* ---------- 2. 栄養 ---------- */
function tNutrition(root) {
  const id = 'nutrition', s = st(id); let out, lineEls = [];
  s.rows ||= [{p: '', a: ''}, {p: '', a: ''}, {p: '', a: ''}];
  s.oral ||= {};
  const defs = {basis: '実体重', method: '体重あたり', kpk: '25', act: '1.2', stress: '1', ppk: '1', wpk: '30'};
  for (const [k, v] of Object.entries(defs)) if (s[k] == null) s[k] = v;
  const LBL = ['熱量', 'たんぱく質/AA', '脂質', '炭水化物', 'Na', 'K', 'Cl', '水分'], UNIT = ['kcal', 'g', 'g', 'g', 'mEq', 'mEq', 'mEq', 'mL'];
  const up = () => {
    const rows = s.rows.map(r => ({p: r.p, a: toNum(r.a)}));
    const oral = {}; for (const k of NUT_KEYS) oral[k] = toNum(s.oral[k]);
    const p = {sex: s.sex, age: toNum(s.age), ht: toNum(s.ht), wt: toNum(s.wt), basis: s.basis, method: s.method, kpk: toNum(s.kpk), act: toNum(s.act), stress: toNum(s.stress), ppk: toNum(s.ppk), wpk: toNum(s.wpk)};
    const o = calcNutrition(rows, oral, p, S, PRODUCTS);
    o.lines.forEach((l, i) => {
      const e = lineEls[i]; if (!e) return;
      e.innerHTML = !l ? '' : l.err ? '<span class="na">製剤なし</span>' : NUT_KEYS.map((k, j) => `<span>${LBL[j]} <b>${fmt(l[k], 1)}</b>${UNIT[j]}</span>`).join('') + `<span>食塩 <b>${fmt(l.salt, 1)}</b>g</span>`;
    });
    const pctS = x => x === '' ? '' : Math.round(x * 100) + '%';
    out.innerHTML = res([
      {h: '合計（1日）'},
      ...NUT_KEYS.map((k, j) => ({l: LBL[j], v: o.tot[k], d: 1, u: UNIT[j]})),
      {l: '食塩相当量（Na由来）', v: o.tot.salt, d: 1, u: 'g/日'},
      {h: '目標量'},
      {l: 'BMI', v: o.bmi, u: 'kg/m²'}, {l: '理想体重（BMI 22）', v: o.ibw, u: 'kg'}, {l: '計算体重', v: o.w, u: 'kg', i: s.basis},
      {l: '基礎エネルギー消費量（HB）', v: o.bee, u: 'kcal/日'},
      {l: '目標エネルギー', v: o.tE, u: 'kcal/日', i: s.method === 'Harris-Benedict' ? 'HB × 活動係数 × ストレス係数' : '計算体重 × 体重あたりエネルギー'},
      {l: '目標たんぱく質', v: o.tP, u: 'g/日'}, {l: '目標水分', v: o.tW, u: 'mL/日'},
      {h: '充足評価'},
      {l: 'エネルギー', v: pctS(o.rE), i: o.jE ? `${o.jE}（${fmt(o.tot.kcal, 0)} / ${fmt(o.tE, 0)} kcal）` : '', big: true},
      {l: 'たんぱく質', v: pctS(o.rP), i: o.jP ? `${o.jP}（${fmt(o.tot.pro, 1)} / ${fmt(o.tP, 1)} g）` : '', big: true},
      {l: '水分（製剤中）', v: pctS(o.rW), i: o.jW ? `${o.jW}（${fmt(o.tot.water, 0)} / ${fmt(o.tW, 0)} mL）` : '', big: true},
      {l: '体重あたりエネルギー', v: o.ekg, d: 1, u: 'kcal/kg/日'}, {l: '体重あたりたんぱく質', v: o.pkg, d: 2, u: 'g/kg/日'},
      {l: 'NPC/N比', v: o.npcn, d: 0, i: '非たんぱくカロリー/窒素'},
    ]) + '<p class="note">※ 水分は製剤中の水分のみ。フラッシュ水・経口水分は「経口摂取・その他」の水分欄に加えてください。</p>';
  };
  const set = setBlock(id, [['lo', '不足とする充足率（未満）', 0.8], ['hi', '過剰とする充足率（超）', 1.2]], () => up(), '判定の閾値・製剤組成',
    note('活動係数の目安：寝たきり1.0〜1.1／ベッド上安静1.2／歩行可1.3。ストレス係数の目安：術後・感染1.1〜1.3／重症熱傷など1.5以上'),
    sub('製剤組成（100 mL または 100 g あたり）'),
    table(['製剤名', '基準', 'kcal', '蛋白/AA', '脂質', '炭水化物', 'Na', 'K', 'Cl', '水分', '区分', '出典・備考'],
      PRODUCTS.map(p => [p[0], '100 ' + p[1], ...p.slice(2, 10).map(x => +x.toFixed(2)), p[10], p[12]])),
    note('電解質は mEq（mg表示は Na÷22.99、K÷39.10、Cl÷35.45 で換算）。添付文書・製品資料（2026年11月確認）に基づく値です。採用製剤の最新資料で確認してください。製剤の追加は data.js を編集。'));
  const S = set.s;
  const rowsBox = el('div');
  const drawRows = () => {
    lineEls = [];
    rowsBox.replaceChildren(...s.rows.map((r, i) => {
      const line = el('div', {class: 'line'}); lineEls.push(line);
      const pr = PRODUCTS.find(x => x[0] === r.p);
      return el('div', {class: 'prow'},
        el('div', {class: 'pr1'}, sel(r, 'p', PRODUCTS.map(p => p[0]), () => { drawRows(); up(); }, '製剤を選択'),
          el('button', {class: 'x', type: 'button', 'aria-label': '行を削除', onclick: () => { s.rows.splice(i, 1); drawRows(); up(); }}, '×')),
        el('label', {class: 'row'}, el('span', {class: 'lb'}, '1日量'), el('span', {class: 'iw'},
          el('input', {class: 'in', type: 'text', inputmode: 'decimal', value: r.a ?? '', oninput: e => { r.a = e.target.value; up(); }}), el('span', {class: 'u'}, pr ? pr[1] : 'mL・g'))),
        line);
    }));
  };
  drawRows();
  out = outBox();
  root.append(
    card(band('in', 'STEP1　製剤を選び、1日量を記入'), rowsBox,
      el('button', {class: 'btn', type: 'button', onclick: () => { if (s.rows.length < 10) { s.rows.push({p: '', a: ''}); drawRows(); up(); } }}, '＋ 製剤を追加'),
      note('半固形剤（イノソリッド）は g で記入。'),
      sub('経口摂取・その他（任意）'),
      ...NUT_KEYS.map((k, j) => fNum(s.oral, k, LBL[j], UNIT[j], up))),
    card(band('in', 'STEP2　患者情報'),
      fSeg(s, 'sex', '性別', ['男', '女'], up), fNum(s, 'age', '年齢', '歳', up), fNum(s, 'ht', '身長', 'cm', up), fNum(s, 'wt', '体重（実体重）', 'kg', up),
      fSeg(s, 'basis', '計算に用いる体重', ['実体重', '理想体重'], up), fSeg(s, 'method', '目標エネルギーの算出法', ['体重あたり', 'Harris-Benedict'], up),
      fNum(s, 'kpk', '体重あたりエネルギー', 'kcal/kg/日', up), fNum(s, 'act', '活動係数（HB法）', '', up), fNum(s, 'stress', 'ストレス係数（HB法）', '', up),
      fNum(s, 'ppk', '目標たんぱく質', 'g/kg/日', up), fNum(s, 'wpk', '目標水分', 'mL/kg/日', up),
      clearBtn(id)),
    card(band('out', 'STEP3　充足評価'), out),
    set.el);
  up();
}

/* ---------- 3. 尿化学 ---------- */
function tUrine(root) {
  const id = 'urine', s = st(id); let out;
  const ITEMS = [['cr', 'Cr（クレアチニン）', 'mg/dL'], ['na', 'Na', 'mEq/L'], ['k', 'K', 'mEq/L'], ['un', 'UN（尿素窒素）', 'mg/dL'], ['ua', 'UA（尿酸）', 'mg/dL'], ['p', 'P（無機リン）', 'mg/dL'], ['mg', 'Mg', 'mg/dL'], ['ca', 'Ca', 'mg/dL']];
  const spec = []; FE_RULES.forEach((r, i) => { spec.push(['lo' + i, `${r[0]} 下限（%）`, r[1]], ['hi' + i, `${r[0]} 上限（%）`, r[3]]); });
  spec.push(['mgf', 'FEMg 血清Mg補正係数（非蛋白結合分）', 0.7]);
  const up = () => {
    const v = {}; for (const [k] of ITEMS) { v['b_' + k] = toNum(s['b_' + k]); v['u_' + k] = toNum(s['u_' + k]); }
    const rules = FE_RULES.map((r, i) => [r[0], S['lo' + i], r[2], S['hi' + i], r[4], r[5], r[6], r[7]]);
    const o = calcUrine(v, rules, S.mgf);
    out.innerHTML = res(o.map(x => ({l: x.name, v: x.fe, u: x.fe === '' ? '' : '%', i: x.j, f: `基準：${x.ref}`}))) +
      '<p class="note">FE(%) = (尿x × 血清Cr) ÷ (血清x × 尿Cr) × 100。FEは病態（AKI、低K、低Na、低P、低Mg、高Ca）の文脈でのみ解釈してください。</p>';
  };
  const set = setBlock(id, spec, () => up(), '判定基準（閾値）',
    sub('解釈文・評価する状況'), table(['指標', '下限未満', '上限超', '間', '評価する状況・注意点'], FE_RULES.map(r => [r[0], r[2], r[4], r[5], r[6]])));
  const S = set.s;
  out = outBox();
  const grid = el('div', {class: 'grid2h'}, el('span'), el('b', {}, '血液'), el('b', {}, '尿'));
  for (const [k, label, unit] of ITEMS) {
    const mk = p => el('input', {class: 'in', type: 'text', inputmode: 'decimal', 'aria-label': label + (p === 'b_' ? ' 血液' : ' 尿'), value: s[p + k] ?? '', oninput: e => { s[p + k] = e.target.value; up(); }});
    grid.append(el('span', {class: 'lb'}, label, el('small', {}, unit)), mk('b_'), mk('u_'));
  }
  root.append(card(band('in', 'STEP1　血液・尿の検査値（同時採取）'), grid, note('※ 血液と尿は同じ単位で入力。空欄の項目は計算されません。'), clearBtn(id)),
    card(band('out', 'STEP2　FEと判定'), out), set.el);
  up();
}

/* ---------- 4. 血液ガス ---------- */
function tGas(root) {
  const id = 'gas', s = st(id); let out;
  const up = () => {
    const v = {}; for (const k of ['ph', 'co2', 'hco3', 'po2', 'fio2', 'na', 'cl', 'alb', 'age']) v[k] = toNum(s[k]);
    const o = calcGas(v, S);
    out.innerHTML = res([
      {l: '総合判定', v: o.total, big: true},
      {l: 'pH', v: o.ph, i: o.phJ, f: `基準 ${S.phLo}〜${S.phHi}`},
      {l: '一次性の酸塩基障害', v: o.primary, f: 'pH→PaCO₂・HCO₃⁻の向きで判定'},
      {l: '代償の予測値', v: o.expect},
      {l: '代償の評価', v: o.comp},
      {l: 'アニオンギャップ（AG）', v: o.ag, d: 1, f: 'Na −（Cl ＋ HCO₃⁻）'},
      {l: '補正AG（Alb補正）', v: o.cag, d: 1, i: o.cagJ, f: `AG ＋ ${S.albK} ×（${S.alb} − Alb）`},
      {l: 'ΔAG', v: o.dag, d: 1, f: `補正AG − ${S.ag}`},
      {l: '補正HCO₃⁻', v: o.chco3, d: 1, i: o.chco3J, f: 'HCO₃⁻ ＋ ΔAG'},
      {l: 'Δ/Δ比', v: o.dd, i: o.ddJ, f: `ΔAG ÷（${S.hco3} − HCO₃⁻）`},
      {l: 'P/F比', v: o.pf, i: o.pfJ, f: 'PaO₂ ÷ FiO₂'},
      {l: 'A-aDO₂', v: o.aa, u: 'mmHg', i: o.aaJ, f: `FiO₂×(${S.patm}−${S.ph2o}) − PaCO₂/${S.rq} − PaO₂`},
    ]) + '<p class="note">※ 補正AG・補正HCO₃⁻は Alb と AG基準値（設定欄）で計算。P/F比の重症度はベルリン定義（PEEP/CPAP ≥5 cmH₂O 下）の区分。</p><p class="note">※ 呼吸性障害の代償：急性 ΔHCO₃⁻＝0.1（アシドーシス）/0.2（アルカローシス）×ΔPaCO₂、慢性 0.35/0.4×ΔPaCO₂。</p>';
  };
  const set = setBlock(id, [
    ['phLo', 'pH 下限', 7.35], ['phHi', 'pH 上限', 7.45], ['co2', 'PaCO₂ 基準値', 40], ['co2Lo', 'PaCO₂ 下限', 35], ['co2Hi', 'PaCO₂ 上限', 45],
    ['hco3', 'HCO₃⁻ 基準値', 24], ['hco3Lo', 'HCO₃⁻ 下限', 22], ['hco3Hi', 'HCO₃⁻ 上限', 26], ['ag', 'AG 基準値', 12], ['agThr', 'AG 開大と判定する閾値（超）', 14],
    ['alb', 'Alb 基準値', 4, 'g/dL'], ['albK', 'Alb補正係数', 2.5], ['wa', 'Winter式 係数a（a×HCO₃⁻＋b）', 1.5], ['wb', 'Winter式 係数b', 8],
    ['malk', '代謝性アルカローシス：ΔPaCO₂/ΔHCO₃⁻', 0.7], ['raA', '呼吸性アシドーシス 急性：ΔHCO₃⁻/ΔPaCO₂', 0.1], ['raC', '呼吸性アシドーシス 慢性', 0.35],
    ['rlA', '呼吸性アルカローシス 急性：ΔHCO₃⁻/ΔPaCO₂', 0.2], ['rlC', '呼吸性アルカローシス 慢性', 0.4], ['tol', '代償予測値の許容幅（±）', 2],
    ['pf1', 'P/F比：軽症（≤）', 300], ['pf2', 'P/F比：中等症（≤）', 200], ['pf3', 'P/F比：重症（≤）', 100], ['patm', '大気圧', 760, 'mmHg'], ['ph2o', '飽和水蒸気圧', 47, 'mmHg'], ['rq', '呼吸商', 0.8],
  ], () => up(), '基準値・係数（通常は変更不要）');
  const S = set.s;
  out = outBox();
  root.append(card(band('in', '検査値'),
    fNum(s, 'ph', 'pH', '動脈血', up), fNum(s, 'co2', 'PaCO₂', 'mmHg', up), fNum(s, 'hco3', 'HCO₃⁻', 'mmol/L', up), fNum(s, 'po2', 'PaO₂', 'mmHg', up), fNum(s, 'fio2', 'FiO₂', '%（室内気21）', up),
    fNum(s, 'na', 'Na', 'mEq/L', up), fNum(s, 'cl', 'Cl', 'mEq/L', up), fNum(s, 'alb', 'Alb（空欄なら補正なし）', 'g/dL', up), fNum(s, 'age', '年齢（A-aDO₂評価用）', '歳', up), clearBtn(id)),
  card(band('out', '解析結果'), out), set.el);
  up();
}

/* ---------- 5. L-dopa換算 ---------- */
function tLdopa(root) {
  const id = 'ldopa', s = st(id); let out1, out2, out3; const leddEls = [];
  s.d ||= {}; s.f ||= [{n: '', c: ''}, {n: '', c: ''}];
  const defs = {basis: 'LEDD合計', h3: '15', n3: '0.15', nh3: '9'}; for (const [k, v] of Object.entries(defs)) if (s[k] == null) s[k] = v;
  const coefSpec = LDOPA.map((d, i) => ['c' + i, `${d[0]}（${d[3]}）`, d[2]]);
  const cset = setBlock(id + '-coef', coefSpec, () => up(), 'LEDD換算係数', note('区分：LD＝レボドパ製剤／LD+COMT＝配合剤／COMT＝レボドパ量合計に係数を掛ける／他＝1日量×係数'),
    table(['薬剤', '区分', '換算方法・備考'], LDOPA.map(d => [d[0], d[3], d[4]])));
  const vset = setBlock(id, [
    ['dayH', '日中（覚醒時）投与時間', 15, '時間'], ['night', '夜間注入速度（既定＝下限）', 0.15, 'mL/時'], ['a', '係数a', 0.92], ['b', '係数b（ホスレボドパ換算）', 1.41], ['conc', 'ホスレボドパ濃度', 240, 'mg/mL'],
    ['perMl', 'ヴィアレブ1 mLあたりのL-dopa換算量', 170, 'mg/mL'], ['rLo', '持続投与速度 下限', 0.15, 'mL/時'], ['rHi', '持続投与速度 上限', 0.69, 'mL/時'], ['max', '1日総投与量 上限', 16.67, 'mL/日'],
    ['bLo', '追加投与 1回量 下限', 0.1, 'mL'], ['bHi', '追加投与 1回量 上限', 0.3, 'mL'], ['comt', 'COMT阻害薬併用時の補正係数', 1.33],
  ], () => up(), 'ヴィアレブ計算の設定値', note('添付文書 表1：(レボドパ量×0.92×1.41)/240/覚醒時間。1 mL中ホスレボドパ240 mg・ホスカルビドパ12 mg。16.67 mL≒レボドパ換算2840 mg。経口等価で評価するなら 240/(0.92×1.41)≒185。'));
  const C = cset.s, S = vset.s;
  const up = () => {
    const items = LDOPA.map((d, i) => ({coef: C['c' + i], kind: d[3], dose: toNum(s.d[i])}));
    s.f.forEach(f => items.push({coef: toNum(f.c), kind: '他', dose: toNum(f.dose)}));
    const p = {basis: s.basis, nightLd: toNum(s.nightLd), bv: toNum(s.bv), bn: toNum(s.bn), r3: toNum(s.r3), h3: toNum(s.h3), n3: toNum(s.n3), nh3: toNum(s.nh3), bv3: toNum(s.bv3), bn3: toNum(s.bn3)};
    const o = calcLdopa(items, p, S);
    o.ledd.forEach((x, i) => { if (leddEls[i]) leddEls[i].textContent = x === '' ? '' : `LEDD ${fmt(x, 1)} mg`; });
    out1.innerHTML = res([{l: '合計 LEDD', v: o.total, d: 1, u: 'mg/日', big: true}, {l: 'うち併用継続薬（区分「他」）', v: o.other, d: 1, u: 'mg/日', i: 'ドパミンアゴニスト、MAO-B阻害薬など'}]);
    out2.innerHTML = res([
      {l: 'レボドパ量（添付文書法）', v: o.ldLabel, d: 1, u: 'mg/日', i: '覚醒時間中のレボドパ量（COMT併用時×' + S.comt + '）'},
      {l: '計算に用いる基準量', v: o.base, d: 1, u: 'mg/日'},
      {l: '日中注入速度（計算値）', v: o.rateCalc, d: 4, u: 'mL/時', f: `基準量×${S.a}×${S.b}÷${S.conc}÷日中時間`},
      {l: '日中注入速度（設定値）', v: o.rate, u: 'mL/時', big: true, i: '0.01 mL/時単位'},
      {l: '日中／夜間の投与時間', v: o.hours}, {l: '夜間注入速度', v: o.night, u: 'mL/時'},
      {l: '1日総投与量', v: o.vol, d: 2, u: 'mL/日'},
      {l: 'ヴィアレブ由来のL-dopa換算量', v: o.ld, u: 'mg/日', i: o.split ? '日中／夜間／追加 ' + o.split : ''},
      {l: '併用継続薬のLEDD', v: o.other, d: 1, u: 'mg/日'},
      {l: '導入後の総LEDD', v: o.after, d: 1, u: 'mg/日'},
      {l: 'チェック', v: o.check, i: `速度${S.rLo}〜${S.rHi} mL/時、1日上限${S.max} mL`, w: /⚠/.test(o.check)},
    ]);
    out3.innerHTML = res([
      {l: '1日総投与量', v: o.v3, d: 2, u: 'mL/日', i: '持続（日中＋夜間）＋追加'},
      {l: 'L-dopa換算量：日中', v: o.d3, u: 'mg/日'}, {l: 'L-dopa換算量：夜間', v: o.n3, u: 'mg/日'}, {l: 'L-dopa換算量：追加投与', v: o.b3, u: 'mg/日'},
      {l: 'ヴィアレブ由来のL-dopa換算量', v: o.ld3, u: 'mg/日'}, {l: '併用継続薬のLEDD', v: o.other, d: 1, u: 'mg/日'},
      {l: '総LEDD', v: o.tot3, d: 1, u: 'mg/日', big: true},
      {l: 'チェック：投与時間の合計', v: o.c1, w: /⚠/.test(o.c1)}, {l: 'チェック：持続速度の範囲', v: o.c2, w: /⚠/.test(o.c2)},
      {l: 'チェック：追加投与量', v: o.c3, i: '1時間に1回まで。5回/日以上なら基本速度の見直しを検討', w: /⚠/.test(o.c3)}, {l: 'チェック：1日総投与量', v: o.c4, w: /⚠/.test(o.c4)},
    ]);
  };
  const drugRows = LDOPA.map((d, i) => {
    const le = el('div', {class: 'ledd'}); leddEls[i] = le;
    return el('div', {class: 'drow'}, el('div', {class: 'dn'}, el('b', {}, d[0]), el('small', {}, d[1])),
      el('span', {class: 'iw'}, el('input', {class: 'in', type: 'text', inputmode: 'decimal', 'aria-label': d[0] + ' 1日量', value: s.d[i] ?? '', oninput: e => { s.d[i] = e.target.value; up(); }}), el('span', {class: 'u'}, 'mg/日')), le);
  });
  s.f.forEach((f, j) => {
    const le = el('div', {class: 'ledd'}); leddEls[LDOPA.length + j] = le;
    drugRows.push(el('div', {class: 'drow'}, el('div', {class: 'dn'}, el('input', {class: 'in small', type: 'text', placeholder: '自由入力：薬剤名', value: f.n, oninput: e => { f.n = e.target.value; }}),
      el('span', {class: 'iw'}, el('input', {class: 'in small', type: 'text', inputmode: 'decimal', placeholder: '換算係数', value: f.c, oninput: e => { f.c = e.target.value; up(); }}))),
    el('span', {class: 'iw'}, el('input', {class: 'in', type: 'text', inputmode: 'decimal', value: f.dose ?? '', oninput: e => { f.dose = e.target.value; up(); }}), el('span', {class: 'u'}, 'mg/日')), le));
  });
  out1 = outBox(); out2 = outBox(); out3 = outBox();
  root.append(
    card(band('in', 'STEP1　内服・貼付薬の1日量'), ...drugRows, clearBtn(id)),
    card(band('out', 'LEDD'), out1),
    card(band('in', 'STEP2　内服量 → ヴィアレブ注入速度'),
      fSeg(s, 'basis', '換算の基準', ['LEDD合計', 'レボドパ量（添付文書法）'], up),
      fNum(s, 'nightLd', '夜間（就寝中）に服用するレボドパ量（添付文書法で除外・任意）', 'mg/日', up), fNum(s, 'bv', '追加投与量（1回・任意）', 'mL', up), fNum(s, 'bn', '追加投与回数（任意）', '回/日', up),
      out2,
      note('注意：添付文書の開始速度は「覚醒時間中のレボドパ量（COMT補正込み）」で決め、ドパミンアゴニスト等は継続が前提。「LEDD合計」を基準にするとアゴニスト分が二重計上になり得ます。')),
    card(band('in', 'STEP3　ヴィアレブ投与速度 → L-dopa換算量'),
      fNum(s, 'r3', '日中注入速度', 'mL/時', up), fNum(s, 'h3', '日中投与時間', '時間', up), fNum(s, 'n3', '夜間注入速度', 'mL/時', up), fNum(s, 'nh3', '夜間投与時間', '時間', up),
      fNum(s, 'bv3', '追加投与量（1回・任意）', 'mL', up), fNum(s, 'bn3', '追加投与回数（任意）', '回/日', up), out3),
    note('出典：ヴィアレブ配合持続皮下注 添付文書（用法及び用量、7. 表1）；Tomlinson CL, Mov Disord 2010；Jost ST, Mov Disord 2023;38:1236-52。'),
    cset.el, vset.el);
  up();
}

/* ---------- 6. 薬剤投与日 ---------- */
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dstr = n => { if (n === '' || n == null) return ''; const d = new Date(n * 864e5); return `${d.getUTCFullYear()}/${d.getUTCMonth() + 1}/${d.getUTCDate()}（${'日月火水木金土'[d.getUTCDay()]}）`; };
function tDoseDays(root) {
  const id = 'dosedays', s = st(id); const outs = [];
  s.base ||= todayISO();
  s.rows ||= REGIMENS.map(r => ({r: r[0], d: ''}));
  const up = () => {
    s.rows.forEach((row, i) => {
      const o = calcDoseDays(row, s.base, REGIMENS); if (!outs[i]) return;
      outs[i].innerHTML = res([
        {l: '投与日数', v: o.C, u: o.C === '' ? '' : '日'}, {l: '次回までの間隔', v: o.D, u: o.D === '' ? '' : '日'},
        {l: '投与終了日（最終投与日）', v: dstr(o.E)}, {l: '次回投与開始日', v: dstr(o.F)}, {l: '次回クール終了日', v: dstr(o.G)},
        {l: '基準日時点', v: o.H === '' ? '' : `${o.H}日目`}, {l: '状態', v: o.st, big: true},
      ]);
    });
  };
  const box = el('div');
  const draw = () => {
    outs.length = 0;
    box.replaceChildren(...s.rows.map((row, i) => {
      const o = outBox(); outs.push(o);
      return el('div', {class: 'prow'},
        el('div', {class: 'pr1'}, sel(row, 'r', REGIMENS.map(r => r[0]), up, '薬剤・レジメンを選択'),
          el('button', {class: 'x', type: 'button', 'aria-label': '行を削除', onclick: () => { s.rows.splice(i, 1); draw(); up(); }}, '×')),
        fDate(row, 'd', '投与開始日', up), o);
    }));
  };
  draw();
  root.append(
    card(band('in', '基準日を確認し、薬剤と投与開始日を記入'), fDate(s, 'base', '基準日（通常は本日）', up), box,
      el('button', {class: 'btn', type: 'button', onclick: () => { s.rows.push({r: '', d: ''}); draw(); up(); }}, '＋ 行を追加'),
      note('投与終了日＝開始日＋投与日数−1（開始日を1日目）／次回投与開始日＝開始日＋間隔／次回クール終了日＝次回開始日＋次回クール投与日数−1'),
      clearBtn(id)),
    el('details', {class: 'set'}, el('summary', {}, band('set', 'レジメン設定')), el('div', {class: 'setbody'},
      table(['レジメン名', '投与日数', '次回開始までの間隔', '次回クールの投与日数', '備考（根拠）'], REGIMENS),
      note('日数・間隔の変更やレジメンの追加は data.js の REGIMENS を編集してください。'))));
  up();
}

/* ---------- 7/8. ALSFRS-R・SARA ---------- */
function longiTool(cfg) {
  return function (root) {
    const key = 'longi:' + cfg.id;
    const data = LS.get(key, {onset: '', rows: []});
    const save = () => LS.set(key, data);
    let out, chart; const totEls = [];
    const up = () => {
      save();
      const o = calcLongi(data.rows, cfg.total, cfg.onset ? data.onset : '');
      o.per.forEach((p, i) => {
        if (!totEls[i]) return;
        totEls[i].innerHTML = p.tot === '' ? '<span class="na">合計：未入力の項目あり</span>' :
          `合計 <b>${fmt(p.tot, 1)}</b>` + (p.prev !== '' ? `　前回比 ${p.prev > 0 ? '+' : ''}${fmt(p.prev, 1)}` : '') +
          (cfg.onset ? (p.fromOnset !== '' ? `　発症から ${p.fromOnset}か月` : '') : (p.fromFirst !== '' ? `　初回から ${p.fromFirst}か月` : ''));
      });
      const rows = [
        {l: '評価回数', v: o.n, u: '回'}, {l: '初回評価', v: o.first}, {l: '最終評価', v: o.last}, {l: '初回 → 最終スコア', v: o.fl},
        {l: `${cfg.delta}（回帰直線の傾き）`, v: o.slope, u: '/月', i: '主指標', big: true},
        {l: `${cfg.delta}（初回→最終）`, v: o.diff, u: '/月'},
      ];
      if (cfg.onset) rows.push({l: 'ΔFS（(48−最新値)÷発症からの月数）', v: o.dfs, u: '/月', i: '低下速度'});
      out.innerHTML = res(rows) + `<p class="note">${esc(cfg.noteTxt)}</p>`;
      chart.innerHTML = svgChart(o.per.filter(p => p.tot !== '').map(p => [p.mn, p.tot]), cfg.max);
    };
    const box = el('div');
    const draw = () => {
      totEls.length = 0;
      box.replaceChildren(...data.rows.map((r, i) => {
        const t = el('div', {class: 'line tot'}); totEls.push(t);
        const items = cfg.items.map((name, j) => el('label', {class: 'srow'}, el('span', {}, name), el('select', {class: 'in sc', onchange: e => { r.s[j] = e.target.value; up(); }},
          el('option', {value: ''}, '—'), ...Array.from({length: cfg.ranges[j] + 1}, (_, n) => el('option', {value: String(n), selected: r.s[j] === String(n)}, String(n))))));
        return el('details', {class: 'prow ev', open: i === data.rows.length - 1},
          el('summary', {}, el('span', {}, `#${i + 1}　${r.m || '年月未入力'}`), t),
          el('label', {class: 'row'}, el('span', {class: 'lb'}, '測定年月'), el('span', {class: 'iw'},
            el('input', {class: 'in', type: 'month', value: (r.m || '').replace('/', '-'), oninput: e => { r.m = e.target.value; up(); }}))),
          el('div', {class: 'sgrid'}, ...items),
          el('button', {class: 'btn ghost', type: 'button', onclick: () => { if (confirm(`#${i + 1} の評価を削除しますか？`)) { data.rows.splice(i, 1); draw(); up(); } }}, 'この評価を削除'));
      }));
    };
    draw();
    out = outBox(); chart = el('div', {class: 'chart'});
    const curM = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
    root.append(
      cfg.onset ? card(band('in', '発症年月（任意：ΔFS計算用）'), el('label', {class: 'row'}, el('span', {class: 'lb'}, '発症年月'), el('span', {class: 'iw'},
        el('input', {class: 'in', type: 'month', value: data.onset || '', oninput: e => { data.onset = e.target.value; up(); }})))) : null,
      card(band('out', '集計'), out, chart),
      card(band('in', '測定年月と各項目のスコア（上から順に）'), box,
        el('button', {class: 'btn', type: 'button', onclick: () => { data.rows.push({m: curM(), s: Array(12).fill('')}); draw(); up(); }}, '＋ 評価を追加'),
        note('入力した評価はこのスマートフォン内（ブラウザ）にのみ保存されます。患者さんを切り替えるときは「すべて消去」を押してください。'),
        el('button', {class: 'btn ghost clear', type: 'button', onclick: () => { if (confirm('この画面の評価をすべて消去しますか？')) { LS.del(key); rerender(); } }}, 'すべて消去')));
    up();
  };
}
function svgChart(pts, ymax) {
  if (!pts.length) return '';
  pts.sort((a, b) => a[0] - b[0]);
  const W = 320, H = 170, L = 30, Rm = 10, T = 10, B = 28;
  const x0 = pts[0][0], x1 = Math.max(pts[pts.length - 1][0], x0 + 1);
  const X = x => L + (x - x0) / (x1 - x0) * (W - L - Rm), Y = y => T + (1 - y / ymax) * (H - T - B);
  let g = '';
  for (let k = 0; k <= 4; k++) { const y = ymax * k / 4; g += `<line x1="${L}" x2="${W - Rm}" y1="${Y(y)}" y2="${Y(y)}" stroke="#DFDAEC"/><text x="${L - 4}" y="${Y(y) + 3}" text-anchor="end">${+y.toFixed(1)}</text>`; }
  const ms = n => `${Math.floor((n - 1) / 12) % 100}/${((n - 1) % 12) + 1}`;
  g += `<text x="${X(x0)}" y="${H - 8}" text-anchor="start">${ms(x0)}</text><text x="${X(x1)}" y="${H - 8}" text-anchor="end">${ms(x1)}</text>`;
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join('');
  const dots = pts.map(p => `<circle cx="${X(p[0]).toFixed(1)}" cy="${Y(p[1]).toFixed(1)}" r="3.5" fill="#8C7BC4"/>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="スコアの推移">${g}<path d="${path}" fill="none" stroke="#8C7BC4" stroke-width="2"/>${dots}</svg>`;
}
const tAls = longiTool({id: 'alsfrs', delta: 'ΔALSFRS-R', onset: true, max: 48, total: ALS_TOTAL,
  items: ['1 言語', '2 唾液分泌', '3 嚥下', '4 書字', '5 摂食動作（食事用具／胃瘻）', '6 着衣・身の回り', '7 寝床での動作', '8 歩行', '9 階段をのぼる', '10 呼吸困難', '11 起坐呼吸', '12 呼吸不全'],
  ranges: Array(12).fill(4), noteTxt: '※ 回帰・初回→最終は負の値＝低下。ΔFSは低下を正の値で表示。小数点以下2桁。月数は年月の差。'});
const tSara = longiTool({id: 'sara', delta: 'ΔSARA', onset: false, max: 40, total: SARA_TOTAL,
  items: ['1 歩行（0–8）', '2 立位（0–6）', '3 座位（0–4）', '4 言語障害（0–6）', '5 指追い試験 右', '5 指追い試験 左', '6 鼻-指試験 右', '6 鼻-指試験 左', '7 回内・回外運動 右', '7 回内・回外運動 左', '8 踵-すね試験 右', '8 踵-すね試験 左'],
  ranges: [8, 6, 4, 6, 4, 4, 4, 4, 4, 4, 4, 4], noteTxt: '※ 項目5〜8は左右の平均を加算（総点0〜40）。ΔSARAは正の値＝悪化。小数点以下2桁。'});

/* ---------- 9. 薬剤流量 ---------- */
function tFlow(root) {
  const id = 'flow', s = st(id);
  let drugs = LS.get('flowdrugs', null) || JSON.parse(JSON.stringify(FLOW_DRUGS));
  const saveDrugs = () => LS.set('flowdrugs', drugs);
  s.a ||= FLOW_DRUGS.map(d => ({d: d.name, x: ''})); s.b ||= FLOW_DRUGS.map(d => ({d: d.name, x: ''}));
  const outA = [], outB = [];
  const drug = n => drugs.find(d => d.name === n);
  const up = () => {
    const wt = toNum(s.wt);
    s.a.forEach((r, i) => {
      const d = drug(r.d), fi = d ? flowInfo(d, DOSE_UNITS, AMT_UNITS) : null; if (!outA[i]) return;
      const rate = flowRate(d, toNum(r.x), wt, DOSE_UNITS, AMT_UNITS);
      outA[i].u.textContent = d ? d.dunit : '';
      outA[i].o.innerHTML = res([{l: '濃度', v: fi ? fi.conc : ''}, {l: '流量', v: rate, u: typeof rate === 'number' ? 'mL/時' : '', big: true, w: typeof rate === 'string' && rate !== ''}]) + (d && d.guide ? `<p class="note">目安：${esc(d.guide)}</p>` : '');
    });
    s.b.forEach((r, i) => {
      const d = drug(r.d); if (!outB[i]) return;
      const o = flowDose(d, toNum(r.x), wt, DOSE_UNITS, AMT_UNITS);
      outB[i].innerHTML = res([{l: '投与量', v: o.dose, u: typeof o.dose === 'number' ? d.dunit : '', big: true, w: typeof o.dose === 'string' && o.dose !== ''}, {l: 'γ換算', v: o.g, u: typeof o.g === 'number' ? 'μg/kg/分' : ''}]);
    });
  };
  const boxA = el('div'), boxB = el('div');
  const draw = () => {
    const names = drugs.map(d => d.name).filter(Boolean);
    outA.length = 0; outB.length = 0;
    boxA.replaceChildren(...s.a.map((r, i) => {
      const u = el('span', {class: 'u'}), o = outBox(); outA.push({u, o});
      return el('div', {class: 'prow'}, el('div', {class: 'pr1'}, sel(r, 'd', names, () => { up(); }, '薬剤を選択'), el('button', {class: 'x', type: 'button', 'aria-label': '行を削除', onclick: () => { s.a.splice(i, 1); draw(); up(); }}, '×')),
        el('label', {class: 'row'}, el('span', {class: 'lb'}, '投与量'), el('span', {class: 'iw'}, el('input', {class: 'in', type: 'text', inputmode: 'decimal', value: r.x, oninput: e => { r.x = e.target.value; up(); }}), u)), o);
    }));
    boxB.replaceChildren(...s.b.map((r, i) => {
      const o = outBox(); outB.push(o);
      return el('div', {class: 'prow'}, el('div', {class: 'pr1'}, sel(r, 'd', names, () => { up(); }, '薬剤を選択'), el('button', {class: 'x', type: 'button', 'aria-label': '行を削除', onclick: () => { s.b.splice(i, 1); draw(); up(); }}, '×')),
        el('label', {class: 'row'}, el('span', {class: 'lb'}, '流量'), el('span', {class: 'iw'}, el('input', {class: 'in', type: 'text', inputmode: 'decimal', value: r.x, oninput: e => { r.x = e.target.value; up(); }}), el('span', {class: 'u'}, 'mL/時'))), o);
    }));
  };
  // 設定：薬剤の組成（編集可）
  const ed = el('div');
  const drawEd = () => {
    ed.replaceChildren(...drugs.map((d, i) => {
      const fi = flowInfo(d, DOSE_UNITS, AMT_UNITS);
      const t = (k, label, num) => el('label', {class: 'row'}, el('span', {class: 'lb'}, label), el('span', {class: 'iw'}, el('input', {class: 'in sin', type: 'text', inputmode: num ? 'decimal' : 'text', value: d[k] ?? '',
        onchange: e => { d[k] = num ? toNum(e.target.value) : e.target.value; saveDrugs(); draw(); drawEd(); up(); }})));
      const sl = (k, label, opts) => el('label', {class: 'row'}, el('span', {class: 'lb'}, label), el('span', {class: 'iw'}, el('select', {class: 'in sin', onchange: e => { d[k] = e.target.value; saveDrugs(); drawEd(); up(); }},
        ...opts.map(o => el('option', {value: o, selected: d[k] === o}, o)))));
      return el('div', {class: 'prow setcard'}, t('name', '薬剤名'), t('amt', '薬剤量', true), sl('aunit', '量の単位', AMT_UNITS.map(u => u[0])), t('vol', '溶液量（mL）', true), sl('dunit', '投与量の単位', DOSE_UNITS.map(u => u[0])),
        t('guide', '投与量の目安'), t('note', '調製例・備考'),
        el('p', {class: 'note'}, `濃度 ${fi.conc || '—'}／流量係数 ${fi.J === '' ? '—' : +fi.J.toPrecision(4)}／チェック ${fi.check}`),
        el('button', {class: 'btn ghost', type: 'button', onclick: () => { if (confirm(`${d.name || 'この薬剤'} を削除しますか？`)) { drugs.splice(i, 1); saveDrugs(); draw(); drawEd(); up(); } }}, 'この薬剤を削除'));
    }));
  };
  draw(); drawEd();
  root.append(
    card(band('in', 'STEP1　体重'), fNum(s, 'wt', '体重', 'kg', up), note('体重あたりの単位（γ など）の計算に使用')),
    card(band('in', 'STEP2-A　投与量（γなど）→ 流量'), boxA, el('button', {class: 'btn', type: 'button', onclick: () => { s.a.push({d: '', x: ''}); draw(); up(); }}, '＋ 行を追加')),
    card(band('in', 'STEP2-B　流量 → 投与量・γ'), boxB, el('button', {class: 'btn', type: 'button', onclick: () => { s.b.push({d: '', x: ''}); draw(); up(); }}, '＋ 行を追加'),
      note('※ γ＝μg/kg/分。STEP2-BのγはSTEP2-Aの単位にかかわらず μg/kg/分 で表示（単位系の薬剤は「—」）。'), clearBtn(id)),
    el('details', {class: 'set'}, el('summary', {}, band('set', '薬剤の組成（調製濃度・投与量の単位）')), el('div', {class: 'setbody'}, ed,
      el('button', {class: 'btn', type: 'button', onclick: () => { drugs.push({name: '', amt: null, aunit: 'mg', vol: null, dunit: 'mg/時', guide: '', note: ''}); saveDrugs(); drawEd(); }}, '＋ 薬剤を追加'),
      el('button', {class: 'btn ghost', type: 'button', onclick: () => { if (confirm('薬剤の組成を既定値に戻しますか？')) { LS.del('flowdrugs'); rerender(); } }}, '既定値に戻す'),
      note('流量係数＝投与量1単位（体重あたりの単位では1 kgあたり）を投与するのに必要な mL/時。流量＝投与量×流量係数（×体重）。'))));
  up();
}

/* ---------- 10. 脳梗塞 ---------- */
function tStroke(root) {
  const id = 'stroke', s = st(id); const O = {};
  const YN = ['あり', 'なし'];
  const pts = (k, p) => s[k] === '' || s[k] == null ? null : s[k] === 'あり' ? p : 0;
  const pick = (k, map) => s[k] ? map[s[k]] ?? 0 : null;
  const sum = a => a.some(x => x == null) ? '未入力あり' : a.reduce((x, y) => x + y, 0);
  const up = () => {
    const t = calcTpa(toNum(s.wt), S);
    O.tpa.innerHTML = res(t ? [
      {l: '総投与量', v: t.total, d: 0, u: 'IU', i: `${fmt(t.total / 1e4, 1)}万IU`},
      {l: '総投与量（mg）', v: t.mg, d: 2, u: 'mg'}, {l: '総液量', v: t.vol, d: 2, u: 'mL', i: '溶解後 60万IU/mL'},
      {l: 'ボーラス量（10%）', v: t.bolus, u: 'mL', i: '1〜2分で急速投与', big: true}, {l: '持続投与量（残り90%）', v: t.inf, u: 'mL', i: '1時間で投与'},
      {l: '持続投与速度', v: t.rate, u: 'mL/時', i: 'シリンジポンプ設定値', big: true}, {l: '使用バイアルの目安', v: t.vial, i: '残液は破棄'},
    ] : [{l: '総投与量', v: ''}]) + `<p class="note">${fmt(S.perKg / 1e4, 1)}万IU/kg（0.6 mg/kg）、上限${fmt(S.max / 1e4, 0)}万IU。1 mg＝${fmt(S.perMg / 1e4, 0)}万IU。</p>`;
    const ab = sum([pts('a1', 1), pts('a2', 1), pick('a3', {'片側の脱力': 2, '脱力を伴わない言語障害': 1, 'その他': 0}), pick('a4', {'60分以上': 2, '10〜59分': 1, '10分未満': 0}), pts('a5', 1)]);
    O.abcd.innerHTML = res([{l: '合計点', v: ab, big: true}, {l: '評価（2日以内の脳梗塞リスク）', v: typeof ab === 'number' ? RISK.abcd2[ab <= 3 ? 0 : ab <= 5 ? 1 : 2] : ''}]);
    const cv = [pts('c1', 1), pts('c2', 1), pick('c3', {'75歳以上': 2, '65〜74歳': 1, '65歳未満': 0}), pts('c4', 1), pts('c5', 2), pts('c6', 1), pts('c7', 1)];
    const cha = sum(cv);
    const chads = typeof cha === 'number' ? cv[0] + cv[1] + (s.c3 === '75歳以上' ? 1 : 0) + cv[3] + cv[4] : '';
    O.cha.innerHTML = res([{l: 'CHA₂DS₂-VASc', v: cha, big: true}, {l: 'CHA₂DS₂-VA（性別を除く）', v: typeof cha === 'number' ? cha - cv[6] : '', i: 'ESC 2024：≥2で抗凝固推奨、1で考慮'},
      {l: 'CHADS₂', v: chads, i: '日本循環器学会ガイドラインで使用（≥1でDOAC推奨）'}]);
    const hb = sum(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7', 'h8', 'h9'].map(k => pts(k, 1)));
    O.has.innerHTML = res([{l: '合計点', v: hb, big: true}, {l: '評価', v: typeof hb === 'number' ? (hb >= 3 ? '高リスク（≥3）：是正可能な因子の介入と慎重な経過観察' : '低〜中リスク（0〜2）') : ''}]);
    const se = sum([pick('s1', {'11以上': 2, '4〜10': 1, '3以下': 0}), pts('s2', 1), pts('s3', 3), pts('s4', 2), pts('s5', 1)]);
    O.sel.innerHTML = res([{l: '合計点', v: se, big: true}, {l: '評価', v: typeof se === 'number' ? (se === 0 ? '晩期発作リスク 1年 0.7%／5年 1.3%' : se === 9 ? '晩期発作リスク 1年 63%／5年 83%' : '0点（1年0.7%）〜9点（1年63%）の間で点数とともに上昇：各点のリスクは原著の図・SeLECTアプリ参照') : ''}]);
    const ca = sum(['v1', 'v2', 'v3', 'v4'].map(k => pts(k, 1)));
    O.cave.innerHTML = res([{l: '合計点', v: ca, big: true}, {l: '評価（晩期発作リスク）', v: typeof ca === 'number' ? RISK.cave[ca] : ''}]);
    const is = sum([pts('i1', 2), pts('i2', 1), pts('i3', 2), pts('i4', 2), pts('i5', 1), pts('i6', 1)]);
    O.isc.innerHTML = res([{l: '合計点', v: is, big: true}, {l: '評価（5年後のてんかんリスク）', v: typeof is === 'number' ? RISK.ischemia[Math.min(is, 8)] : ''}]);
    const ic = sum([pick('g1', {'3〜4': 2, '5〜12': 1, '13〜15': 0}), pts('g2', 1), pts('g3', 1), pts('g4', 1), pts('g5', 1)]);
    O.ich.innerHTML = res([{l: '合計点', v: ic, big: true}, {l: '評価（30日死亡率）', v: typeof ic === 'number' ? RISK.ich[Math.min(ic, 5)] : ''}]);
    const A = toNum(s.ha), B = toNum(s.hb), Cn = toNum(s.hc), th = toNum(s.ht);
    O.abc.innerHTML = res([{l: '血腫量', v: [A, B, Cn, th].every(x => x != null) ? Math.sign(A * B * Cn * th) * Math.round(Math.abs(A * B * Cn * th / 2) * 10) / 10 : '', u: 'mL', i: '>10 mLは CAVE、≥30 mLは ICHスコアで加点', f: 'A×B×(スライス数×厚)÷2', big: true}]);
  };
  const set = setBlock(id, [['perKg', '体重あたり投与量', 348000, 'IU/kg'], ['max', '投与量の上限', 34800000, 'IU'], ['perMg', '1 mgあたり', 580000, 'IU'], ['conc', '溶解後の濃度', 600000, 'IU/mL'], ['bolus', '急速投与の割合', 0.1]],
    () => up(), 'アルテプラーゼの設定（添付文書）', sub('出典'), note(RISK.src));
  const S = set.s;
  for (const k of ['tpa', 'abcd', 'cha', 'has', 'sel', 'cave', 'isc', 'ich', 'abc']) O[k] = outBox();
  const yn = (k, l) => fSeg(s, k, l, YN, up);
  root.append(
    card(band('in', 'アルテプラーゼ（グルトパ／アクチバシン）投与量'), fNum(s, 'wt', '体重', 'kg', up), O.tpa),
    card(band('in', 'ABCD²スコア（TIA後の脳梗塞リスク）'), yn('a1', 'A：年齢 60歳以上'), yn('a2', 'B：血圧 ≥140/90 mmHg（初回測定）'),
      fSeg(s, 'a3', 'C：臨床症状', ['片側の脱力', '脱力を伴わない言語障害', 'その他'], up), fSeg(s, 'a4', 'D：症状の持続時間', ['60分以上', '10〜59分', '10分未満'], up), yn('a5', 'D：糖尿病'), O.abcd),
    card(band('in', 'CHA₂DS₂-VASc／CHADS₂スコア（心房細動）'), yn('c1', 'C：心不全・左室機能不全'), yn('c2', 'H：高血圧'), fSeg(s, 'c3', 'A：年齢', ['75歳以上', '65〜74歳', '65歳未満'], up),
      yn('c4', 'D：糖尿病'), yn('c5', 'S：脳卒中・TIA・血栓塞栓症の既往'), yn('c6', 'V：血管疾患（心筋梗塞・PAD・大動脈プラーク）'), yn('c7', 'Sc：女性'), O.cha),
    card(band('in', 'HAS-BLEDスコア（抗凝固療法中の出血リスク）'), yn('h1', 'H：高血圧（収縮期 >160 mmHg）'), yn('h2', 'A：腎機能障害（透析・腎移植・Cr ≥2.26 mg/dL）'), yn('h3', 'A：肝機能障害（肝硬変、ビリルビン >2倍＋AST/ALT >3倍）'),
      yn('h4', 'S：脳卒中の既往'), yn('h5', 'B：出血の既往・出血傾向'), yn('h6', 'L：不安定なINR（ワルファリン使用時 TTR <60%）'), yn('h7', 'E：高齢（65歳超）'), yn('h8', 'D：抗血小板薬・NSAIDsの併用'), yn('h9', 'D：アルコール多飲（週8単位以上）'), O.has),
    card(band('in', 'SeLECTスコア（脳梗塞後の晩期発作）'), fSeg(s, 's1', 'Se：重症度（NIHSS）', ['11以上', '4〜10', '3以下'], up), yn('s2', 'L：大血管アテローム硬化性（病型）'), yn('s3', 'E：早期発作（7日以内）'), yn('s4', 'C：皮質病変'), yn('s5', 'T：中大脳動脈領域'), O.sel),
    card(band('in', 'CAVEスコア（脳出血後の晩期発作）'), yn('v1', 'C：皮質への進展'), yn('v2', 'A：年齢 65歳未満'), yn('v3', 'V：血腫量 >10 mL（下の ABC/2 で計算可）'), yn('v4', 'E：早期発作（7日以内）'), O.cave),
    card(band('in', 'IsCHEMiAスコア（脳梗塞後てんかん、画像所見を含む）'), yn('i1', 'Is：梗塞の大きさ ≥5 cm'), yn('i2', 'C：皮質病変'), yn('i3', 'H：出血性変化'), yn('i4', 'E：早期発作（7日以内）'), yn('i5', 'Mi：中大脳動脈領域'), yn('i6', 'A：年齢 65歳未満'), O.isc),
    card(band('in', 'ICHスコア（脳出血の30日死亡率）'), fSeg(s, 'g1', 'GCS', ['3〜4', '5〜12', '13〜15'], up), yn('g2', '血腫量 ≥30 mL'), yn('g3', '脳室内穿破'), yn('g4', 'テント下出血'), yn('g5', '年齢 80歳以上'), O.ich),
    card(band('in', '血腫量（ABC/2法）'), fNum(s, 'ha', 'A：最大径（最大断面）', 'cm', up), fNum(s, 'hb', 'B：Aに直交する径（同じ断面）', 'cm', up), fNum(s, 'hc', 'C：血腫が見えるスライス数', '枚', up),
      note('Aのスライスの面積を1として、≥75%は1、25〜75%は0.5、<25%は0で数える'), fNum(s, 'ht', 'スライス厚（例：5 mm → 0.5）', 'cm', up), O.abc, clearBtn(id)),
    set.el);
  up();
}

/* ---------- 11. 力価換算 ---------- */
function tPotency(root) {
  const id = 'potency', s = st(id); const outs = {};
  const up = () => {
    const d = toNum(s.sd), src = STEROIDS.find(x => x[0] === s.sdrug);
    const ok = d != null && src;
    outs.st.innerHTML = res([{l: 'プレドニゾロン換算', v: ok ? Math.round(d / src[2] * 5 * 100) / 100 : '', u: 'mg/日', big: true}, ...STEROIDS.map(x => ({l: x[0], v: ok ? Math.round(d / src[2] * x[2] * 100) / 100 : '', u: 'mg/日',
      i: `等価 ${x[2]} mg／糖質 ${x[3]}・鉱質 ${x[4]}／半減期 ${x[5]} 時間`}))]) + '<p class="note">※ 等価用量は抗炎症作用（糖質コルチコイド作用）に基づく目安。鉱質コルチコイド作用・半減期は薬剤により異なるため、切り替え時は臨床的に調整してください。</p>';
    BP_CLASSES.forEach(([cls, list], ci) => {
      const dd = toNum(s['d' + ci]), sr = list.find(x => x[0] === s['g' + ci]); const k = dd != null && sr;
      outs['c' + ci].innerHTML = res(list.map(x => ({l: x[0] + (x[1] ? `（${x[1]}）` : ''), v: k ? Math.round(dd / sr[2] * x[2] * 100) / 100 : '', u: 'mg/日', i: `基準 ${x[2]} mg／通常 ${x[3]}`})));
    });
  };
  outs.st = outBox();
  const cards = [card(band('in', 'ステロイド'), fSel(s, 'sdrug', '薬剤', STEROIDS.map(x => x[0]), up), fNum(s, 'sd', '1日量', 'mg/日', up), band('out', '換算結果'), outs.st)];
  BP_CLASSES.forEach(([cls, list], ci) => {
    outs['c' + ci] = outBox();
    cards.push(card(band('in', cls), fSel(s, 'g' + ci, '薬剤', list.map(x => x[0]), up), fNum(s, 'd' + ci, '1日量', 'mg/日', up), band('out', '等価用量'), outs['c' + ci]));
  });
  root.append(...cards,
    note('※ 降圧薬の等価用量は確立した換算表がないため、「添付文書の通常用量（1日）の上限付近」を等価とみなした目安（サイアザイド系はガイドライン推奨の少量）。切り替え後は血圧をみて調整してください。'),
    note('出典：ステロイドは各薬剤添付文書・成書の標準的な等価表。降圧薬は各添付文書の用法・用量（2026年時点）、サイアザイド系は高血圧治療ガイドライン2019の少量投与の推奨に基づく。'),
    clearBtn(id),
    el('details', {class: 'set'}, el('summary', {}, band('set', '等価用量の表')), el('div', {class: 'setbody'},
      table(['一般名', '主な商品名', '等価用量', '糖質', '鉱質', '半減期'], STEROIDS),
      ...BP_CLASSES.map(([cls, list]) => [sub(cls), table(['一般名', '主な商品名', '基準用量', '通常用量'], list)]).flat(),
      note('薬剤の追加・変更は data.js を編集してください。'))));
  up();
}

/* ---------- 画面遷移 ---------- */
const TOOLS = [
  {id: 'general', t: '一般', d: 'CCr・eGFR・BSA・補正Ca/Na・浸透圧・自由水・FIB-4・QTc など', f: tGeneral},
  {id: 'nutrition', t: '栄養', d: '投与カロリー・栄養素の計算と充足評価', f: tNutrition},
  {id: 'urine', t: '尿化学', d: 'FENa・FEUN・FEK・FEUA・FEP・FEMg・FECa', f: tUrine},
  {id: 'gas', t: '血液ガス', d: '酸塩基平衡・AG・Δ/Δ・P/F比・A-aDO₂', f: tGas},
  {id: 'ldopa', t: 'L-dopa換算', d: 'LEDD とヴィアレブ注入速度', f: tLdopa},
  {id: 'dosedays', t: '薬剤投与日', d: '投与終了日・次回投与日', f: tDoseDays},
  {id: 'alsfrs', t: 'ALSFRS-R', d: '経時変化とΔALSFRS-R・ΔFS', f: tAls},
  {id: 'sara', t: 'SARA', d: '経時変化とΔSARA', f: tSara},
  {id: 'flow', t: '薬剤流量', d: '持続静注の流量換算（γ ⇄ mL/時）', f: tFlow},
  {id: 'stroke', t: '脳梗塞', d: 't-PA投与量・ABCD²・CHA₂DS₂-VASc・HAS-BLED・SeLECT・CAVE・ICH など', f: tStroke},
  {id: 'potency', t: '力価換算', d: 'ステロイド・降圧薬の等価用量', f: tPotency},
];
function home(root) {
  root.append(
    el('div', {class: 'legend'}, el('span', {class: 'lg lg-in'}, '空欄に記入'), el('span', {class: 'lg lg-out'}, '計算結果'), el('span', {class: 'lg lg-set'}, '設定')),
    el('nav', {class: 'menu'}, ...TOOLS.map((t, i) => el('a', {class: 'mi', href: '#' + t.id}, el('span', {class: 'no'}, String(i + 1)), el('span', {class: 'mt'}, el('b', {}, t.t), el('small', {}, t.d)), el('span', {class: 'chev', 'aria-hidden': 'true'}, '›')))),
    note('計算結果は臨床判断の補助です。入力値・係数・添付文書を必ず確認してください。入力内容は端末外へ送信されません。'),
    el('p', {class: 'ver'}, `臨床計算ツール_${VER}`));
}
function route() {
  const id = location.hash.slice(1);
  const tool = TOOLS.find(t => t.id === id);
  const main = document.getElementById('main'); main.replaceChildren();
  document.getElementById('title').textContent = tool ? tool.t : '臨床計算ツール';
  document.getElementById('back').hidden = !tool;
  document.title = tool ? `${tool.t}｜臨床計算ツール` : '臨床計算ツール';
  if (current !== id) window.scrollTo(0, 0);
  current = id;
  (tool ? tool.f : home)(main);
}
window.addEventListener('hashchange', route);
document.getElementById('back').addEventListener('click', () => { if (history.length > 1) history.back(); else location.hash = ''; });
route();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
