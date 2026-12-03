// app.js – giao diện phần mềm Học HSK (bản thử)
(function () {
  const C = window.Core, $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const DAY = 864e5;

  // ---------- NGƯỜI DÙNG & LƯU TRỮ ----------
  const USERS = ['Đức', 'Người 2'];
  let user = localStorage.getItem('hsk_user') || USERS[0];
  const key = k => `hsk_${k}_${user}`;
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(key(k))) || d; } catch (e) { return d; } };
  const save = (k, v) => { try { localStorage.setItem(key(k), JSON.stringify(v)); } catch (e) {} };

  // ---------- DỮ LIỆU ----------
  const WORDS = {}; // h -> word (ưu tiên dữ liệu theo bài)
  LESSONS.forEach(l => l.words.forEach(w => { w.lesson = l.id; if (!WORDS[w.h]) WORDS[w.h] = w; }));
  const DICT = window.DICT.map(d => ({ h: d[0], p: d[1], hv: d[2], m: d[3], hsk: d[4], ex: d[5], exp: d[6], exm: d[7] }));
  DICT.forEach(d => { if (!WORDS[d.h]) WORDS[d.h] = d; });
  // bảng chữ -> pinyin (để nhận ra chữ đồng âm khi nhận dạng giọng nói)
  const CHARPY = {};
  Object.values(WORDS).forEach(w => {
    const ch = C.cjkChars(w.h.replace(/[（(].*?[）)]/g, '')), sy = C.parsePinyin(w.p, ch.length);
    if (sy && sy.length === ch.length) ch.forEach((c, i) => { (CHARPY[c] = CHARPY[c] || new Set()).add(sy[i].s + sy[i].t); });
  });

  // ---------- GIỌNG ĐỌC MẪU ----------
  let zhVoice = null;
  function pickVoice() {
    const vs = speechSynthesis.getVoices();
    zhVoice = vs.find(v => /zh[-_]CN/i.test(v.lang)) || vs.find(v => /^zh/i.test(v.lang)) || null;
  }
  if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
  function speak(text, rate) {
    if (!('speechSynthesis' in window)) return toast('Máy không có giọng đọc.');
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.lang = 'zh-CN'; u.rate = rate || 0.8;
    if (zhVoice) u.voice = zhVoice; else toast('Chưa thấy giọng tiếng Trung trên máy – xem mục Cài đặt.');
    speechSynthesis.speak(u);
  }
  function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 2600); }

  // ---------- TAB ----------
  function show(tab) {
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
    document.querySelectorAll('section').forEach(s => s.hidden = s.id !== tab);
    if (tab === 'loi') renderErrors();
    if (tab === 'on') renderDeckInfo();
  }
  document.querySelectorAll('.tab').forEach(b => b.onclick = () => show(b.dataset.t));

  // ---------- ÔN THẺ (SM-2 rút gọn) ----------
  const lessonSel = $('#lessonSel');
  LESSONS.forEach(l => { const o = document.createElement('option'); o.value = l.id; o.textContent = `${l.level} · ${l.name} (${l.words.length} từ)`; lessonSel.appendChild(o); });
  lessonSel.value = localStorage.getItem(key('lesson')) || LESSONS[0].id;
  lessonSel.onchange = () => { localStorage.setItem(key('lesson'), lessonSel.value); renderDeckInfo(); };

  let queue = [], cur = null, mode = 'doc';
  function srs() { return load('srs', {}); }
  function renderDeckInfo() {
    const S = srs(), L = LESSONS.find(l => l.id === lessonSel.value);
    const due = Object.entries(S).filter(([, v]) => v.due <= Date.now()).length;
    const fresh = L.words.filter(w => !S[w.h]).length;
    $('#deckInfo').innerHTML = `Đến hạn ôn: <b>${due}</b> · Từ mới trong bài: <b>${fresh}</b> · ${esc(L.write)}`;
  }
  $('#startBtn').onclick = () => {
    const S = srs(), L = LESSONS.find(l => l.id === lessonSel.value);
    mode = $('#modeSel').value;
    const due = Object.keys(S).filter(h => S[h].due <= Date.now()).sort((a, b) => S[a].due - S[b].due);
    const fresh = L.words.filter(w => !S[w.h]).map(w => w.h).slice(0, +$('#newMax').value);
    queue = [...due, ...fresh];
    if (!queue.length) return toast('Hôm nay đã ôn xong bài này 👍');
    next();
  };
  // ngân hàng đáp án nhiễu theo cấp
  const POOL = {}; LESSONS.forEach(l => l.words.forEach(w => (POOL[l.level] = POOL[l.level] || []).push(w)));
  const levelOf = w => w.lesson ? w.lesson.split('|')[0] : 'HSK' + (w.hsk || 1);
  function options(w, field) {
    const norm = x => String(x[field] || '').trim();
    const pool = (POOL[levelOf(w)] || []).concat(...Object.values(POOL));
    const out = [w], seen = new Set([norm(w), w.h]);
    const shuffled = pool.slice().sort(() => Math.random() - 0.5);
    for (const x of shuffled) { if (out.length >= 4) break; const k = norm(x); if (!k || seen.has(k) || seen.has(x.h)) continue; seen.add(k); seen.add(x.h); out.push(x); }
    return out.sort(() => Math.random() - 0.5);
  }
  function next() {
    cur = queue.shift();
    if (!cur) { $('#card').innerHTML = '<div class="done">Xong lượt ôn! 🎉</div>'; renderDeckInfo(); return; }
    const w = WORDS[cur];
    let front = '', field = 'm', big = false;
    if (mode === 'doc') { front = `<div class="big">${esc(w.h)}</div><div class="hint">Chọn nghĩa đúng:</div>`; }
    else if (mode === 'nghe') { front = `<div class="hint">Nghe rồi chọn chữ đúng</div><div style="text-align:center"><button class="btn" id="fPlay">🔊 Nghe lại</button></div>`; field = 'h'; big = true; setTimeout(() => speak(w.h), 200); }
    else { front = `<div class="hint">Từ tiếng Trung nào có nghĩa:</div><div class="mean">${esc(w.m)}</div><div class="hint">Đọc to từ đó rồi chọn</div>`; field = 'h'; big = true; }
    const opts = options(w, field);
    $('#card').innerHTML = `<div class="left">Còn ${queue.length} thẻ</div>${front}<div class="opts">${opts.map((o, i) => `<button class="opt${big ? ' zh' : ''}" data-i="${i}">${esc(o[field])}</button>`).join('')}</div><div class="after"></div>`;
    if ($('#fPlay')) $('#fPlay').onclick = () => speak(w.h);
    $('#card').querySelectorAll('.opt').forEach(b => b.onclick = () => {
      const picked = opts[+b.dataset.i], right = picked.h === w.h;
      $('#card').querySelectorAll('.opt').forEach((x, i) => { x.disabled = true; if (opts[i].h === w.h) x.classList.add('right'); });
      if (!right) b.classList.add('wrong');
      speak(w.h);
      flip(w, right);
    });
  }
  function flip(w, right) {
    const box = $('#card').querySelector('.after');
    box.innerHTML = `<div class="verdict ${right ? 'ok' : 'bad'}">${right ? '✔ Chính xác!' : '✘ Chưa đúng – xem lại từ này, nên bấm “Lại”.'}</div>` + detailHTML(w) +
      `<div class="grades"><button data-g="1" class="g1">Lại</button><button data-g="3" class="g3">Khó</button><button data-g="4" class="g4">Được</button><button data-g="5" class="g5">Dễ</button></div>`;
    bindDetail(w, box);
    if (!right) box.querySelector('.g1').classList.add('sug'); else box.querySelector('.g4').classList.add('sug');
    box.querySelectorAll('.grades button').forEach(b => b.onclick = () => grade(w.h, +b.dataset.g));
  }
  function grade(h, q) {
    const S = srs(), s = S[h] || { ef: 2.5, iv: 0, n: 0 };
    if (q < 3) { s.n = 0; s.iv = 0; s.due = Date.now() + 10 * 60e3; queue.splice(Math.min(3, queue.length), 0, h); }
    else {
      s.n++; s.iv = s.n === 1 ? 1 : s.n === 2 ? 3 : Math.round(s.iv * s.ef * (q === 3 ? 0.8 : q === 5 ? 1.3 : 1));
      s.ef = Math.max(1.3, s.ef + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
      s.due = today() + s.iv * DAY;
    }
    S[h] = s; save('srs', S); next();
  }

  // ---------- CHI TIẾT TỪ (dùng chung) ----------
  function detailHTML(w) {
    return `<div class="big">${esc(w.h)}</div>
      <div class="py">${esc(w.p)} ${w.hv ? `<span class="hv">${esc(w.hv)}</span>` : ''}</div>
      <div class="mean">${esc(w.m)}</div>
      <div class="row"><button class="btn" data-a="say">🔊 Nghe từ</button><button class="btn" data-a="slow">🐢 Đọc chậm</button><button class="btn" data-a="write">✍️ Nét viết</button><button class="btn" data-a="quiz">📝 Tập viết</button></div>
      ${w.ex ? `<div class="ex"><div class="exh">${esc(w.ex)} <button class="mini" data-a="ex">🔊</button></div><div class="exp">${esc(w.exp)}</div><div class="exm">${esc(w.exm)}</div></div>` : ''}
      <div class="strokes"></div>
      <div class="prac"></div>`;
  }
  function bindDetail(w, root) {
    root.querySelector('[data-a=say]').onclick = () => speak(w.h);
    root.querySelector('[data-a=slow]').onclick = () => speak(w.h, 0.5);
    const exb = root.querySelector('[data-a=ex]'); if (exb) exb.onclick = () => speak(w.ex);
    root.querySelector('[data-a=write]').onclick = () => strokes(w.h, root.querySelector('.strokes'), false);
    root.querySelector('[data-a=quiz]').onclick = () => strokes(w.h, root.querySelector('.strokes'), true);
    mountPractice(root.querySelector('.prac'), w);
  }
  function strokes(h, box, quiz) {
    box.innerHTML = '';
    if (!window.HanziWriter) return box.textContent = 'Cần Internet để xem nét viết.';
    C.cjkChars(h).forEach(c => {
      const d = document.createElement('div'); d.className = 'hw'; box.appendChild(d);
      const wr = HanziWriter.create(d, c, { width: 130, height: 130, padding: 6, showOutline: true, strokeAnimationSpeed: 1, delayBetweenStrokes: 250, radicalColor: '#c0392b', showCharacter: !quiz });
      if (quiz) wr.quiz({ onComplete: s => toast(`${c}: sai ${s.totalMistakes} nét`) }); else { wr.animateCharacter(); d.onclick = () => wr.animateCharacter(); }
    });
  }

  // ---------- LUYỆN PHÁT ÂM ----------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let actx = null;
  function mountPractice(box, w) {
    const ch = C.cjkChars(w.h.replace(/[（(].*?[）)]/g, '')), syl = C.parsePinyin(w.p, ch.length);
    if (!syl || syl.length !== ch.length) { box.innerHTML = '<div class="hint">Từ này chưa chấm được phát âm.</div>'; return; }
    const sur = C.surfaceTones(syl, ch);
    const note = sur.some((t, i) => t !== String(syl[i].t) && !(t === '3h' && syl[i].t === 3)) || sur.includes('3h')
      ? `<div class="hint">Đọc thực tế (đã tính biến điệu): ${syl.map((s, i) => s.s + '<sup>' + (sur[i] === '3h' ? '½3' : sur[i]) + '</sup>').join(' ')}</div>` : '';
    box.innerHTML = `<div class="ph">🎙 Luyện phát âm</div>${note}
      <div class="row"><button class="btn rec">● Ghi âm & chấm thanh điệu</button><button class="btn play" disabled>▶ Nghe lại</button>
      ${SR ? '<button class="btn asr">🗣 Kiểm tra phụ âm/vần</button>' : ''}</div>
      ${SR ? '' : '<div class="hint">Máy này không hỗ trợ nhận dạng giọng nói – vẫn chấm được thanh điệu.</div>'}
      <div class="res"></div><canvas width="640" height="220"></canvas><div class="asrres"></div>`;
    const btn = box.querySelector('.rec'), playB = box.querySelector('.play'), cv = box.querySelector('canvas');
    let rec = null, chunks = [], url = null, timer = null;
    btn.onclick = async () => {
      if (rec && rec.state === 'recording') { rec.stop(); return; }
      try {
        actx = actx || new (window.AudioContext || window.webkitAudioContext)();
        if (actx.state === 'suspended') await actx.resume();
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
        chunks = []; rec = new MediaRecorder(stream);
        rec.ondataavailable = e => e.data.size && chunks.push(e.data);
        rec.onstop = async () => {
          clearTimeout(timer); stream.getTracks().forEach(t => t.stop());
          btn.textContent = '● Ghi âm & chấm thanh điệu'; btn.classList.remove('live');
          const blob = new Blob(chunks, { type: rec.mimeType }); if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(blob); playB.disabled = false;
          try {
            const buf = await actx.decodeAudioData(await blob.arrayBuffer());
            const r = C.analyze(buf.getChannelData(0), buf.sampleRate, syl, ch);
            showResult(box, cv, r, w);
          } catch (e) { box.querySelector('.res').textContent = 'Không đọc được bản ghi: ' + e.message; }
        };
        rec.start(); btn.textContent = '■ Dừng'; btn.classList.add('live');
        timer = setTimeout(() => rec.state === 'recording' && rec.stop(), Math.max(2500, ch.length * 900 + 1500));
      } catch (e) { toast('Không mở được micro: ' + e.message); }
    };
    playB.onclick = () => url && new Audio(url).play();
    const ab = box.querySelector('.asr'); if (ab) ab.onclick = () => runASR(box, w, ch, syl, ab);
  }
  const TN = { '1': 'thanh 1', '2': 'thanh 2', '3': 'thanh 3', '3h': 'nửa thanh 3', '4': 'thanh 4', '5': 'thanh nhẹ' };
  function showResult(box, cv, r, w) {
    const out = box.querySelector('.res');
    if (!r.ok) { out.innerHTML = `<div class="bad">${esc(r.msg)}</div>`; cv.style.display = 'none'; return; }
    const cls = s => s == null ? '' : s >= 80 ? 'ok' : s >= 60 ? 'mid' : 'bad';
    out.innerHTML = `<div class="score ${cls(r.total)}">${r.total == null ? '–' : r.total}<small>/100 thanh điệu</small></div>
      <table><tr><th>Âm tiết</th><th>Cần đọc</th><th>Máy nghe</th><th>Điểm</th></tr>${r.res.map(x => `<tr><td>${esc(x.syl)}</td><td>${TN[x.exp]}</td><td>${x.got ? TN[x.got] : esc(x.note || '')}</td><td class="${cls(x.score)}">${x.score == null ? '–' : x.score}</td></tr>`).join('')}</table>
      ${r.res.filter(x => x.got && x.score < 60).map(x => `<div class="tip">• <b>${esc(x.syl)}</b>: ${tip(x.exp, x.got)}</div>`).join('')}`;
    draw(cv, r); cv.style.display = 'block';
    if (r.total != null && r.total < 70) logError(w, 'thanh', r.res.filter(x => x.score != null && x.score < 70).map(x => `${x.syl}: ${TN[x.exp]}→${TN[x.got]}`).join(', '));
    else if (r.total != null) passError(w, 'thanh');
  }
  function tip(exp, got) {
    const T = {
      '2-3': 'thanh 2 đi thẳng lên, không chùng xuống trước (đọc như dấu sắc kéo dài).',
      '3-2': 'thanh 3 phải xuống thấp rồi mới lên (gần dấu hỏi tiếng Việt, xuống sâu hơn).',
      '3h-2': 'trước âm tiết khác, thanh 3 chỉ đọc nửa: xuống thấp rồi dừng, không vểnh lên.',
      '4-1': 'thanh 4 rơi mạnh từ cao xuống thấp, dứt khoát như ra lệnh.',
      '1-4': 'thanh 1 giữ cao và bằng, không rơi xuống cuối.',
      '1-2': 'thanh 1 đọc cao và bằng ngay từ đầu, không đi lên.',
      '4-3': 'thanh 4 bắt đầu cao rồi rơi, không bắt đầu thấp.',
      '2-1': 'thanh 2 phải đi lên rõ từ giữa lên cao (như hỏi lại "hả?").'
    };
    return T[exp + '-' + got] || `cần đọc ${TN[exp]}, máy nghe giống ${TN[got]}.`;
  }
  function draw(cv, r) {
    const g = cv.getContext('2d'), W = cv.width, H = cv.height, fr = r.frames;
    g.clearRect(0, 0, W, H);
    const v = fr.map((f, i) => f.f0 ? [i, 12 * Math.log2(f.f0 / r.ref)] : null).filter(Boolean);
    const i0 = v[0][0], i1 = v[v.length - 1][0], X = i => 30 + (i - i0) / Math.max(1, i1 - i0) * (W - 40), Y = s => H / 2 - s * (H / 22);
    g.strokeStyle = '#ddd'; g.lineWidth = 1; [-8, -4, 0, 4, 8].forEach(s => { g.beginPath(); g.moveTo(30, Y(s)); g.lineTo(W, Y(s)); g.stroke(); });
    g.fillStyle = '#999'; g.font = '12px sans-serif'; g.fillText('cao', 2, Y(8) + 4); g.fillText('thấp', 2, Y(-8) + 4);
    r.res.forEach(x => {
      if (x.a == null) return;
      if (x.exp !== '5' && C.TPL[x.exp]) {
        const tp = C.resample(C.TPL[x.exp], 20).map(c => c * 2), m = tp.reduce((s, c) => s + c, 0) / 20, um = x.st.reduce((s, c) => s + c, 0) / x.st.length;
        g.setLineDash([6, 4]); g.strokeStyle = '#7f8c8d'; g.lineWidth = 3; g.beginPath();
        tp.forEach((c, k) => { const xx = X(x.a + (x.b - x.a) * k / 19), yy = Y(c - m + um); k ? g.lineTo(xx, yy) : g.moveTo(xx, yy); }); g.stroke(); g.setLineDash([]);
      }
      g.fillStyle = '#333'; g.font = 'bold 14px sans-serif'; g.fillText(x.syl, X(x.a), H - 6);
    });
    g.strokeStyle = r.total >= 80 ? '#27ae60' : r.total >= 60 ? '#e67e22' : '#c0392b'; g.lineWidth = 3;
    let prev = null; g.beginPath();
    v.forEach(([i, s]) => { if (prev !== null && i - prev > 1) g.moveTo(X(i), Y(s)); else if (prev === null) g.moveTo(X(i), Y(s)); else g.lineTo(X(i), Y(s)); prev = i; });
    g.stroke();
  }

  // ---------- MỨC A: NHẬN DẠNG GIỌNG NÓI ----------
  const INITS = ['zh', 'ch', 'sh', 'b', 'p', 'm', 'f', 'd', 't', 'n', 'l', 'g', 'k', 'h', 'j', 'q', 'x', 'r', 'z', 'c', 's', 'y', 'w'];
  const splitIF = s => { const i = INITS.find(x => s.startsWith(x)) || ''; return [i, s.slice(i.length)]; };
  function runASR(box, w, ch, syl, btn) {
    const rr = new SR(); rr.lang = 'zh-CN'; rr.interimResults = false; rr.maxAlternatives = 5;
    const out = box.querySelector('.asrres'); out.innerHTML = '<div class="hint">Đang nghe… hãy đọc lại từ.</div>'; btn.disabled = true;
    rr.onresult = e => {
      const alts = [...e.results[0]].map(a => a.transcript.replace(/[^㐀-鿿]/g, ''));
      const hit = alts.find(a => a.includes(ch.join('')));
      if (hit) { out.innerHTML = `<div class="ok">✔ Máy nghe đúng: ${esc(hit)} – phụ âm và vần chuẩn.</div>`; passError(w, 'am'); return; }
      const heard = [...(alts[0] || '')];
      const rows = ch.map((c, i) => {
        const h = heard[i] || '?'; if (h === c) return null;
        const exp = syl[i].s, hp = CHARPY[h] ? [...CHARPY[h]].map(x => x.slice(0, -1)) : [];
        if (hp.includes(exp)) return null; // chữ đồng âm
        const got = hp[0] || '?'; const [ei, ef] = splitIF(exp), [gi, gf] = got === '?' ? ['?', '?'] : splitIF(got);
        const what = got === '?' ? 'không rõ' : ei !== gi && ef !== gf ? `sai phụ âm đầu (${ei || '∅'}→${gi || '∅'}) và vần (${ef}→${gf})` : ei !== gi ? `sai phụ âm đầu: ${ei || '∅'} → ${gi || '∅'}` : `sai vần: ${ef} → ${gf}`;
        return `<div class="tip">• <b>${esc(c)} (${esc(exp)})</b> – máy nghe thành <b>${esc(h)}</b> ${got !== '?' ? '(' + esc(got) + ')' : ''}: ${what}</div>`;
      }).filter(Boolean);
      if (!rows.length) { out.innerHTML = `<div class="ok">✔ Máy nghe ra chữ đồng âm (${esc(alts[0])}) – phát âm đúng.</div>`; passError(w, 'am'); return; }
      out.innerHTML = `<div class="bad">Máy nghe thành: <b>${esc(alts[0] || '(không rõ)')}</b></div>` + rows.join('');
      logError(w, 'am', `nghe thành ${alts[0] || '?'}`);
    };
    rr.onerror = e => { out.innerHTML = `<div class="bad">Lỗi nhận dạng: ${esc(e.error)}${e.error === 'network' ? ' (cần Internet)' : ''}</div>`; };
    rr.onend = () => { btn.disabled = false; };
    try { rr.start(); } catch (e) { btn.disabled = false; }
  }

  // ---------- SỔ LỖI (ôn lại sau 1–3–7 ngày) ----------
  const STEPS = [1, 3, 7];
  function logError(w, type, detail) {
    const E = load('err', {}); const k = w.h + '|' + type;
    E[k] = { h: w.h, type, detail, stage: 0, next: today() + DAY, count: ((E[k] || {}).count || 0) + 1, last: Date.now() };
    save('err', E);
  }
  function passError(w, type) {
    const E = load('err', {}), k = w.h + '|' + type, e = E[k]; if (!e || e.next > Date.now()) return;
    e.stage++; if (e.stage >= STEPS.length) delete E[k]; else e.next = today() + STEPS[e.stage] * DAY;
    save('err', E);
  }
  function renderErrors() {
    const E = Object.values(load('err', {})).sort((a, b) => a.next - b.next);
    const box = $('#errList');
    if (!E.length) { box.innerHTML = '<div class="hint">Chưa có lỗi nào được ghi. Lỗi phát âm sẽ tự vào đây.</div>'; return; }
    box.innerHTML = E.map((e, i) => `<div class="err ${e.next <= Date.now() ? 'due' : ''}" data-i="${i}"><b>${esc(e.h)}</b> <span>${e.type === 'thanh' ? 'Thanh điệu' : 'Phụ âm/vần'}</span> <small>${esc(e.detail)} · sai ${e.count} lần · ôn ${e.next <= Date.now() ? 'HÔM NAY' : new Date(e.next).toLocaleDateString('vi-VN')}</small></div>`).join('');
    box.querySelectorAll('.err').forEach(d => d.onclick = () => openWord(E[+d.dataset.i].h));
  }

  // ---------- TRA TỪ ----------
  const strip = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/[\s']/g, '');
  const IDX = Object.values(WORDS).map(w => ({ w, k1: w.h, k2: strip(w.p || ''), k3: strip(w.m || ''), k4: strip(w.hv || '') }));
  $('#q').oninput = () => {
    const q = $('#q').value.trim(); const out = $('#results');
    if (!q) { out.innerHTML = ''; return; }
    const sq = strip(q), cj = /[㐀-鿿]/.test(q);
    const hits = IDX.filter(x => cj ? x.k1.includes(q) : (x.k2.startsWith(sq) || x.k3.includes(sq) || x.k4.startsWith(sq)))
      .sort((a, b) => (a.k1 === q || a.k2 === sq ? -1 : 0) - (b.k1 === q || b.k2 === sq ? -1 : 0) || a.k1.length - b.k1.length).slice(0, 40);
    out.innerHTML = hits.length ? hits.map(x => `<div class="hit" data-h="${esc(x.w.h)}"><b>${esc(x.w.h)}</b> <i>${esc(x.w.p)}</i> ${x.w.hv ? `<span class="hv">${esc(x.w.hv)}</span>` : ''} – ${esc(x.w.m)} <small>${x.w.lesson ? esc(x.w.lesson.replace('|', ' · ')) : 'HSK' + x.w.hsk}</small></div>`).join('') : '<div class="hint">Không tìm thấy.</div>';
    out.querySelectorAll('.hit').forEach(d => d.onclick = () => openWord(d.dataset.h));
  };
  function openWord(h) {
    const w = WORDS[h]; if (!w) return;
    show('tra'); const box = $('#wordView'); box.innerHTML = detailHTML(w) + '<button class="btn" id="closeW">✕ Đóng</button>'; box.hidden = false;
    bindDetail(w, box); $('#closeW').onclick = () => { box.hidden = true; }; box.scrollIntoView({ behavior: 'smooth' });
  }

  // ---------- CÀI ĐẶT ----------
  const us = $('#userSel'); USERS.forEach(u => { const o = document.createElement('option'); o.textContent = u; us.appendChild(o); }); us.value = user;
  us.onchange = () => { user = us.value; localStorage.setItem('hsk_user', user); lessonSel.value = localStorage.getItem(key('lesson')) || LESSONS[0].id; renderDeckInfo(); toast('Đã chuyển sang ' + user); };
  $('#voiceTest').onclick = () => { pickVoice(); $('#voiceInfo').textContent = zhVoice ? `Giọng đang dùng: ${zhVoice.name} (${zhVoice.lang})` : 'Không có giọng tiếng Trung. Windows: Cài đặt → Thời gian & ngôn ngữ → Giọng nói → thêm Tiếng Trung (Giản thể).'; speak('你好，我们一起学习汉语吧'); };
  $('#support').textContent = `Ghi âm: ${navigator.mediaDevices && window.MediaRecorder ? '✔' : '✖'} · Chấm thanh điệu: ✔ · Nhận dạng giọng nói: ${SR ? '✔' : '✖ (không có trên máy này)'}`;
  $('#exportBtn').onclick = () => {
    const data = {}; Object.keys(localStorage).filter(k => k.startsWith('hsk_')).forEach(k => data[k] = localStorage.getItem(k));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' })); a.download = `hsk-saoluu-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  };
  $('#importFile').onchange = async e => {
    try { const d = JSON.parse(await e.target.files[0].text()); Object.entries(d).forEach(([k, v]) => k.startsWith('hsk_') && localStorage.setItem(k, v)); toast('Đã khôi phục dữ liệu'); renderDeckInfo(); } catch (er) { toast('File không hợp lệ'); }
  };

  renderDeckInfo();
})();
