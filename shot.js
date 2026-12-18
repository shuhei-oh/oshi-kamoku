/* シェア用の結果画像（1200×630）を canvas に描く。ゲーム画面とOGP画像の生成で共通に使う */
(function (root) {
  const W = 1200, H = 630;
  const SANS = '"Zen Kaku Gothic New","Hiragino Sans","Noto Sans JP",sans-serif';
  const DISP = '"Dela Gothic One","Zen Kaku Gothic New","Hiragino Sans",sans-serif';

  function rr(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function wrap(g, text, maxW) {
    const out = []; let line = '';
    for (const ch of text) {
      const t = line + ch;
      if (g.measureText(t).width > maxW && line) {
        if ('、。，．」』）)！？ー…・'.includes(ch)) { line = t; continue; }
        out.push(line); line = ch;
      } else line = t;
    }
    if (line) out.push(line);
    return out;
  }
  async function fontsReady(o) {
    if (!document.fonts) return;
    try {
      await Promise.all([
        document.fonts.load('80px "Dela Gothic One"', o.name),
        document.fonts.load('700 25px "Zen Kaku Gothic New"', o.note + o.you + o.top + 'フクロウ先生の推し科目当てわたしのひとこと#'),
        document.fonts.load('500 25px "Zen Kaku Gothic New"', o.note + 'わたしの推し科目は')
      ]);
    } catch (e) { /* 標準フォントで描く */ }
  }

  /* o = { name, chips:[], note, you, top }  owl = 読み込み済みの Image */
  async function makeShot(o, owl) {
    await fontsReady(o);
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    let g = c.getContext('2d');
    g.fillStyle = '#0f4c5c'; g.fillRect(0, 0, W, H);
    const glow = g.createRadialGradient(270, 310, 10, 270, 310, 320);
    glow.addColorStop(0, 'rgba(255,255,255,.17)'); glow.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = glow; g.fillRect(0, 0, W, H);
    if (owl && owl.naturalWidth) {
      const h = H - 62, w = h * owl.naturalWidth / owl.naturalHeight;
      g.drawImage(owl, 270 - w / 2, 40, w, h);
    }
    const cx = 512, cy = 36, cw = 648, ch = H - 72, L = cx + 44, R = cx + cw - 44, maxW = R - L;
    g.fillStyle = 'rgba(0,0,0,.22)'; rr(g, cx + 6, cy + 14, cw, ch, 30); g.fill();
    g.fillStyle = '#fffaf0'; rr(g, cx, cy, cw, ch, 30); g.fill();
    g.beginPath(); g.moveTo(cx + 4, 280); g.lineTo(cx - 20, 302); g.lineTo(cx + 4, 324); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(15,76,92,.07)'; g.lineWidth = 1;
    for (let y = cy + 40; y < cy + ch - 12; y += 38) { g.beginPath(); g.moveTo(cx + 26, y + 0.5); g.lineTo(cx + cw - 26, y + 0.5); g.stroke(); }
    let y = cy + 56;
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#0f4c5c'; g.font = `700 22px ${SANS}`; g.fillText('フクロウ先生の推し科目当て', L, y);
    g.textAlign = 'right'; g.fillText('#推し科目当て', R, y); g.textAlign = 'left';

    /* ここから下は別の層に描き、最後に縦の余白を均等にして重ねる */
    const main = g, layer = document.createElement('canvas');
    layer.width = W; layer.height = H;
    g = layer.getContext('2d');
    y += 48;
    g.fillStyle = '#53636a'; g.font = `500 25px ${SANS}`; g.fillText('わたしの推し科目は', L, y);
    if (o.top) { g.textAlign = 'right'; g.fillStyle = '#b55a00'; g.font = `700 24px ${SANS}`; g.fillText(o.top, R, y); g.textAlign = 'left'; }

    /* 科目名：1行に収まる大きさ、だめなら2行 */
    let fs = 84, lines = [o.name];
    const nf = n => `400 ${n}px ${DISP}`;
    g.font = nf(fs);
    while (g.measureText(o.name).width > maxW && fs > 56) { fs -= 4; g.font = nf(fs); }
    if (g.measureText(o.name).width > maxW) {
      for (fs = 64; fs >= 36; fs -= 4) { g.font = nf(fs); lines = wrap(g, o.name, maxW); if (lines.length <= 2) break; }
      lines = lines.slice(0, 2);
    }
    g.fillStyle = '#182427';
    for (const ln of lines) { y += Math.round(fs * 1.14); g.fillText(ln, L, y); }
    y += 16;
    if (o.chips.length) {
      let x = L; g.font = `700 19px ${SANS}`;
      for (const t of o.chips) {
        const w = g.measureText(t).width + 26;
        g.fillStyle = t === 'レア' ? '#f39800' : '#e5efec'; rr(g, x, y, w, 32, 16); g.fill();
        g.fillStyle = '#182427'; g.fillText(t, x + 13, y + 23); x += w + 8;
      }
      y += 32;
    }
    y += 18;

    /* ひとことの箱：下端に収まるように、解説の行数を減らして調整 */
    const bottom = cy + ch - 24, inW = maxW - 44;
    g.font = `700 25px ${SANS}`; const you = wrap(g, o.you, inW).slice(0, 3);
    g.font = `500 22px ${SANS}`; let note = o.note ? wrap(g, o.note, inW) : [];
    const boxH = n => 22 + 26 + 12 + n * 33 + (n ? 24 : 0) + you.length * 36 + 14;
    let nn = Math.min(3, note.length);
    while (nn > 0 && y + boxH(nn) > bottom) nn--;
    if (nn < note.length && nn > 0) note[nn - 1] = note[nn - 1].replace(/.$/, '…');
    note = note.slice(0, nn);
    const bh = boxH(nn);
    g.fillStyle = '#e5efec'; rr(g, L, y, maxW, bh, 18); g.fill();
    let ty = y + 42;
    g.fillStyle = '#53636a'; g.font = `700 18px ${SANS}`; g.fillText('フクロウ先生のひとこと', L + 22, ty);
    ty += 12;
    g.fillStyle = '#182427'; g.font = `500 22px ${SANS}`;
    for (const ln of note) { ty += 33; g.fillText(ln, L + 22, ty); }
    if (note.length) {
      ty += 24;
      g.strokeStyle = '#b9cac6'; g.setLineDash([5, 5]);
      g.beginPath(); g.moveTo(L + 22, ty - 10.5); g.lineTo(L + maxW - 22, ty - 10.5); g.stroke();
      g.setLineDash([]);
    }
    g.font = `700 25px ${SANS}`;
    for (const ln of you) { ty += 36; g.fillText(ln, L + 22, ty - 6); }
    const off = Math.max(0, Math.round((bottom - (y + bh)) / 2));
    main.drawImage(layer, 0, off);
    return c;
  }

  const youText = (t, custom) => `${custom ? 'この科目を推す' : 'この勘定科目を選ぶ'}あなたは、きっと${t}だホー。`;
  const UNKNOWN = 'まだ誰も知らない世界を知る探究者';
  function info(a, top) {
    return a
      ? { name: a.name, chips: [a.cat.main].concat(a.cat.tags), note: a.note, you: youText(a.persona), top: top || '' }
      : null;
  }
  root.KQShot = { W, H, makeShot, youText, UNKNOWN, info };
})(window);
