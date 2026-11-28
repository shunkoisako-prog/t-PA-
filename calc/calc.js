// 臨床計算ツール：計算ロジック（Excelブックの数式を移植）
// 値が足りないときは ''（空欄）を返す。Excel の IF(...,"",...) と同じ挙動。
'use strict';

const has = (...a) => a.every(x => x != null && x !== '' && Number.isFinite(x));
const N = x => (Number.isFinite(x) ? x : 0); // Excel の N()
function R(x, d = 0) { // Excel ROUND（四捨五入・0から遠い方向）
  if (!Number.isFinite(x)) return '';
  const m = 10 ** d;
  return Math.sign(x) * Math.round(+(Math.abs(x) * m).toPrecision(15)) / m;
}
const isNum = x => typeof x === 'number' && Number.isFinite(x);
const ok = x => (isNum(x) ? x : '');

/* ---------------- 一般 ---------------- */
const GENERAL_DEFAULTS = {tbwM: 0.6, tbwF: 0.5, tbwM65: 0.5, tbwF65: 0.45, naCoef: 1.6, caAlb: 4, gap: 10, fibLo: 1.3, fibHi: 2.67, qtM: 450, qtF: 460, qtHi: 500};
function calcGeneral(v, s = GENERAL_DEFAULTS, fluids = []) {
  const {age, ht, wt, cr, cys, alb, ca, na, glu, bun, osm, kadd, ast, alt, plt, hr, qt, sbp, dbp} = v;
  const sex = v.sex || ''; const f = sex === '女';
  const o = {};
  o.ccr = has(age, wt, cr) && sex ? ok(R((140 - age) * wt / (72 * cr) * (f ? 0.85 : 1), 1)) : '';
  const egfrRaw = has(age, cr) && sex ? 194 * cr ** -1.094 * age ** -0.287 * (f ? 0.739 : 1) : NaN;
  o.egfr = ok(R(egfrRaw, 1));
  o.egfrStage = o.egfr === '' ? '' : o.egfr >= 90 ? 'G1（≥90）' : o.egfr >= 60 ? 'G2（60〜89）' : o.egfr >= 45 ? 'G3a（45〜59）' : o.egfr >= 30 ? 'G3b（30〜44）' : o.egfr >= 15 ? 'G4（15〜29）' : 'G5（<15）';
  const bsaRaw = has(ht, wt) ? 0.007184 * wt ** 0.425 * ht ** 0.725 : NaN;
  o.egfrAbs = has(age, cr, ht, wt) && sex ? ok(R(egfrRaw * bsaRaw / 1.73, 1)) : '';
  o.egfrcys = has(age, cys) && sex ? ok(R(104 * cys ** -1.019 * 0.996 ** age * (f ? 0.929 : 1) - 8, 1)) : '';
  o.bsa = ok(R(bsaRaw, 2));
  o.bmi = has(ht, wt) ? ok(R(wt / (ht / 100) ** 2, 1)) : '';
  o.bmiJ = o.bmi === '' ? '' : o.bmi < 18.5 ? '低体重（<18.5）' : o.bmi < 25 ? '普通体重' : '肥満（≥25、日本肥満学会）';
  o.ibw = has(ht) ? R(22 * (ht / 100) ** 2, 1) : '';
  o.cca = has(ca, alb) ? (alb < s.caAlb ? R(ca + (4 - alb), 1) : ca) : '';
  o.ccaJ = o.cca === '' ? '' : o.cca > 10.4 ? '高Ca血症の可能性' : o.cca < 8.5 ? '低Ca血症の可能性' : '基準範囲（目安 8.5〜10.4）';
  o.cna = has(na, glu) ? R(na + s.naCoef * Math.max(0, glu - 100) / 100, 1) : '';
  o.osmc = has(na, glu, bun) ? R(2 * na + glu / 18 + bun / 2.8, 1) : '';
  o.gap = has(osm) && o.osmc !== '' ? R(osm - o.osmc, 1) : '';
  o.gapJ = o.gap === '' ? '' : o.gap > s.gap ? '開大：メタノール・エチレングリコール・マンニトール等を考慮' : '開大なし';
  const coef = f ? (age >= 65 ? s.tbwF65 : s.tbwF) : (age >= 65 ? s.tbwM65 : s.tbwM);
  o.tbw = has(age, wt) && sex ? R(wt * coef, 1) : '';
  o.fwd = has(age, wt, na) && sex ? (na <= 140 ? '—（Na≤140）' : R(wt * coef * (na / 140 - 1), 2)) : '';
  const fl = fluids.find(x => x[0] === v.fluid);
  o.am = fl && has(na) && isNum(o.tbw) ? ok(R((fl[1] + fl[2] + N(kadd) - na) / (o.tbw + 1), 1)) : '';
  o.fib4 = has(age, ast, alt, plt) ? ok(R(age * ast / (plt * 10 * Math.sqrt(alt)), 2)) : '';
  o.fib4J = o.fib4 === '' ? '' : o.fib4 < s.fibLo ? `低リスク（<${s.fibLo}）` : o.fib4 > s.fibHi ? `高リスク（>${s.fibHi}）` : `中間（${s.fibLo}〜${s.fibHi}）：エラストグラフィ等で評価`;
  const qtj = x => x === '' ? '' : x > s.qtHi ? `著明延長（>${s.qtHi}）` : x > (f ? s.qtF : s.qtM) ? '延長' : '正常範囲';
  o.qtcB = has(hr, qt) ? ok(R(qt / Math.sqrt(60 / hr), 0)) : '';
  o.qtcBJ = qtj(o.qtcB);
  o.qtcF = has(hr, qt) ? ok(R(qt / (60 / hr) ** (1 / 3), 0)) : '';
  o.qtcFJ = qtj(o.qtcF);
  o.map = has(sbp, dbp) ? R(dbp + (sbp - dbp) / 3, 0) : '';
  return o;
}

