const preferenceKey = 'tank-battle-panel-collapsed';

function setCollapsed(collapsed) {
  const panel = document.getElementById('control-panel');
  const toggle = document.getElementById('control-panel-toggle');
  const content = document.getElementById('control-panel-content');
  panel.classList.toggle('collapsed', collapsed);
  content.hidden = collapsed;
  toggle.setAttribute('aria-expanded', String(!collapsed));
  const label = collapsed ? 'Expand panel' : 'Minimise panel';
  toggle.setAttribute('aria-label', label); toggle.title = label;
  toggle.textContent = collapsed ? '+' : '−';
  try { localStorage.setItem(preferenceKey, String(collapsed)); } catch { /* Storage may be unavailable. */ }
}

export function expandControlPanel() { setCollapsed(false); }

export function initControlPanel() {
  let collapsed = false;
  try { collapsed = localStorage.getItem(preferenceKey) === 'true'; } catch { /* Use expanded by default. */ }
  setCollapsed(collapsed);
  document.getElementById('control-panel-toggle').addEventListener('click', () => {
    setCollapsed(!document.getElementById('control-panel-content').hidden);
  });
}
