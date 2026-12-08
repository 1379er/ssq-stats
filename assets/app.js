(() => {
'use strict';

/* ---------- 基础工具 ---------- */
const $ = (s, r = document) => r.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const fmt = n => Math.round(n).toLocaleString('en-US');
const money = n => n >= 1e8 ? (n / 1e8).toFixed(2) + ' 亿'
  : n >= 1e4 ? fmt(n / 1e4) + ' 万' : fmt(n);
const pct = (x, d = 1) => (x * 100).toFixed(d) + '%';
const range1 = n => Array.from({ length: n }, (_, i) => i + 1);
const C = (n, k) => {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = r * (n - k + i) / i;
  return Math.round(r);
};
const ball = (n, color, cls = '') => `<span class="ball ${color} ${cls}">${pad(n)}</span>`;
const ballsHtml = (reds, blue, cls = '') =>
  `<span class="balls">${reds.map(r => ball(r, 'red', cls)).join('')}<span class="gap"></span>${ball(blue, 'blue', cls)}</span>`;
const tile = (label, value, note = '') =>
  `<div class="tile"><div class="label">${label}</div><div class="value">${value}</div><div class="note">${note}</div></div>`;

/* ---------- 理论分布（33 选 6 + 16 选 1） ---------- */
const TOTAL6 = C(33, 6); // 1,107,568
const ODD_THEORY = range1(7).map(i => C(17, i - 1) * C(16, 7 - i) / TOTAL6);      // 奇数个数 0..6
const REPEAT_THEORY = range1(7).map(i => C(6, i - 1) * C(27, 7 - i) / TOTAL6);    // 与上期重号 0..6（也是命中红球个数的分布）
const RUN_THEORY = 1 - C(28, 6) / TOTAL6;                                        // 至少含一组连号
const zoneTheory = (a, b, c) => C(11, a) * C(11, b) * C(11, c) / TOTAL6;
const SUM_WAYS = (() => { // SUM_WAYS[s] = 和值为 s 的红球组合数
  const ways = Array.from({ length: 7 }, () => new Array(184).fill(0));
  ways[0][0] = 1;
  for (let n = 1; n <= 33; n++)
    for (let k = 6; k >= 1; k--)
      for (let s = 183; s >= n; s--) ways[k][s] += ways[k - 1][s - n];
  return ways[6];
})();
const [SUM_LO, SUM_HI] = (() => { // 理论上覆盖约 90% 开奖结果的和值区间
  let acc = 0, lo = 21, hi = 183;
  for (let s = 21; s <= 183; s++) { acc += SUM_WAYS[s]; if (acc / TOTAL6 >= 0.05) { lo = s; break; } }
  acc = 0;
  for (let s = 183; s >= 21; s--) { acc += SUM_WAYS[s]; if (acc / TOTAL6 >= 0.05) { hi = s; break; } }
  return [lo, hi];
})();
// 各奖级理论概率（现行规则）
const TIER_P = (() => {
  const P = REPEAT_THEORY, b = 1 / 16, nb = 15 / 16;
  return [0, P[6] * b, P[6] * nb, P[5] * b, P[5] * nb + P[4] * b, P[4] * nb + P[3] * b, (P[0] + P[1] + P[2]) * b];
})();
const TIER_NAME = ['未中奖', '一等奖', '二等奖', '三等奖', '四等奖', '五等奖', '六等奖'];
const FIXED_PRIZE = [0, 0, 0, 3000, 200, 10, 5];
const FIXED_RETURN = (3000 * TIER_P[3] + 200 * TIER_P[4] + 10 * TIER_P[5] + 5 * TIER_P[6]) / 2;

/* ---------- 号码形态 ---------- */
const sumOf = reds => reds.reduce((a, b) => a + b, 0);
const oddCount = reds => reds.filter(r => r % 2).length;
const zones = reds => [reds.filter(r => r <= 11).length, reds.filter(r => r > 11 && r <= 22).length, reds.filter(r => r > 22).length];
const maxRun = reds => { let best = 1, run = 1; for (let i = 1; i < reds.length; i++) { run = reds[i] === reds[i - 1] + 1 ? run + 1 : 1; if (run > best) best = run; } return best; };

/* ---------- 状态 ---------- */
const S = { all: [], range: 100, histPage: 0, seed: 20030223, tickets: [] };
const scoped = () => S.range ? S.all.slice(-S.range) : S.all;
const scopeText = () => S.range ? `近 ${Math.min(S.range, S.all.length)} 期` : `全部 ${fmt(S.all.length)} 期`;

function tally(draws) {
  const red = new Array(34).fill(0), blue = new Array(17).fill(0);
  for (const d of draws) { for (const r of d.reds) red[r]++; blue[d.blue]++; }
  return { red, blue };
}
// 截至第 end 期之前（不含）的当前遗漏
function omissions(end = S.all.length) {
  const red = new Array(34).fill(end), blue = new Array(17).fill(end);
  let needR = 33, needB = 16;
  for (let i = end - 1; i >= 0 && (needR || needB); i--) {
    const d = S.all[i], gap = end - 1 - i;
    for (const r of d.reds) if (red[r] === end) { red[r] = gap; needR--; }
    if (blue[d.blue] === end) { blue[d.blue] = gap; needB--; }
  }
  return { red, blue };
}
function maxOmissions() {
  const red = new Array(34).fill(0), blue = new Array(17).fill(0);
  const gr = new Array(34).fill(0), gb = new Array(17).fill(0);
  for (const d of S.all) {
    for (let n = 1; n <= 33; n++) { if (d.has[n]) gr[n] = 0; else if (++gr[n] > red[n]) red[n] = gr[n]; }
    for (let n = 1; n <= 16; n++) { if (d.blue === n) gb[n] = 0; else if (++gb[n] > blue[n]) blue[n] = gb[n]; }
  }
  return { red, blue };
}

/* ---------- 柱状图 ---------- */
const tipEl = $('#tip');
function showTip(text, x, y) {
  tipEl.textContent = text;
  tipEl.hidden = false;
  const r = tipEl.getBoundingClientRect();
  let left = Math.min(x + 12, innerWidth - r.width - 8);
  let top = y - r.height - 12;
  if (top < 8) top = y + 18;
  tipEl.style.left = Math.max(8, left) + 'px';
  tipEl.style.top = top + 'px';
}
const hideTip = () => { tipEl.hidden = true; };

function niceTicks(top, integer) {
  const raw = top / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  let step = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= raw - 1e-12);
  if (integer) step = Math.max(1, Math.ceil(step));
  const out = [];
  for (let v = 0; v < top + step * 0.999; v += step) out.push(+v.toFixed(6));
  return out;
}

// o: { labels, values, color, ref?: number[] 每柱理论值, refLine?: number, integer?, fmtVal?, tip(i) }
function colChart(el, o) {
  el._o = o;
  if (!el._bound) {
    el._bound = true;
    new ResizeObserver(() => drawChart(el)).observe(el);
    const over = e => {
      const hit = e.target.closest && e.target.closest('.hit');
      el.querySelectorAll('.hit.on').forEach(n => n.classList.remove('on'));
      if (!hit) return hideTip();
      hit.classList.add('on');
      showTip(el._o.tip(+hit.dataset.i), e.clientX, e.clientY);
    };
    el.addEventListener('pointermove', over);
    el.addEventListener('pointerdown', over);
    el.addEventListener('pointerleave', () => { hideTip(); el.querySelectorAll('.hit.on').forEach(n => n.classList.remove('on')); });
  }
  drawChart(el);
}
function drawChart(el) {
  const o = el._o;
  const W = Math.floor(el.clientWidth);
  if (!o || W < 50) return;
  const H = 220, m = { t: 20, r: 4, b: 24, l: 34 };
  const n = o.values.length;
  const top = Math.max(1e-9, ...o.values, ...(o.ref || []), o.refLine || 0);
  const ticks = niceTicks(top, o.integer);
  const yMax = ticks[ticks.length - 1];
  const iw = W - m.l - m.r, ih = H - m.t - m.b, band = iw / n;
  const bw = Math.max(2, Math.min(24, band - 2));
  const yb = m.t + ih, y = v => yb - (v / yMax) * ih;
  const lblW = Math.max(...o.labels.map(s => s.length)) * 6.5 + 6;
  const step = Math.max(1, Math.ceil(lblW / band));
  const iMax = o.values.indexOf(Math.max(...o.values));
  const fv = o.fmtVal || (v => String(v));
  let s = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${o.aria || ''}">`;
  for (const t of ticks) {
    s += `<line class="${t === 0 ? 'baseline' : 'gridline'}" x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/>`;
    s += `<text x="${m.l - 6}" y="${y(t) + 4}" text-anchor="end">${t}</text>`;
  }
  if (o.refLine != null) s += `<line class="refline" x1="${m.l}" x2="${W - m.r}" y1="${y(o.refLine)}" y2="${y(o.refLine)}"/>`;
  for (let i = 0; i < n; i++) {
    const cx = m.l + band * (i + 0.5), x0 = cx - bw / 2, x1 = cx + bw / 2;
    const v = o.values[i], h = (v / yMax) * ih, r = Math.min(4, bw / 2, h), yt = yb - h;
    s += `<rect class="hit" data-i="${i}" x="${cx - band / 2}" y="${m.t - 14}" width="${band}" height="${ih + 14}"/>`;
    if (h > 0) s += `<path class="bar ${o.color}" pointer-events="none" d="M${x0},${yb}V${yt + r}Q${x0},${yt} ${x0 + r},${yt}H${x1 - r}Q${x1},${yt} ${x1},${yt + r}V${yb}Z"/>`;
    if (o.ref) {
      const hw = Math.min(band / 2 - 1, bw / 2 + 3);
      s += `<line class="reftick" pointer-events="none" x1="${cx - hw}" x2="${cx + hw}" y1="${y(o.ref[i])}" y2="${y(o.ref[i])}"/>`;
    }
    if (i % step === 0) s += `<text x="${cx}" y="${yb + 15}" text-anchor="middle">${o.labels[i]}</text>`;
    if (i === iMax && v > 0) {
      const ly = Math.min(yt, o.ref ? y(o.ref[i]) : yt) - 5;
      s += `<text class="val" pointer-events="none" x="${cx}" y="${ly}" text-anchor="middle">${fv(v)}</text>`;
    }
  }
  el.innerHTML = s + '</svg>';
}

/* ---------- 概览 ---------- */
const WEEK = '日一二三四五六';
function nextDrawText(latestDate) {
  const now = new Date(Date.now() + 8 * 3600e3); // 用 UTC 方法读出来就是北京时间
  const iso = d => d.toISOString().slice(0, 10);
  const today = iso(now), mins = now.getUTCHours() * 60 + now.getUTCMinutes();
  const isDrawDay = d => [0, 2, 4].includes(d.getUTCDay());
  if (isDrawDay(now) && mins >= 21 * 60 + 15 && latestDate < today)
    return ['今晚已开奖', '数据通常在 22 点后更新'];
  const d = new Date(now);
  if (!(isDrawDay(d) && mins < 21 * 60 + 15 && latestDate < today)) {
    do d.setUTCDate(d.getUTCDate() + 1); while (!isDrawDay(d));
  }
  return [`${iso(d).slice(5)} 周${WEEK[d.getUTCDay()]}`, '预计 21:15 开奖（节假日可能休市）'];
}
function renderOverview() {
  const d = S.all[S.all.length - 1], first = S.all[0];
  const wd = WEEK[new Date(d.date + 'T00:00:00Z').getUTCDay()];
  $('#latest-title').textContent = `最新开奖 · 第 ${d.issue} 期 · ${d.date} 周${wd}`;
  $('#latest-balls').innerHTML = d.reds.map(r => ball(r, 'red')).join('') + '<span class="gap"></span>' + ball(d.blue, 'blue');
  $('#latest-meta').textContent =
    `和值 ${d.sum} · 奇偶 ${oddCount(d.reds)}:${6 - oddCount(d.reds)} · 三区比 ${zones(d.reds).join(':')} · 已收录 ${first.issue}–${d.issue} 共 ${fmt(S.all.length)} 期`;
  const [nd, ndNote] = nextDrawText(d.date);
  $('#latest-tiles').innerHTML =
    tile('奖池滚存', '¥' + money(d.pool), '开奖后累计') +
    tile('一等奖', d.n1 ? `${d.n1} 注` : '无人中出', d.n1 ? `单注 ¥${money(d.p1)}` : '奖金滚入奖池') +
    tile('本期销售额', '¥' + money(d.sales), `二等奖 ${d.n2} 注，单注 ¥${money(d.p2)}`) +
    tile('下期开奖', nd, ndNote);
}

/* ---------- 频率与遗漏 ---------- */
function renderFreq() {
  const draws = scoped(), N = draws.length, cnt = tally(draws), om = omissions(), mx = maxOmissions();
  const expR = N * 6 / 33, expB = N / 16;
  $('#chart-red').previousElementSibling.textContent = `33 选 6 · 横线为理论平均 ${expR.toFixed(1)} 次`;
  $('#chart-blue').previousElementSibling.textContent = `16 选 1 · 横线为理论平均 ${expB.toFixed(1)} 次`;
  colChart($('#chart-red'), {
    labels: range1(33).map(pad), values: range1(33).map(n => cnt.red[n]), color: 'red', refLine: expR, integer: true,
    aria: '红球出现次数柱状图',
    tip: i => `红球 ${pad(i + 1)}\n出现 ${cnt.red[i + 1]} 次（${pct(cnt.red[i + 1] / N)}，理论 18.2%）\n当前遗漏 ${om.red[i + 1]} 期`,
  });
  colChart($('#chart-blue'), {
    labels: range1(16).map(pad), values: range1(16).map(n => cnt.blue[n]), color: 'blue', refLine: expB, integer: true,
    aria: '蓝球出现次数柱状图',
    tip: i => `蓝球 ${pad(i + 1)}\n出现 ${cnt.blue[i + 1]} 次（${pct(cnt.blue[i + 1] / N)}，理论 6.3%）\n当前遗漏 ${om.blue[i + 1]} 期`,
  });

  const rank = (title, sub, redKey, blueKey, unit, dir) => {
    const sortBy = (n, key) => range1(n).sort((a, b) => dir * (key[b] - key[a]) || a - b);
    const li = (n, color, key) => `<li>${ball(n, color, 'sm')}<span>${color === 'red' ? '红球' : '蓝球'}</span><b>${key[n]} ${unit}</b></li>`;
    return `<div class="card rank"><h3>${title}</h3><p class="sub">${sub}</p><ul>` +
      sortBy(33, redKey).slice(0, 5).map(n => li(n, 'red', redKey)).join('') +
      sortBy(16, blueKey).slice(0, 2).map(n => li(n, 'blue', blueKey)).join('') + '</ul></div>';
  };
  $('#hotcold').innerHTML =
    rank('热号', `${scopeText()}内出现最多`, cnt.red, cnt.blue, '次', 1) +
    rank('冷号', `${scopeText()}内出现最少`, cnt.red, cnt.blue, '次', -1) +
    rank('遗漏最久', '距离上次开出的期数', om.red, om.blue, '期', 1);

  const row = (n, color, c, total, theory, o, m) =>
    `<tr><td>${ball(n, color, 'sm')}</td><td>${c}</td><td>${pct(c / total)}</td><td>${pct(theory)}</td><td>${o}</td><td>${m}</td></tr>`;
  $('#freq-table').innerHTML =
    '<thead><tr><th>号码</th><th>出现次数</th><th>出现频率</th><th>理论频率</th><th>当前遗漏</th><th>历史最大遗漏</th></tr></thead><tbody>' +
    range1(33).map(n => row(n, 'red', cnt.red[n], N, 6 / 33, om.red[n], mx.red[n])).join('') +
    range1(16).map(n => row(n, 'blue', cnt.blue[n], N, 1 / 16, om.blue[n], mx.blue[n])).join('') + '</tbody>';
}

/* ---------- 形态 ---------- */
function renderShape() {
  const draws = scoped(), N = draws.length;
  const sumBins = new Array(17).fill(0), odd = new Array(7).fill(0), rep = new Array(7).fill(0), zone = {};
  let sumTotal = 0, runs = 0, blueOdd = 0, repTotal = 0, repN = 0;
  for (const d of draws) {
    sumTotal += d.sum; sumBins[Math.floor((d.sum - 20) / 10)]++;
    odd[oddCount(d.reds)]++;
    const z = zones(d.reds).join(':'); zone[z] = (zone[z] || 0) + 1;
    if (maxRun(d.reds) >= 2) runs++;
    if (d.blue % 2) blueOdd++;
    if (d.i > 0) { const k = d.reds.filter(r => S.all[d.i - 1].has[r]).length; rep[k]++; repTotal += k; repN++; }
  }
  $('#shape-tiles').innerHTML =
    tile('平均和值', (sumTotal / N).toFixed(1), '理论 102.0') +
    tile('含连号的期数', pct(runs / N), `理论 ${pct(RUN_THEORY)}`) +
    tile('平均重号个数', (repTotal / repN).toFixed(2), '理论 1.09') +
    tile('蓝球为奇数', pct(blueOdd / N), '理论 50.0%');

  const sumTheory = sumBins.map((_, b) => { let w = 0; for (let s = 20 + b * 10; s < 30 + b * 10; s++) w += SUM_WAYS[s] || 0; return w / TOTAL6; });
  colChart($('#chart-sum'), {
    labels: sumBins.map((_, b) => String(20 + b * 10)), values: sumBins, ref: sumTheory.map(p => p * N), color: 'red', integer: true,
    aria: '红球和值分布柱状图',
    tip: i => `和值 ${20 + i * 10}–${29 + i * 10}\n实际 ${sumBins[i]} 期（${pct(sumBins[i] / N)}）\n理论 ${(sumTheory[i] * N).toFixed(1)} 期（${pct(sumTheory[i])}）`,
  });
  const pctChart = (id, labels, counts, theory, total, name, aria) => colChart($(id), {
    labels, values: counts.map(c => +(c / total * 100).toFixed(2)), ref: theory.map(p => p * 100), color: 'red',
    fmtVal: v => v.toFixed(1) + '%', aria,
    tip: i => `${name(i)}\n实际 ${pct(counts[i] / total)}（${counts[i]} 期）\n理论 ${pct(theory[i])}`,
  });
  pctChart('#chart-odd', range1(7).map(i => String(i - 1)), odd, ODD_THEORY, N, i => `${i} 奇 ${6 - i} 偶`, '红球奇数个数分布柱状图');
  const zs = [];
  for (let a = 0; a <= 6; a++) for (let b = 0; a + b <= 6; b++) zs.push([a, b, 6 - a - b]);
  const topZ = zs.map(z => ({ key: z.join(':'), p: zoneTheory(...z) })).sort((x, y) => y.p - x.p || (x.key < y.key ? -1 : 1)).slice(0, 10);
  pctChart('#chart-zone', topZ.map(z => z.key), topZ.map(z => zone[z.key] || 0), topZ.map(z => z.p), N, i => `三区比 ${topZ[i].key}`, '三区比分布柱状图');
  pctChart('#chart-repeat', range1(7).map(i => String(i - 1)), rep, REPEAT_THEORY, repN, i => `重号 ${i} 个`, '重号个数分布柱状图');
}

/* ---------- 走势 ---------- */
function renderTrend() {
  const n = S.all.length, from = Math.max(0, n - 30);
  const start = omissions(from);
  const gr = start.red.slice(), gb = start.blue.slice();
  let html = '<thead><tr><th class="issue">期号</th>' + range1(33).map(i => `<th>${pad(i)}</th>`).join('') +
    range1(16).map(i => `<th class="${i === 1 ? 'sep' : ''}">${pad(i)}</th>`).join('') + '</tr></thead><tbody>';
  for (let i = from; i < n; i++) {
    const d = S.all[i];
    html += `<tr><td class="issue">${d.issue}</td>`;
    for (let k = 1; k <= 33; k++) {
      if (d.has[k]) { gr[k] = 0; html += `<td><span class="dot red">${pad(k)}</span></td>`; }
      else html += `<td class="miss">${++gr[k]}</td>`;
    }
    for (let k = 1; k <= 16; k++) {
      const sep = k === 1 ? ' sep' : '';
      if (d.blue === k) { gb[k] = 0; html += `<td class="${sep}"><span class="dot blue">${pad(k)}</span></td>`; }
      else html += `<td class="miss${sep}">${++gb[k]}</td>`;
    }
    html += '</tr>';
  }
  $('#trend-table').innerHTML = html + '</tbody>';
}

/* ---------- 选号 ---------- */
const STRATS = {
  balanced: ['冷热均衡', '按统计范围内的出现次数把 33 个红球分成热、温、冷三档，每档各随机取 2 个；蓝球等概率随机。'],
  hot: ['追热号', '统计范围内出现次数越多的号码，被抽中的权重越高（红球蓝球都是）。'],
  cold: ['博遗漏', '当前遗漏期数越长的号码，被抽中的权重越高（红球蓝球都是）。'],
  random: ['纯随机', '所有号码等概率，完全不看历史数据。数学上它和其他策略的中奖概率一样。'],
};
const ONES = new Array(34).fill(1);
function zWeights(arr, n, k = 0.9) {
  let mean = 0, v = 0;
  for (let i = 1; i <= n; i++) mean += arr[i] / n;
  for (let i = 1; i <= n; i++) v += (arr[i] - mean) ** 2 / n;
  const sd = Math.sqrt(v), w = new Array(n + 1).fill(1);
  if (sd > 0) for (let i = 1; i <= n; i++) w[i] = Math.exp(k * (arr[i] - mean) / sd);
  return w;
}
function weightedSample(pool, w, k, rand) {
  const items = pool.slice(), out = [];
  while (out.length < k && items.length) {
    let tot = 0;
    for (const x of items) tot += w[x];
    let r = rand() * tot, j = 0;
    for (; j < items.length - 1; j++) { r -= w[items[j]]; if (r < 0) break; }
    out.push(items[j]); items.splice(j, 1);
  }
  return out;
}
// ctx: { redCnt, blueCnt, redOm, blueOm }；同一个 ctx 的权重只算一次
function strategyWeights(strategy, ctx) {
  const cache = ctx._w || (ctx._w = {});
  if (cache[strategy]) return cache[strategy];
  let w;
  if (strategy === 'hot') w = { red: zWeights(ctx.redCnt, 33), blue: zWeights(ctx.blueCnt, 16) };
  else if (strategy === 'cold') w = { red: zWeights(ctx.redOm, 33), blue: zWeights(ctx.blueOm, 16) };
  else {
    w = { red: ONES, blue: ONES };
    if (strategy === 'balanced') { // 次数相同的，最近开出过的算更热
      const order = range1(33).sort((a, b) => ctx.redCnt[b] - ctx.redCnt[a] || ctx.redOm[a] - ctx.redOm[b] || a - b);
      w.tier = new Array(34);
      order.forEach((n, i) => { w.tier[n] = Math.floor(i / 11); });
    }
  }
  return (cache[strategy] = w);
}
function pickTicket(strategy, ctx, rand, opt = {}) {
  const w = strategyWeights(strategy, ctx);
  const mustR = opt.mustRed || [], killR = opt.killRed, killB = opt.killBlue;
  const avail = range1(33).filter(n => !(killR && killR.has(n)) && !mustR.includes(n));
  const reds = mustR.slice();
  if (strategy === 'balanced') {
    const have = [0, 0, 0];
    reds.forEach(n => have[w.tier[n]]++);
    for (let t = 0; t < 3; t++) {
      const want = Math.min(Math.max(0, 2 - have[t]), 6 - reds.length);
      reds.push(...weightedSample(avail.filter(n => w.tier[n] === t), ONES, want, rand));
    }
    if (reds.length < 6) reds.push(...weightedSample(avail.filter(n => !reds.includes(n)), ONES, 6 - reds.length, rand));
  } else {
    reds.push(...weightedSample(avail, w.red, 6 - reds.length, rand));
  }
  reds.sort((a, b) => a - b);
  const blue = opt.mustBlue || weightedSample(range1(16).filter(n => !(killB && killB.has(n))), w.blue, 1, rand)[0];
  return { reds, blue };
}
function currentCtx() {
  const cnt = tally(scoped()), om = omissions();
  return { redCnt: cnt.red, blueCnt: cnt.blue, redOm: om.red, blueOm: om.blue };
}
const cryptoRand = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; };