/* ---------------- 栄養 ---------------- */
const NUT_KEYS = ['kcal', 'pro', 'fat', 'cho', 'na', 'k', 'cl', 'water'];
const NUT_DEFAULTS = {lo: 0.8, hi: 1.2};
function calcNutrition(rows, oral, p, s = NUT_DEFAULTS, products = []) {
  const tot = Object.fromEntries(NUT_KEYS.map(k => [k, 0])); tot.salt = 0;
  const lines = rows.map(r => {
    const pr = products.find(x => x[0] === r.p);
    if (!r.p || !has(r.a)) return null;
    if (!pr) return {err: '製剤なし'};
    const l = {};
    NUT_KEYS.forEach((k, i) => { l[k] = r.a / 100 * pr[2 + i]; tot[k] += l[k]; });
    l.salt = l.na * 58.44 / 1000; tot.salt += l.salt;
    return l;
  });
  NUT_KEYS.forEach(k => { tot[k] += N(oral[k]); });
  if (has(oral.na)) tot.salt += oral.na * 58.44 / 1000;
  const {age, ht, wt} = p; const sex = p.sex || '';
  const o = {lines, tot};
  o.bmi = has(ht, wt) ? ok(R(wt / (ht / 100) ** 2, 1)) : '';
  o.ibw = has(ht) ? R(22 * (ht / 100) ** 2, 1) : '';
  o.w = p.basis === '理想体重' ? o.ibw : (has(wt) ? wt : '');
  o.bee = sex && has(age, ht) && isNum(o.w) ? R(sex === '女' ? 655.1 + 9.563 * o.w + 1.85 * ht - 4.676 * age : 66.47 + 13.75 * o.w + 5.003 * ht - 6.755 * age, 0) : '';
  o.tE = p.method === 'Harris-Benedict' ? (o.bee === '' ? '' : R(o.bee * N(p.act) * N(p.stress), 0)) : (o.w === '' ? '' : R(o.w * N(p.kpk), 0));
  o.tP = o.w === '' ? '' : R(o.w * N(p.ppk), 1);
  o.tW = o.w === '' ? '' : R(o.w * N(p.wpk), 0);
  const rate = (a, t) => (a === 0 || t === '' || t === 0) ? '' : a / t;
  const judge = r => r === '' ? '' : r < s.lo ? '不足' : r > s.hi ? '過剰' : '充足';
  o.rE = rate(tot.kcal, o.tE); o.jE = judge(o.rE);
  o.rP = rate(tot.pro, o.tP); o.jP = judge(o.rP);
  o.rW = rate(tot.water, o.tW); o.jW = judge(o.rW);
  o.ekg = tot.kcal === 0 || o.w === '' ? '' : tot.kcal / o.w;
  o.pkg = tot.pro === 0 || o.w === '' ? '' : tot.pro / o.w;
  o.npcn = tot.pro === 0 ? '' : (tot.kcal - tot.pro * 4) / (tot.pro / 6.25);
  return o;
}

