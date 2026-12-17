// 安裝與分享：QR Code、iPhone／Android 安裝說明、提醒說明
import { esc, toast, ICONS, isStandalone, isIOS, download } from '../ui.js';
import { qrSVG } from '../qr.js';

let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; });

export function appUrl() {
  return location.origin + location.pathname.replace(/index\.html$/, '');
}

export function install(el, r) {
  const url = appUrl();
  const svg = qrSVG(url);
  const standalone = isStandalone();
  el.innerHTML = `
    <h1 class="page-title">安裝與分享</h1>
    ${standalone ? `<div class="notice"><span class="ok-dot" style="margin-top:7px"></span><div>禮勤已安裝在主畫面，正以 App 模式執行。</div></div>` : ''}

    <div class="card" style="text-align:center">
      <div class="qr-box">${svg}</div>
      <p style="font-family:var(--serif);font-size:18px;letter-spacing:.12em;margin:14px 0 2px">掃描即可免費使用 禮勤</p>
      <p class="muted small" style="margin:0 0 10px">免下載商店 App · 免註冊 · 免付費</p>
      <div class="url-box">${esc(url)}</div>
      <div class="btns" style="margin-top:12px">
        <button class="btn" id="copy">${ICONS.copy}複製網址</button>
        <button class="btn" id="share">${ICONS.share}分享</button>
        <button class="btn" id="dl">${ICONS.download}下載 QR</button>
      </div>
      ${deferredPrompt && !standalone ? '<button class="btn btn-primary btn-block" id="inst" style="margin-top:10px">安裝到主畫面</button>' : ''}
    </div>

    <div class="section-title"><span>iPhone／iPad 安裝</span></div>
    <div class="card help">
      <ol class="steps">
        <li>用相機掃描 QR Code，以 <b>Safari</b> 開啟（LINE 內建瀏覽器請點右上角「以 Safari 開啟」）。</li>
        <li>點下方工具列的「分享」按鈕（方框加向上箭頭）。</li>
        <li>往下滑，點「加入主畫面」，再點右上角「新增」。</li>
        <li>回到主畫面，點「禮勤」圖示開始使用。</li>
        <li>第一次開啟後，到「設定 › 派遣提醒」點「允許通知」（需 iOS 16.4 以上）。</li>
      </ol>
      <div class="notice warn" style="margin-top:10px">${ICONS.info}<div class="small"><b>重要：</b>iPhone 上 Safari 網頁與主畫面 App 的資料是<b>分開</b>的。請一律從主畫面圖示開啟並輸入資料。若已在 Safari 中輸入，請先在 Safari 版「設定 › 完整備份」，再到主畫面 App「從備份檔還原」。</div></div>
    </div>

    <div class="section-title"><span>Android 安裝</span></div>
    <div class="card help">
      <ol class="steps">
        <li>用相機或 LINE 掃描 QR Code，以 <b>Chrome</b> 開啟。</li>
        <li>點右上角「⋮」選單，選「安裝應用程式」或「加到主畫面」。</li>
        <li>確認安裝後，主畫面會出現「禮勤」圖示。</li>
        <li>開啟後到「設定 › 派遣提醒」點「允許通知」。</li>
      </ol>
    </div>

    <div class="section-title"><span>電腦使用</span></div>
    <div class="card help"><p style="margin:0">以 Chrome 或 Edge 開啟網址，網址列右側會出現「安裝」圖示，點下即可像軟體一樣開啟。Mac 的 Safari 可從「檔案 › 加入 Dock」。</p></div>

    <div class="section-title" id="sec-remind"><span>提醒功能說明</span></div>
    <div class="card help">
      <table class="table">
        <thead><tr><th>情況</th><th>會不會提醒</th></tr></thead>
        <tbody>
          <tr><td>禮勤開著（在畫面上）</td><td><span class="ok-dot"></span>準時跳出通知</td></tr>
          <tr><td>打開或切回禮勤時，已超過提醒時間</td><td><span class="ok-dot"></span>立即補發，不重複</td></tr>
          <tr><td>iPhone（iOS 16.4 以上，從主畫面開啟）、App 關閉</td><td><span class="ok-dot"></span>雲端推播準時通知（需開啟「背景提醒」）</td></tr>
          <tr><td>Android Chrome、App 關閉</td><td><span class="ok-dot"></span>雲端推播準時通知（需開啟「背景提醒」）</td></tr>
          <tr><td>手機沒有網路、關機或開啟勿擾模式</td><td><span class="no-dot"></span>連上網路後補送（12 小時內）；勿擾模式下不會響</td></tr>
          <tr><td>iPhone 用 Safari 網頁開啟（未加入主畫面）</td><td><span class="no-dot"></span>iPhone 不支援，請先加入主畫面</td></tr>
        </tbody>
      </table>
      <p class="small" style="margin-top:12px">開啟方式：「設定 › 派遣提醒」點「允許通知」，背景提醒會自動開啟。雲端推播只會把「提醒時間點」交給免費的推播伺服器，用來在時間到時喚醒手機；派遣地點、禮儀公司、金額等訂單內容都不會上傳，通知文字由手機本機產生。</p>
      <p class="small">若想多一層保險，也可以到「設定 › 匯出未來派遣到手機行事曆」，由手機內建行事曆再提醒一次（修改訂單後需重新匯出）。</p>
    </div>

    <div class="section-title"><span>資料與備份</span></div>
    <div class="card help">
      <p style="margin-top:0">所有派遣資料只存在<b>這一台裝置</b>的瀏覽器資料庫，不會上傳、別人看不到。也因此：</p>
      <ul>
        <li>請定期到「設定 › 備份並傳送到 LINE／Email」保存一份 JSON 備份。</li>
        <li>換手機：舊手機完整備份 → 傳到新手機 → 新手機安裝禮勤 → 從備份檔還原。</li>
        <li>刪除主畫面圖示、清除 Safari／Chrome 網站資料，<b>會一併刪除禮勤資料</b>，請先備份。</li>
        <li>禮勤更新版本不會清除資料。</li>
      </ul>
    </div>`;

  if (r && r.query && r.query.get('sec')) setTimeout(() => el.querySelector('#sec-' + r.query.get('sec'))?.scrollIntoView({ block: 'start' }), 30);

  el.querySelector('#copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(url); toast('已複製網址'); } catch { toast('請長按網址手動複製'); }
  });
  el.querySelector('#share').addEventListener('click', async () => {
    if (navigator.share) { try { await navigator.share({ title: '禮勤｜殯葬人力派遣管理', text: '免費、免註冊的派遣管理工具，點開即可使用：', url }); } catch { /* 取消 */ } }
    else { try { await navigator.clipboard.writeText(url); toast('已複製網址，可貼到 LINE 分享'); } catch { toast('請手動複製網址'); } }
  });
  el.querySelector('#dl').addEventListener('click', () => {
    download(new Blob([svg], { type: 'image/svg+xml' }), '禮勤_QRCode.svg');
  });
  el.querySelector('#inst')?.addEventListener('click', async () => {
    deferredPrompt.prompt();
    await deferredPrompt.userChoice.catch(() => {});
    deferredPrompt = null;
    install(el, r);
  });
  if (isIOS()) el.querySelector('#dl').classList.add('hidden');
}