const picks = { red: new Map(), blue: new Map() };
function renderPicker() {
  for (const [color, n] of [['red', 33], ['blue', 16]]) {
    $('#picker-' + color).innerHTML = range1(n).map(i => {
      const s = picks[color].get(i) || '';
      const label = `${color === 'red' ? '红球' : '蓝球'} ${pad(i)}${s === 'must' ? '，胆码' : s === 'kill' ? '，杀号' : ''}`;
      return `<button type="button" data-n="${i}" data-s="${s}" aria-label="${label}">${pad(i)}</button>`;
    }).join('');
  }
}
function onPick(color, e) {
  const btn = e.target.closest('button[data-n]');
  if (!btn) return;
  const n = +btn.dataset.n, map = picks[color], cur = map.get(n);
  const mustCount = [...map.values()].filter(v => v === 'must').length;
  const maxMust = color === 'red' ? 6 : 1;
  if (!cur) map.set(n, mustCount < maxMust ? 'must' : 'kill');
  else if (cur === 'must') map.set(n, 'kill');
  else map.delete(n);
  renderPicker();
  $(`#picker-${color} button[data-n="${n}"]`).focus();
}

let historySet = null;
function generate() {
  const strategy = $('input[name="strategy"]:checked').value, count = +$('#pick-count').value;
  const by = (map, s) => [...map].filter(([, v]) => v === s).map(([n]) => n);
  const opt = {
    mustRed: by(picks.red, 'must'), killRed: new Set(by(picks.red, 'kill')),
    mustBlue: by(picks.blue, 'must')[0] || 0, killBlue: new Set(by(picks.blue, 'kill')),
  };
  const msg = $('#gen-msg');
  if (33 - opt.killRed.size < 6) { msg.textContent = '红球杀号太多了，至少要留下 6 个可选号码。'; return; }
  if (!opt.mustBlue && opt.killBlue.size > 15) { msg.textContent = '蓝球至少要留下 1 个可选号码。'; return; }
  historySet = historySet || new Set(S.all.map(d => d.reds.join(',')));
  const f = { sum: $('#f-sum').checked, parity: $('#f-parity').checked, run: $('#f-run').checked, hist: $('#f-hist').checked };
  const passes = t => {
    const s = sumOf(t.reds), o = oddCount(t.reds);
    return !(f.sum && (s < SUM_LO || s > SUM_HI)) && !(f.parity && (o === 0 || o === 6)) &&
      !(f.run && maxRun(t.reds) >= 3) && !(f.hist && historySet.has(t.reds.join(',')));
  };
  const ctx = currentCtx(), seen = new Set(), out = [];
  let relaxed = false, short = false;
  for (let i = 0; i < count; i++) {
    let t, key, ok = false, fallback = null;
    for (let tries = 0; tries < 3000 && !ok; tries++) {
      t = pickTicket(strategy, ctx, cryptoRand, opt);
      key = t.reds.join(',') + '|' + t.blue;
      if (seen.has(key)) continue;
      fallback = fallback || t;
      ok = passes(t);
    }
    if (!ok) { if (!fallback) { short = true; break; } t = fallback; key = t.reds.join(',') + '|' + t.blue; relaxed = true; }
    seen.add(key); out.push(t);
  }
  S.tickets = out;
  $('#tickets').innerHTML = out.map(t => {
    const o = oddCount(t.reds), run = maxRun(t.reds);
    return `<li>${ballsHtml(t.reds, t.blue)}<span class="meta">和值 ${sumOf(t.reds)} · 奇偶 ${o}:${6 - o} · 三区 ${zones(t.reds).join(':')} · ${run >= 2 ? run + ' 连号' : '无连号'}</span>` +
      `<button class="btn ghost" type="button" data-check="${t.reds.map(pad).join(' ')} + ${pad(t.blue)}">体检</button></li>`;
  }).join('');
  $('#copy').hidden = !out.length;
  msg.textContent = short ? '按当前胆码和杀号，凑不出更多不重复的号码了。'
    : relaxed ? '部分号码在当前胆码/杀号下无法满足全部过滤条件，已放宽。'
    : `已按「${STRATS[strategy][0]}」生成 ${out.length} 注，共 ¥${out.length * 2}。`;
}
const ticketText = t => `${t.reds.map(pad).join(' ')} + ${pad(t.blue)}`;

