// core.js – pinyin, biến điệu, phân tích cao độ (dùng chung cho trình duyệt và kiểm thử)
(function (G) {
  // ---------- PINYIN ----------
  const MARKS = { 'ā':['a',1],'á':['a',2],'ǎ':['a',3],'à':['a',4],'ē':['e',1],'é':['e',2],'ě':['e',3],'è':['e',4],
    'ī':['i',1],'í':['i',2],'ǐ':['i',3],'ì':['i',4],'ō':['o',1],'ó':['o',2],'ǒ':['o',3],'ò':['o',4],
    'ū':['u',1],'ú':['u',2],'ǔ':['u',3],'ù':['u',4],'ǖ':['v',1],'ǘ':['v',2],'ǚ':['v',3],'ǜ':['v',4],'ü':['v',0],
    'ń':['n',2],'ň':['n',3],'ǹ':['n',4],'ḿ':['m',2] };
  const INI = ['zh','ch','sh','b','p','m','f','d','t','n','l','g','k','h','j','q','x','r','z','c','s'];
  const FIN = ['a','o','e','ai','ei','ao','ou','an','en','ang','eng','ong','i','u','ua','uo','uai','ui','uan','un','uang',
    'ia','ie','iao','iu','ian','in','iang','ing','iong','v','ve','van','vn','ue','er'];
  const ZERO = ['a','o','e','ai','ei','ao','ou','an','en','ang','eng','er','ng','m','n','ya','yo','ye','yao','you','yan','yin','yang','ying','yong','yi','yu','yue','yuan','yun',
    'wa','wo','wai','wei','wan','wen','wang','weng','wu'];
  const SYL = new Set(ZERO);
  INI.forEach(i => FIN.forEach(f => { if (f !== 'er') SYL.add(i + f); }));

  function cjkCount(s) { return (s.match(/[㐀-鿿]/g) || []).length; }
  function cjkChars(s) { return s.match(/[㐀-鿿]/g) || []; }

  // trả về [{s:'ni',t:3}, ...] ; n = số chữ Hán mong muốn
  function parsePinyin(py, n) {
    py = String(py || '').replace(/\(.*?\)|（.*?）/g, '').split('/')[0];
    let base = '', tones = [];
    for (const ch of py.toLowerCase()) {
      if (MARKS[ch]) { base += MARKS[ch][0]; tones.push(MARKS[ch][1]); }
      else if (/[a-z]/.test(ch)) { base += ch; tones.push(0); }
      else if (ch === "'" || ch === ' ' || ch === '-' ) { base += '|'; tones.push(0); }
    }
    // tách theo dấu cách / nháy, rồi DP trong từng cụm
    const chunks = []; let cur = '', curT = [];
    for (let i = 0; i < base.length; i++) {
      if (base[i] === '|') { if (cur) chunks.push([cur, curT]); cur = ''; curT = []; }
      else { cur += base[i]; curT.push(tones[i]); }
    }
    if (cur) chunks.push([cur, curT]);
    let out = [];
    for (const [s, t] of chunks) {
      const seg = segment(s);
      if (!seg) return null;
      let pos = 0;
      for (const sy of seg) {
        let tone = 0; for (let k = pos; k < pos + sy.length; k++) if (t[k]) tone = t[k];
        out.push({ s: sy, t: tone || 5 }); pos += sy.length;
      }
    }
    if (n && out.length !== n) {
      // thử ghép 'r' (儿化) vào âm tiết trước
      const merged = [];
      for (const x of out) { if (x.s === 'r' && merged.length) merged[merged.length - 1].s += 'r'; else merged.push(x); }
      if (merged.length === n) return merged;
    }
    return out;
  }
  function segment(s) {
    const n = s.length, best = new Array(n + 1).fill(null); best[0] = [];
    for (let i = 0; i < n; i++) {
      if (!best[i]) continue;
      for (let L = 1; L <= 6 && i + L <= n; L++) {
        const w = s.substr(i, L);
        if (SYL.has(w) || (w === 'r' && i > 0)) {
          const cand = best[i].concat([w]);
          if (!best[i + L] || cand.length < best[i + L].length) best[i + L] = cand;
        }
      }
    }
    return best[n];
  }

  // ---------- BIẾN ĐIỆU ----------
  // syl: [{s,t}], chars: mảng chữ Hán. Trả về thanh thực đọc + kiểu mẫu ('3h' = nửa thanh 3)
  function surfaceTones(syl, chars) {
    const t = syl.map(x => x.t), out = t.slice();
    for (let i = 0; i < t.length; i++) {
      const c = chars ? chars[i] : '';
      const next = out[i + 1] !== undefined ? t[i + 1] : null;
      if (c === '不' && next === 4) out[i] = 2;
      else if (c === '一' && next !== null && i < t.length - 1) out[i] = next === 4 ? 2 : (next === 5 ? out[i] : 4);
    }
    // 3+3 -> 2+3 (xét từ phải sang trái theo cặp)
    for (let i = out.length - 2; i >= 0; i--) if (out[i] === 3 && out[i + 1] === 3) out[i] = 2;
    return out.map((x, i) => (x === 3 && i < out.length - 1 && out[i + 1] !== 5) ? '3h' : String(x));
  }

  // ---------- MẪU THANH ĐIỆU (thang Chao 1–5) ----------
  const TPL = { '1': [5, 5], '2': [3, 2.8, 3.4, 4.2, 5], '3': [2.2, 1.6, 1.1, 1, 1.4, 2.4, 3.5], '3h': [2.2, 1.6, 1.2, 1, 1], '4': [5, 4, 3, 2, 1] };
  function resample(a, n) {
    const r = []; for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * (a.length - 1), k = Math.floor(x), f = x - k; r.push(a[k] * (1 - f) + (a[Math.min(k + 1, a.length - 1)]) * f); } return r;
  }
  function mean(a) { return a.reduce((s, x) => s + x, 0) / a.length; }

  // so khớp đường cao độ (bán âm) với mẫu, cho phép co giãn biên độ 0.5–1.6
  function fitTone(st, key) {
    const n = 20, u = resample(st, n), mu = mean(u), uu = u.map(x => x - mu);
    const tp = resample(TPL[key], n).map(x => x * 2), mt = mean(tp), tt = tp.map(x => x - mt);
    let num = 0, den = 0; for (let i = 0; i < n; i++) { num += uu[i] * tt[i]; den += tt[i] * tt[i]; }
    let k = den ? num / den : 1; k = Math.max(0.5, Math.min(1.6, k));
    let e = 0; for (let i = 0; i < n; i++) e += (uu[i] - k * tt[i]) ** 2;
    return Math.sqrt(e / n);
  }
  function classify(st, final) {
    const keys = final ? ['1', '2', '3', '4'] : ['1', '2', '3h', '4'];
    let best = null; const all = {};
    for (const k of keys) { const e = fitTone(st, k); all[k] = e; if (!best || e < all[best]) best = k; }
    return { best, err: all };
  }

  // ---------- CAO ĐỘ (YIN) ----------
  function downsample(x, sr, target) {
    const f = Math.max(1, Math.round(sr / target)), n = Math.floor(x.length / f), y = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < f; k++) s += x[i * f + k]; y[i] = s / f; }
    return { y, sr: sr / f };
  }
  function pitchTrack(x, sr) {
    const d = downsample(x, sr, 16000), y = d.y, fs = d.sr;
    const W = Math.round(0.04 * fs), H = Math.round(0.01 * fs), minL = Math.floor(fs / 450), maxL = Math.ceil(fs / 70);
    const frames = [];
    let maxRms = 0;
    for (let s = 0; s + W + maxL < y.length; s += H) {
      let e = 0; for (let i = 0; i < W; i++) e += y[s + i] * y[s + i];
      const rms = Math.sqrt(e / W); maxRms = Math.max(maxRms, rms);
      const dfn = new Float32Array(maxL + 1); let run = 0, bestL = -1;
      for (let L = 1; L <= maxL; L++) {
        let sum = 0; for (let i = 0; i < W; i++) { const v = y[s + i] - y[s + i + L]; sum += v * v; }
        run += sum; dfn[L] = run ? sum * L / run : 1;
      }
      for (let L = minL; L <= maxL; L++) { if (dfn[L] < 0.2) { while (L + 1 <= maxL && dfn[L + 1] < dfn[L]) L++; bestL = L; break; } }
      let f0 = 0;
      if (bestL > 0) {
        const a = dfn[bestL - 1], b = dfn[bestL], c = dfn[bestL + 1] !== undefined ? dfn[bestL + 1] : b;
        const den = a - 2 * b + c, off = den ? 0.5 * (a - c) / den : 0;
        f0 = fs / (bestL + off);
      }
      frames.push({ t: s / fs, rms, f0 });
    }
    const gate = Math.max(0.012, maxRms * 0.12);
    frames.forEach(f => { if (f.rms < gate) f.f0 = 0; });
    // sửa nhảy quãng tám + lọc trung vị
    const v = frames.filter(f => f.f0).map(f => f.f0).sort((a, b) => a - b);
    if (v.length) {
      const med = v[Math.floor(v.length / 2)];
      frames.forEach(f => { if (!f.f0) return; let r = 12 * Math.log2(f.f0 / med); if (r > 8) f.f0 /= 2; else if (r < -8) f.f0 *= 2; });
    }
    const raw = frames.map(f => f.f0);
    frames.forEach((f, i) => { if (!f.f0) return; const w = []; for (let k = i - 2; k <= i + 2; k++) if (raw[k]) w.push(raw[k]); w.sort((a, b) => a - b); f.f0 = w[Math.floor(w.length / 2)]; });
    return frames;
  }

  // chia các khung có thanh thành n âm tiết
  function splitSyllables(frames, n) {
    let runs = [], cur = null;
    frames.forEach((f, i) => { if (f.f0) { if (!cur) cur = { a: i, b: i }; else cur.b = i; } else if (cur) { runs.push(cur); cur = null; } });
    if (cur) runs.push(cur);
    runs = runs.filter(r => r.b - r.a >= 3); // bỏ đoạn < 40 ms
    if (!runs.length) return [];
    // ghép khi thừa: ghép khe ngắn nhất
    while (runs.length > n) {
      let bi = 0, bg = 1e9; for (let i = 0; i < runs.length - 1; i++) { const g = runs[i + 1].a - runs[i].b; if (g < bg) { bg = g; bi = i; } }
      runs.splice(bi, 2, { a: runs[bi].a, b: runs[bi + 1].b });
    }
    // tách khi thiếu: chia đoạn dài nhất tại điểm năng lượng thấp nhất ở khoảng giữa
    while (runs.length < n) {
      let bi = 0; runs.forEach((r, i) => { if (r.b - r.a > runs[bi].b - runs[bi].a) bi = i; });
      const r = runs[bi], len = r.b - r.a; if (len < 8) break;
      let cut = r.a + Math.floor(len / 2), lo = 1e9;
      for (let i = r.a + Math.floor(len * 0.3); i <= r.a + Math.floor(len * 0.7); i++) if (frames[i].rms < lo) { lo = frames[i].rms; cut = i; }
      runs.splice(bi, 1, { a: r.a, b: cut - 1 }, { a: cut + 1, b: r.b });
    }
    return runs;
  }

  // phân tích tổng: trả về điểm từng âm tiết
  function analyze(samples, sr, syl, chars) {
    const frames = pitchTrack(samples, sr);
    const voiced = frames.filter(f => f.f0);
    if (voiced.length < 8) return { ok: false, msg: 'Không nghe rõ tiếng. Hãy nói to và gần micro hơn.' };
    const ref = voiced.map(f => f.f0).sort((a, b) => a - b)[Math.floor(voiced.length / 2)];
    const sur = surfaceTones(syl, chars);
    const runs = splitSyllables(frames, syl.length);
    const res = [];
    syl.forEach((s, i) => {
      const r = runs[i];
      if (!r) { res.push({ syl: s.s, exp: sur[i], score: null, note: 'không tách được' }); return; }
      const st = []; for (let k = r.a; k <= r.b; k++) if (frames[k].f0) st.push(12 * Math.log2(frames[k].f0 / ref));
      // bỏ 10% đầu (ảnh hưởng phụ âm đầu)
      const cut = st.slice(Math.floor(st.length * 0.1));
      const exp = sur[i];
      if (exp === '5') { res.push({ syl: s.s, exp, score: null, note: 'thanh nhẹ – không chấm', st: cut, a: r.a, b: r.b }); return; }
      const final = exp !== '3h';
      const c = classify(cut, final), e = c.err[exp] !== undefined ? c.err[exp] : fitTone(cut, exp);
      let score = Math.round(Math.max(0, Math.min(100, 100 - 20 * e)));
      const same = c.best === exp || (c.best === '3' && exp === '3h') || (c.best === '3h' && exp === '3');
      if (!same) score = Math.min(score, 55);
      res.push({ syl: s.s, exp, got: c.best, score, st: cut, a: r.a, b: r.b });
    });
    const sc = res.filter(r => r.score !== null).map(r => r.score);
    return { ok: true, frames, ref, res, total: sc.length ? Math.round(mean(sc)) : null };
  }

  G.Core = { parsePinyin, surfaceTones, analyze, pitchTrack, TPL, resample, cjkCount, cjkChars, MARKS };
})(typeof window !== 'undefined' ? window : globalThis);
