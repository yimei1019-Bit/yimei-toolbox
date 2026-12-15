/*! Yimei 工地手帳 © 2026 Yimei. All rights reserved. */
/* 工作日程紀錄：每天上午／下午工作行程，可搜尋、看月曆、匯入／匯出 Excel（與原本「工作表日程紀錄」格式相同） */
(function () {
  'use strict';

  const KEY = 'yimei-schedule-v1';
  const WD = '日一二三四五六';
  const MORNING = '晨會簡報-今日工作重點與近期宣導事項-今日工作任務安排';
  const PM_UPDATE = '每日工作表日程紀錄更新(下午)';
  const EXTRA = [['people', '共同參與人員'], ['vendor', '參與廠商'], ['progress', '工作進度確認'], ['note', '備註說明'], ['event', '事件標記'], ['inspect', '重要排程(查驗)']];
  const FIELDS = ['am', 'pm', ...EXTRA.map(x => x[0])];

  // 第一次打開時放一筆範例（取自原本 Excel 的格式）
  const SAMPLE = {
    '2026-12-14': {
      card: '正常', sample: true,
      am: '1.C棟戶內冷氣排水管修改。\n2.D棟戶內冷氣排水管修改。\n3.H棟戶內冷氣排水管修改。\n4.F棟戶內冷氣排水管修改。',
      pm: '5.C棟戶內冷氣排水管修改。\n6.D棟戶內冷氣排水管修改。\n7.H棟戶內冷氣排水管修改。\n8.F棟戶內冷氣排水管修改。',
    },
  };

  // ---------- 資料 ----------
  let db;
  try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) { db = null; }
  if (!db || typeof db !== 'object' || !db.days) { db = { days: SAMPLE }; save(); }
  function save() { localStorage.setItem(KEY, JSON.stringify(db)); }
  // 還沒匯出過的日期 → 第一次更動的時間（給備份提醒用）
  if (!db.pending) {
    db.pending = {};
    Object.keys(db.days).forEach(k => { if (!db.days[k].sample) db.pending[k] = Date.now(); });
    save();
  }
  const sortedDates = () => Object.keys(db.days).sort();

  // ---------- 小工具 ----------
  const $ = s => document.querySelector(s);
  const h = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const wd = s => WD.charAt(parseYmd(s).getDay());
  const slash = s => s.replace(/-/g, '/');
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600);
  }

  // ---------- 自動編號 ----------
  const NUM = /^\s*(\d{1,2})\s*[.、．]\s*/;
  const UNIT = /^\s*\d+\.\d+\s*(吋|英吋|"|mm|cm|m|米|公尺|公分|公厘|kg|噸|hp|kw|坪)/i;
  const OFF = /^(今日|今天|本日|上午|下午)?(無|沒有?|未)[^\n]*(出工|施工|工班|人員)|^(休假|停工|放假|颱風假)/;
  const toLines = t => String(t || '').split('\n').map(x => x.trim()).filter(Boolean);
  // 拿掉編號。stored＝已存的內容（編號連續就一定是編號）；
  // 使用者剛打的內容，單獨一行「1.5吋管…」要當成尺寸，不能把 1. 拿掉
  let shown = new Set();
  function showLines(text) { const ls = stripNum(text, true); ls.forEach(l => shown.add(l)); return ls.join('\n'); }
  function stripNum(text, stored) {
    const ls = toLines(text);
    const ns = ls.map(l => (l.match(NUM) || [])[1]);
    const seq = ns.length > 0 && ns.every((n, i) => n && (i === 0 || +n === +ns[i - 1] + 1));
    const sure = seq && (stored || ls.length > 1);
    return ls.map(l => {
      // 畫面帶進來時已經拿掉過編號的，不能再拿一次（例如「2、3F排水管」）
      if (!stored && shown.has(l)) return l;
      if (!sure && (UNIT.test(l) || /^\d+\s*、\s*\d/.test(l))) return l;
      return l.replace(NUM, '') || l;
    });
  }
  function numberDay(am, pm) {
    let n = 0;
    const go = ls => (ls.length === 1 && OFF.test(ls[0]) ? ls[0] : ls.map(l => `${++n}.${l}`).join('\n'));
    const a = go(am);
    return { am: a, pm: go(pm) };
  }

  // ---------- 畫面狀態 ----------
  const today = ymd(new Date());
  let view = 'list';
  let month = 'all';
  let calMonth = today.slice(0, 7);
  let editing = null;

  function fillMonths() {
    const ms = [...new Set(sortedDates().map(d => d.slice(0, 7)))].reverse();
    const sel = $('#month');
    sel.innerHTML = '<option value="all">全部月份</option>' + ms.map(m => `<option value="${m}">${m.replace('-', ' 年 ').replace(/ 0?(\d+)$/, ' $1')} 月</option>`).join('');
    if (month !== 'all' && !ms.includes(month)) month = 'all';
    sel.value = month;
  }

  function matches(date, q) {
    if (!q) return true;
    const d = db.days[date];
    const hay = [date, slash(date), '星期' + wd(date), d.card, ...FIELDS.map(f => d[f])].join('\n').toLowerCase();
    return q.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w));
  }
  function visibleDates() {
    const q = $('#q').value.trim();
    return sortedDates().filter(d => (month === 'all' || d.startsWith(month)) && matches(d, q));
  }

  function mark(text, q) {
    let s = h(text);
    q.split(/\s+/).filter(Boolean).forEach(w => {
      const re = new RegExp(h(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
      s = s.replace(re, m => `<mark>${m}</mark>`);
    });
    return s;
  }

  function render() {
    fillMonths();
    const list = visibleDates();
    const total = sortedDates().length;
    $('#stat').textContent = total ? `共 ${total} 天紀錄${list.length !== total ? `，目前顯示 ${list.length} 天` : ''}・點一天可以看完整內容` : '還沒有紀錄';
    renderToday();
    renderRemind();
    $('#btnExport').textContent = month === 'all' ? '📤 匯出 Excel' : `📤 匯出 ${+month.slice(5)} 月`;
    document.querySelectorAll('.seg button').forEach(b => b.classList.toggle('on', b.dataset.view === view));
    if (view === 'list') renderList(list); else renderCal();
  }

  // 一天的內容（列表、今天卡片、查看視窗共用）
  function dayBody(date, q, full) {
      const d = db.days[date];
      const tags = [];
      if (d.sample) tags.push('<span class="tag">範例</span>');
      if (d.card && d.card !== '正常') tags.push(`<span class="tag bad">刷卡${h(d.card)}</span>`);
      if (d.event) tags.push(`<span class="tag ev">${mark(d.event, q)}</span>`);
      if (d.inspect) tags.push(`<span class="tag ins">查驗：${mark(d.inspect, q)}</span>`);
      if (full && d.card && d.card === '正常') tags.push('<span class="tag">刷卡正常</span>');
      const extra = EXTRA.filter(([k]) => k !== 'event' && k !== 'inspect' && d[k])
        .map(([k, n]) => `<div class="ex"><b>${n}</b>${mark(d[k], q)}</div>`).join('');
      return `${tags.length ? `<div class="tags">${tags.join('')}</div>` : ''}
        <div class="half"><b>上午</b><p>${d.am ? mark(d.am, q) : '<span class="muted">—</span>'}</p></div>
        <div class="half"><b>下午</b><p>${d.pm ? mark(d.pm, q) : '<span class="muted">—</span>'}</p></div>
        ${extra}`;
  }
  const dayTitle = date => `${+date.slice(5, 7)}/${+date.slice(8)}<small>（${wd(date)}）${date.slice(0, 4)}</small>`;

  function renderToday() {
    const el = $('#todayCard');
    const label = `今天 ${+today.slice(5, 7)}/${+today.slice(8)}（${wd(today)}）`;
    if (db.days[today]) {
      el.classList.remove('todo');
      el.innerHTML = `<div class="tc-h"><span class="tc-t">${label}<small>現場做了什麼</small></span>
        <button type="button" class="btn primary" data-act="edit-today">✎ 修改今天</button></div>${dayBody(today, '', false)}`;
    } else {
      const p = prevOf(today);
      el.classList.add('todo');
      el.innerHTML = `<div class="tc-t">${label}<small>現場做了什麼？</small></div>
        <button type="button" class="big" data-act="new-today">＋ 記錄今天</button>
        ${p ? `<button type="button" class="btn ghost" data-act="copy-today">⎘ 跟 ${+p.slice(5, 7)}/${+p.slice(8)} 一樣，帶入後再改</button>` : ''}`;
    }
  }

  // ---------- 備份提醒：有紀錄超過 7 天沒匯出 ----------
  const DAY = 864e5;
  function renderRemind() {
    const el = $('#remind'), ks = Object.keys(db.pending);
    const old = ks.length ? Math.min(...ks.map(k => db.pending[k])) : Infinity;
    el.hidden = !(Date.now() - old >= 7 * DAY && Date.now() >= (db.snooze || 0));
    if (el.hidden) return;
    el.innerHTML = `<b>💾 有 ${ks.length} 天的紀錄還沒備份</b>
      <span>已經超過 7 天沒匯出了。手機壞掉或清除瀏覽器資料，紀錄就會不見。</span>
      <div class="row"><button type="button" class="btn primary" data-act="backup">📤 現在匯出</button>
      <button type="button" class="btn ghost" data-act="later">明天再提醒</button></div>`;
  }

  function renderList(list) {
    const q = $('#q').value.trim();
    if (!q) list = list.filter(d => d !== today); // 今天的已經在最上面的卡片
    if (!list.length) { $('#view').innerHTML = `<div class="card empty">${q ? '找不到符合的紀錄' : '還沒有過去的紀錄'}</div>`; return; }
    $('#view').innerHTML = list.slice().reverse().map(date => `<article class="card day${date === today ? ' today' : ''}" data-date="${date}" tabindex="0">
        <header><span class="dt">${dayTitle(date)}</span><span class="more">查看 ›</span></header>
        ${dayBody(date, q, false)}
      </article>`).join('');
  }

  // ---------- 查看（只看，不改） ----------
  const see = $('#see');
  let seeing = null;
  function openView(date) {
    seeing = date;
    $('#seeTitle').innerHTML = dayTitle(date);
    $('#seeBody').innerHTML = dayBody(date, $('#q').value.trim(), true);
    see.showModal();
  }
  $('#seeClose').onclick = () => see.close();
  $('#seeEdit').onclick = () => { see.close(); openEdit(seeing, false); };
  see.addEventListener('click', e => { if (e.target === see) see.close(); });

  function renderCal() {
    const [y, m] = calMonth.split('-').map(Number);
    const first = new Date(y, m - 1, 1), days = new Date(y, m, 0).getDate();
    const q = $('#q').value.trim();
    let cells = '';
    for (let i = 0; i < first.getDay(); i++) cells += '<div class="cd pad"></div>';
    for (let d = 1; d <= days; d++) {
      const key = `${y}-${pad(m)}-${pad(d)}`, rec = db.days[key];
      const dow = new Date(y, m - 1, d).getDay();
      const hit = rec && q && matches(key, q);
      const first = rec ? (rec.am || rec.pm || '').split('\n')[0].replace(/^\d+[.、．]\s*/, '') : '';
      cells += `<button type="button" class="cd${rec ? ' has' : ''}${hit ? ' hit' : ''}${key === today ? ' today' : ''}${dow === 0 || dow === 6 ? ' we' : ''}" data-date="${key}">
        <span class="n">${d}</span>${rec ? `<span class="s">${h(first)}</span>` : ''}${rec && rec.inspect ? '<i class="dot"></i>' : ''}</button>`;
    }
    $('#view').innerHTML = `<div class="card cal">
      <div class="cal-h"><button type="button" class="btn ghost" data-cal="-1">‹</button><b>${y} 年 ${m} 月</b><button type="button" class="btn ghost" data-cal="1">›</button></div>
      <div class="cal-g">${[...WD].map(w => `<div class="wh">${w}</div>`).join('')}${cells}</div>
      <p class="hint">點有紀錄的日期可以查看；點空白日期可以補登；紫點＝有查驗排程</p></div>`;
  }

  // ---------- 編輯 ----------
  const dlg = $('#dlg'), form = $('#form');
  function openEdit(date, isNew) {
    editing = isNew ? null : date;
    const d = (!isNew && db.days[date]) || {};
    form.date.value = date;
    form.card.value = d.card || '正常';
    FIELDS.forEach(f => { form[f].value = d[f] || ''; });
    shown = new Set();
    form.am.value = showLines(d.am);
    form.pm.value = showLines(d.pm);
    $('#more').open = EXTRA.some(([k]) => d[k]) || (d.card && d.card !== '正常');
    $('#dlgTitle').textContent = isNew ? (date === today ? '記錄今天' : '補登紀錄') : `修改 ${slash(date)}（${wd(date)}）`;
    $('#btnDel').hidden = isNew;
    dlg.showModal();
  }
  function prevOf(date) { return sortedDates().filter(d => d < date).pop(); }

  form.addEventListener('submit', e => {
    e.preventDefault();
    const date = form.date.value;
    if (!date) { toast('請選日期'); return; }
    if (date !== editing && db.days[date] && !confirm(`${slash(date)} 已經有紀錄了，要覆蓋嗎？`)) return;
    const rec = { card: form.card.value };
    FIELDS.forEach(f => { const v = form[f].value.replace(/\s+$/, ''); if (v) rec[f] = v; });
    const nd = numberDay(stripNum(form.am.value), stripNum(form.pm.value));
    ['am', 'pm'].forEach(f => { if (nd[f]) rec[f] = nd[f]; else delete rec[f]; });
    if (editing && editing !== date) { delete db.days[editing]; delete db.pending[editing]; }
    db.days[date] = rec;
    db.pending[date] = db.pending[date] || Date.now();
    save(); dlg.close();
    if (month !== 'all' && !date.startsWith(month)) month = date.slice(0, 7);
    render(); toast('已儲存');
  });
  $('#btnCancel').onclick = () => dlg.close();
  $('#btnDel').onclick = () => {
    if (!editing || !confirm(`確定刪除 ${slash(editing)} 的紀錄？`)) return;
    delete db.days[editing]; delete db.pending[editing]; save(); dlg.close(); render(); toast('已刪除');
  };
  $('#btnCopyPrev').onclick = () => {
    const p = prevOf(form.date.value || today);
    if (!p) { toast('前面沒有紀錄可以帶入'); return; }
    if ((form.am.value || form.pm.value) && !confirm('上午、下午欄位會被換成前一筆的內容，確定？')) return;
    form.am.value = showLines(db.days[p].am); form.pm.value = showLines(db.days[p].pm);
    toast(`已帶入 ${slash(p)} 的行程`);
  };

  $('#btnSame').onclick = () => {
    if (!form.am.value.trim()) { toast('上午還沒填'); return; }
    if (form.pm.value.trim() && form.pm.value !== form.am.value && !confirm('下午已經有內容，要換成跟上午一樣嗎？')) return;
    form.pm.value = form.am.value;
    toast('下午已填成跟上午一樣');
  };

  // ---------- 匯出 Excel（與原本工作表日程紀錄相同的版面：一天 9 列，08～16 時） ----------
  function exportXlsx(all) {
    const whole = all || month === 'all';
    const dates = sortedDates().filter(d => whole || d.startsWith(month));
    if (!dates.length) { toast('沒有可以匯出的紀錄'); return; }
    const head = ['.', '時段', '數量', '行程種類', '工作項目內容', '共同參與人員', '參與廠商', '工作進度確認', '備註說明', '事件標記', '重要排程(查驗)'];
    const rows = [head.map(v => ({ v, s: 1 }))], merges = [], heights = { 0: 22 };
    const C = (v, s) => ({ v: v == null ? '' : v, s: s || 0 });
    let prev = null;
    dates.forEach(date => {
      if (prev) {
        const gap = [];
        for (let t = parseYmd(prev); ; ) { t.setDate(t.getDate() + 1); const k = ymd(t); if (k >= date) break; gap.push(t.getDay()); }
        if (gap.length) {
          const label = gap.every(x => x === 0 || x === 6) ? (gap.length === 1 ? (gap[0] === 0 ? '禮拜天' : '禮拜六') : '六、日') : '未紀錄';
          rows.push([C(label, 2), ...Array(10).fill(C(''))]);
          merges.push(`A${rows.length}:K${rows.length}`);
        }
      }
      prev = date;
      const d = db.days[date], r0 = rows.length + 1; // 第一列的 Excel 列號
      const blank = () => Array(11).fill(null).map(() => C(''));
      for (let i = 0; i < 9; i++) {
        const r = blank();
        r[1] = C(8 + i, 2);
        if (i === 0) { r[0] = C(`${slash(date)}\n星期(${wd(date)})`, 3); r[2] = C(`昨日\n刷卡\n狀態\n${d.card || '正常'}`, 2); r[3] = C(MORNING); }
        if (i === 1) { r[3] = C('工作行程', 2); r[4] = C(d.am); EXTRA.forEach(([k], j) => { r[5 + j] = C(d[k]); }); }
        if (i === 4) r[3] = C('午休 1200-1300', 2);
        if (i === 5) { r[3] = C('工作行程', 2); r[4] = C(d.pm); }
        if (i === 8) r[8] = C(PM_UPDATE);
        rows.push(r);
      }
      merges.push(`A${r0}:A${r0 + 8}`, `C${r0}:C${r0 + 8}`, `E${r0 + 1}:E${r0 + 3}`, `E${r0 + 5}:E${r0 + 7}`);
      ['F', 'G', 'H', 'J', 'K'].forEach(c => merges.push(`${c}${r0 + 1}:${c}${r0 + 7}`));
      merges.push(`I${r0 + 1}:I${r0 + 7}`);
      const lines = Math.max((d.am || '').split('\n').length, (d.pm || '').split('\n').length);
      if (lines > 3) for (let i = 1; i <= 7; i++) if (i !== 4) heights[r0 + i - 1] = Math.min(60, 15 + (lines - 3) * 5);
    });
    const blob = SchXlsx.build([{ name: dates[0].slice(0, 4), cols: [13, 6, 7, 16, 46, 14, 14, 16, 20, 12, 16], rows, merges, heights }]);
    const name = whole ? `工作表日程紀錄_${dates[0].replace(/-/g, '')}-${dates[dates.length - 1].replace(/-/g, '')}.xlsx` : `工作表日程紀錄_${month.replace('-', '')}.xlsx`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    dates.forEach(d => { delete db.pending[d]; });
    save(); renderRemind();
    toast(`已匯出 ${dates.length} 天`);
  }

  // ---------- 匯入 Excel ----------
  function toDate(v) {
    if (typeof v === 'number' && v > 30000 && v < 80000) { const t = new Date(Math.round((v - 25569) * 864e5)); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`; }
    const m = String(v).match(/(\d{2,4})\s*[\/\-.年]\s*(\d{1,2})\s*[\/\-.月]\s*(\d{1,2})/);
    if (!m) return null;
    let y = +m[1]; if (y < 1000) y += 1911; // 民國年
    const mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return `${y}-${pad(mo)}-${pad(d)}`;
  }
  const clean = v => (v == null ? '' : String(v)).replace(/\r/g, '').replace(/\s+$/, '').replace(/^\s+/, '');
  function addTo(rec, k, v) { v = clean(v); if (!v) return; rec[k] = rec[k] ? (rec[k].split('\n').includes(v) ? rec[k] : rec[k] + '\n' + v) : v; }

  function parseSheet(sh, dups) {
    const out = {};
    const get = (c, r) => sh.cells[c + r];
    let cur = null, half = 'am';
    for (let r = 1; r <= sh.maxRow; r++) {
      const a = get('A', r);
      if (a != null && a !== '') {
        const dt = toDate(a);
        if (dt) {
          if (out[dt]) { dups.add(dt); cur = out[dt]; cur._am = 0; } // 同一個檔案日期重複：內容合併
          else cur = out[dt] = { card: '正常' };
          half = 'am';
        }
        else if (cur && !/^[.．]$/.test(String(a))) cur = null; // 週休二日、禮拜天…等分隔列
      }
      if (!cur) continue;
      const c = clean(get('C', r));
      if (c && /刷卡|狀態/.test(c)) { const m = c.replace(/\s+/g, '').match(/狀態(.+)$/); if (m) cur.card = m[1]; }
      const dd = clean(get('D', r));
      if (dd === '工作行程') { if (cur._am) half = 'pm'; cur._am = 1; }
      if (/^午休/.test(dd)) half = 'pm';
      addTo(cur, half, get('E', r));
      EXTRA.forEach(([k], j) => {
        const v = clean(get(SchXlsx.colName(5 + j), r));
        if (v && !(k === 'note' && v === PM_UPDATE)) addTo(cur, k, v);
      });
    }
    Object.values(out).forEach(o => delete o._am);
    return out;
  }

  async function importFile(file) {
    let sheets;
    try { sheets = await SchXlsx.read(await file.arrayBuffer()); }
    catch (e) { alert('讀不到這個檔案：' + e.message); return; }
    const got = {}, dups = new Set();
    sheets.forEach(sh => Object.assign(got, parseSheet(sh, dups)));
    const keys = Object.keys(got).sort();
    if (!keys.length) { alert('在這個檔案裡找不到日期紀錄。\n請確認 A 欄是日期（例如 2026/07/04），D 欄有「工作行程」、E 欄是工作項目內容。'); return; }
    const dup = keys.filter(k => db.days[k] && !db.days[k].sample);
    let msg = `找到 ${keys.length} 天紀錄（${slash(keys[0])} ～ ${slash(keys[keys.length - 1])}）。`;
    if (dups.size) msg += `\n⚠ Excel 裡有重複的日期：${[...dups].sort().map(k => +k.slice(5, 7) + '/' + +k.slice(8)).join('、')}，同一天的內容已合併，匯入後請檢查。`;
    if (dup.length) msg += `\n其中 ${dup.length} 天這台裝置已經有了，會用 Excel 的內容覆蓋。`;
    if (!confirm(msg + '\n\n要匯入嗎？')) return;
    Object.keys(db.days).forEach(k => { if (db.days[k].sample) delete db.days[k]; }); // 匯入真資料後拿掉範例
    keys.forEach(k => { db.days[k] = got[k]; delete db.pending[k]; }); // Excel 裡就有，不用提醒備份
    save(); month = 'all'; calMonth = keys[keys.length - 1].slice(0, 7); render();
    toast(`已匯入 ${keys.length} 天`);
  }

  // ---------- 事件 ----------
  $('#btnNew').onclick = () => {
    // 今天還沒記就記今天；記過了就補登前一個沒紀錄的上班日
    let t = parseYmd(today);
    while (db.days[ymd(t)] || (ymd(t) !== today && (t.getDay() === 0 || t.getDay() === 6))) t.setDate(t.getDate() - 1);
    openEdit(ymd(t), true);
  };
  $('#todayCard').addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'edit-today') openEdit(today, false);
    if (b.dataset.act === 'new-today') openEdit(today, true);
    if (b.dataset.act === 'copy-today') { openEdit(today, true); $('#btnCopyPrev').click(); }
  });
  $('#btnExport').onclick = () => exportXlsx(false);
  $('#remind').addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'backup') exportXlsx(true);
    else { db.snooze = Date.now() + DAY; save(); renderRemind(); }
  });
  // 頁面放著過夜：回來時換成新的「今天」（正在填寫時不動）
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && ymd(new Date()) !== today && !dlg.open) location.reload();
  });
  $('#btnImport').onclick = () => $('#file').click();
  $('#file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importFile(f); };
  $('#q').oninput = () => render();
  $('#month').onchange = e => { month = e.target.value; if (month !== 'all') calMonth = month; render(); };
  document.querySelector('.seg').onclick = e => { const b = e.target.closest('button'); if (b) { view = b.dataset.view; if (month !== 'all') calMonth = month; render(); } };
  $('#view').addEventListener('click', e => {
    const nav = e.target.closest('[data-cal]');
    if (nav) { const [y, m] = calMonth.split('-').map(Number); const t = new Date(y, m - 1 + +nav.dataset.cal, 1); calMonth = `${t.getFullYear()}-${pad(t.getMonth() + 1)}`; render(); return; }
    const el = e.target.closest('[data-date]');
    if (el) { if (db.days[el.dataset.date]) openView(el.dataset.date); else openEdit(el.dataset.date, true); }
  });
  $('#view').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('article[data-date]')) openView(e.target.dataset.date); });

  render();
})();