/* ---------- 兑奖与回测 ---------- */
function tierOf(reds, blue, d) {
  let h = 0;
  for (const r of reds) if (d.has[r]) h++;
  const b = blue === d.blue;
  if (h === 6) return b ? 1 : 2;
  if (h === 5) return b ? 3 : 4;
  if (h === 4) return b ? 4 : 5;
  if (h === 3 && b) return 5;
  return b ? 6 : 0;
}
// 一、二等奖是浮动奖：用当期实际单注奖金；当期无人中出时没有实际金额，按 500 万 / 10 万估算
const prizeOf = (tier, d) => tier === 1 ? (d.p1 || 5e6) : tier === 2 ? (d.p2 || 1e5) : FIXED_PRIZE[tier];

function mulberry32(a) {
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function runBacktest() {
  const M = Math.min(+$('#bt-n').value, S.all.length - 100), K = 5, n = S.all.length, start = n - M;
  const names = ['balanced', 'hot', 'cold', 'random'];
  const res = names.map(() => ({ prize: 0, tiers: new Array(7).fill(0) }));
  const rands = names.map((_, i) => mulberry32(S.seed + i * 7919));
  const lastR = new Array(34).fill(-1), lastB = new Array(17).fill(-1);
  for (let i = 0; i < start; i++) { for (const r of S.all[i].reds) lastR[r] = i; lastB[S.all[i].blue] = i; }
  for (let t = start; t < n; t++) {
    const d = S.all[t];
    const cnt = tally(S.all.slice(S.range ? Math.max(0, t - S.range) : 0, t));
    const ctx = {
      redCnt: cnt.red, blueCnt: cnt.blue,
      redOm: lastR.map(i => t - 1 - i), blueOm: lastB.map(i => t - 1 - i),
    };
    names.forEach((name, si) => {
      for (let k = 0; k < K; k++) {
        const tk = pickTicket(name, ctx, rands[si]);
        const tier = tierOf(tk.reds, tk.blue, d);
        res[si].tiers[tier]++;
        res[si].prize += prizeOf(tier, d);
      }
    });
    for (const r of d.reds) lastR[r] = t;
    lastB[d.blue] = t;
  }
  const tickets = M * K, cost = tickets * 2;
  const row = (name, prize, tiers, dec) => {
    const f = v => dec ? v.toFixed(1) : fmt(v);
    return `<tr><td>${name}</td><td>¥${fmt(cost)}</td><td>¥${fmt(prize)}</td><td>${pct(prize / cost)}</td>` +
      `<td>${f(tiers[6])}</td><td>${f(tiers[5])}</td><td>${f(tiers[4])}</td><td>${f(tiers[1] + tiers[2] + tiers[3])}</td></tr>`;
  };
  $('#bt-table').innerHTML =
    '<thead><tr><th>策略</th><th>投入</th><th>中奖金额</th><th>返奖率</th><th>六等奖 ¥5</th><th>五等奖 ¥10</th><th>四等奖 ¥200</th><th>三等奖及以上</th></tr></thead><tbody>' +
    names.map((nm, i) => row(STRATS[nm][0], res[i].prize, res[i].tiers, false)).join('') +
    row('理论期望（三至六等奖）', cost * FIXED_RETURN, TIER_P.map(p => p * tickets), true) + '</tbody>';
  $('#bt-note').textContent =
    `最近 ${M} 期、每期 5 注，每个策略共 ${fmt(tickets)} 注；冷热统计窗口为当期之前的${S.range ? ` ${S.range} 期` : '全部历史'}。` +
    `各策略的返奖率都围绕理论值 ${pct(FIXED_RETURN)} 随机波动，换一组随机数排名就会变——差别来自运气，而不是策略。` +
    `双色球约一半销售额用于返奖，其中三至六等奖只占 ${pct(FIXED_RETURN, 0)} 左右，其余在几乎不可能中的一、二等奖里。`;
}

/* ---------- 号码体检 ---------- */
function runCheck(text) {
  const box = $('#check-result');
  const nums = (text.match(/\d+/g) || []).map(Number);
  const reds = nums.slice(0, 6).sort((a, b) => a - b), blue = nums[6];
  if (nums.length !== 7 || new Set(reds).size !== 6 || reds.some(r => r < 1 || r > 33) || !(blue >= 1 && blue <= 16)) {
    box.innerHTML = '<p class="err">请输入 7 个数字：前 6 个是互不相同的红球（01–33），最后 1 个是蓝球（01–16）。</p>';
    return;
  }
  const tiers = new Array(7).fill(0), hits = [];
  let prize = 0, best = null;
  for (const d of S.all) {
    const t = tierOf(reds, blue, d);
    tiers[t]++; prize += prizeOf(t, d);
    if (t && (!best || t < best.t)) best = { t, d };
    if (t && t <= 4) hits.push({ t, d });
  }
  const N = S.all.length, cost = N * 2, wins = N - tiers[0];
  let html = `<div class="check-summary"><p>${ballsHtml(reds, blue)}</p><div class="tiles">` +
    tile('累计投入', '¥' + fmt(cost), `${fmt(N)} 期，每期 1 注`) +
    tile('累计中奖', '¥' + fmt(prize), `返奖率 ${pct(prize / cost)}`) +
    tile('中奖次数', `${fmt(wins)} 次`, `占 ${pct(wins / N)}，理论 ${pct(TIER_P.reduce((a, b) => a + b, 0))}`) +
    tile('最好成绩', best ? TIER_NAME[best.t] : '从未中奖', best ? `第 ${best.d.issue} 期` : '') +
    '</div></div>';
  html += `<p class="sub">各奖级次数：${[1, 2, 3, 4, 5, 6].map(t => `${TIER_NAME[t]} ${tiers[t]}`).join(' · ')}。` +
    `按现行奖级规则估算；一、二等奖取当期实际单注奖金（当期无人中出时按 500 万 / 10 万估）。</p>`;
  if (hits.length) {
    html += '<div class="table-scroll"><table class="data"><thead><tr><th>期号</th><th class="l">日期</th><th class="l">当期开奖号码</th><th>命中</th><th>奖级</th></tr></thead><tbody>' +
      hits.reverse().slice(0, 20).map(({ t, d }) => {
        const h = reds.filter(r => d.has[r]).length;
        return `<tr><td>${d.issue}</td><td class="l">${d.date}</td><td class="l">${ballsHtml(d.reds, d.blue, 'sm')}</td><td>${h}+${blue === d.blue ? 1 : 0}</td><td>${TIER_NAME[t]}</td></tr>`;
      }).join('') + '</tbody></table></div>';
    if (hits.length > 20) html += `<p class="fine">四等奖及以上共 ${hits.length} 次，只列出最近 20 次。</p>`;
  } else {
    html += '<p class="fine">这注号码在历史上从未中过四等奖及以上。</p>';
  }
  box.innerHTML = html;
}

/* ---------- 历史开奖 ---------- */
const PAGE = 25;
function renderHistory() {
  const q = $('#hist-q').value.trim();
  const list = (q ? S.all.filter(d => `${d.issue} ${d.date}`.includes(q)) : S.all).slice().reverse();
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  S.histPage = Math.min(Math.max(0, S.histPage), pages - 1);
  $('#hist-count').textContent = q ? `匹配 ${fmt(list.length)} 期` : `共 ${fmt(list.length)} 期`;
  $('#hist-table').innerHTML =
    '<thead><tr><th>期号</th><th class="l">日期</th><th class="l">开奖号码</th><th>和值</th><th>一等奖</th><th>单注奖金</th><th>奖池</th><th>销售额</th></tr></thead><tbody>' +
    (list.slice(S.histPage * PAGE, (S.histPage + 1) * PAGE).map(d =>
      `<tr><td>${d.issue}</td><td class="l">${d.date}</td><td class="l">${ballsHtml(d.reds, d.blue, 'sm')}</td><td>${d.sum}</td>` +
      `<td>${d.n1} 注</td><td>${d.p1 ? '¥' + fmt(d.p1) : '—'}</td><td>¥${money(d.pool)}</td><td>¥${money(d.sales)}</td></tr>`).join('') ||
      '<tr><td colspan="8" class="l">没有匹配的期次。</td></tr>') + '</tbody>';
  $('#hist-page').textContent = `第 ${S.histPage + 1} / ${pages} 页`;
  $('#hist-prev').disabled = S.histPage === 0;
  $('#hist-next').disabled = S.histPage >= pages - 1;
}

/* ---------- 启动 ---------- */
function renderScoped() {
  document.querySelectorAll('[data-scope]').forEach(el => { el.textContent = scopeText(); });
  renderFreq(); renderShape(); runBacktest();
}
function bind() {
  $('#range').addEventListener('change', e => { S.range = +e.target.value; renderScoped(); });
  $('#theme').addEventListener('click', () => {
    const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('ssq-theme', t); } catch (e) { /* 隐私模式下不保存 */ }
  });
  const desc = () => { $('#strategy-desc').textContent = STRATS[$('input[name="strategy"]:checked').value][1]; };
  $('#strategy').addEventListener('change', desc); desc();
  $('#f-sum-label').textContent = `和值在 ${SUM_LO}–${SUM_HI} 之间（约 90% 的开奖落在这里）`;
  $('#picker-red').addEventListener('click', e => onPick('red', e));
  $('#picker-blue').addEventListener('click', e => onPick('blue', e));
  $('#picker-clear').addEventListener('click', () => { picks.red.clear(); picks.blue.clear(); renderPicker(); });
  $('#gen').addEventListener('click', generate);
  $('#copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(S.tickets.map(ticketText).join('\n')); $('#gen-msg').textContent = '已复制到剪贴板。'; }
    catch (e) { $('#gen-msg').textContent = '复制失败，请手动选择号码复制。'; }
  });
  $('#tickets').addEventListener('click', e => {
    const b = e.target.closest('[data-check]');
    if (!b) return;
    $('#check-input').value = b.dataset.check;
    runCheck(b.dataset.check);
    $('#check').scrollIntoView();
  });
  $('#bt-n').addEventListener('change', runBacktest);
  $('#bt-reseed').addEventListener('click', () => { S.seed = (S.seed * 1664525 + 1013904223) >>> 0; runBacktest(); });
  $('#check-form').addEventListener('submit', e => { e.preventDefault(); runCheck($('#check-input').value); });
  $('#hist-q').addEventListener('input', () => { S.histPage = 0; renderHistory(); });
  $('#hist-prev').addEventListener('click', () => { S.histPage--; renderHistory(); });
  $('#hist-next').addEventListener('click', () => { S.histPage++; renderHistory(); });
}

async function main() {
  try {
    const res = await fetch('data/ssq.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    S.all = json.draws.map((r, i) => {
      const reds = r.slice(2, 8), has = new Uint8Array(34);
      reds.forEach(n => { has[n] = 1; });
      return { i, issue: r[0], date: r[1], reds, blue: r[8], pool: r[9], n1: r[10], p1: r[11], n2: r[12], p2: r[13], sales: r[14], sum: sumOf(reds), has };
    });
    if (S.all.length < 200) throw new Error('数据不完整');
    $('#foot-data').textContent = `数据最后更新于 ${new Date(json.updated).toLocaleString('zh-CN', { hour12: false })}，共 ${fmt(S.all.length)} 期。`;
  } catch (err) {
    $('#load-msg').textContent = `开奖数据加载失败（${err.message}）。请稍后刷新；如果是直接双击打开的本地文件，需要通过 HTTP 服务访问。`;
    return;
  }
  $('#load-msg').hidden = true;
  $('#app').hidden = false;
  bind();
  renderOverview(); renderTrend(); renderPicker(); renderHistory(); renderScoped();
}
main();
})();
