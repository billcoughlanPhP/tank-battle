// === SCOREBOARD MODULE ===
// Dynamic scoreboard and match stats rendering

import { state, setLastScoreboardTankCount } from './state.js';
import { DEFAULT_TANK_NAMES, DEFAULT_TANK_COLORS } from './config.js';

const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

export function getTankDisplayInfo(tankId, index) {
  const tank = state.gameState?.tanks?.find(tank => tank.id === tankId);
  const slotIndex = parseInt(tankId.replace('tank', '')) - 1;
  const slot = state.lobbyState.slots?.[slotIndex];
  const botId = slot?.botId;
  const bot = botId ? state.lobbyState.bots?.find((b) => b.id === botId) : null;
  const colorData = slot?.color ? state.lobbyState.colors?.find((c) => c.id === slot.color) : null;

  return {
    name: tank?.name || bot?.name || DEFAULT_TANK_NAMES[index] || `TANK ${index + 1}`,
    color: tank?.color || colorData?.hex || DEFAULT_TANK_COLORS[index] || '#a855f7',
  };
}

export function renderScoreboard() {
  const gameState = state.gameState;
  if (!gameState) return;

  const container = document.getElementById('score-board');
  if (!container) return;

  const tanks = gameState.tanks || [];
  const tankCount = tanks.length;

  // Only rebuild DOM if tank count changed
  if (tankCount !== state.lastScoreboardTankCount) {
    setLastScoreboardTankCount(tankCount);

    // Determine layout class
    container.className = tankCount === 2 ? 'score-board two-player' : 'score-board multiplayer';

    // Build player cards
    let html = '';
    tanks.forEach((tank, index) => {
      const info = getTankDisplayInfo(tank.id, index);

      html += `
        <div class="player-card" id="player-card-${tank.id}" style="--player-color: ${info.color}">
          <div class="player-header">
            <svg class="tank-icon" viewBox="0 0 24 24" fill="currentColor">
              <rect x="4" y="12" width="12" height="5" rx="1"/>
              <rect x="6" y="9" width="8" height="4" rx="1"/>
              <rect x="12" y="10" width="6" height="2" rx="0.5"/>
              <circle cx="6" cy="16" r="1.5"/>
              <circle cx="10" cy="16" r="1.5"/>
              <circle cx="14" cy="16" r="1.5"/>
            </svg>
            <div class="player-name">${escapeHtml(info.name)}</div>
          </div>
          <div class="player-score" id="score-${tank.id}">0</div>
          <div class="health-bar">
            <div class="health-bar-fill" id="health-${tank.id}" style="width: 100%"></div>
            <span class="hp-text" id="hp-${tank.id}">100 HP</span>
          </div>
        </div>
      `;

      // Add VS divider between first two cards in 2-player mode
      if (tankCount === 2 && index === 0) {
        html += `
          <div class="vs-divider">
            <span class="vs-text">VS</span>
          </div>
        `;
      }
    });

    container.innerHTML = html;
  }

  // Find leading player(s)
  const scores = Object.entries(gameState.score || {});
  const maxScore = Math.max(...scores.map(([_, s]) => s), 0);
  const leadingTanks = maxScore > 0 ? scores.filter(([_, s]) => s === maxScore).map(([id]) => id) : [];

  // Update values (always runs)
  tanks.forEach((tank, index) => {
    const scoreEl = document.getElementById(`score-${tank.id}`);
    const healthEl = document.getElementById(`health-${tank.id}`);
    const hpTextEl = document.getElementById(`hp-${tank.id}`);
    const cardEl = document.getElementById(`player-card-${tank.id}`);
    const display = getTankDisplayInfo(tank.id, index);
    if (cardEl) {
      cardEl.querySelector('.player-name').textContent = display.name;
      cardEl.style.setProperty('--player-color', display.color);
    }

    if (scoreEl) {
      const newScore = gameState.score[tank.id] || 0;
      if (scoreEl.textContent != newScore) {
        scoreEl.textContent = newScore;
        scoreEl.classList.add('pulse');
        setTimeout(() => scoreEl.classList.remove('pulse'), 400);
      }
    }

    if (healthEl && hpTextEl) {
      const hp = Math.max(0, tank.hp || 0);
      const hpPercent = (hp / 100) * 100;
      healthEl.style.width = hpPercent + '%';
      hpTextEl.textContent = Math.round(hp) + ' HP';

      // Color health bar based on health level
      const info = getTankDisplayInfo(tank.id, index);
      if (hpPercent > 60) {
        healthEl.style.background = `linear-gradient(90deg, ${info.color}, color-mix(in srgb, ${info.color} 60%, white))`;
      } else if (hpPercent > 30) {
        healthEl.style.background = 'linear-gradient(90deg, #fbbf24, #fcd34d)';
      } else {
        healthEl.style.background = 'linear-gradient(90deg, #e94560, #ff6b8a)';
      }
    }

    // Mark dead players and leading player
    if (cardEl) {
      const wasDead = cardEl.classList.contains('dead');
      const isDead = !tank.alive;

      cardEl.classList.toggle('dead', isDead);
      cardEl.classList.toggle('leading', leadingTanks.includes(tank.id) && leadingTanks.length === 1);

      // Respawn animation
      if (wasDead && !isDead) {
        cardEl.classList.add('respawning');
        setTimeout(() => cardEl.classList.remove('respawning'), 800);
      }
    }
  });
}

