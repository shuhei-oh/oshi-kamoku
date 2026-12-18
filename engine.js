/* 推理エンジン：回答ごとにベイズ更新し、情報量が最も大きい質問を選ぶ */
(function (root) {
  const ANS = { yes: 1, py: 0.75, idk: null, pn: 0.25, no: 0 };
  const EPS = { s: 0.06, j: 0.14, n: 0.04 };
  const NAME_RULES = {
    n_kin: s => s.includes('金'),
    n_hi: s => s.endsWith('費'),
    n_eki: s => s.endsWith('益'),
    n_son: s => s.endsWith('損') || s.endsWith('損失'),
    n_harai: s => s.includes('払'),
    n_uke: s => s.includes('受'),
    n_mi: s => s.includes('未'),
    n_kari: s => s.includes('仮'),
    n_zatsu: s => s.includes('雑'),
    n_kata: s => /[ァ-ヶー]/.test(s),
    n_hira: s => /[ぁ-ゖ]/.test(s),
    n_long: s => [...s].length >= 7,
    n_short: s => [...s].length <= 3
  };

  function build(D) {
    const Q = D.Q.map(([k, t, type], i) => ({ k, t, type, i, eps: EPS[type] }));
    const idx = Object.fromEntries(Q.map(q => [q.k, q.i]));
    const A = D.A.map(([name, tags, note, alias], ai) => {
      const v = new Float32Array(Q.length);
      const toks = tags.replace(/@(\w+)/g, (_, m) => D.M[m]).split(/\s+/).filter(Boolean);
      for (const tok of toks) {
        const part = tok[0] === '~';
        const k = part ? tok.slice(1) : tok;
        if (!(k in idx)) throw new Error('unknown tag ' + k + ' in ' + name);
        v[idx[k]] = Math.max(v[idx[k]], part ? 0.5 : 1);
      }
      const names = [name].concat(alias ? alias.split('/') : []);
      for (const [k, f] of Object.entries(NAME_RULES)) {
        const hits = names.filter(f).length;
        const main = f(name);
        v[idx[k]] = hits === 0 ? 0 : hits === names.length ? 1 : (main ? 0.75 : 0.25);
      }
      return { id: ai, name, alias: alias || '', note, persona: (D.P && D.P[name]) || '', v };
    });
    for (const a of A) a.cat = category(a, idx);
    return { Q, A, idx };
  }

  function category(a, idx) {
    const t = k => a.v[idx[k]] >= 1;
    let c;
    if (t('bs')) {
      if (t('sole')) c = '貸借対照表（個人）';
      else if (t('deferred_asset')) c = '繰延資産';
      else if (t('asset') && t('contra')) c = '資産の評価勘定';
      else if (t('asset') && t('cur')) c = '流動資産';
      else if (t('asset') && t('fixed')) c = '固定資産';
      else if (t('liab') && t('cur')) c = '流動負債';
      else if (t('liab') && t('fixed')) c = '固定負債';
      else if (t('liab')) c = '負債';
      else if (t('equity')) c = '純資産';
      else if (t('contra')) c = '資産の評価勘定';
      else if (t('asset')) c = '資産';
      else c = '貸借対照表';
    } else if (a.v[idx.bs] > 0 && t('sole')) c = '貸借対照表（個人）';
    else if (a.v[idx.tax_effect] >= 1 && a.v[idx.exp] > 0) c = '税金費用';
    else if (t('rev')) {
      c = t('nonop') ? '営業外収益' : t('extra') ? '特別利益' : '収益';
    } else if (t('exp')) {
      c = t('tax') ? '税金費用' : t('cogs') ? '売上原価・製造原価' : t('sga') ? '販売費及び一般管理費'
        : t('nonop') ? '営業外費用' : t('extra') ? '特別損失' : a.v[idx.cogs] > 0 ? '売上原価・販管費' : '費用';
    } else if (t('consol')) c = '連結損益計算書';
    else if (t('cogs')) c = '売上原価の計算';
    else if (t('temp')) c = '一時的な勘定';
    else c = '税務上の科目';
    const tags = [];
    if (t('sole')) tags.push('個人事業主');
    if (t('kensetsu')) tags.push('建設業');
    if (t('consol')) tags.push('連結');
    else if (t('listed')) tags.push('上場企業');
    if (t('rare')) tags.push('レア');
    return { main: c, tags };
  }

  function lik(q, a, v) { return q.eps + (1 - q.eps) * (1 - Math.abs(a - v)); }

  function posterior(M, hist, excluded) {
    const n = M.A.length, lp = new Float64Array(n);
    for (const h of hist) {
      if (h.a == null) continue;
      const q = M.Q[h.q];
      for (let i = 0; i < n; i++) lp[i] += Math.log(lik(q, h.a, M.A[i].v[q.i]));
    }
    let mx = -Infinity;
    for (let i = 0; i < n; i++) { if (excluded && excluded.includes(i)) lp[i] = -Infinity; if (lp[i] > mx) mx = lp[i]; }
    const p = new Float64Array(n); let s = 0;
    for (let i = 0; i < n; i++) { p[i] = lp[i] === -Infinity ? 0 : Math.exp(lp[i] - mx); s += p[i]; }
    for (let i = 0; i < n; i++) p[i] /= s;
    return p;
  }

  function entropy(p) { let h = 0; for (const x of p) if (x > 0) h -= x * Math.log2(x); return h; }

  function rank(M, p, asked, nAsked) {
    const H0 = entropy(p), n = p.length, out = [];
    for (const q of M.Q) {
      if (asked.has(q.i)) continue;
      let Sy = 0, Sn = 0;
      const py = new Float64Array(n), pn = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        if (!p[i]) continue;
        const v = M.A[i].v[q.i];
        py[i] = p[i] * lik(q, 1, v); pn[i] = p[i] * lik(q, 0, v);
        Sy += py[i]; Sn += pn[i];
      }
      for (let i = 0; i < n; i++) { py[i] /= Sy; pn[i] /= Sn; }
      const Py = Sy / (Sy + Sn);
      const gain = H0 - (Py * entropy(py) + (1 - Py) * entropy(pn));
      const w = q.type === 'n' ? (nAsked < 7 ? 0.3 : nAsked < 12 ? 0.7 : 1) : q.type === 'j' ? 0.85 : 1;
      out.push({ q: q.i, gain, score: gain * w });
    }
    return out.sort((a, b) => b.score - a.score);
  }

  function pickQuestion(M, p, asked, nAsked, rnd) {
    const r = rank(M, p, asked, nAsked);
    if (!r.length) return null;
    const best = r[0].score;
    const pool = r.filter(x => x.score >= best * (nAsked === 0 ? 0.75 : 0.92)).slice(0, nAsked === 0 ? 6 : 3);
    return pool[Math.floor(rnd() * pool.length)];
  }

  function top(p) { let b = 0; for (let i = 1; i < p.length; i++) if (p[i] > p[b]) b = i; return { i: b, p: p[b] }; }

  /* いつ当てにいくか */
  function shouldGuess(t, nAsked, sinceWrong, bestGain) {
    if (nAsked < 4) return false;
    if (sinceWrong < 3 && t.p < 0.97) return false;
    if (t.p >= 0.88) return true;
    if (nAsked >= 16 && t.p >= 0.6) return true;
    if (nAsked >= 22 && t.p >= 0.4) return true;
    if (nAsked >= 28) return true;
    if (bestGain != null && bestGain < 0.015) return true;
    return false;
  }

  const MAXQ = 45, MAXWRONG = 3;
  /* 次の一手：質問するか、当てにいくか、降参するか
     st = { hist:[{q,a}], wrong:[科目id], lastWrongAt: 質問数 } */
  function step(M, st, rnd) {
    if (st.wrong.length >= MAXWRONG) return { type: 'defeat' };
    const p = posterior(M, st.hist, st.wrong);
    const t = top(p);
    const nAsked = st.hist.length;
    const asked = new Set(st.hist.map(h => h.q));
    const pick = nAsked >= MAXQ ? null : pickQuestion(M, p, asked, nAsked, rnd);
    const since = nAsked - (st.lastWrongAt == null ? -99 : st.lastWrongAt);
    if (!pick || shouldGuess(t, nAsked, since, pick.gain)) {
      if (!pick && nAsked >= MAXQ && st.wrong.length && since === 0) return { type: 'defeat' };
      return { type: 'guess', i: t.i, p: t.p, post: p };
    }
    return { type: 'ask', q: pick.q, post: p, top: t };
  }

  root.KE = { ANS, build, posterior, rank, pickQuestion, top, entropy, shouldGuess, step, MAXQ, MAXWRONG };
})(typeof window !== 'undefined' ? window : globalThis);
