/*! Yimei 工地手帳 © 2026 Yimei. All rights reserved. */
/* 查驗照片紀錄表：現場拍照或選照片，直接產生 Excel（品質自主檢查紀錄表＋施工照片紀錄表） */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const h = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const LAST = 'yimei-photos-project';
  const MAX_EDGE = 1600;
  function toast(msg, ms) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), ms || 2600);
  }

  // ---------- 存在裝置的 IndexedDB：recs＝每次查驗、pics＝照片 ----------
  const dbp = new Promise((ok, no) => {
    const q = indexedDB.open('yimei-photos', 1);
    q.onupgradeneeded = () => { q.result.createObjectStore('recs', { keyPath: 'id' }); q.result.createObjectStore('pics', { keyPath: 'id' }); };
    q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error);
  });
  async function tx(stores, mode, fn) {
    const db = await dbp;
    return new Promise((ok, no) => {
      const t = db.transaction(stores, mode), r = fn(t);
      t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error || new Error('存檔失敗'));
    });
  }
  const getPic = id => tx('pics', 'readonly', t => t.objectStore('pics').get(id));
  const failed = e => toast(e && e.name === 'QuotaExceededError' ? '手機空間不夠，沒有存到。請刪掉舊的查驗再試' : '沒有存到，請再試一次', 5000);
  const save = () => { rec.updated = Date.now(); return tx('recs', 'readwrite', t => t.objectStore('recs').put(rec)).catch(failed); };

  let rec = null;
  const urls = new Map();
  const picUrl = p => { if (!urls.has(p.id)) urls.set(p.id, URL.createObjectURL(new Blob([p.buf], { type: 'image/jpeg' }))); return urls.get(p.id); };

  const blank = () => ({
    id: uid(), project: localStorage.getItem(LAST) || '', name: '', date: ymd(new Date()), loc: '', formNo: '', result: '',
    timed: true, start: '', end: '', pics: [],
    checks: [{ label: '施作位置', need: '是否正確?', real: '' }, { label: '滿水測試', need: '1 hr', real: '' }, { label: '管徑尺寸', need: '', real: '' }],
  });

  // ---------- 首頁：查驗清單 ----------
  async function showHome() {
    rec = null;
    $('#edit').hidden = true; $('#home').hidden = false;
    $('#back').textContent = '‹ 首頁';
    const all = (await tx('recs', 'readonly', t => t.objectStore('recs').getAll())).sort((a, b) => b.updated - a.updated);
    const thumbs = await Promise.all(all.map(r => r.pics[0] ? getPic(r.pics[0].id) : null));
    $('#list').innerHTML = all.map((r, i) => `<button type="button" class="card rec" data-id="${r.id}">
      ${thumbs[i] ? `<img src="${picUrl(thumbs[i])}" alt="" />` : '<span class="noimg"></span>'}
      <span><b>${h(r.name || '（還沒填品名）')}</b><small>${h(PhoXlsx.dotDate(r.date))}・${h(r.loc || '沒填位置')}・${r.pics.length} 張照片</small></span></button>`).join('')
      || '<div class="card empty">還沒有紀錄。按上面的「新增一次查驗」，就可以開始拍照。</div>';
    scrollTo(0, 0);
  }
  $('#list').addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) location.hash = b.dataset.id; });
  $('#btnNew').onclick = async () => { rec = blank(); await save(); location.hash = rec.id; };

  // ---------- 填寫 ----------
  async function open(id) {
    rec = await tx('recs', 'readonly', t => t.objectStore('recs').get(id));
    if (!rec) { location.hash = ''; return; }
    $('#home').hidden = true; $('#edit').hidden = false;
    $('#back').textContent = '‹ 清單';
    document.querySelectorAll('[data-f]').forEach(el => { if (el.type === 'checkbox') el.checked = rec[el.dataset.f]; else el.value = rec[el.dataset.f]; });
    drawChecks(); drawTimes(); await drawPics();
    scrollTo(0, 0);
  }
  $('#edit').addEventListener('input', e => {
    const el = e.target, f = el.dataset.f;
    if (f) {
      rec[f] = el.type === 'checkbox' ? el.checked : el.value;
      if (f === 'project') localStorage.setItem(LAST, el.value);
      if (f === 'loc') document.querySelectorAll('[data-loc]').forEach(x => { x.placeholder = el.value || '位置'; });
      drawTimes();
    } else if (el.dataset.ck) rec.checks[el.closest('.ck').dataset.i][el.dataset.ck] = el.value;
    else if (el.dataset.loc) rec.pics.find(p => p.id === el.dataset.loc).loc = el.value;
    else return;
    save();
  });

  function drawTimes() {
    $('#times').hidden = !rec.timed;
    const ok = rec.timed && rec.start && rec.end;
    $('#dur').hidden = !ok;
    if (!ok) return;
    const m = t => { const [a, b] = t.split(':').map(Number); return a * 60 + b; };
    const d = (m(rec.end) - m(rec.start) + 1440) % 1440;
    $('#dur').textContent = `共 ${Math.floor(d / 60)} 小時 ${d % 60} 分鐘` + (m(rec.end) < m(rec.start) ? '（結束比開始早，以跨到隔天計算，請確認時間）' : '');
  }
  document.querySelectorAll('[data-now]').forEach(b => b.onclick = () => {
    const d = new Date(), f = b.dataset.now;
    rec[f] = $(`[data-f=${f}]`).value = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    drawTimes(); save();
  });

  function drawChecks() {
    $('#checks').innerHTML = rec.checks.map((c, i) => `<div class="ck" data-i="${i}">
      <div class="top"><input data-ck="label" value="${h(c.label)}" placeholder="項目名稱" aria-label="項目名稱" /><button type="button" class="btn danger" data-rm aria-label="刪除這個項目">✕</button></div>
      <label>需求（標準）<input data-ck="need" value="${h(c.need)}" /></label>
      <label>實際（抽驗值）<input data-ck="real" value="${h(c.real)}" /></label>
      <button type="button" class="btn same" data-same>實際跟需求一樣</button></div>`).join('');
  }
  $('#checks').addEventListener('click', e => {
    const box = e.target.closest('.ck'); if (!box) return;
    const i = +box.dataset.i;
    if (e.target.closest('[data-rm]')) rec.checks.splice(i, 1);
    else if (e.target.closest('[data-same]')) rec.checks[i].real = rec.checks[i].need;
    else return;
    drawChecks(); save();
  });
  $('#btnAddCheck').onclick = () => { rec.checks.push({ label: '', need: '', real: '' }); drawChecks(); save(); $('#checks').lastElementChild.querySelector('input').focus(); };

  // ---------- 照片 ----------
  $('#btnCam').onclick = () => $('#cam').click();
  $('#btnPick').onclick = () => $('#pick').click();
  $('#cam').onchange = $('#pick').onchange = async e => {
    const files = [...e.target.files]; e.target.value = '';
    if (!files.length) return;
    const target = rec; let bad = 0, n = 0;
    // 一次選很多張時照拍攝先後排，跟相簿順序一致
    files.sort((a, b) => a.lastModified - b.lastModified || a.name.localeCompare(b.name, 'en', { numeric: true }));
    for (const f of files) {
      toast(`處理照片 ${++n}／${files.length}…`, 20000);
      let p;
      try { p = await shrink(f); } catch (err) { bad++; continue; }
      p.id = uid();
      target.pics.push({ id: p.id, w: p.w, h: p.h, loc: '' });
      target.updated = Date.now();
      try { await tx(['pics', 'recs'], 'readwrite', t => { t.objectStore('pics').put({ id: p.id, buf: p.buf }); t.objectStore('recs').put(target); }); }
      catch (err) { target.pics.pop(); failed(err); if (rec === target) await drawPics(); return; }
    }
    if (rec === target) await drawPics();
    toast(bad ? `有 ${bad} 張讀不到（可能是手機不支援的格式），其他 ${files.length - bad} 張已加入` : `已加入 ${files.length} 張照片`, bad ? 5000 : 2600);
  };
  // 縮到長邊 1600，Excel 才不會太大；瀏覽器會自動依手機方向轉正
  async function shrink(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = url; await img.decode();
      const s = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('toBlob')), 'image/jpeg', 0.86));
      return { w: c.width, h: c.height, buf: await blob.arrayBuffer() };
    } finally { URL.revokeObjectURL(url); }
  }
  async function drawPics() {
    const r = rec, data = await Promise.all(r.pics.map(p => getPic(p.id)));
    if (rec !== r) return;
    $('#count').textContent = r.pics.length ? `${r.pics.length} 張，印出來 ${Math.ceil(r.pics.length / 3)} 頁` : '';
    $('#pics').innerHTML = r.pics.map((p, i) => `<div class="pic"><img src="${picUrl(data[i])}" alt="第 ${i + 1} 張照片" />
      <div class="side"><input data-loc="${p.id}" value="${h(p.loc)}" placeholder="${h(r.loc || '位置')}" aria-label="第 ${i + 1} 張的位置（不填就用上面的位置）" />
      <div class="act" data-i="${i}"><span>第 ${i + 1} 張</span><button type="button" class="btn" data-mv="-1" aria-label="往前移" ${i ? '' : 'disabled'}>↑</button>
      <button type="button" class="btn" data-mv="1" aria-label="往後移" ${i < r.pics.length - 1 ? '' : 'disabled'}>↓</button><button type="button" class="btn danger" data-del aria-label="刪除照片">✕</button></div></div></div>`).join('');
  }
  $('#pics').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    const i = +b.closest('.act').dataset.i;
    if (b.dataset.mv) { const [p] = rec.pics.splice(i, 1); rec.pics.splice(i + +b.dataset.mv, 0, p); await save(); }
    else {
      if (!confirm(`刪除第 ${i + 1} 張照片？`)) return;
      const [p] = rec.pics.splice(i, 1);
      await save(); await tx('pics', 'readwrite', t => t.objectStore('pics').delete(p.id));
    }
    drawPics();
  });

  // ---------- 複製、刪除 ----------
  $('#btnDup').onclick = async () => {
    const n = { ...blank(), project: rec.project, name: rec.name, loc: rec.loc, timed: rec.timed, checks: rec.checks.map(c => ({ ...c, real: '' })) };
    rec = n; await save(); location.hash = n.id;
    toast('已複製品名和需求；照片、時間、實際值是空白的');
  };
  $('#btnDel').onclick = async () => {
    if (!confirm(`刪除「${rec.name || '這次查驗'}」和 ${rec.pics.length} 張照片？刪了就找不回來。`)) return;
    const r = rec;
    await tx(['recs', 'pics'], 'readwrite', t => { t.objectStore('recs').delete(r.id); r.pics.forEach(p => t.objectStore('pics').delete(p.id)); });
    location.hash = '';
  };

  // ---------- 產生 Excel ----------
  let file = null;
  $('#btnMake').onclick = async () => {
    const miss = [['project', '工程名稱'], ['name', '查驗品名'], ['date', '日期']].find(([f]) => !rec[f].trim());
    if (miss) { toast(`請先填「${miss[1]}」`); $(`[data-f=${miss[0]}]`).focus(); return; }
    if (!rec.pics.length && !confirm('還沒有照片，要先產生空白的表嗎？')) return;
    const btn = $('#btnMake'); btn.disabled = true;
    try {
      const data = await Promise.all(rec.pics.map(p => getPic(p.id)));
      const blob = PhoXlsx.build(rec, rec.pics.map((p, i) => ({ ...p, buf: data[i].buf })));
      const [y, m, d] = rec.date.split('-');
      file = new File([blob], `${y - 1911}${m}${d}-${rec.name.replace(/[\\/:*?"<>|\r\n]/g, '_')}.xlsx`, { type: blob.type });
      $('#doneInfo').textContent = `${file.name}（${rec.pics.length} 張照片，${(file.size / 1048576).toFixed(1)} MB）`;
      const can = !!(navigator.canShare && navigator.canShare({ files: [file] }));
      $('#btnShare').hidden = !can; $('#shareHint').hidden = can || !/Android|iPhone|iPad/.test(navigator.userAgent);
      $('#done').showModal();
    } catch (e) { console.error(e); toast('Excel 沒有做成功，請再按一次', 5000); }
    btn.disabled = false;
  };
  $('#btnShare').onclick = () => navigator.share({ files: [file] }).catch(e => { if (e.name !== 'AbortError') toast('沒有分享成功，請改按「存到這台裝置」', 4000); });
  $('#btnSave').onclick = () => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };
  $('#btnClose').onclick = () => $('#done').close();

  // ---------- 開始 ----------
  $('#back').onclick = e => { if (rec) { e.preventDefault(); location.hash = ''; } };
  const route = () => { const id = location.hash.slice(1); return (id ? open(id) : showHome()).catch(e => { console.error(e); toast('讀不到資料，請把頁面關掉再開一次', 6000); }); };
  addEventListener('hashchange', route);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  route();
})();