/* ---------------- 尿化学 ---------------- */
// 入力キー：b_cr,u_cr,b_na,u_na ... 並び順は FE_RULES と同じ（Na, UN, K, UA, P, Mg, Ca）
const FE_ITEMS = ['na', 'un', 'k', 'ua', 'p', 'mg', 'ca'];
function calcUrine(v, rules, mgFactor = 0.7) {
  return FE_ITEMS.map((k, i) => {
    const b = v['b_' + k], u = v['u_' + k];
    let fe = '';
    if (has(b, u, v.b_cr, v.u_cr)) fe = ok(R(100 * u * v.b_cr / (b * (k === 'mg' ? mgFactor : 1) * v.u_cr), 2));
    const r = rules[i];
    const j = fe === '' ? '' : fe < r[1] ? r[2] : fe > r[3] ? r[4] : r[5];
    return {name: r[0], fe, j, ref: r[7], note: r[6]};
  });
}

/* ---------------- 血液ガス ---------------- */
const GAS_DEFAULTS = {phLo: 7.35, phHi: 7.45, co2: 40, co2Lo: 35, co2Hi: 45, hco3: 24, hco3Lo: 22, hco3Hi: 26, ag: 12, agThr: 14, alb: 4, albK: 2.5, wa: 1.5, wb: 8, malk: 0.7, raA: 0.1, raC: 0.35, rlA: 0.2, rlC: 0.4, tol: 2, pf1: 300, pf2: 200, pf3: 100, patm: 760, ph2o: 47, rq: 0.8};
const f1 = x => (Math.round(+(x * 10).toPrecision(15)) / 10).toFixed(1);
function calcGas(v, s = GAS_DEFAULTS) {
  const {ph, co2, hco3, po2, fio2, na, cl, alb, age} = v;
  const o = {};
  o.ph = has(ph) ? ph : '';
  o.phJ = has(ph) ? (ph < s.phLo ? 'アシデミア' : ph > s.phHi ? 'アルカレミア' : '正常範囲') : '';
  let g7 = '';
  if (has(ph, co2, hco3)) {
    if (ph < s.phLo) g7 = (hco3 < s.hco3Lo && co2 > s.co2Hi) ? '代謝性＋呼吸性アシドーシス（混合性）' : hco3 < s.hco3Lo ? '代謝性アシドーシス' : co2 > s.co2Hi ? '呼吸性アシドーシス' : '判定困難（値を確認）';
    else if (ph > s.phHi) g7 = (hco3 > s.hco3Hi && co2 < s.co2Lo) ? '代謝性＋呼吸性アルカローシス（混合性）' : hco3 > s.hco3Hi ? '代謝性アルカローシス' : co2 < s.co2Lo ? '呼吸性アルカローシス' : '判定困難（値を確認）';
    else g7 = (hco3 >= s.hco3Lo && hco3 <= s.hco3Hi && co2 >= s.co2Lo && co2 <= s.co2Hi) ? '基準範囲' : 'pH正常・PaCO₂/HCO₃⁻異常（混合性障害の相殺を疑う）';
  }
  o.primary = g7;
  const win = s.wa * hco3 + s.wb, malk = s.co2 + s.malk * (hco3 - s.hco3);
  const raA = s.hco3 + s.raA * (co2 - s.co2), raC = s.hco3 + s.raC * (co2 - s.co2);
  const rlA = s.hco3 - s.rlA * (s.co2 - co2), rlC = s.hco3 - s.rlC * (s.co2 - co2);
  const t = s.tol;
  o.expect = g7 === '' ? '' : g7 === '代謝性アシドーシス' ? `予測PaCO₂ ${f1(win - t)}〜${f1(win + t)}` : g7 === '代謝性アルカローシス' ? `予測PaCO₂ ${f1(malk - t)}〜${f1(malk + t)}` : g7 === '呼吸性アシドーシス' ? `予測HCO₃⁻ 急性 ${f1(raA)}／慢性 ${f1(raC)}` : g7 === '呼吸性アルカローシス' ? `予測HCO₃⁻ 急性 ${f1(rlA)}／慢性 ${f1(rlC)}` : '—（単一障害でないため省略）';
  let g9 = '';
  if (g7 !== '') {
    if (g7 === '代謝性アシドーシス') g9 = co2 > win + t ? '呼吸性アシドーシス合併' : co2 < win - t ? '呼吸性アルカローシス合併' : '適切な呼吸性代償';
    else if (g7 === '代謝性アルカローシス') g9 = co2 > malk + t ? '呼吸性アシドーシス合併' : co2 < malk - t ? '呼吸性アルカローシス合併' : '適切な呼吸性代償';
    else if (g7 === '呼吸性アシドーシス') g9 = hco3 < raA - t ? '代謝性アシドーシス合併' : hco3 > raC + t ? '代謝性アルカローシス合併' : hco3 <= raA + t ? '急性（腎性代償前）に合致' : hco3 >= raC - t ? '慢性（腎性代償あり）に合致' : '急性〜慢性の移行期';
    else if (g7 === '呼吸性アルカローシス') g9 = hco3 > rlA + t ? '代謝性アルカローシス合併' : hco3 < rlC - t ? '代謝性アシドーシス合併' : hco3 >= rlA - t ? '急性に合致' : hco3 <= rlC + t ? '慢性に合致' : '急性〜慢性の移行期';
    else g9 = '—';
  }
  o.comp = g9;
  o.ag = has(na, cl, hco3) ? R(na - (cl + hco3), 10) : '';
  o.cag = o.ag === '' ? '' : (!has(alb) ? o.ag : R(o.ag + s.albK * (s.alb - alb), 1));
  o.cagJ = o.cag === '' ? '' : o.cag > s.agThr ? 'AG開大 → AG開大性代謝性アシドーシス' : 'AG正常';
  o.dag = o.cag === '' ? '' : R(o.cag - s.ag, 10);
  o.chco3 = o.dag === '' ? '' : R(hco3 + o.dag, 10);
  o.dd = (o.dag === '' || hco3 >= s.hco3) ? '' : ok(R(o.dag / (s.hco3 - hco3), 2));
  let h13 = '';
  if (o.chco3 !== '') {
    if (o.cag <= s.agThr) h13 = '—（AG正常のため参考値）';
    else if (o.chco3 > s.hco3Hi) h13 = (isNum(o.dd) && o.dd <= 2) ? '代謝性アルカローシス合併の可能性（Δ/Δ比は1〜2で境界）' : '代謝性アルカローシス合併';
    else if (o.chco3 < s.hco3Lo) h13 = (isNum(o.dd) && o.dd >= 1) ? '非AG開大性代謝性アシドーシス合併の可能性（Δ/Δ比は1〜2で境界）' : '非AG開大性代謝性アシドーシス合併';
    else h13 = 'AG開大性アシドーシス単独に合致';
  }
  o.chco3J = h13;
  o.ddJ = (o.dd === '' || o.cag <= s.agThr) ? '' : o.dd < 1 ? '<1：非AG開大性アシドーシス合併を示唆' : o.dd > 2 ? '>2：代謝性アルカローシス合併を示唆' : '1〜2：AG開大性アシドーシス単独';
  o.pf = has(po2, fio2) ? ok(R(po2 / (fio2 / 100), 0)) : '';
  o.pfJ = o.pf === '' ? '' : o.pf <= s.pf3 ? `重症（≤${s.pf3}）` : o.pf <= s.pf2 ? `中等症（≤${s.pf2}）` : o.pf <= s.pf1 ? `軽症（≤${s.pf1}）` : `正常〜軽度障害（>${s.pf1}）`;
  o.aa = has(po2, fio2, co2) ? R(fio2 / 100 * (s.patm - s.ph2o) - co2 / s.rq - po2, 1) : '';
  o.aaJ = o.aa === '' ? '' : !has(age) ? '年齢を記入すると評価' : (o.aa > age / 4 + 4 ? `開大（予測上限 ${Math.round(age / 4 + 4)}、室内気での目安）` : `正常範囲（予測上限 ${Math.round(age / 4 + 4)}）`);
  if (g7 === '') o.total = '';
  else {
    const agHigh = isNum(o.cag) && o.cag > s.agThr;
    let t1 = g7 === '代謝性アシドーシス' ? (agHigh ? 'AG開大性代謝性アシドーシス' : '非AG開大性（高Cl性）代謝性アシドーシス') : g7;
    if (g9.includes('合併')) t1 += ' ＋ ' + g9.replaceAll('合併', '');
    if (agHigh && !g7.includes('代謝性アシドーシス')) t1 += ' ＋ AG開大性代謝性アシドーシス';
    if (h13.includes('可能性')) t1 += ' ＋ ' + h13.slice(0, h13.indexOf('合併')) + '（可能性）';
    else if (h13.includes('合併')) t1 += ' ＋ ' + h13.replaceAll('合併', '');
    o.total = t1;
  }
  return o;
}

