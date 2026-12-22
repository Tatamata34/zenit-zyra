// Presentation only. The full status remains available to assistive technology.
const short = {sq:'Paverifikuar', en:'Unverified', de:'Ungeprüft'};
const style = document.createElement('style');
style.textContent = `
#ulist {
  min-height:0; grid-template-columns:minmax(0,1fr);
  overflow-y:auto; overflow-x:hidden;
  color-scheme:dark; scrollbar-width:thin;
  scrollbar-color:#536781 #101c2e;
}
#ulist::-webkit-scrollbar {width:6px}
#ulist::-webkit-scrollbar-track {background:#101c2e;border-radius:6px}
#ulist::-webkit-scrollbar-thumb {background:#536781;border-radius:6px}
#ulist::-webkit-scrollbar-thumb:hover {background:#7990ac}
#ulist button {
  display:flex; flex-direction:column; align-items:flex-start;
  gap:5px; padding:9px 7px; line-height:1.3; font-variant-numeric:tabular-nums;
}
#ulist .unit-line, #ulist small, #ulist .baths {
  display:flex; align-items:center; gap:6px;
}
#ulist .unit-line {width:100%;justify-content:space-between;flex-wrap:wrap;row-gap:3px}
#ulist b {font-size:13px;white-space:nowrap}
#ulist small {color:#c3cfdf;opacity:1;font-size:12px;white-space:nowrap}
#ulist small > span+span {padding-left:6px;border-left:1px solid #ffffff30}
#ulist .baths {gap:3px}
#ulist .st {
  align-self:flex-start; font-size:11px; line-height:16px; padding:2px 8px;
  border-radius:10px; background:color-mix(in srgb,currentColor 12%,transparent);
}
#ulist .st.unknown {color:#c2d1e5}
`;
document.head.append(style);

export function floorRow(unit, state, lang, name, type, label, bathLabel) {
  const badge = state==='unknown' ? short[lang] || short.sq : label;
  const bath = unit.kind==='banese' ? `<span class="baths" title="${bathLabel}" role="img" aria-label="${bathLabel}">
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M2 12h20M4 12v2a5 5 0 0 0 5 5h6a5 5 0 0 0 5-5v-2M5 12V5a2 2 0 0 1 4 0v1M7 6h4M7 19l-1 2m11-2 1 2"/></svg>${unit.baths}</span>` : '';
  return `<li><button data-u="${unit.id}" data-pu="${unit.pu}">
    <span class="unit-line"><b>${name}</b><small><span>${type}</span><span>${unit.area} m²</span>${bath}</small></span>
    <span class="st ${state}" title="${label}" aria-label="${label}">${badge}</span>
  </button></li>`;
}
