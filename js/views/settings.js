// 設定：公司資訊、外觀、欄位、預設值、提醒、資料備份與還原
import {
  state, updateSettings, buildBackup, parseBackup, importBackup, listSnapshots, restoreSnapshot, clearAllOrders, createSnapshot,
} from '../store.js';
import { esc, toast, confirmBox, choose, promptBox, download, shareFile, readFile, stamp, ICONS, isIOS } from '../ui.js';
import { ACCENTS } from '../theme.js';
import { xlsxBlob, workbook, csvBlob, orderRows, jsonBlob, icsBlob } from '../export.js';
import { notifyPermission, requestPermission, testNotification, periodicStatus, pushStatus, enablePush, disablePush } from '../reminders.js';
import { APP_VERSION, RELEASE_DATE } from '../version.js';

const L = self.LQ;
const sw = (key, on) => `<label class="switch"><input type="checkbox" data-set="${key}" ${on ? 'checked' : ''}><i></i></label>`;

export async function settings(el, r) {
  const s = state.settings;
  const perm = notifyPermission();
  const permText = { granted: '已允許', denied: '已封鎖（請到手機設定開啟）', default: '尚未允許', unsupported: '此瀏覽器不支援（iPhone 請先加入主畫面）' }[perm];
  const days = s.lastBackupAt ? Math.floor((Date.now() - s.lastBackupAt) / 86400000) : null;
  const lastBackup = s.lastBackupAt ? `${new Date(s.lastBackupAt).toLocaleString('zh-TW', { hour12: false })}（${days} 天前）` : '尚未備份';
  const active = state.orders.filter((o) => o.status !== 'cancelled' && o.date >= L.ymd(new Date()));

  el.innerHTML = `
    <h1 class="page-title">設定<small>v${APP_VERSION}</small></h1>

    <div class="section-title"><span>公司資訊</span></div>
    <div class="list">
      <div class="li"><div class="li-main"><b>公司名稱</b><small>顯示於頂部與匯出檔</small></div>
        <input class="input" data-set="companyName" value="${esc(s.companyName)}" placeholder="例：○○人力派遣" maxlength="30"></div>
      <div class="li">${s.logo ? `<img class="logo-preview" src="${esc(s.logo)}" alt="Logo">` : '<span class="brand-mark" style="width:56px;height:56px;font-size:28px;border-radius:14px">禮</span>'}
        <div class="li-main"><b>公司 Logo</b><small>建議正方形圖片，會自動縮小</small></div>
        <label class="btn btn-sm">${s.logo ? '更換' : '上傳'}<input type="file" accept="image/*" id="logo" hidden></label>
        ${s.logo ? '<button class="btn btn-sm btn-ghost" data-act="logo-del">移除</button>' : ''}</div>
    </div>

    <div class="section-title"><span>外觀主題</span></div>
    <div class="list">
      <div class="li" style="flex-wrap:wrap"><div class="li-main" style="flex-basis:100%"><b>主題顏色</b></div>
        <div class="swatches">${ACCENTS.map((a) => `<button type="button" class="swatch ${s.accent.toLowerCase() === a.color.toLowerCase() ? 'on' : ''}" style="background:${a.color}" data-accent="${a.color}" title="${a.name}" aria-label="${a.name}"></button>`).join('')}
          <label class="swatch" style="background:conic-gradient(red,yellow,lime,cyan,blue,magenta,red);position:relative" title="自訂顏色"><input type="color" id="customColor" value="${esc(s.accent)}" style="opacity:0;position:absolute;inset:0;width:100%;height:100%"></label></div></div>
      <div class="li"><div class="li-main"><b>深灰夜間模式</b><small>夜間或靈堂內使用較不刺眼</small></div>${sw('dark', s.dark)}</div>
    </div>

    <div class="section-title"><span>欄位</span></div>
    <div class="list">
      <div class="li"><div class="li-main"><b>顯示「工作地點」</b></div>${sw('showLocation', s.showLocation)}</div>
      <div class="li"><div class="li-main"><b>顯示「禮廳名稱」</b></div>${sw('showHall', s.showHall)}</div>
      <div class="li"><div class="li-main"><b>顯示「備註」</b></div>${sw('showNote', s.showNote)}</div>
      ${(s.customFields || []).map((f) => `<div class="li"><div class="li-main"><b>${esc(f.label)}</b><small>自訂欄位 · ${{ text: '文字', number: '數字', date: '日期' }[f.type] || '文字'}</small></div>
        <button class="btn btn-sm" data-act="cf-rename" data-id="${esc(f.id)}">改名</button>
        <button class="btn btn-sm btn-danger" data-act="cf-del" data-id="${esc(f.id)}">移除</button></div>`).join('')}
      <button class="li" data-act="cf-add"><div class="li-main"><b class="gold">＋ 新增自訂欄位</b><small>例如：服裝、集合地點、聯絡人、車資</small></div></button>
    </div>

    <div class="section-title"><span>新增訂單預設值</span></div>
    <div class="list">
      <div class="li"><div class="li-main"><b>預設單人收費</b></div><input class="input" type="number" inputmode="numeric" min="0" data-set="defaultUnitPrice" value="${esc(s.defaultUnitPrice)}" placeholder="例：1800"></div>
      <div class="li"><div class="li-main"><b>預設發給每人薪資</b><small>新增人員時自動帶入</small></div><input class="input" type="number" inputmode="numeric" min="0" data-set="defaultPay" value="${esc(s.defaultPay)}" placeholder="例：1500"></div>
      <a class="li" href="#/people"><div class="li-main"><b>人員名單</b><small>新增名字、設定每個人平常的薪資</small></div><span class="chev">${ICONS.right}</span></a>
      <div class="li"><div class="li-main"><b>預設開始時間</b></div><input class="input" type="time" data-set="defaultStart" value="${esc(s.defaultStart)}"></div>
      <div class="li"><div class="li-main"><b>預設結束時間</b></div><input class="input" type="time" data-set="defaultEnd" value="${esc(s.defaultEnd)}"></div>
    </div>

    <div class="section-title" id="sec-remind"><span>派遣提醒</span></div>
    <div class="list">
      <div class="li"><div class="li-main"><b>啟用提醒</b><small>關閉後所有訂單都不提醒</small></div>${sw('reminderEnabled', s.reminderEnabled)}</div>
      <div class="li"><div class="li-main"><b>提前天數</b></div>
        <select class="input" data-set="reminderDaysBefore">${[0, 1, 2, 3].map((n) => `<option value="${n}" ${Number(s.reminderDaysBefore) === n ? 'selected' : ''}>${n === 0 ? '當天' : `提前 ${n} 天`}</option>`).join('')}</select></div>
      <div class="li"><div class="li-main"><b>提醒時間</b></div><input class="input" type="time" data-set="reminderTime" value="${esc(s.reminderTime)}"></div>
      <div class="li"><div class="li-main"><b>通知權限</b><small>${esc(permText)}</small></div>
        ${perm === 'default' ? '<button class="btn btn-sm btn-primary" data-act="perm">允許通知</button>' : perm === 'granted' ? '<button class="btn btn-sm" data-act="test">測試通知</button>' : ''}</div>
      <div class="li"><div class="li-main"><b>關閉 App 後的背景提醒</b><small id="bgStatus">檢查中…</small></div><span id="bgAct"></span></div>
      <button class="li" data-act="ics-all"><div class="li-main"><b class="gold">匯出未來派遣到手機行事曆（.ics）</b><small>選用。共 ${active.length} 筆，加入手機內建行事曆作為額外備援；修改訂單後需重新匯出。</small></div><span class="chev">${ICONS.right}</span></button>
      <a class="li" href="#/install?sec=remind"><div class="li-main"><b>提醒功能說明</b><small>哪些情況會跳通知？哪些不會？</small></div><span class="chev">${ICONS.right}</span></a>
    </div>

    <div class="section-title" id="sec-backup"><span>資料與備份</span></div>
    <div class="list">
      <div class="li"><div class="li-main"><b>上次備份</b><small>${esc(lastBackup)}</small></div></div>
      <div class="li"><div class="li-main"><b>備份提醒週期</b></div>
        <select class="input" data-set="backupRemindDays">${[3, 7, 14, 30].map((n) => `<option value="${n}" ${Number(s.backupRemindDays) === n ? 'selected' : ''}>每 ${n} 天</option>`).join('')}</select></div>
      <button class="li" data-act="backup"><div class="li-main"><b class="gold">${ICONS.shield} 完整備份（JSON）下載</b><small>包含所有訂單與設定，可完整還原</small></div><span class="chev">${ICONS.right}</span></button>
      <button class="li" data-act="backup-share"><div class="li-main"><b>${ICONS.share} 備份並傳送到 LINE／Email／雲端硬碟</b><small>建議傳給自己保存一份到手機以外的地方</small></div><span class="chev">${ICONS.right}</span></button>
      <label class="li" style="cursor:pointer"><div class="li-main"><b>${ICONS.upload} 從備份檔還原</b><small>選擇 .json 備份檔；可選擇合併或完全取代</small></div><span class="chev">${ICONS.right}</span><input type="file" id="restore" accept=".json,application/json" hidden></label>
      <button class="li" data-act="xlsx"><div class="li-main"><b>匯出 Excel（.xlsx）</b><small>訂單、每月營收、禮儀公司、薪資明細與人員薪資</small></div><span class="chev">${ICONS.right}</span></button>
      <button class="li" data-act="csv"><div class="li-main"><b>匯出 CSV</b><small>可用 Excel、Numbers、Google 試算表開啟</small></div><span class="chev">${ICONS.right}</span></button>
      <div class="li"><div class="li-main"><b>儲存狀態</b><small id="storage">檢查中…</small></div></div>
    </div>

    <div class="section-title"><span>裝置內自動快照</span></div>
    <div class="card">
      <p class="small muted" style="margin:0 0 10px">每天第一次開啟、還原或清除資料前，禮勤會自動在本機保留快照（最多 10 份），可救回誤刪。換手機仍需使用上方 JSON 備份。</p>
      <div id="snaps" class="small muted">讀取中…</div>
    </div>

    <div class="section-title"><span>安裝與分享</span></div>
    <div class="list">
      <a class="li" href="#/install"><div class="li-main"><b>${ICONS.qr} QR Code 與安裝教學</b><small>分享給同業、iPhone／Android 加入主畫面</small></div><span class="chev">${ICONS.right}</span></a>
      <button class="li" data-act="update"><div class="li-main"><b>檢查更新</b><small>目前版本 v${APP_VERSION}（${RELEASE_DATE}）。更新不會影響已儲存的資料。</small></div><span class="chev">${ICONS.right}</span></button>
    </div>

    <div class="section-title"><span>危險區域</span></div>
    <div class="list">
      <button class="li" data-act="clear"><div class="li-main"><b style="color:var(--danger)">清除所有訂單</b><small>清除前會自動建立快照</small></div></button>
    </div>
    <p class="muted small" style="text-align:center;margin:22px 0 4px">禮勤 · 免費 · 免註冊 · 訂單資料只存在您的裝置<br>不會上傳到任何伺服器</p>
  `;

  // 捲動到指定區段
  const sec = r && r.query && r.query.get('sec');
  if (sec) setTimeout(() => el.querySelector('#sec-' + sec)?.scrollIntoView({ block: 'start' }), 30);

  // 一般設定欄位：失焦或變更時儲存
  el.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.id === 'customColor') { await updateSettings({ accent: t.value }); return; }
    if (t.id === 'logo') return handleLogo(t);
    if (t.id === 'restore') return handleRestore(t);
    const key = t.dataset.set;
    if (!key) return;
    let v = t.type === 'checkbox' ? t.checked : t.value;
    if (['reminderDaysBefore', 'backupRemindDays'].includes(key)) v = Number(v);
    if (key === 'reminderTime' && !v) v = '20:00';
    await updateSettings({ [key]: v });
    toast('已儲存設定');
  });

  el.addEventListener('click', async (e) => {
    const sw = e.target.closest('[data-accent]');
    if (sw) { await updateSettings({ accent: sw.dataset.accent }); return; }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    const id = b.dataset.id;
    const s2 = state.settings;
    if (act === 'logo-del') await updateSettings({ logo: '' });
    else if (act === 'cf-add') {
      const label = (await promptBox({ title: '新增自訂欄位', message: '輸入欄位名稱，例如「服裝」、「集合地點」。', placeholder: '欄位名稱', ok: '下一步' }) || '').trim();
      if (!label) return;
      const type = await choose({ title: `「${label}」的資料類型`, options: [{ label: '文字', value: 'text', cls: 'btn-primary' }, { label: '數字', value: 'number' }, { label: '日期', value: 'date' }, { label: '取消', value: null }] });
      if (!type) return;
      await updateSettings({ customFields: [...s2.customFields, { id: 'cf_' + Date.now().toString(36), label: label.slice(0, 20), type }] });
      toast('已新增欄位「' + label + '」');
    } else if (act === 'cf-rename') {
      const label = (await promptBox({ title: '修改欄位名稱', placeholder: '新名稱' }) || '').trim();
      if (label) await updateSettings({ customFields: s2.customFields.map((f) => (f.id === id ? { ...f, label: label.slice(0, 20) } : f)) });
    } else if (act === 'cf-del') {
      if (await confirmBox({ title: '移除這個欄位？', message: '欄位會從表單與匯出中隱藏；已輸入的內容仍保留在資料中，重新匯入備份也不會遺失。', ok: '移除', danger: true })) {
        await updateSettings({ customFields: s2.customFields.filter((f) => f.id !== id) });
      }
    } else if (act === 'perm') {
      const p = await requestPermission();
      toast(p === 'granted' ? '已允許通知' : '未允許通知');
      window.dispatchEvent(new Event('liqin:rerender'));
    } else if (act === 'push-on') {
      b.disabled = true;
      try {
        await enablePush();
        toast('已開啟背景推播');
      } catch (e) {
        toast('開啟失敗：' + (e && e.message ? e.message : '請確認網路連線'));
      }
      window.dispatchEvent(new Event('liqin:rerender'));
    } else if (act === 'push-off') {
      if (await confirmBox({ title: '關閉背景推播？', message: '關閉後，只有開著禮勤時才會提醒。', ok: '關閉' })) {
        await disablePush();
        toast('已關閉背景推播');
        window.dispatchEvent(new Event('liqin:rerender'));
      }
    } else if (act === 'test') {
      toast((await testNotification()) ? '已送出測試通知' : '無法送出通知');
    } else if (act === 'ics-all') {
      const list = state.orders.filter((o) => o.date >= L.ymd(new Date()));
      if (!list.length) return toast('沒有未來的派遣');
      download(icsBlob(list, s2), `禮勤_派遣行事曆_${stamp()}.ics`);
      toast('已產生行事曆檔，開啟後選「加入」');
    } else if (act === 'backup') {
      download(jsonBlob(buildBackup()), `禮勤備份_${stamp()}.json`);
      await updateSettings({ lastBackupAt: Date.now() });
      toast('備份檔已下載，請妥善保存');
    } else if (act === 'backup-share') {
      const blob = jsonBlob(buildBackup());
      const name = `禮勤備份_${stamp()}.json`;
      const ok = await shareFile(blob, name, '禮勤備份');
      if (ok === 'cancel') return;
      if (!ok) { download(blob, name); toast('此裝置不支援直接分享，已改為下載'); }
      await updateSettings({ lastBackupAt: Date.now() });
    } else if (act === 'xlsx') {
      download(xlsxBlob(workbook(state.orders, s2)), `禮勤_全部訂單_${stamp()}.xlsx`);
      toast('已匯出 Excel');
    } else if (act === 'csv') {
      download(csvBlob(orderRows(state.orders, s2, true)), `禮勤_全部訂單_${stamp()}.csv`);
      toast('已匯出 CSV');
    } else if (act === 'snap-restore') {
      if (!(await confirmBox({ title: '還原到這個快照？', message: '目前的資料會被快照內容取代（還原前會再自動建立一份快照）。', ok: '還原', danger: true }))) return;
      await restoreSnapshot(Number(id));
      toast('已還原快照');
    } else if (act === 'snap-now') {
      await createSnapshot('手動快照');
      toast('已建立快照');
      loadSnaps(el);
    } else if (act === 'update') {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (!reg) return toast('此環境未啟用離線功能');
      toast('檢查更新中…');
      await reg.update().catch(() => {});
      setTimeout(() => { if (!reg.waiting && !reg.installing) toast('已是最新版本 v' + APP_VERSION); }, 2500);
    } else if (act === 'clear') {
      const v = await promptBox({ title: '清除所有訂單', message: `將刪除 ${state.orders.length} 筆訂單。建議先完成 JSON 備份。\n請輸入「清除」確認。`, placeholder: '清除', ok: '確認清除', danger: true });
      if (v !== '清除') { if (v !== null) toast('輸入不正確，未清除'); return; }
      await clearAllOrders();
      toast('已清除；可從自動快照救回');
    }
  });

  // 非同步資訊
  loadSnaps(el);
  if (navigator.storage && navigator.storage.persisted) {
    const [p, est] = await Promise.all([navigator.storage.persisted().catch(() => false), navigator.storage.estimate ? navigator.storage.estimate().catch(() => null) : null]);
    const used = est && est.usage ? (est.usage / 1024 / 1024).toFixed(1) + ' MB' : '—';
    const node = el.querySelector('#storage');
    if (node) node.innerHTML = `${p ? '<span class="ok-dot"></span>已啟用持久儲存（瀏覽器不會自動清除）' : `<span class="no-dot"></span>一般儲存${isIOS() ? '（加入主畫面後較不會被清除）' : ''}`}　已用 ${used}　共 ${state.orders.length} 筆訂單`;
  } else {
    const node = el.querySelector('#storage');
    if (node) node.textContent = `共 ${state.orders.length} 筆訂單`;
  }
  const bgNode = el.querySelector('#bgStatus');
  const bgAct = el.querySelector('#bgAct');
  const push = await pushStatus();
  let text, btn = '';
  if (!state.settings.reminderEnabled) text = '提醒已關閉';
  else if (push === 'on') { text = '已開啟：關閉禮勤後，也會在提醒時間準時通知'; btn = '<button class="btn btn-sm" data-act="push-off">關閉</button>'; }
  else if (push === 'off') { text = '尚未開啟：開啟後，關閉禮勤也會準時通知'; btn = '<button class="btn btn-sm btn-primary" data-act="push-on">開啟</button>'; }
  else if (push === 'need-permission') text = notifyPermission() === 'denied' ? '通知已被封鎖，請到手機設定允許禮勤通知' : '請先點上方「允許通知」，即會自動開啟';
  else if (push === 'unsupported') text = isIOS() ? 'iPhone 需 iOS 16.4 以上，並從主畫面的禮勤圖示開啟' : '此瀏覽器不支援背景推播，請改用 Chrome，或使用下方匯出到手機行事曆';
  else {
    const bg = await periodicStatus();
    text = bg === 'on' ? 'Android 背景檢查已啟用（系統決定執行時機，可能延遲）'
      : '此裝置無法在關閉 App 後自動通知；請使用下方「匯出到手機行事曆」';
  }
  if (bgNode) bgNode.textContent = text;
  if (bgAct) bgAct.innerHTML = btn;
}