/* ---------------- L-dopa換算 ---------------- */
const VIA_DEFAULTS = {dayH: 15, night: 0.15, a: 0.92, b: 1.41, conc: 240, perMl: 170, rLo: 0.15, rHi: 0.69, max: 16.67, bLo: 0.1, bHi: 0.3, comt: 1.33};
// items: [{coef, kind, dose}]
function calcLdopa(items, p, s = VIA_DEFAULTS) {
  const sumKind = kind => items.reduce((a, it) => a + (it.kind === kind && has(it.dose) ? it.dose : 0), 0);
  const ldSum = sumKind('LD');
  const ledd = items.map(it => {
    if (!has(it.dose) || !has(it.coef)) return '';
    if (it.kind === 'COMT') return it.dose > 0 ? ldSum * it.coef : 0;
    return it.dose * it.coef;
  });
  const o = {ledd};
  o.total = ledd.reduce((a, x) => a + N(x), 0);
  o.other = items.reduce((a, it, i) => a + (it.kind === '他' ? N(ledd[i]) : 0), 0);
  // STEP2
  const comtOn = (sumKind('COMT') + sumKind('LD+COMT')) > 0;
  o.ldLabel = Math.max(0, (ldSum + sumKind('LD+COMT')) - N(p.nightLd)) * (comtOn ? s.comt : 1);
  o.base = p.basis === 'レボドパ量（添付文書法）' ? o.ldLabel : o.total;
  o.rateCalc = N(o.base) <= 0 ? '' : o.base * s.a * s.b / s.conc / s.dayH;
  o.rate = o.rateCalc === '' ? '' : R(o.rateCalc, 2);
  o.hours = `${s.dayH} 時間 ／ ${24 - s.dayH} 時間`;
  o.night = s.night;
  o.vol = o.rate === '' ? '' : o.rate * s.dayH + s.night * (24 - s.dayH) + N(p.bv) * N(p.bn);
  o.ld = o.vol === '' ? '' : R(o.vol * s.perMl, 0);
  const t = x => Math.round(x).toLocaleString('en-US');
  o.split = o.rate === '' ? '' : `${t(o.rate * s.dayH * s.perMl)} ／ ${t(s.night * (24 - s.dayH) * s.perMl)} ／ ${t(N(p.bv) * N(p.bn) * s.perMl)} mg`;
  o.after = o.ld === '' ? '' : o.ld + o.other;
  o.check = o.rate === '' ? '' : o.rate < s.rLo ? '⚠ 日中速度が下限未満' : o.rate > s.rHi ? '⚠ 日中速度が上限超' : o.vol > s.max ? `⚠ 1日上限${s.max} mL超` : 'OK';
  // STEP3
  const r3 = p.r3;
  o.v3 = has(r3) ? r3 * N(p.h3) + N(p.n3) * N(p.nh3) + N(p.bv3) * N(p.bn3) : '';
  o.d3 = has(r3) ? R(r3 * N(p.h3) * s.perMl, 0) : '';
  o.n3 = has(r3) ? R(N(p.n3) * N(p.nh3) * s.perMl, 0) : '';
  o.b3 = has(r3) ? R(N(p.bv3) * N(p.bn3) * s.perMl, 0) : '';
  o.ld3 = o.v3 === '' ? '' : R(o.v3 * s.perMl, 0);
  o.tot3 = o.ld3 === '' ? '' : o.ld3 + o.other;
  o.c1 = has(r3) ? (N(p.h3) + N(p.nh3) === 24 ? 'OK（24時間）' : `⚠ 合計${N(p.h3) + N(p.nh3)}時間`) : '';
  o.c2 = has(r3) ? ((r3 < s.rLo || r3 > s.rHi || N(p.n3) < s.rLo || N(p.n3) > s.rHi) ? `⚠ ${s.rLo}〜${s.rHi} mL/時の範囲外あり` : 'OK') : '';
  o.c3 = N(p.bn3) === 0 ? '—' : (N(p.bv3) < s.bLo || N(p.bv3) > s.bHi) ? `⚠ ${s.bLo}〜${s.bHi} mLの範囲外` : 'OK';
  o.c4 = o.v3 === '' ? '' : o.v3 > s.max ? `⚠ 1日上限${s.max} mL超` : 'OK';
  return o;
}

