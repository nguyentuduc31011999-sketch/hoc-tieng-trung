// app.js – giao diện phần mềm Học HSK (bản thử)
(function () {
  const C = window.Core, $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const DAY = 864e5;

  // ---------- TÀI KHOẢN & LƯU TRỮ ----------
  // mỗi tài khoản có vùng dữ liệu riêng: hsk_<mục>_<tên tài khoản>
  let profiles = JSON.parse(localStorage.getItem('hsk_profiles') || '[]');
  if (!profiles.length && Object.keys(localStorage).some(k => /^hsk_.*_Đức$/.test(k))) { profiles = [{ name: 'Đức', pin: '' }]; localStorage.setItem('hsk_profiles', JSON.stringify(profiles)); }
  if (!profiles.length) { profiles = [{ name: 'Đức', pin: '' }]; localStorage.setItem('hsk_profiles', JSON.stringify(profiles)); }
  let user = localStorage.getItem('hsk_session') || '', uname = user, fbUser = null;
  if (!user.startsWith('fb') && !profiles.some(p => p.name === user)) user = '';
  const key = k => `hsk_${k}_${user}`;
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(key(k))) || d; } catch (e) { return d; } };
  const save = (k, v) => { try { localStorage.setItem(key(k), JSON.stringify(v)); stamp(k); queuePush(k); } catch (e) {} };

  // ---------- ĐỒNG BỘ FIREBASE ----------
  const FB_CFG = {
    apiKey: "AIzaSyBi-yaPudgyZ9qexniXy8g6j4jL0D3nx3w",
    authDomain: "hoc-tieng-trung-aedc6.firebaseapp.com",
    projectId: "hoc-tieng-trung-aedc6",
    storageBucket: "hoc-tieng-trung-aedc6.firebasestorage.app",
    messagingSenderId: "948031017436",
    appId: "1:948031017436:web:5b9d7e8deb5ac561817f19"
  };
  const SYNC = ['srs', 'err', 'tests', 'cfg', 'daily', 'learnLesson', 'reviewLesson', 'pyDone'];
  let auth = null, db = null;
  try { if (window.firebase) { firebase.initializeApp(FB_CFG); auth = firebase.auth(); db = firebase.firestore(); } } catch (e) { console.error(e); }
  const meta = () => { try { return JSON.parse(localStorage.getItem(key('meta'))) || {}; } catch (e) { return {}; } };
  function stamp(k, t) { if (!fbUser || !SYNC.includes(k)) return; const m = meta(); m[k] = t || Date.now(); localStorage.setItem(key('meta'), JSON.stringify(m)); }
  const ref = k => db.collection('users').doc(fbUser.uid).collection('data').doc(k);
  const pushT = {};
  function queuePush(k) {
    if (!fbUser || !SYNC.includes(k)) return;
    clearTimeout(pushT[k]); setSyncState('…');
    pushT[k] = setTimeout(() => ref(k).set({ v: localStorage.getItem(key(k)), t: meta()[k] || Date.now() })
      .then(() => setSyncState('✔')).catch(e => { setSyncState('✖'); console.error(e); }), 1200);
  }
  function setSyncState(c) { const el = $('#syncState'); if (el) el.textContent = c === '✔' ? '☁ đã đồng bộ' : c === '…' ? '☁ đang lưu…' : '☁ lỗi đồng bộ'; }
  const ts = x => x ? (x.u || x.last || 0) : -1;
  // gộp dữ liệu máy này (a) với dữ liệu trên mây (b)
  function merge(k, a, b, ta, tb) {
    if (k === 'srs' || k === 'err') { const o = Object.assign({}, a || {}); Object.entries(b || {}).forEach(([h, v]) => { if (ts(v) > ts(o[h])) o[h] = v; }); return o; }
    if (k === 'pyDone') return Object.assign({}, b || {}, a || {});
    if (k === 'tests') { const m = new Map(); (a || []).concat(b || []).forEach(t => m.set(t.d, t)); return [...m.values()].sort((x, y) => x.d - y.d); }
    return (tb || 0) > (ta || 0) ? b : a;
  }
  function applyRemote(k, raw, t) {
    const local = localStorage.getItem(key(k)), m = meta();
    let a = null, b = null; try { a = JSON.parse(local); } catch (e) {} try { b = JSON.parse(raw); } catch (e) {}
    if (b == null) return a != null; // trên mây chưa có: cần đẩy lên
    const r = merge(k, a, b, m[k], t), js = JSON.stringify(r);
    if (js !== local) { localStorage.setItem(key(k), js); m[k] = Math.max(m[k] || 0, t || 0); localStorage.setItem(key('meta'), JSON.stringify(m)); }
    return js !== raw;
  }
  async function pullAll() {
    setSyncState('…');
    const snaps = await Promise.all(SYNC.map(k => ref(k).get().catch(() => null)));
    SYNC.forEach((k, i) => { const d = snaps[i] && snaps[i].exists ? snaps[i].data() : null; if (applyRemote(k, d ? d.v : null, d ? d.t : 0) && localStorage.getItem(key(k)) != null) queuePush(k); });
    setSyncState('✔');
    db.collection('users').doc(fbUser.uid).collection('data').onSnapshot(sn => {
      let changed = false;
      sn.docChanges().forEach(ch => { if (ch.doc.metadata.hasPendingWrites) return; const d = ch.doc.data(); if (applyRemote(ch.doc.id, d.v, d.t)) queuePush(ch.doc.id); changed = true; });
      if (changed && started) { const t = document.querySelector('.tab.on'); if (t && !document.querySelector('.opt:not([disabled])')) refreshInfo(t.dataset.t); }
    });
  }
  const cfg = () => Object.assign({ perDay: 10 }, load('cfg', {}));

  // ---------- DỮ LIỆU ----------
  const WORDS = {}; // h -> word (ưu tiên dữ liệu theo bài)
  LESSONS.forEach(l => l.words.forEach(w => { w.lesson = l.id; if (!WORDS[w.h]) WORDS[w.h] = w; }));
  const DICT = window.DICT.map(d => ({ h: d[0], p: d[1], hv: d[2], m: d[3], hsk: d[4], ex: d[5], exp: d[6], exm: d[7] }));
  DICT.forEach(d => { if (!WORDS[d.h]) WORDS[d.h] = d; });
  (window.PY_ITEMS || []).concat(window.PY_PAIRS || []).forEach(it => it.w.forEach(([h, p, m]) => { if (!WORDS[h]) WORDS[h] = { h, p, m }; }));
  // bảng chữ -> pinyin (để nhận ra chữ đồng âm khi nhận dạng giọng nói)
  const CHARPY = {};
  Object.values(WORDS).forEach(w => {
    const ch = C.cjkChars(w.h.replace(/[（(].*?[）)]/g, '')), sy = C.parsePinyin(w.p, ch.length);
    if (sy && sy.length === ch.length) ch.forEach((c, i) => { (CHARPY[c] = CHARPY[c] || new Set()).add(sy[i].s + sy[i].t); });
  });

  // ---------- GIỌNG ĐỌC MẪU ----------
  let zhVoice = null, voiceCount = 0;
  function pickVoice() {
    if (!('speechSynthesis' in window)) return;
    const vs = speechSynthesis.getVoices(); voiceCount = vs.length;
    const zh = vs.filter(v => /^(zh|cmn)/i.test(v.lang.replace('_', '-')) && !/HK|TW|yue/i.test(v.lang));
    zhVoice = zh.find(v => /CN|Hans/i.test(v.lang)) || zh[0] || vs.find(v => /^zh/i.test(v.lang)) || null;
  }
  if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; setTimeout(pickVoice, 1000); }
  // điện thoại (nhất là iPhone) chỉ cho phát giọng sau lần chạm đầu tiên: "mồi" một câu rỗng
  let unlocked = false;
  document.addEventListener('pointerdown', () => {
    if (unlocked || !('speechSynthesis' in window)) return; unlocked = true;
    const u = new SpeechSynthesisUtterance(' '); u.volume = 0; u.lang = 'zh-CN'; speechSynthesis.speak(u);
  }, { once: false, capture: true });
  function speak(text, rate) {
    if (!('speechSynthesis' in window)) return toast('Trình duyệt này không có giọng đọc.');
    if (!zhVoice) pickVoice();
    const u = new SpeechSynthesisUtterance(text); u.lang = 'zh-CN'; u.rate = rate || 0.8; u.volume = 1;
    if (zhVoice) u.voice = zhVoice;
    u.onerror = e => { if (e.error !== 'interrupted' && e.error !== 'canceled') toast('Lỗi giọng đọc: ' + e.error + ' – xem Cài đặt → Thử giọng đọc'); };
    // iPhone lỗi nếu cancel rồi speak ngay: chỉ cancel khi đang đọc, và chờ một nhịp
    if (speechSynthesis.speaking || speechSynthesis.pending) { speechSynthesis.cancel(); setTimeout(() => speechSynthesis.speak(u), 80); }
    else speechSynthesis.speak(u);
    if (speechSynthesis.paused) speechSynthesis.resume();
  }
  function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 2600); }

  // ---------- TAB ----------
  function show(tab) {
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
    document.querySelectorAll('section').forEach(s => s.hidden = s.id !== tab);
    refreshInfo(tab);
  }
  function refreshInfo(tab) {
    if (tab === 'loi') renderErrors();
    if (tab === 'hoc') learnInfo();
    if (tab === 'on') reviewInfo();
    if (tab === 'th') testInfo();
    if (tab === 'cai') { settingsInfo(); if (window.PA) PA.settings(); }
    if (tab === 'pa' && window.PA) PA.render();
  }
  document.querySelectorAll('.tab').forEach(b => b.onclick = () => show(b.dataset.t));

  // ---------- SRS ----------
  const srs = () => load('srs', {});
  const learnedSet = () => new Set(Object.keys(srs()));
  function fillLessons(sel, saveKey) {
    sel.innerHTML = ''; LESSONS.forEach(l => { const o = document.createElement('option'); o.value = l.id; o.textContent = `${l.level} · ${l.name} (${l.words.length} từ)`; sel.appendChild(o); });
    sel.value = load(saveKey, '') || LESSONS[0].id;
    sel.onchange = () => { save(saveKey, sel.value); show(document.querySelector('.tab.on').dataset.t); };
  }
  const lessonOf = sel => LESSONS.find(l => l.id === sel.value);
  function grade(h, q) {
    const S = srs(), s = S[h] || { ef: 2.5, iv: 0, n: 0 };
    if (q < 3) { s.n = 0; s.iv = 0; s.due = Date.now() + 10 * 60e3; }
    else {
      s.n++; s.iv = s.n === 1 ? 1 : s.n === 2 ? 3 : Math.round(s.iv * s.ef * (q === 3 ? 0.8 : q === 5 ? 1.3 : 1));
      s.ef = Math.max(1.3, s.ef + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
      s.due = today() + s.iv * DAY;
    }
    s.u = Date.now(); S[h] = s; save('srs', S);
  }

  // ---------- CÂU HỎI 4 ĐÁP ÁN (dùng chung) ----------
  const POOL = {}; LESSONS.forEach(l => l.words.forEach(w => (POOL[l.level] = POOL[l.level] || []).push(w)));
  const levelOf = w => w.lesson ? w.lesson.split('|')[0] : 'HSK' + (w.hsk || 1);
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  function options(w, field) {
    const norm = x => String(x[field] || '').trim();
    const out = [w], seen = new Set([norm(w), w.h]);
    for (const x of shuffle(POOL[levelOf(w)] || []).concat(shuffle([].concat(...Object.values(POOL))))) {
      if (out.length >= 4) break; const k = norm(x); if (!k || seen.has(k) || seen.has(x.h)) continue; seen.add(k); seen.add(x.h); out.push(x);
    }
    return shuffle(out);
  }
  // vẽ câu hỏi vào box; onAnswer(right) được gọi sau khi chọn
  function askMC(box, w, mode, head, onAnswer) {
    if (mode === 'tron') mode = ['doc', 'nghe', 'noi'][Math.floor(Math.random() * 3)];
    let front = '', field = 'm', zh = false;
    if (mode === 'doc') front = `<div class="big">${esc(w.h)}</div><div class="hint">Chọn nghĩa đúng:</div>`;
    else if (mode === 'nghe') { front = `<div class="hint">Nghe rồi chọn chữ đúng</div><div style="text-align:center"><button class="btn" data-a="replay">🔊 Nghe lại</button></div>`; field = 'h'; zh = true; speak(w.h); }
    else { front = `<div class="hint">Từ tiếng Trung nào có nghĩa:</div><div class="mean">${esc(w.m)}</div><div class="hint">Đọc to từ đó rồi chọn</div>`; field = 'h'; zh = true; }
    const opts = options(w, field);
    box.innerHTML = `<div class="left">${head}</div>${front}<div class="opts">${opts.map((o, i) => `<button class="opt${zh ? ' zh' : ''}" data-i="${i}">${esc(o[field])}</button>`).join('')}</div><div class="after"></div>`;
    const rp = box.querySelector('[data-a=replay]'); if (rp) rp.onclick = () => speak(w.h);
    box.querySelectorAll('.opt').forEach(b => b.onclick = () => {
      const right = opts[+b.dataset.i].h === w.h;
      box.querySelectorAll('.opt').forEach((x, i) => { x.disabled = true; if (opts[i].h === w.h) x.classList.add('right'); });
      if (!right) b.classList.add('wrong');
      speak(w.h); onAnswer(right, box.querySelector('.after'));
    });
  }
  const verdict = right => `<div class="verdict ${right ? 'ok' : 'bad'}">${right ? '✔ Chính xác!' : '✘ Chưa đúng – đáp án đúng màu xanh.'}</div>`;

  // ---------- HỌC TỪ MỚI ----------
  const learnSel = $('#learnLesson');
  function daily() { const d = load('daily', {}); return d.date === today() ? d.n : 0; }
  function addDaily() { save('daily', { date: today(), n: daily() + 1 }); }
  function learnInfo() {
    const L = lessonOf(learnSel), S = srs(), fresh = L.words.filter(w => !S[w.h]).length, per = cfg().perDay;
    $('#learnInfo').innerHTML = `Hôm nay đã học <b>${daily()}/${per}</b> từ · Bài này còn <b>${fresh}</b> từ chưa học · ${esc(L.write)}`;
  }
  $('#learnBtn').onclick = () => {
    const L = lessonOf(learnSel), S = srs(), left = cfg().perDay - daily();
    if (left <= 0) return toast(`Đã đủ ${cfg().perDay} từ hôm nay. Đổi số từ trong Cài đặt nếu muốn học thêm.`);
    const list = L.words.filter(w => !S[w.h]).slice(0, left);
    if (!list.length) return toast('Bài này đã học hết từ. Chọn bài tiếp theo.');
    let i = 0; const box = $('#learnCard');
    const present = () => {
      if (i >= list.length) return check(shuffle(list));
      const w = list[i];
      box.innerHTML = `<div class="left">Từ mới ${i + 1}/${list.length}</div>` + detailHTML(w) + `<button class="btn pri" data-a="next">Tiếp →</button>`;
      bindDetail(w, box); speak(w.h); box.querySelector('[data-a=next]').onclick = () => { i++; present(); };
      box.scrollIntoView({ behavior: 'smooth' });
    };
    const check = q => {
      if (!q.length) { box.innerHTML = `<div class="done">Đã học xong ${list.length} từ mới! 🎉<div class="hint">Các từ này sẽ xuất hiện ở Ôn từ và Ôn tổng hợp.</div></div>`; learnInfo(); return; }
      const w = q.shift();
      askMC(box, w, 'doc', `Kiểm tra nhanh · còn ${q.length + 1} từ`, (right, after) => {
        if (right) { if (!srs()[w.h]) { grade(w.h, 4); addDaily(); } } else q.push(w);
        after.innerHTML = verdict(right) + `<button class="btn pri" data-a="go">Tiếp →</button>`;
        after.querySelector('[data-a=go]').onclick = () => check(q);
      });
    };
    present();
  };

  // ---------- ÔN TỪ THEO BÀI ----------
  const reviewSel = $('#reviewLesson');
  function reviewInfo() {
    const L = lessonOf(reviewSel), S = srs(), learned = L.words.filter(w => S[w.h]);
    const due = learned.filter(w => S[w.h].due <= Date.now()).length;
    $('#reviewInfo').innerHTML = `Bài này đã học <b>${learned.length}/${L.words.length}</b> từ · Đến hạn ôn: <b>${due}</b>`;
  }
  $('#reviewBtn').onclick = () => {
    const L = lessonOf(reviewSel), S = srs(), mode = $('#reviewMode').value;
    const learned = L.words.filter(w => S[w.h]).map(w => w.h);
    if (!learned.length) return toast('Bài này chưa học từ nào – vào tab Học từ trước.');
    const q = learned.sort((a, b) => S[a].due - S[b].due); const box = $('#reviewCard');
    const nextQ = () => {
      const h = q.shift();
      if (!h) { box.innerHTML = '<div class="done">Xong lượt ôn bài! 🎉</div>'; reviewInfo(); return; }
      const w = WORDS[h];
      askMC(box, w, mode, `Còn ${q.length + 1} thẻ`, (right, after) => {
        after.innerHTML = verdict(right) + detailHTML(w) + `<div class="grades"><button data-g="1" class="g1">Lại</button><button data-g="3" class="g3">Khó</button><button data-g="4" class="g4">Được</button><button data-g="5" class="g5">Dễ</button></div>`;
        bindDetail(w, after); after.querySelector(right ? '.g4' : '.g1').classList.add('sug');
        after.querySelectorAll('.grades button').forEach(b => b.onclick = () => { const g = +b.dataset.g; grade(h, g); if (g < 3) q.splice(Math.min(3, q.length), 0, h); nextQ(); });
      });
    };
    nextQ();
  };

  // ---------- ÔN TỔNG HỢP (30 từ ngẫu nhiên) ----------
  function testInfo() {
    const n = learnedSet().size, H = load('tests', []);
    $('#testInfo').innerHTML = `Đã học tổng cộng <b>${n}</b> từ. Mỗi bài kiểm tra lấy ngẫu nhiên <b>${Math.min(30, n)}</b> từ.`;
    $('#testHist').innerHTML = H.length ? '<table><tr><th>Ngày</th><th>Kiểu</th><th>Kết quả</th></tr>' + H.slice(-15).reverse().map(t => `<tr><td>${new Date(t.d).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}</td><td>${MODES[t.m]}</td><td class="${t.r / t.t >= 0.8 ? 'ok' : t.r / t.t >= 0.6 ? 'mid' : 'bad'}">${t.r}/${t.t} (${Math.round(100 * t.r / t.t)}%)</td></tr>`).join('') + '</table>' : '<div class="hint">Chưa có bài kiểm tra nào.</div>';
  }
  const MODES = { doc: 'Đọc – hiểu', nghe: 'Nghe – chọn chữ', noi: 'Nhìn nghĩa – nói', tron: 'Trộn 3 kiểu' };
  $('#testBtn').onclick = () => {
    const all = [...learnedSet()]; if (all.length < 4) return toast('Cần học ít nhất 4 từ trước khi kiểm tra.');
    const mode = $('#testMode').value, list = shuffle(all).slice(0, 30), box = $('#testCard'), wrong = [];
    let i = 0, ok = 0;
    const nextQ = () => {
      if (i >= list.length) {
        const H = load('tests', []); H.push({ d: Date.now(), m: mode, t: list.length, r: ok }); save('tests', H);
        const pct = Math.round(100 * ok / list.length);
        box.innerHTML = `<div class="score ${pct >= 80 ? 'ok' : pct >= 60 ? 'mid' : 'bad'}">${ok}/${list.length}<small> · ${pct}%</small></div>
          <div class="hint">${pct >= 80 ? 'Đạt yêu cầu ≥ 80% 👍' : 'Chưa đạt 80% – ôn lại các từ sai bên dưới.'}</div>
          ${wrong.length ? '<b>Từ làm sai</b> <span class="hint">(đã đưa về hàng ôn ngay)</span>' + wrong.map(h => `<div class="hit" data-h="${esc(h)}"><b>${esc(h)}</b> <i>${esc(WORDS[h].p)}</i> – ${esc(WORDS[h].m)}</div>`).join('') : ''}`;
        box.querySelectorAll('.hit').forEach(d => d.onclick = () => openWord(d.dataset.h));
        testInfo(); return;
      }
      const w = WORDS[list[i]];
      askMC(box, w, mode, `Câu ${i + 1}/${list.length} · đúng ${ok}`, (right, after) => {
        if (right) ok++; else { wrong.push(w.h); grade(w.h, 1); }
        after.innerHTML = verdict(right) + `<div class="py">${esc(w.h)} · ${esc(w.p)}</div><div class="mean">${esc(w.m)}</div><button class="btn pri" data-a="go">${i + 1 < list.length ? 'Câu tiếp →' : 'Xem kết quả'}</button>`;
        after.querySelector('[data-a=go]').onclick = () => { i++; nextQ(); };
      });
    };
    nextQ();
  };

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
    E[k] = { h: w.h, type, detail, stage: 0, next: today() + DAY, count: ((E[k] || {}).count || 0) + 1, last: Date.now(), u: Date.now() };
    save('err', E);
  }
  function passError(w, type) {
    const E = load('err', {}), k = w.h + '|' + type, e = E[k]; if (!e || e.done || e.next > Date.now()) return;
    e.stage++; e.u = Date.now(); if (e.stage >= STEPS.length) e.done = true; else e.next = today() + STEPS[e.stage] * DAY;
    save('err', E);
  }
  function renderErrors() {
    const E = Object.values(load('err', {})).filter(e => !e.done).sort((a, b) => a.next - b.next);
    const box = $('#errList');
    if (!E.length) { box.innerHTML = '<div class="hint">Chưa có lỗi nào được ghi. Lỗi phát âm sẽ tự vào đây.</div>'; return; }
    box.innerHTML = E.map((e, i) => `<div class="err ${e.next <= Date.now() ? 'due' : ''}" data-i="${i}"><b>${esc(e.h)}</b> <span>${e.type === 'thanh' ? 'Thanh điệu' : e.type === 'nghe' ? 'Nghe phân biệt' : 'Phụ âm/vần'}</span> <small>${esc(e.detail)} · sai ${e.count} lần · ôn ${e.next <= Date.now() ? 'HÔM NAY' : new Date(e.next).toLocaleDateString('vi-VN')}</small></div>`).join('');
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
  function settingsInfo() {
    $('#who').textContent = uname + (fbUser ? ' (đồng bộ ☁)' : ' (chỉ trên máy này)'); importInfo();
    $('#perDay').value = cfg().perDay;
    const S = srs(); $('#stat').innerHTML = `Đã học <b>${Object.keys(S).length}</b> từ · Số bài kiểm tra tổng hợp: <b>${load('tests', []).length}</b>`;
  }
  $('#perDay').onchange = () => { const c = cfg(); c.perDay = Math.max(1, Math.min(100, +$('#perDay').value || 10)); save('cfg', c); toast(`Mỗi ngày học ${c.perDay} từ mới`); };
  $('#logout').onclick = async () => { localStorage.removeItem('hsk_session'); if (fbUser) await auth.signOut(); location.reload(); };
  $('#voiceTest').onclick = () => {
    pickVoice();
    const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua), android = /Android/.test(ua);
    let msg = zhVoice ? `✔ Giọng đang dùng: ${zhVoice.name} (${zhVoice.lang}). ` : `✖ Máy có ${voiceCount} giọng đọc nhưng chưa có giọng tiếng Trung. `;
    if (ios) msg += 'iPhone: gạt công tắc bên hông để TẮT chế độ im lặng (giọng đọc web bị tắt tiếng khi máy ở chế độ im lặng), tăng âm lượng. Nếu vẫn im: Cài đặt → Trợ năng → Nội dung được đọc → Giọng nói → Tiếng Trung → tải giọng “Tingting”.';
    else if (android) msg += 'Android: Cài đặt → tìm “Chuyển văn bản thành giọng nói” → chọn Dịch vụ lời nói của Google → Cài đặt (bánh răng) → Cài đặt dữ liệu giọng nói → tải Tiếng Trung (Trung Quốc đại lục). Dùng trình duyệt Chrome.';
    else msg += 'Windows: Cài đặt → Thời gian & ngôn ngữ → Giọng nói → Thêm giọng nói → Tiếng Trung (Giản thể), rồi tải lại trang.';
    $('#voiceInfo').textContent = msg; speak('你好，我们一起学习汉语吧');
  };
  $('#support').textContent = `Ghi âm: ${navigator.mediaDevices && window.MediaRecorder ? '✔' : '✖'} · Chấm thanh điệu: ✔ · Nhận dạng giọng nói: ${SR ? '✔' : '✖ (không có trên máy này)'}`;
  $('#exportBtn').onclick = () => {
    const data = { profile: profiles.find(p => p.name === user), items: {} };
    Object.keys(localStorage).filter(k => k.startsWith('hsk_') && k.endsWith('_' + user)).forEach(k => data.items[k.slice(0, -user.length - 1)] = localStorage.getItem(k));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' })); a.download = `hsk-${user}-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  };
  $('#importFile').onchange = async e => {
    try { const d = JSON.parse(await e.target.files[0].text()); Object.entries(d.items).forEach(([k, v]) => localStorage.setItem(k + '_' + user, v)); toast('Đã khôi phục dữ liệu cho ' + user); show('cai'); } catch (er) { toast('File không hợp lệ'); }
  };

  // ---------- CHUYỂN DỮ LIỆU CŨ (tài khoản trên máy) VÀO TÀI KHOẢN ĐỒNG BỘ ----------
  function importInfo() {
    const box = $('#importOld'); if (!box) return;
    const olds = profiles.filter(p => localStorage.getItem(`hsk_srs_${p.name}`));
    if (!fbUser || !olds.length) { box.innerHTML = ''; return; }
    box.innerHTML = `<b>Chuyển dữ liệu cũ trên máy này</b><div class="hint">Gộp tiến độ của tài khoản cũ (chỉ lưu trên máy) vào tài khoản đồng bộ đang đăng nhập.</div>
      <select id="oldSel">${olds.map(p => `<option>${esc(p.name)}</option>`).join('')}</select><button class="btn" id="oldGo">⤴ Gộp vào tài khoản này</button>`;
    $('#oldGo').onclick = () => {
      const name = $('#oldSel').value; if (!confirm(`Gộp dữ liệu của "${name}" vào tài khoản ${uname}?`)) return;
      SYNC.forEach(k => { const raw = localStorage.getItem(`hsk_${k}_${name}`); if (raw == null) return; applyRemote(k, raw, 1); queuePush(k); });
      toast('Đã gộp dữ liệu – đang đồng bộ lên mây'); show('cai');
    };
  }

  // ---------- ĐĂNG NHẬP ----------
  const FB_ERR = { 'auth/invalid-credential': 'Sai email hoặc mật khẩu', 'auth/wrong-password': 'Sai mật khẩu', 'auth/user-not-found': 'Chưa có tài khoản với email này – bấm “Tạo tài khoản”', 'auth/email-already-in-use': 'Email này đã có tài khoản – bấm “Đăng nhập”', 'auth/weak-password': 'Mật khẩu cần ít nhất 6 ký tự', 'auth/invalid-email': 'Email không hợp lệ', 'auth/unauthorized-domain': 'Trang web chưa được cho phép trong Firebase (Authentication → Cài đặt → Miền được ủy quyền)', 'auth/popup-blocked': 'Trình duyệt chặn cửa sổ đăng nhập', 'auth/operation-not-allowed': 'Chưa bật phương thức đăng nhập này trong Firebase', 'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'Mã apiKey sai – báo lại cho Claude' };
  const fbMsg = e => FB_ERR[e.code] || (e.code + ': ' + e.message);
  function loginScreen() {
    const g = $('#gate'); g.hidden = false;
    g.innerHTML = `<div class="box"><h2>学汉语 · Học HSK</h2>
      ${auth ? `<div class="hint">Đăng nhập để tiến độ tự đồng bộ giữa điện thoại và máy tính</div>
      <button class="btn pri" id="gLogin">Đăng nhập bằng Google</button>
      <div class="ph">Hoặc dùng email</div>
      <input id="em" type="email" placeholder="Email" autocomplete="username"><input id="pw" type="password" placeholder="Mật khẩu (ít nhất 6 ký tự)" autocomplete="current-password">
      <div class="row"><button class="btn" id="eLogin">Đăng nhập</button><button class="btn" id="eSignup">Tạo tài khoản</button><button class="btn" id="eReset">Quên mật khẩu</button></div>`
      : '<div class="bad">Không tải được dịch vụ đồng bộ (kiểm tra Internet).</div>'}
      <div class="ph">Dùng không đồng bộ (chỉ trên máy này)</div>
      ${profiles.map((p, i) => `<button class="btn acc" data-i="${i}">👤 ${esc(p.name)}${p.pin ? ' 🔒' : ''}</button>`).join('')}
      <details><summary class="hint">Tạo tài khoản chỉ trên máy</summary>
      <input id="nName" placeholder="Tên (ví dụ: Lan)" maxlength="20"><input id="nPin" placeholder="Mã PIN 4 số (có thể bỏ trống)" inputmode="numeric" maxlength="4">
      <button class="btn" id="nCreate">➕ Tạo</button></details></div>`;
    if (auth) {
      $('#gLogin').onclick = async () => {
        const pv = new firebase.auth.GoogleAuthProvider(); pv.setCustomParameters({ prompt: 'select_account' });
        try { await auth.signInWithPopup(pv); } catch (e) { if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') auth.signInWithRedirect(pv); else toast(fbMsg(e)); }
      };
      const em = () => $('#em').value.trim(), pw = () => $('#pw').value;
      $('#eLogin').onclick = () => auth.signInWithEmailAndPassword(em(), pw()).catch(e => toast(fbMsg(e)));
      $('#eSignup').onclick = () => auth.createUserWithEmailAndPassword(em(), pw()).catch(e => toast(fbMsg(e)));
      $('#eReset').onclick = () => em() ? auth.sendPasswordResetEmail(em()).then(() => toast('Đã gửi email đặt lại mật khẩu')).catch(e => toast(fbMsg(e))) : toast('Nhập email trước');
    }
    g.querySelectorAll('.acc').forEach(b => b.onclick = () => {
      const p = profiles[+b.dataset.i];
      if (p.pin && prompt(`Nhập mã PIN của ${p.name}`) !== p.pin) return toast('Sai mã PIN');
      localStorage.setItem('hsk_session', p.name); location.reload();
    });
    $('#nCreate').onclick = () => {
      const name = $('#nName').value.trim().replace(/[_]/g, ' '), pin = $('#nPin').value.trim();
      if (!name) return toast('Nhập tên tài khoản');
      if (profiles.some(p => p.name.toLowerCase() === name.toLowerCase())) return toast('Tên này đã có');
      if (pin && !/^\d{4}$/.test(pin)) return toast('PIN phải là 4 chữ số');
      profiles.push({ name, pin }); localStorage.setItem('hsk_profiles', JSON.stringify(profiles));
      localStorage.setItem('hsk_session', name); location.reload();
    };
  }
  window.App = { speak, toast, esc, mountPractice, logError, passError, WORDS, load, save, show, getDb: () => db, getUser: () => fbUser };
  let started = false;
  function startApp() {
    if (started) return; started = true;
    $('#gate').hidden = true; $('#hdrUser').textContent = '👤 ' + uname + ' ⚙️'; $('#hdrUser').onclick = () => show('cai');
    fillLessons(learnSel, 'learnLesson'); fillLessons(reviewSel, 'reviewLesson');
    show('hoc');
  }
  if (user && !user.startsWith('fb')) { startApp(); }
  else if (auth) {
    $('#gate').hidden = false; $('#gate').innerHTML = '<div class="hint" style="margin-top:40vh">Đang kết nối…</div>';
    auth.getRedirectResult().catch(e => toast(fbMsg(e)));
    auth.onAuthStateChanged(async u => {
      if (!u) { if (!started) loginScreen(); return; }
      if (started) return;
      fbUser = u; user = 'fb' + u.uid; uname = u.displayName || u.email; localStorage.setItem('hsk_session', user);
      try { await pullAll(); } catch (e) { toast('Chưa đồng bộ được: ' + fbMsg(e)); }
      startApp();
    });
  } else loginScreen();
})();
