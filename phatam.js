// phatam.js – tab Phát âm: Học phiên âm, Nghe chọn thanh, Cặp dễ nhầm + nạp audio cô Hà Ninh
(function () {
  const A = window.App, C = window.Core, $ = s => document.querySelector(s), esc = A.esc;
  const sec = $('#pa');
  const AUDIO_KEY = 'hsk_audio_hn';
  let clips = null, audioState = 'chưa tải';
  try { const c = JSON.parse(localStorage.getItem(AUDIO_KEY) || 'null'); if (c && c.clips) { clips = c.clips; audioState = 'ok'; } } catch (e) {}

  // ---------- AUDIO ----------
  async function fetchAudio() {
    if (clips || !A.getUser() || !A.getDb()) return;
    try {
      const d = await A.getDb().collection('shared').doc('audio_hn').get();
      if (d.exists && d.data().clips) { clips = d.data().clips; audioState = 'ok'; try { localStorage.setItem(AUDIO_KEY, JSON.stringify({ clips, t: d.data().t || 0 })); } catch (e) {} }
      else audioState = 'chưa nạp';
    } catch (e) { audioState = e.code === 'permission-denied' ? 'không có quyền' : 'lỗi tải'; }
  }
  const FALLBACK = { init_b: '播', init_p: '坡', init_m: '摸', init_f: '佛', init_d: '得', init_t: '特', init_n: '呢', init_l: '乐', init_g: '哥', init_k: '科', init_h: '喝' };
  const TONE_CH = { a: ['阿', '啊', '啊', '啊'], o: ['噢', '哦', '哦', '哦'], e: ['婀', '鹅', '恶', '饿'], i: ['衣', '移', '椅', '意'], u: ['乌', '无', '五', '物'], v: ['迂', '鱼', '雨', '玉'] };
  let player = null;
  function play(au) {
    if (!au) return;
    if (au.startsWith('hn:')) {
      const id = au.slice(3);
      if (clips && clips[id]) { if (player) player.pause(); player = new Audio('data:audio/mpeg;base64,' + clips[id]); player.play().catch(() => {}); return; }
      const m = id.match(/^tone_([aoeiuv])([1-4])$/);
      A.speak(m ? TONE_CH[m[1]][+m[2] - 1] : (FALLBACK[id] || ''), 0.7); return;
    }
    if (au.startsWith('tts:')) A.speak(au.slice(4), 0.7);
  }
  const hasClip = au => au && au.startsWith('hn:') && clips && clips[au.slice(3)];

  // ---------- KHUNG TAB ----------
  let sub = 'hoc', group = null;
  function render() {
    fetchAudio().then(() => { if (!sec.hidden && sub === 'hoc' && group) renderGroup(); });
    sec.innerHTML = `<div class="box"><div class="seg">
        <button data-s="hoc" class="${sub === 'hoc' ? 'on' : ''}">📚 Học phiên âm</button>
        <button data-s="thanh" class="${sub === 'thanh' ? 'on' : ''}">👂 Nghe chọn thanh</button>
        <button data-s="cap" class="${sub === 'cap' ? 'on' : ''}">🔀 Cặp dễ nhầm</button></div>
        <div id="paBody"></div></div><div class="box" id="paCard" hidden></div>`;
    sec.querySelectorAll('.seg button').forEach(b => b.onclick = () => { sub = b.dataset.s; render(); });
    if (sub === 'hoc') { group ? renderGroup() : renderGroups(); }
    else if (sub === 'thanh') renderToneQuiz();
    else renderPairQuiz();
  }

  // ---------- HỌC PHIÊN ÂM ----------
  const done = () => A.load('pyDone', {});
  function renderGroups() {
    const D = done();
    $('#paBody').innerHTML = `<div class="hint">Chọn nhóm cần học. ✓ là mục đã học.</div>` + PY_GROUPS.map(g => {
      const items = PY_ITEMS.filter(i => i.g === g.id), n = items.filter(i => D[i.py]).length;
      return `<button class="grp" data-g="${g.id}"><b>${esc(g.name)}</b><small>${n}/${items.length} mục</small></button>`;
    }).join('');
    $('#paBody').querySelectorAll('.grp').forEach(b => b.onclick = () => { group = b.dataset.g; renderGroup(); });
    $('#paCard').hidden = true;
  }
  function renderGroup() {
    const g = PY_GROUPS.find(x => x.id === group), D = done(), items = PY_ITEMS.filter(i => i.g === group);
    $('#paBody').innerHTML = `<button class="btn" id="paBack">← Các nhóm</button> <b>${esc(g.name)}</b>
      <div class="pyitems">${items.map((it, i) => `<button class="pyi${D[it.py] ? ' done' : ''}" data-i="${i}">${esc(it.py)}${D[it.py] ? ' ✓' : ''}</button>`).join('')}</div>`;
    $('#paBack').onclick = () => { group = null; renderGroups(); };
    $('#paBody').querySelectorAll('.pyi').forEach(b => b.onclick = () => openItem(items[+b.dataset.i]));
  }
  function openItem(it) {
    const card = $('#paCard'); card.hidden = false;
    const src = hasClip(it.au) ? '<span class="tag">giọng cô Hà Ninh</span>' : '<span class="tag gray">giọng đọc của máy</span>';
    card.innerHTML = `<div class="pybig">${esc(it.py)}</div>
      <div style="text-align:center"><button class="btn pri" style="width:auto" id="pyPlay">🔊 Nghe mẫu</button> ${src}</div>
      ${it.tones ? `<div class="hint">Nghe thanh này trên 6 vận mẫu đơn:</div><div class="row" style="justify-content:center">${it.tones.map((t, k) => `<button class="btn" data-t="${k}">${'aoeiuü'[k]}</button>`).join('')}</div>` : ''}
      <div class="pyd"><b>Cách đọc:</b> ${esc(it.d)}</div>
      <div class="pye"><b>Lỗi người Việt hay mắc:</b> ${esc(it.e)}</div>
      <div class="ph">Đọc 3 từ sau</div>
      ${it.w.map((w, k) => `<div class="pyw"><div><b class="zh">${esc(w[0])}</b> <i>${esc(w[1])}</i> – ${esc(w[2])}</div>
        <div><button class="mini" data-say="${k}">🔊</button><button class="btn" data-pr="${k}">🎙 Đọc & chấm</button></div><div class="prbox" id="pr${k}"></div></div>`).join('')}
      <button class="btn pri" id="pyDone">✓ Đã học xong mục này</button>`;
    $('#pyPlay').onclick = () => play(it.au);
    card.querySelectorAll('[data-t]').forEach(b => b.onclick = () => play(it.tones[+b.dataset.t]));
    card.querySelectorAll('[data-say]').forEach(b => b.onclick = () => A.speak(it.w[+b.dataset.say][0], 0.7));
    card.querySelectorAll('[data-pr]').forEach(b => b.onclick = () => {
      const k = +b.dataset.pr, w = A.WORDS[it.w[k][0]] || { h: it.w[k][0], p: it.w[k][1], m: it.w[k][2] };
      A.mountPractice(document.getElementById('pr' + k), w);
    });
    $('#pyDone').onclick = () => { const D = done(); D[it.py] = Date.now(); A.save('pyDone', D); A.toast('Đã đánh dấu: ' + it.py); renderGroup(); card.scrollIntoView({ behavior: 'smooth' }); };
    play(it.au);
    card.scrollIntoView({ behavior: 'smooth' });
  }

  // ---------- NGHE CHỌN THANH ----------
  function tonePool() {
    const pool = [];
    if (clips) 'aoeiuv'.split('').forEach(v => [1, 2, 3, 4].forEach(t => { if (clips[`tone_${v}${t}`]) pool.push({ au: `hn:tone_${v}${t}`, t, label: ({ a: 'āáǎà', o: 'ōóǒò', e: 'ēéěè', i: 'īíǐì', u: 'ūúǔù', v: 'ǖǘǚǜ' })[v][t - 1] }); }));
    const seen = new Set();
    PY_ITEMS.concat(PY_PAIRS.map(p => ({ w: p.w }))).forEach(it => it.w.forEach(w => {
      if (seen.has(w[0]) || C.cjkCount(w[0]) !== 1) return; seen.add(w[0]);
      const s = C.parsePinyin(w[1], 1); if (s && s[0].t >= 1 && s[0].t <= 4) pool.push({ au: 'tts:' + w[0], t: s[0].t, label: `${w[0]} ${w[1]} – ${w[2]}`, w: { h: w[0], p: w[1], m: w[2] } });
    }));
    return pool;
  }
  function renderToneQuiz() {
    $('#paBody').innerHTML = `<div class="hint">Máy đọc 1 âm tiết, anh chọn thanh nghe được. Mỗi lượt 10 câu. ${clips ? 'Có xen giọng cô Hà Ninh.' : ''}</div><button class="btn pri" id="tqStart">Bắt đầu</button>`;
    $('#tqStart').onclick = () => runQuiz('thanh');
  }
  function renderPairQuiz() {
    const names = [...new Set(PY_PAIRS.map(p => p.name))];
    $('#paBody').innerHTML = `<div class="hint">Máy đọc 1 từ, anh chọn phiên âm đúng. Mỗi lượt 10 câu.</div>
      <label>Luyện cặp</label><select id="pqSel"><option value="">Tất cả các cặp</option>${names.map(n => `<option>${esc(n)}</option>`).join('')}</select>
      <button class="btn pri" id="pqStart">Bắt đầu</button>`;
    $('#pqStart').onclick = () => runQuiz('cap', $('#pqSel').value);
  }
  function runQuiz(kind, filter) {
    let qs = [];
    if (kind === 'thanh') { const pool = tonePool().sort(() => Math.random() - 0.5); qs = pool.slice(0, 10).map(q => ({ au: q.au, ans: String(q.t), opts: ['1', '2', '3', '4'], label: q.label, w: q.w })); }
    else {
      const ps = PY_PAIRS.filter(p => !filter || p.name === filter);
      for (let i = 0; i < 10; i++) { const p = ps[Math.floor(Math.random() * ps.length)], t = p.w[Math.floor(Math.random() * p.w.length)]; qs.push({ au: 'tts:' + t[0], ans: t[1], opts: p.w.map(x => x[1]).sort(() => Math.random() - 0.5), label: `${t[0]} ${t[1]} – ${t[2]}`, w: { h: t[0], p: t[1], m: t[2] }, pair: p }); }
    }
    let i = 0, right = 0; const wrong = [], card = $('#paCard'); card.hidden = false;
    const TL = { '1': 'Thanh 1 ¯', '2': 'Thanh 2 ´', '3': 'Thanh 3 ˇ', '4': 'Thanh 4 `' };
    function ask() {
      if (i >= qs.length) {
        card.innerHTML = `<div class="score ${right >= 8 ? 'ok' : right >= 6 ? 'mid' : 'bad'}">${right}/${qs.length}</div>
          ${wrong.length ? '<div class="ph">Câu sai</div>' + wrong.map(q => `<div class="tip">• ${esc(q.label)} <button class="mini" data-au="${esc(q.au)}">🔊</button></div>`).join('') : '<div class="ok" style="text-align:center">Đúng hết! 🎉</div>'}
          <button class="btn pri" id="qAgain">Làm lượt mới</button>`;
        card.querySelectorAll('[data-au]').forEach(b => b.onclick = () => play(b.dataset.au));
        $('#qAgain').onclick = () => runQuiz(kind, filter);
        return;
      }
      const q = qs[i];
      card.innerHTML = `<div class="left">Câu ${i + 1}/${qs.length}</div><div style="text-align:center"><button class="btn pri" style="width:auto" id="qPlay">🔊 Nghe lại</button></div>
        <div class="opts">${q.opts.map(o => `<button class="opt" data-o="${esc(o)}">${kind === 'thanh' ? TL[o] : esc(o)}</button>`).join('')}</div><div id="qAfter"></div>`;
      $('#qPlay').onclick = () => play(q.au); play(q.au);
      card.querySelectorAll('.opt').forEach(b => b.onclick = () => {
        const ok = b.dataset.o === q.ans;
        card.querySelectorAll('.opt').forEach(x => { x.disabled = true; if (x.dataset.o === q.ans) x.classList.add('right'); });
        if (ok) right++; else { b.classList.add('wrong'); wrong.push(q); if (q.w) A.logError(q.w, 'nghe', kind === 'thanh' ? `nghe thanh ${q.ans} thành thanh ${b.dataset.o}` : `nghe ${q.ans} thành ${b.dataset.o}`); }
        $('#qAfter').innerHTML = `<div class="verdict ${ok ? 'ok' : 'bad'}">${ok ? '✔ Đúng' : '✘ Sai'} – ${esc(q.label)}</div><button class="btn pri" id="qNext">Câu tiếp</button>`;
        $('#qNext').onclick = () => { i++; ask(); };
      });
    }
    ask(); card.scrollIntoView({ behavior: 'smooth' });
  }

  // ---------- CÀI ĐẶT: NẠP AUDIO ----------
  function settings() {
    const box = $('#audioBox'); if (!box) return;
    const u = A.getUser();
    fetchAudio().then(() => {
      const n = clips ? Object.keys(clips).length : 0;
      box.innerHTML = `<b>Audio phát âm cô Hà Ninh</b>
        <div class="hint">${n ? `✔ Đã có ${n} âm trên máy này` : `Chưa có audio (${esc(audioState)})`}${u ? ` · Email đăng nhập: <b>${esc(u.email || '')}</b>` : ''}</div>
        ${u ? `<label class="btn">⤴ Nạp audio (file audio-hanoi-bai1.json)<input type="file" id="audioFile" accept=".json" hidden></label>
        <button class="btn" id="audioReload">↻ Tải lại audio từ mây</button>` : '<div class="hint">Cần đăng nhập tài khoản đồng bộ để dùng audio.</div>'}`;
      const f = $('#audioFile');
      if (f) f.onchange = async e => {
        try {
          const d = JSON.parse(await e.target.files[0].text()); if (!d.clips) throw new Error('File không đúng');
          A.toast('Đang nạp audio lên…');
          await A.getDb().collection('shared').doc('audio_hn').set({ clips: d.clips, source: d.source || '', t: Date.now() });
          clips = d.clips; audioState = 'ok'; localStorage.setItem(AUDIO_KEY, JSON.stringify({ clips, t: Date.now() }));
          A.toast(`Đã nạp ${Object.keys(clips).length} âm – mọi máy đăng nhập đều nghe được`); settings();
        } catch (er) { A.toast(er.code === 'permission-denied' ? 'Tài khoản này không có quyền nạp audio (xem quy tắc Firebase)' : 'Lỗi: ' + er.message); }
      };
      const r = $('#audioReload'); if (r) r.onclick = () => { clips = null; localStorage.removeItem(AUDIO_KEY); settings(); };
    });
  }

  window.PA = { render, settings, play };
})();