/* ---------------- 薬剤投与日 ---------------- */
const dayNum = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? Date.UTC(+m[1], m[2] - 1, +m[3]) / 864e5 : null; };
function calcDoseDays(row, base, regimens) {
  const rg = regimens.find(x => x[0] === row.r);
  const B = dayNum(row.d), T = dayNum(base);
  const C = rg && rg[1] != null ? rg[1] : '', D = rg && rg[2] != null ? rg[2] : '', Dn = rg && rg[3] != null ? rg[3] : '';
  const o = {C, D};
  o.E = B == null || C === '' ? '' : B + C - 1;
  o.F = B == null || D === '' ? '' : B + D;
  o.G = o.F === '' || Dn === '' ? '' : o.F + Dn - 1;
  o.H = B == null || T == null ? '' : T - B + 1;
  if (B == null || C === '' || T == null) o.st = '';
  else if (T < B) o.st = `開始前（${B - T}日後）`;
  else if (T <= o.E) o.st = `投与中（${o.H}／${C}日目）`;
  else if (o.F === '') o.st = '投与終了';
  else if (T < o.F) o.st = `休薬中（次回まで${o.F - T}日）`;
  else o.st = '次回開始日を経過';
  return o;
}

/* ---------------- ALSFRS-R / SARA ---------------- */
const monthNum = s => { const m = /^(\d{4})[-/.](\d{1,2})/.exec(String(s || '').trim()); return m ? +m[1] * 12 + +m[2] : null; };
const monthStr = n => `${Math.floor((n - 1) / 12)}/${((n - 1) % 12) + 1}`;
function slope(xs, ys) {
  const n = xs.length; const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0; for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; }
  return sxx === 0 ? NaN : sxy / sxx;
}
// totalFn(scores) → 合計（12項目すべて入力済みのときのみ）
function calcLongi(rows, totalFn, onset) {
  const per = rows.map(r => {
    const sc = r.s.map(x => (x === '' || x == null ? null : Number(x)));
    const mn = monthNum(r.m);
    const tot = mn != null && sc.every(x => x != null) ? totalFn(sc) : '';
    return {mn, tot};
  });
  per.forEach((p, i) => { p.prev = i > 0 && p.tot !== '' && per[i - 1].tot !== '' ? R(p.tot - per[i - 1].tot, 10) : ''; });
  const v = per.filter(p => p.tot !== '');
  const o = {per, n: v.length};
  const on = monthNum(onset);
  per.forEach(p => { p.fromOnset = p.tot === '' || on == null ? '' : p.mn - on; });
  if (!v.length) return Object.assign(o, {first: '', last: '', fl: '', slope: '', diff: '', dfs: ''});
  const xs = v.map(p => p.mn), ys = v.map(p => p.tot);
  const mi = Math.min(...xs), ma = Math.max(...xs);
  per.forEach(p => { p.fromFirst = p.tot === '' ? '' : p.mn - mi; });
  const avgAt = m => { const a = v.filter(p => p.mn === m).map(p => p.tot); return a.reduce((x, y) => x + y, 0) / a.length; };
  o.first = monthStr(mi); o.last = monthStr(ma);
  o.fl = `${avgAt(mi)} → ${avgAt(ma)}`;
  o.slope = v.length < 2 ? '' : ok(R(slope(xs, ys), 2));
  o.diff = v.length < 2 ? '' : ok(R((avgAt(ma) - avgAt(mi)) / (ma - mi), 2));
  o.dfs = on == null ? '' : ok(R((48 - avgAt(ma)) / (ma - on), 2));
  return o;
}
const ALS_TOTAL = sc => sc.reduce((a, b) => a + b, 0);
const SARA_TOTAL = sc => sc[0] + sc[1] + sc[2] + sc[3] + (sc[4] + sc[5]) / 2 + (sc[6] + sc[7]) / 2 + (sc[8] + sc[9]) / 2 + (sc[10] + sc[11]) / 2;