export function renderMatchStats(matchStats) {
  const container = document.getElementById('match-stats');
  if (!container) return;

  if (!matchStats || Object.keys(matchStats).length === 0) {
    container.innerHTML = '';
    return;
  }

  const tankIds = Object.keys(matchStats).sort();

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Calculate stats for each tank
  const tankData = tankIds.map((tankId, index) => {
    const stats = matchStats[tankId];
    const info = getTankDisplayInfo(tankId, index);
    const acc = stats.shotsFired > 0 ? Math.round((stats.shotsHit / stats.shotsFired) * 100) : 0;
    return {
      id: tankId,
      name: info.name,
      color: info.color,
      stats,
      accuracy: acc,
    };
  });

  // Find best values for highlighting
  const maxKills = Math.max(...tankData.map((t) => t.stats.kills));
  const maxDamage = Math.max(...tankData.map((t) => t.stats.damageDealt));
  const maxAccuracy = Math.max(...tankData.map((t) => t.accuracy));
  const minDeaths = Math.min(...tankData.map((t) => t.stats.deaths));

  // Render as table for 3+ players
  if (tankIds.length > 2) {
    container.innerHTML = `
      <table class="stats-table">
        <thead>
          <tr>
            <th>TANK</th>
            <th>KILLS</th>
            <th>DEATHS</th>
            <th>DMG</th>
            <th>ACC</th>
            <th>SHOTS</th>
            <th>PWR</th>
          </tr>
        </thead>
        <tbody>
          ${tankData
            .map(
              (t) => `
            <tr>
              <td style="color: ${t.color}; font-weight: bold;">${escapeHtml(t.name)}</td>
              <td class="${t.stats.kills === maxKills && maxKills > 0 ? 'highlight' : ''}">${t.stats.kills}</td>
              <td class="${t.stats.deaths === minDeaths ? 'highlight' : ''}">${t.stats.deaths}</td>
              <td class="${t.stats.damageDealt === maxDamage && maxDamage > 0 ? 'highlight' : ''}">${t.stats.damageDealt}</td>
              <td class="${t.accuracy === maxAccuracy && maxAccuracy > 0 ? 'highlight' : ''}">${t.accuracy}%</td>
              <td>${t.stats.shotsFired}</td>
              <td>${t.stats.powerUpsCollected}</td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    `;
  } else {
    // Original 2-column layout for 2 players
    const t1 = tankData[0];
    const t2 = tankData[1];

    const highlight = (val1, val2, higherIsBetter = true) => {
      if (val1 === val2) return ['', ''];
      if (higherIsBetter) {
        return val1 > val2 ? ['highlight', ''] : ['', 'highlight'];
      } else {
        return val1 < val2 ? ['highlight', ''] : ['', 'highlight'];
      }
    };

    const accHighlight = highlight(t1.accuracy, t2.accuracy);
    const dmgHighlight = highlight(t1.stats.damageDealt, t2.stats.damageDealt);
    const killsHighlight = highlight(t1.stats.kills, t2.stats.kills);
    const deathsHighlight = highlight(t1.stats.deaths, t2.stats.deaths, false);
    const puHighlight = highlight(t1.stats.powerUpsCollected, t2.stats.powerUpsCollected);

    container.innerHTML = `
      <div class="stats-column tank1">
        <div class="stats-header" style="color: ${t1.color}">${escapeHtml(t1.name)}</div>
        <div class="stat-row">
          <span class="stat-value">${t1.stats.shotsFired}</span>
          <span class="stat-label">Shots</span>
        </div>
        <div class="stat-row">
          <span class="stat-value ${accHighlight[0]}">${t1.accuracy}%</span>
          <span class="stat-label">Accuracy</span>
        </div>
        <div class="stat-row">
          <span class="stat-value ${dmgHighlight[0]}">${t1.stats.damageDealt}</span>
          <span class="stat-label">Damage</span>
        </div>
        <div class="stat-row">
          <span class="stat-value ${killsHighlight[0]}">${t1.stats.kills}</span>
          <span class="stat-label">Kills</span>
        </div>
        <div class="stat-row">
          <span class="stat-value ${deathsHighlight[0]}">${t1.stats.deaths}</span>
          <span class="stat-label">Deaths</span>
        </div>
        <div class="stat-row">
          <span class="stat-value ${puHighlight[0]}">${t1.stats.powerUpsCollected}</span>
          <span class="stat-label">Power-Ups</span>
        </div>
        <div class="stat-row">
          <span class="stat-value">${formatTime(t1.stats.survivalTime)}</span>
          <span class="stat-label">Alive</span>
        </div>
      </div>
      <div class="stats-column tank2">
        <div class="stats-header" style="color: ${t2.color}">${escapeHtml(t2.name)}</div>
        <div class="stat-row">
          <span class="stat-label">Shots</span>
          <span class="stat-value">${t2.stats.shotsFired}</span>
        </div>
        <div class="stat-row">
          <span class="stat-label">Accuracy</span>
          <span class="stat-value ${accHighlight[1]}">${t2.accuracy}%</span>
        </div>
        <div class="stat-row">
          <span class="stat-label">Damage</span>
          <span class="stat-value ${dmgHighlight[1]}">${t2.stats.damageDealt}</span>
        </div>
        <div class="stat-row">
          <span class="stat-label">Kills</span>
          <span class="stat-value ${killsHighlight[1]}">${t2.stats.kills}</span>
        </div>
        <div class="stat-row">
          <span class="stat-label">Deaths</span>
          <span class="stat-value ${deathsHighlight[1]}">${t2.stats.deaths}</span>
        </div>
        <div class="stat-row">
          <span class="stat-label">Power-Ups</span>
          <span class="stat-value ${puHighlight[1]}">${t2.stats.powerUpsCollected}</span>
        </div>
        <div class="stat-row">
          <span class="stat-label">Alive</span>
          <span class="stat-value">${formatTime(t2.stats.survivalTime)}</span>
        </div>
      </div>
    `;
  }
}
