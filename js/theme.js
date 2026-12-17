// 禮勤 主題、品牌（公司名稱與 Logo）
import { state } from './store.js';
import { esc, WD } from './ui.js';

export const ACCENTS = [
  { name: '香檳金', color: '#B8975A' },
  { name: '玫瑰金', color: '#B47E6B' },
  { name: '古銅金', color: '#9C7A45' },
  { name: '墨綠', color: '#5F7360' },
  { name: '典雅藍', color: '#5B6F8A' },
  { name: '沉穩灰', color: '#6E6A63' },
];

export function applyTheme() {
  const s = state.settings;
  const root = document.documentElement;
  root.style.setProperty('--gold', /^#[0-9a-f]{6}$/i.test(s.accent) ? s.accent : '#B8975A');
  root.classList.toggle('dark', !!s.dark);
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = s.dark ? '#1C1C1B' : '#F7F3EC';
}

export function renderBrand() {
  const s = state.settings;
  const name = s.companyName || '禮勤';
  const mark = s.logo ? `<img src="${esc(s.logo)}" alt="">` : '<span class="brand-mark">禮</span>';
  document.getElementById('brand').innerHTML =
    `${mark}<span class="brand-text"><span class="brand-name">${esc(name)}</span>${s.companyName ? '<span class="brand-sub">禮勤 · 派遣管理</span>' : '<span class="brand-sub">殯葬人力派遣管理</span>'}</span>`;
  const d = new Date();
  document.getElementById('topDate').textContent = `${d.getMonth() + 1}月${d.getDate()}日 週${WD[d.getDay()]}`;
  document.title = s.companyName ? `${s.companyName}｜禮勤` : '禮勤';
}