/* ---------------- 薬剤流量 ---------------- */
function flowInfo(d, doseUnits, amtUnits) {
  const au = amtUnits.find(x => x[0] === d.aunit), du = doseUnits.find(x => x[0] === d.dunit);
  const H = has(d.amt, d.vol) && au && d.name ? d.amt * au[2] / d.vol : '';
  return {
    conc: has(d.amt, d.vol) ? `${(+(d.amt / d.vol).toFixed(3)).toLocaleString('en-US', {maximumFractionDigits: 3, minimumFractionDigits: 1})} ${d.aunit}/mL` : '',
    H, perKg: du ? du[2] : '', J: H !== '' && du ? du[3] * du[4] / H : '',
    kind: au ? au[1] : '', check: (du ? du[1] : '?') === (au ? au[1] : '') ? 'OK' : '⚠ 単位の種類が不一致',
  };
}
function flowRate(d, dose, wt, du, au) { // 投与量 → mL/時
  if (!d || !has(dose)) return '';
  const fi = flowInfo(d, du, au); if (fi.J === '') return '設定を確認';
  if (fi.perKg === 1 && !has(wt)) return '体重を記入';
  return ok(R(dose * fi.J * (fi.perKg === 1 ? wt : 1), 2));
}
function flowDose(d, rate, wt, du, au) { // mL/時 → 投与量, γ
  if (!d || !has(rate)) return {dose: '', g: ''};
  const fi = flowInfo(d, du, au);
  let dose;
  if (fi.J === '') dose = '設定を確認';
  else if (fi.perKg === 1 && !has(wt)) dose = '体重を記入';
  else dose = ok(R(rate / (fi.J * (fi.perKg === 1 ? wt : 1)), 3));
  const g = !has(wt) || fi.H === '' ? '' : fi.kind === '質量' ? ok(R(rate * fi.H / 60 / wt, 3)) : '—';
  return {dose, g};
}