async function loadSnaps(el) {
  const box = el.querySelector('#snaps');
  if (!box) return;
  const snaps = await listSnapshots();
  box.innerHTML = (snaps.length ? snaps.map((s) => `<div class="row between" style="padding:7px 0;border-top:1px solid var(--line)">
      <span>${new Date(s.id).toLocaleString('zh-TW', { hour12: false })}<br><span class="muted">${esc(s.reason)} · ${s.count} 筆</span></span>
      <button class="btn btn-sm" data-act="snap-restore" data-id="${s.id}">還原</button></div>`).join('') : '<p style="margin:0">尚無快照</p>') +
    '<div style="margin-top:10px"><button class="btn btn-sm" data-act="snap-now">立即建立快照</button></div>';
}

async function handleLogo(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  try {
    const url = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const size = 256;
        const c = document.createElement('canvas');
        c.width = c.height = size;
        const ctx = c.getContext('2d');
        const sc = Math.max(size / img.width, size / img.height);
        const w = img.width * sc, h = img.height * sc;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        URL.revokeObjectURL(img.src);
        resolve(c.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('無法讀取圖片'));
      img.src = URL.createObjectURL(file);
    });
    await updateSettings({ logo: url });
    toast('已更新 Logo');
  } catch (e) { toast(e.message); }
}

async function handleRestore(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  let parsed;
  try { parsed = parseBackup(await readFile(file)); } catch (e) { toast(e.message, { ms: 5000 }); return; }
  const when = parsed.exportedAt ? new Date(parsed.exportedAt).toLocaleString('zh-TW', { hour12: false }) : '未知時間';
  const mode = await choose({
    title: '還原備份',
    message: `備份時間：${when}\n內含 ${parsed.orders.length} 筆訂單${parsed.bad.length ? `（${parsed.bad.length} 筆格式錯誤已略過）` : ''}\n目前裝置有 ${state.orders.length} 筆訂單。\n\n合併：保留目前資料，加入備份中較新的訂單。\n取代：目前資料完全換成備份內容。\n（兩種方式都會先自動建立快照）`,
    options: [{ label: '合併（建議）', value: 'merge', cls: 'btn-primary' }, { label: '完全取代', value: 'replace', cls: 'btn-danger' }, { label: '取消', value: null }],
  });
  if (!mode) return;
  try {
    await importBackup(parsed, mode);
    toast(`還原完成，目前共 ${state.orders.length} 筆訂單`, { ms: 4000 });
  } catch (e) { toast('還原失敗：' + e.message, { ms: 5000 }); }
}
