/*! Yimei 工地手帳 © 2026 Yimei. All rights reserved. */
/* 查驗照片：產生 .xlsx（不依賴外部函式庫）。版面在 pho-tpl.js */
(function () {
  'use strict';
  const T = window.PHO_TPL;
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const PK = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

  // ---------- zip（不壓縮；照片本來就是壓縮過的 JPEG） ----------
  const CRC = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
  function crc32(b) { let c = -1; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
  function zip(files) {
    const enc = new TextEncoder(), parts = [], dir = [];
    let pos = 0, dirLen = 0;
    const now = new Date();
    const time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1;
    const date = (now.getFullYear() - 1980) << 9 | (now.getMonth() + 1) << 5 | now.getDate();
    for (const [name, data] of files) {
      const n = enc.encode(name), b = typeof data === 'string' ? enc.encode(data) : new Uint8Array(data), crc = crc32(b);
      const common = v => { v.u16(20); v.u16(0x800); v.u16(0); v.u16(time); v.u16(date); v.u32(crc); v.u32(b.length); v.u32(b.length); v.u16(n.length); v.u16(0); };
      const l = writer(30); l.u32(0x04034b50); common(l);
      const c = writer(46); c.u32(0x02014b50); c.u16(20); common(c); c.u16(0); c.u16(0); c.u16(0); c.u32(0); c.u32(pos);
      parts.push(l.b, n, b); dir.push(c.b, n);
      pos += 30 + n.length + b.length; dirLen += 46 + n.length;
    }
    const e = writer(22); e.u32(0x06054b50); e.u16(0); e.u16(0); e.u16(files.length); e.u16(files.length); e.u32(dirLen); e.u32(pos); e.u16(0);
    return new Blob([...parts, ...dir, e.b], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  function writer(len) {
    const b = new Uint8Array(len), d = new DataView(b.buffer); let p = 0;
    return { b, u16(v) { d.setUint16(p, v, true); p += 2; }, u32(v) { d.setUint32(p, v >>> 0, true); p += 4; } };
  }

  // ---------- 文字 ----------
  const roc = d => { const [y, m, day] = d.split('-'); return { y: y - 1911, m, d: day }; };
  const dotDate = d => { if (!d) return ''; const r = roc(d); return `${r.y}.${r.m}.${r.d}`; };
  const longDate = d => { if (!d) return ''; const r = roc(d); return `${r.y}年${r.m}月${r.d}日`; };
  const rowsOf = rec => rec.checks.filter(c => c.label.trim());

  // 照片右邊的說明：[粗體?, 文字]
  function descParts(rec) {
    const cs = rowsOf(rec), name = '品名:' + rec.name;
    const need = [name, ...cs.map(c => `${c.label}:${c.need}`)];
    const real = [name, ...cs.map(c => `${c.label}:${c.real}`)];
    if (rec.timed) {
      need.push('開始:  　　   結束:');
      real.push(`開始:${rec.start || '     '}    結束:${rec.end}`);
    }
    return [[1, '說明：'], [0, '\n'], [1, '需求'], [0, '\n' + need.join('\n') + '\n'], [1, '實際'], [0, '\n' + real.join('\n')]];
  }
  const width = s => [...s].reduce((n, ch) => n + (ch.charCodeAt(0) > 255 ? 2 : 1), 0);
  const lineCount = (text, w) => text.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(width(l) / w)), 0);
  function descXml(rec) {
    const parts = descParts(rec), all = parts.map(p => p[1]).join('');
    // 項目太多放不下時字縮小一點（格子高 195pt）
    const sz = [9.5, 8.5, 7.5, 6.5].find(s => lineCount(all, Math.floor(34 * 9.5 / s)) * s * (s < 9.5 ? 1.5 : 1.38) <= 197) || 6;
    return parts.map(([b, t]) => `<r><rPr>${b ? '<b/>' : ''}<sz val="${sz}"/><color theme="1"/><rFont val="標楷體"/><family val="4"/><charset val="136"/></rPr><t xml:space="preserve">${esc(t)}</t></r>`).join('');
  }

  // ---------- 照片位置（單位 EMU，1pt = 12700） ----------
  const PT = 12700, BOX = { x: 63500, y: 57150, w: 3942000, h: 2919600 };
  const SLOT_ROWS = [22, 22, 195];
  function place(w, h) {
    const r = w / h, b = BOX.w / BOX.h;
    if (Math.abs(r / b - 1) < 0.03) return { ...BOX };        // 4:3 照片：跟原本一樣填滿
    const s = Math.min(BOX.w / w, BOX.h / h), pw = Math.round(w * s), ph = Math.round(h * s);
    return { x: BOX.x + Math.round((BOX.w - pw) / 2), y: BOX.y + Math.round((BOX.h - ph) / 2), w: pw, h: ph }; // 直式、寬螢幕：置中不變形
  }
  const COL_A = 4044950;  // A 欄寬
  function corner(top, x, y) {
    let r = 0;
    while (r < 2 && y >= SLOT_ROWS[r] * PT) { y -= SLOT_ROWS[r] * PT; r++; }
    const c = x >= COL_A ? 1 : 0;
    return `<xdr:col>${c}</xdr:col><xdr:colOff>${x - c * COL_A}</xdr:colOff><xdr:row>${top + r}</xdr:row><xdr:rowOff>${y}</xdr:rowOff>`;
  }
  // 兩個角都綁在格子上，列印時才會跟格子一起縮放（跟原本的檔案一樣）
  function anchor(top, x, y, w, h, body) {
    return `<xdr:twoCellAnchor editAs="oneCell"><xdr:from>${corner(top, x, y)}</xdr:from><xdr:to>${corner(top, x + w, y + h)}</xdr:to>${body}<xdr:clientData/></xdr:twoCellAnchor>`;
  }

  // ---------- 組檔 ----------
  // pics = [{ buf: ArrayBuffer(JPEG), w, h, loc }]
  function build(rec, pics) {
    const strs = new Map();
    const si = xml => { if (!strs.has(xml)) strs.set(xml, strs.size); return strs.get(xml); };
    const str = s => si(`<t xml:space="preserve">${esc(s)}</t>`);
    const cs = rowsOf(rec);

    // 工作表 1：品質自主檢查紀錄表
    const need = cs.map(c => `${c.label}:${c.need}`).join('\n');
    const real = cs.map(c => `${c.label}:${c.real}`).join('\n') + (rec.timed ? `\n\n開始試水:${rec.start}\n結束試水:${rec.end}` : '');
    const cells = {
      A1: '材料/設備品質自主檢查紀錄表', D2: '表單編號:' + rec.formNo, A3: '工程名稱', B3: rec.project, A4: '材料/設備名稱', B4: rec.name,
      D4: '檢查日期', E4: longDate(rec.date), A5: '抽驗項目', B5: '抽驗標準', C5: '抽驗數量', D5: '抽驗值', E5: '抽驗結果',
      A6: rec.name + (rec.loc ? '\n' + rec.loc : ''), B6: need, D6: real, E6: rec.result,
      A7: '(以下空白)', B7: '(以下空白)', C7: '(以下空白)', D7: '(以下空白)', E7: '(以下空白)',
      A18: '說明', B18: '1.『抽驗結果』為抽驗值與抽驗標準之比較，填寫『○』、『X』，○代替合格及以X代替不合格。\n2.抽驗不合格則登錄至「材料設備檢（試）驗管制總表」第○項進行追蹤改善。',
      A19: '工地負責（授權）人：', D19: '現場人員簽名：',
    };
    let rows = T.rows.replace(/<c r="([A-Z]+\d+)" s="(\d+)"\/>/g, (all, ref, s) => cells[ref] ? `<c r="${ref}" s="${s}" t="s"><v>${str(cells[ref])}</v></c>` : all);
    // 抽驗列照內容加高，從下面的空白列扣回來，維持一頁
    const h6 = Math.min(300, Math.max(87, 15.5 * Math.max(lineCount(need, 22), lineCount(real, 21), lineCount(cells.A6, 23))));
    const blank = (440 - (h6 - 87)) / 11;
    rows = rows.replace(/<row r="(\d+)"[^>]*>/g, (tag, r) => r === '6' ? tag.replace(/ht="[^"]*"/, `ht="${h6}" customHeight="1"`)
      : r >= 7 && r <= 17 ? tag.replace(/ht="[^"]*"/, `ht="${blank.toFixed(2)}"`) : tag);
    const sheet1 = `${HEAD}<worksheet xmlns="${M}" xmlns:r="${R}"><dimension ref="A1:E19"/><sheetViews><sheetView tabSelected="1" workbookViewId="0"/></sheetViews><sheetFormatPr defaultColWidth="9.09765625" defaultRowHeight="14.5"/>${T.cols}<sheetData>${rows}</sheetData>${T.merges}<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/><pageSetup paperSize="9" scale="96" orientation="portrait"/></worksheet>`;

    // 工作表 2：施工照片紀錄表（一頁 3 張）
    const pages = Math.max(1, Math.ceil(pics.length / 3));
    const desc = si(descXml(rec)), title = str('施工照片紀錄表'), dateS = str('日期：' + dotDate(rec.date));
    const row = (r, ht, inner) => `<row r="${r}" spans="1:2" ht="${ht}" customHeight="1">${inner}</row>`;
    const cell = (ref, s, v) => v == null ? `<c r="${ref}" s="${s}"/>` : `<c r="${ref}" s="${s}" t="s"><v>${v}</v></c>`;
    let body = '', draw = '', id = 1;
    const merges = [], breaks = [];
    for (let p = 0; p < pages; p++) {
      const t = p * 10 + 1;
      body += row(t, 25.5, cell('A' + t, 20, title) + cell('B' + t, 20));
      merges.push(`A${t}:B${t}`);
      if (p) breaks.push(t - 1);
      for (let k = 0; k < 3; k++) {
        const r = t + 1 + k * 3, pic = pics[p * 3 + k], n = p * 3 + k + 1;
        const last = k === 2;
        body += row(r, 22, cell('A' + r, k ? 22 : 21) + cell('B' + r, k ? 8 : 7, pic ? dateS : null));
        body += row(r + 1, 22, cell('A' + (r + 1), 22) + cell('B' + (r + 1), 8, pic ? str('位置:' + (pic.loc || rec.loc)) : null));
        body += row(r + 2, 195, cell('A' + (r + 2), last ? 23 : 22) + cell('B' + (r + 2), last ? 19 : 18, pic ? desc : null));
        merges.push(`A${r}:A${r + 2}`);
        if (!pic) continue;
        const b = place(pic.w, pic.h);
        draw += anchor(r - 1, b.x, b.y, b.w, b.h, `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${++id}" name="照片 ${n}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId${n}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${b.w}" cy="${b.h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>`);
        if (rec.date) {
          // 照片右下角的白色日期字
          const bx = b.x + b.w + 64850 - 877235, by = b.y + b.h - 10755 - 371833;
          id++;
          draw += anchor(r - 1, bx, by, 877235, 371833, T.dateBox.replace(/\{\{id\}\}/g, id).replace('{{x}}', bx).replace('{{y}}', by).replace('{{date}}', dotDate(rec.date)));
        }
      }
    }
    const brk = breaks.length ? `<rowBreaks count="${breaks.length}" manualBreakCount="${breaks.length}">${breaks.map(b => `<brk id="${b}" max="16383" man="1"/>`).join('')}</rowBreaks>` : '';
    const sheet2 = `${HEAD}<worksheet xmlns="${M}" xmlns:r="${R}"><dimension ref="A1:B${pages * 10}"/><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="14.5"/><cols><col min="1" max="1" width="63.69921875" customWidth="1"/><col min="2" max="2" width="30.69921875" customWidth="1"/></cols><sheetData>${body}</sheetData><mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="portrait"/>${brk}${pics.length ? '<drawing r:id="rId1"/>' : ''}</worksheet>`;

    const rels = list => `${HEAD}<Relationships xmlns="${PK}">${list.map(([i, type, target]) => `<Relationship Id="${i}" Type="${R}/${type}" Target="${target}"/>`).join('')}</Relationships>`;
    const CT = 'application/vnd.openxmlformats-officedocument.';
    const over = [['/xl/workbook.xml', 'spreadsheetml.sheet.main'], ['/xl/worksheets/sheet1.xml', 'spreadsheetml.worksheet'], ['/xl/worksheets/sheet2.xml', 'spreadsheetml.worksheet'],
      ['/xl/theme/theme1.xml', 'theme'], ['/xl/styles.xml', 'spreadsheetml.styles'], ['/xl/sharedStrings.xml', 'spreadsheetml.sharedStrings']];
    if (pics.length) over.push(['/xl/drawings/drawing1.xml', 'drawing']);
    const files = [
      ['[Content_Types].xml', `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${over.map(([p, t]) => `<Override PartName="${p}" ContentType="${CT}${t}+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', rels([['rId1', 'officeDocument', 'xl/workbook.xml']])],
      ['xl/workbook.xml', `${HEAD}<workbook xmlns="${M}" xmlns:r="${R}"><sheets><sheet name="品質自主檢查紀錄表" sheetId="1" r:id="rId1"/><sheet name="施工照片紀錄表" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">品質自主檢查紀錄表!$A$1:$E$19</definedName></definedNames></workbook>`],
      ['xl/_rels/workbook.xml.rels', rels([['rId1', 'worksheet', 'worksheets/sheet1.xml'], ['rId2', 'worksheet', 'worksheets/sheet2.xml'], ['rId3', 'theme', 'theme/theme1.xml'], ['rId4', 'styles', 'styles.xml'], ['rId5', 'sharedStrings', 'sharedStrings.xml']])],
      ['xl/theme/theme1.xml', T.theme], ['xl/styles.xml', T.styles],
      ['xl/worksheets/sheet1.xml', sheet1], ['xl/worksheets/sheet2.xml', sheet2],
      ['xl/sharedStrings.xml', `${HEAD}<sst xmlns="${M}" uniqueCount="${strs.size}">${[...strs.keys()].map(x => `<si>${x}</si>`).join('')}</sst>`],
    ];
    if (pics.length) {
      files.push(['xl/worksheets/_rels/sheet2.xml.rels', rels([['rId1', 'drawing', '../drawings/drawing1.xml']])],
        ['xl/drawings/drawing1.xml', `${HEAD}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${R}">${draw}</xdr:wsDr>`],
        ['xl/drawings/_rels/drawing1.xml.rels', rels(pics.map((_, i) => [`rId${i + 1}`, 'image', `../media/image${i + 1}.jpeg`]))]);
      pics.forEach((p, i) => files.push([`xl/media/image${i + 1}.jpeg`, p.buf]));
    }
    return zip(files);
  }

  window.PhoXlsx = { build, dotDate };
})();