/* ---------------- 脳梗塞 ---------------- */
const TPA_DEFAULTS = {perKg: 348000, max: 34800000, perMg: 580000, conc: 600000, bolus: 0.1};
function calcTpa(wt, s = TPA_DEFAULTS) {
  if (!has(wt)) return null;
  const total = Math.min(wt * s.perKg, s.max), mg = total / s.perMg, vol = total / s.conc;
  const bolus = R(vol * s.bolus, 1), inf = R(vol - bolus, 1);
  const vial = total <= 6e6 ? '600万×1' : total <= 12e6 ? '1200万×1' : total <= 18e6 ? '1200万×1＋600万×1' : total <= 24e6 ? '2400万×1' : total <= 30e6 ? '2400万×1＋600万×1' : '2400万×1＋1200万×1';
  return {total, mg, vol, bolus, inf, rate: R(inf / 1, 1), vial};
}

if (typeof module !== 'undefined') module.exports = {R, calcGeneral, GENERAL_DEFAULTS, calcNutrition, NUT_DEFAULTS, calcUrine, calcGas, GAS_DEFAULTS, calcLdopa, VIA_DEFAULTS, calcDoseDays, dayNum, calcLongi, ALS_TOTAL, SARA_TOTAL, flowInfo, flowRate, flowDose, calcTpa, TPA_DEFAULTS};
