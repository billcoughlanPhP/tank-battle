// === RENDERER MODULE ===
// Canvas rendering for the game

import { state } from './state.js';
import { CANVAS_PADDING, CELL_SIZE, COLORS, getTankColors, getTankColorsFromHex } from './config.js';
import { updateParticles, renderParticles, renderDamageNumbers } from './particles.js';

let canvas = null;
let ctx = null;

export function initRenderer() {
  canvas = document.getElementById('game-canvas');
  ctx = canvas.getContext('2d');
}

export function render() {
  if (!canvas || !ctx) return;

  const gameState = state.gameState;
  if (gameState) {
    const width = gameState.grid.width * CELL_SIZE + CANVAS_PADDING * 2;
    const height = gameState.grid.height * CELL_SIZE + CANVAS_PADDING * 2;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      canvas.style.setProperty('--arena-aspect', String(width / height));
    }
  }

  updateParticles();

  ctx.fillStyle = COLORS.background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!gameState) {
    requestAnimationFrame(render);
    return;
  }

  // Apply screen shake
  ctx.save();
  ctx.translate(CANVAS_PADDING, CANVAS_PADDING);
  if (state.screenShake > 0.5) {
    ctx.translate((Math.random() - 0.5) * state.screenShake, (Math.random() - 0.5) * state.screenShake);
  }

  const { grid, tanks, projectiles, visibility } = gameState;

  // === TERRAIN RENDERING ===
  renderTerrain(ctx, grid);

  // === GRID DOTS ===
  ctx.fillStyle = COLORS.gridDot;
  for (let x = 0; x <= grid.width; x++) {
    for (let y = 0; y <= grid.height; y++) {
      ctx.beginPath();
      ctx.arc(x * CELL_SIZE, y * CELL_SIZE, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // === VIEW CONES ===
  renderViewCones(ctx, tanks, visibility);

  // === OBSTACLES ===
  renderObstacles(ctx, grid);

  // === POWER-UPS ===
  renderPowerUps(ctx, grid.powerUps);

  // === PROJECTILES ===
  renderProjectiles(ctx, projectiles, tanks);

  // === TANKS ===
  renderTanks(ctx, tanks);

  // === PARTICLES ===
  renderParticles(ctx);

  // === DAMAGE NUMBERS ===
  renderDamageNumbers(ctx);

  ctx.restore(); // End screen shake

  requestAnimationFrame(render);
}

// === TERRAIN RENDERING ===
function renderTerrain(ctx, grid) {
  if (!grid.elevation) return;

  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      const elev = grid.elevation[y]?.[x] ?? 1;
      const px = x * CELL_SIZE;
      const py = y * CELL_SIZE;

      if (elev === 0) {
        // VALLEY - Darker terrain
        ctx.fillStyle = '#1a2a1a';
        ctx.fillRect(px, py, CELL_SIZE, CELL_SIZE);

        // Borders
        const rightElev = grid.elevation[y]?.[x + 1] ?? 1;
        const bottomElev = grid.elevation[y + 1]?.[x] ?? 1;
        const leftElev = grid.elevation[y]?.[x - 1] ?? 1;
        const topElev = grid.elevation[y - 1]?.[x] ?? 1;

        ctx.strokeStyle = 'rgba(40, 80, 40, 0.5)';
        ctx.lineWidth = 1;
        if (rightElev !== 0) {
          ctx.beginPath();
          ctx.moveTo(px + CELL_SIZE, py);
          ctx.lineTo(px + CELL_SIZE, py + CELL_SIZE);
          ctx.stroke();
        }
        if (bottomElev !== 0) {
          ctx.beginPath();
          ctx.moveTo(px, py + CELL_SIZE);
          ctx.lineTo(px + CELL_SIZE, py + CELL_SIZE);
          ctx.stroke();
        }
        if (leftElev !== 0) {
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px, py + CELL_SIZE);
          ctx.stroke();
        }
        if (topElev !== 0) {
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + CELL_SIZE, py);
          ctx.stroke();
        }
      } else if (elev === 2) {
        // HILL - Lighter terrain
        ctx.fillStyle = '#4a5a4a';
        ctx.fillRect(px, py, CELL_SIZE, CELL_SIZE);

        const rightElev = grid.elevation[y]?.[x + 1] ?? 1;
        const bottomElev = grid.elevation[y + 1]?.[x] ?? 1;
        const leftElev = grid.elevation[y]?.[x - 1] ?? 1;
        const topElev = grid.elevation[y - 1]?.[x] ?? 1;

        ctx.strokeStyle = 'rgba(100, 120, 100, 0.5)';
        ctx.lineWidth = 1;
        if (rightElev !== 2) {
          ctx.beginPath();
          ctx.moveTo(px + CELL_SIZE, py);
          ctx.lineTo(px + CELL_SIZE, py + CELL_SIZE);
          ctx.stroke();
        }
        if (bottomElev !== 2) {
          ctx.beginPath();
          ctx.moveTo(px, py + CELL_SIZE);
          ctx.lineTo(px + CELL_SIZE, py + CELL_SIZE);
          ctx.stroke();
        }
        if (leftElev !== 2) {
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px, py + CELL_SIZE);
          ctx.stroke();
        }
        if (topElev !== 2) {
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + CELL_SIZE, py);
          ctx.stroke();
        }
      }
    }
  }
}

// === VIEW CONE RENDERING ===
function renderViewCones(ctx, tanks, visibility) {
  const tankVisibility = tanks.map((tank, index) => ({
    tank,
    index,
    cells: new Set(visibility[tank.id]?.visibleCells || []),
    colors: getTankColors(tank),
  }));

  // Track cells visible to multiple tanks
  const cellVisCount = new Map();
  tankVisibility.forEach(({ cells }) => {
    cells.forEach((cell) => {
      cellVisCount.set(cell, (cellVisCount.get(cell) || 0) + 1);
    });
  });

  // Draw view cones for each tank
  tankVisibility.forEach(({ tank, index, cells, colors }) => {
    // viewMode: 0 = all, 1+ = only that tank
    if (state.viewMode !== 0 && state.viewMode !== index + 1) return;
    if (!tank.alive) return;

    // Draw filled cells
    cells.forEach((cell) => {
      const [x, y] = cell.split(',').map(Number);
      const px = x * CELL_SIZE;
      const py = y * CELL_SIZE;

      if (state.viewMode === 0 && cellVisCount.get(cell) > 1) {
        ctx.fillStyle = COLORS.bothVision;
      } else {
        ctx.fillStyle = colors.vision;
      }
      ctx.fillRect(px, py, CELL_SIZE, CELL_SIZE);
    });

    // Draw border on outer edge
    ctx.strokeStyle = colors.visionBorder;
    ctx.lineWidth = 2;
    cells.forEach((cell) => {
      const [x, y] = cell.split(',').map(Number);
      const px = x * CELL_SIZE;
      const py = y * CELL_SIZE;

      if (!cells.has(`${x + 1},${y}`)) {
        ctx.beginPath();
        ctx.moveTo(px + CELL_SIZE, py);
        ctx.lineTo(px + CELL_SIZE, py + CELL_SIZE);
        ctx.stroke();
      }
      if (!cells.has(`${x - 1},${y}`)) {
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px, py + CELL_SIZE);
        ctx.stroke();
      }
      if (!cells.has(`${x},${y + 1}`)) {
        ctx.beginPath();
        ctx.moveTo(px, py + CELL_SIZE);
        ctx.lineTo(px + CELL_SIZE, py + CELL_SIZE);
        ctx.stroke();
      }
      if (!cells.has(`${x},${y - 1}`)) {
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + CELL_SIZE, py);
        ctx.stroke();
      }
    });
  });
}

// === OBSTACLE RENDERING ===
function renderObstacles(ctx, grid) {
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      if (grid.cells[y][x] === 1) {
        const ox = x * CELL_SIZE + 2;
        const oy = y * CELL_SIZE + 2;
        const ow = CELL_SIZE - 4;
        const oh = CELL_SIZE - 4;

        // Deep shadow
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(ox + 4, oy + 4, ow, oh);

        // Base - dark metallic
        const baseGrad = ctx.createLinearGradient(ox, oy, ox + ow, oy + oh);
        baseGrad.addColorStop(0, '#4a5568');
        baseGrad.addColorStop(0.3, '#2d3748');
        baseGrad.addColorStop(0.7, '#1a202c');
        baseGrad.addColorStop(1, '#0d1117');
        ctx.fillStyle = baseGrad;
        ctx.fillRect(ox, oy, ow, oh);

        // Top highlight
        const topGrad = ctx.createLinearGradient(ox, oy, ox, oy + oh * 0.4);
        topGrad.addColorStop(0, 'rgba(160, 180, 200, 0.4)');
        topGrad.addColorStop(1, 'rgba(100, 120, 140, 0)');
        ctx.fillStyle = topGrad;
        ctx.fillRect(ox, oy, ow, oh * 0.4);

        // Left edge highlight
        ctx.fillStyle = 'rgba(130, 150, 170, 0.3)';
        ctx.fillRect(ox, oy, 3, oh);

        // Bottom/right shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
        ctx.fillRect(ox + ow - 3, oy, 3, oh);
        ctx.fillRect(ox, oy + oh - 3, ow, 3);

        // Rivets
        ctx.fillStyle = 'rgba(80, 100, 120, 0.5)';
        const rivetSize = 2;
        ctx.beginPath();
        ctx.arc(ox + 5, oy + 5, rivetSize, 0, Math.PI * 2);
        ctx.arc(ox + ow - 5, oy + 5, rivetSize, 0, Math.PI * 2);
        ctx.arc(ox + 5, oy + oh - 5, rivetSize, 0, Math.PI * 2);
        ctx.arc(ox + ow - 5, oy + oh - 5, rivetSize, 0, Math.PI * 2);
        ctx.fill();

        // Warning stripe (some blocks)
        const blockNoise = (Math.sin(x * 7.3 + y * 11.7) * 43758.5453) % 1;
        if (blockNoise > 0.7) {
          ctx.fillStyle = 'rgba(233, 69, 96, 0.15)';
          for (let i = 0; i < 3; i++) {
            ctx.fillRect(ox + i * 8, oy + oh - 6, 4, 4);
          }
        }

        // Border
        ctx.strokeStyle = 'rgba(100, 120, 140, 0.5)';
        ctx.lineWidth = 1;
        ctx.strokeRect(ox + 0.5, oy + 0.5, ow - 1, oh - 1);
      }
    }
  }
}

// === POWER-UP RENDERING ===
function renderPowerUps(ctx, powerUps) {
  const time = performance.now() * 0.001;

  powerUps.forEach((powerUp, idx) => {
    const px = powerUp.x * CELL_SIZE + CELL_SIZE / 2;
    const py = powerUp.y * CELL_SIZE + CELL_SIZE / 2;

    let primaryColor, secondaryColor, glowColor, icon, label;
    switch (powerUp.type) {
      case 'health':
        primaryColor = '#4ecca3';
        secondaryColor = '#2d8a6e';
        glowColor = 'rgba(78, 204, 163, 0.6)';
        icon = '+';
        label = 'HEAL';
        break;
      case 'shield':
        primaryColor = '#00d4ff';
        secondaryColor = '#0099cc';
        glowColor = 'rgba(0, 212, 255, 0.6)';
        icon = '▣';
        label = 'SHIELD';
        break;
      case 'speed':
        primaryColor = '#a855f7';
        secondaryColor = '#7c3aed';
        glowColor = 'rgba(168, 85, 247, 0.6)';
        icon = '▶';
        label = 'SPEED';
        break;
      case 'rapidfire':
        primaryColor = '#fbbf24';
        secondaryColor = '#d97706';
        glowColor = 'rgba(251, 191, 36, 0.6)';
        icon = '●●';
        label = 'RAPID';
        break;
      case 'emp':
        primaryColor = '#ef4444';
        secondaryColor = '#b91c1c';
        glowColor = 'rgba(239, 68, 68, 0.6)';
        icon = '⚡';
        label = 'STUN';
        break;
      default:
        primaryColor = '#fff';
        secondaryColor = '#ccc';
        glowColor = 'rgba(255, 255, 255, 0.6)';
        icon = '?';
        label = '???';
    }

    // Floating animation
    const floatY = Math.sin(time * 2 + idx) * 3;
    const rotation = time * 0.5 + idx * 0.7;
    const pulse = 1 + Math.sin(time * 3 + idx) * 0.1;
    const actualY = py + floatY;

    // Outer glow
    const outerGlow = ctx.createRadialGradient(px, actualY, 0, px, actualY, 25 * pulse);
    outerGlow.addColorStop(0, glowColor);
    outerGlow.addColorStop(0.5, glowColor.replace('0.6', '0.2'));
    outerGlow.addColorStop(1, 'transparent');
    ctx.fillStyle = outerGlow;
    ctx.beginPath();
    ctx.arc(px, actualY, 25 * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Draw hexagon
    ctx.save();
    ctx.translate(px, actualY);
    ctx.rotate(rotation);

    const hexSize = 12 * pulse;

    function drawHex(size) {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i - Math.PI / 2;
        const hx = Math.cos(angle) * size;
        const hy = Math.sin(angle) * size;
        if (i === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.closePath();
    }

    // Shadow
    ctx.save();
    ctx.translate(2, 2);
    drawHex(hexSize);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.fill();
    ctx.restore();

    // Main hexagon
    drawHex(hexSize);
    const hexGrad = ctx.createLinearGradient(-hexSize, -hexSize, hexSize, hexSize);
    hexGrad.addColorStop(0, primaryColor);
    hexGrad.addColorStop(0.5, secondaryColor);
    hexGrad.addColorStop(1, primaryColor);
    ctx.fillStyle = hexGrad;
    ctx.fill();

    // Inner highlight
    drawHex(hexSize * 0.7);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fill();

    // Border
    drawHex(hexSize);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.restore();

    // Icon
    ctx.fillStyle = '#000';
    ctx.font = 'bold 12px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(icon, px, actualY);

    // Label
    ctx.fillStyle = primaryColor;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.8)';
    ctx.lineWidth = 3;
    ctx.font = 'bold 9px Orbitron, sans-serif';
    ctx.strokeText(label, px, actualY + 22);
    ctx.fillText(label, px, actualY + 22);

    // Sparkles
    for (let i = 0; i < 3; i++) {
      const sparkleAngle = time * 2 + ((Math.PI * 2) / 3) * i;
      const sparkleRadius = 18 + Math.sin(time * 4 + i) * 3;
      const sx = px + Math.cos(sparkleAngle) * sparkleRadius;
      const sy = actualY + Math.sin(sparkleAngle) * sparkleRadius;
      const sparkleSize = 2 + Math.sin(time * 5 + i) * 1;

      ctx.fillStyle = primaryColor;
      ctx.globalAlpha = 0.6 + Math.sin(time * 3 + i) * 0.4;
      ctx.beginPath();
      ctx.arc(sx, sy, sparkleSize, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  });
}

// === PROJECTILE RENDERING ===
function renderProjectiles(ctx, projectiles, tanks) {
  const projTime = performance.now() * 0.005;

  projectiles.forEach((proj) => {
    if (proj.path.length < 2) return;

    const startX = proj.path[0].x * CELL_SIZE;
    const startY = proj.path[0].y * CELL_SIZE;
    const endX = proj.path[proj.path.length - 1].x * CELL_SIZE;
    const endY = proj.path[proj.path.length - 1].y * CELL_SIZE;

    // Shooter colors
    const shooterTank = tanks.find((t) => t.id === proj.tankId);
    const shooterColors = shooterTank ? getTankColors(shooterTank) : getTankColorsFromHex('#ffffff');
    const coreColor = shooterColors.light;
    const glowColor = shooterColors.vision.replace('0.12', '0.6');
    const trailColor = shooterColors.vision.replace('0.12', '0.3');

    // Energy trail
    ctx.lineCap = 'round';
    for (let i = 0; i < proj.path.length - 1; i++) {
      const p1 = proj.path[i];
      const p2 = proj.path[i + 1];
      const alpha = (i / proj.path.length) * 0.8;

      ctx.strokeStyle = trailColor.replace('0.3', (alpha * 0.4).toFixed(2));
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(p1.x * CELL_SIZE, p1.y * CELL_SIZE);
      ctx.lineTo(p2.x * CELL_SIZE, p2.y * CELL_SIZE);
      ctx.stroke();

      ctx.strokeStyle = glowColor.replace('0.6', (alpha * 0.8).toFixed(2));
      ctx.lineWidth = 6;
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.6})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Plasma bolt
    const glowPulse = 1 + Math.sin(projTime * 10) * 0.3;
    const boltGlow = ctx.createRadialGradient(endX, endY, 0, endX, endY, 15 * glowPulse);
    boltGlow.addColorStop(0, glowColor);
    boltGlow.addColorStop(0.5, trailColor);
    boltGlow.addColorStop(1, 'transparent');
    ctx.fillStyle = boltGlow;
    ctx.beginPath();
    ctx.arc(endX, endY, 15 * glowPulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = coreColor;
    ctx.shadowColor = coreColor;
    ctx.shadowBlur = 15;
    ctx.beginPath();
    ctx.arc(endX, endY, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(endX, endY, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Muzzle flash
    const flashIntensity = Math.max(0, 1 - proj.path.length * 0.15);
    if (flashIntensity > 0) {
      const flashGlow = ctx.createRadialGradient(startX, startY, 0, startX, startY, 25);
      flashGlow.addColorStop(0, `rgba(255, 255, 200, ${flashIntensity * 0.8})`);
      flashGlow.addColorStop(0.3, `rgba(255, 200, 100, ${flashIntensity * 0.5})`);
      flashGlow.addColorStop(0.6, `rgba(255, 150, 50, ${flashIntensity * 0.3})`);
      flashGlow.addColorStop(1, 'transparent');
      ctx.fillStyle = flashGlow;
      ctx.beginPath();
      ctx.arc(startX, startY, 25, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = `rgba(255, 255, 255, ${flashIntensity})`;
      ctx.beginPath();
      ctx.arc(startX, startY, 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(255, 255, 150, ${flashIntensity * 0.7})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i + projTime;
        const spikeLen = 12 + Math.sin(projTime * 20 + i) * 4;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(startX + Math.cos(angle) * spikeLen, startY + Math.sin(angle) * spikeLen);
        ctx.stroke();
      }
    }
  });
}

// === TANK RENDERING ===
function renderTanks(ctx, tanks) {
  const tankTime = performance.now() * 0.001;

  tanks.forEach((tank, tankIndex) => {
    if (!tank.alive) return;

    const tx = tank.x * CELL_SIZE;
    const ty = tank.y * CELL_SIZE;
    const colors = getTankColors(tank);
    const trackDirection = tankIndex % 2 === 0 ? 1 : -1;

    ctx.save();
    ctx.translate(tx, ty);

    // Ground shadow
    ctx.save();
    ctx.rotate(((tank.chassisRotation - 90) * Math.PI) / 180);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.beginPath();
    ctx.ellipse(3, 3, 22, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Chassis
    ctx.save();
    ctx.rotate(((tank.chassisRotation - 90) * Math.PI) / 180);

    const trackOffset = ((tankTime * -20) % 6);

    // Left track
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(-19, -16, 38, 7);
    ctx.fillStyle = '#2d2d2d';
    for (let i = -18; i < 19; i += 6) {
      const segX = i + trackOffset * trackDirection;
      ctx.fillRect(segX, -15, 4, 5);
    }
    ctx.fillStyle = '#3a3a3a';
    ctx.fillRect(-18, -16, 36, 2);

    // Drive wheels left
    ctx.fillStyle = '#252525';
    ctx.beginPath();
    ctx.arc(-15, -12, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a3a3a';
    ctx.beginPath();
    ctx.arc(-15, -12, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#252525';
    ctx.beginPath();
    ctx.arc(15, -12, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a3a3a';
    ctx.beginPath();
    ctx.arc(15, -12, 2, 0, Math.PI * 2);
    ctx.fill();

    // Right track
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(-19, 9, 38, 7);
    ctx.fillStyle = '#2d2d2d';
    for (let i = -18; i < 19; i += 6) {
      const segX = i + trackOffset * trackDirection;
      ctx.fillRect(segX, 10, 4, 5);
    }
    ctx.fillStyle = '#3a3a3a';
    ctx.fillRect(-18, 9, 36, 2);

    // Drive wheels right
    ctx.fillStyle = '#252525';
    ctx.beginPath();
    ctx.arc(-15, 12, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(15, 12, 4, 0, Math.PI * 2);
    ctx.fill();

    // Hull shadow
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.moveTo(-14, -10);
    ctx.lineTo(16, -10);
    ctx.lineTo(14, 10);
    ctx.lineTo(-14, 10);
    ctx.closePath();
    ctx.fill();

    // Hull
    const hullGrad = ctx.createLinearGradient(-14, -8, 14, 8);
    hullGrad.addColorStop(0, colors.dark);
    hullGrad.addColorStop(0.3, colors.body);
    hullGrad.addColorStop(0.7, colors.body);
    hullGrad.addColorStop(1, colors.dark);
    ctx.fillStyle = hullGrad;
    ctx.beginPath();
    ctx.moveTo(-12, -8);
    ctx.lineTo(14, -8);
    ctx.lineTo(12, 8);
    ctx.lineTo(-12, 8);
    ctx.closePath();
    ctx.fill();

    // Hull highlight
    ctx.fillStyle = colors.light;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.moveTo(-12, -8);
    ctx.lineTo(14, -8);
    ctx.lineTo(12, -4);
    ctx.lineTo(-12, -4);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;

    // Reactive armor
    ctx.fillStyle = colors.dark;
    ctx.fillRect(-10, -6, 5, 4);
    ctx.fillRect(0, -6, 5, 4);
    ctx.fillRect(8, -6, 4, 4);

    ctx.fillStyle = colors.light;
    ctx.globalAlpha = 0.4;
    ctx.fillRect(-10, -6, 5, 1);
    ctx.fillRect(0, -6, 5, 1);
    ctx.fillRect(8, -6, 4, 1);
    ctx.globalAlpha = 1;

    // Engine deck
    ctx.fillStyle = '#2a2a2a';
    ctx.fillRect(-10, 2, 8, 5);
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-9 + i * 2, 3);
      ctx.lineTo(-9 + i * 2, 6);
      ctx.stroke();
    }

    ctx.strokeStyle = colors.dark;
    ctx.lineWidth = 1;
    ctx.strokeRect(-12, -8, 26, 16);

    ctx.restore();

    // Turret
    ctx.save();
    const absoluteTurretAngle = tank.chassisRotation + tank.turretRotation;
    ctx.rotate(((absoluteTurretAngle - 90) * Math.PI) / 180);

    // Barrel shadow
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(3, -2.5, 26, 5);

    // Main barrel
    const barrelGrad = ctx.createLinearGradient(0, -3, 0, 3);
    barrelGrad.addColorStop(0, '#5a5a5a');
    barrelGrad.addColorStop(0.3, '#4a4a4a');
    barrelGrad.addColorStop(0.7, '#3a3a3a');
    barrelGrad.addColorStop(1, '#2a2a2a');
    ctx.fillStyle = barrelGrad;
    ctx.fillRect(8, -2, 18, 4);

    ctx.fillStyle = '#3a3a3a';
    ctx.fillRect(6, -3, 6, 6);

    // Muzzle brake
    ctx.fillStyle = '#4a4a4a';
    ctx.fillRect(24, -3, 4, 6);
    ctx.fillStyle = '#2a2a2a';
    ctx.fillRect(25, -2, 2, 1);
    ctx.fillRect(25, 1, 2, 1);

    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(8, -2, 18, 1);

    // Turret base shadow
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(2, 2, 11, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // Turret ring
    ctx.fillStyle = '#2a2a2a';
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();

    // Turret body
    const turretGrad = ctx.createRadialGradient(-2, -2, 0, 0, 0, 10);
    turretGrad.addColorStop(0, colors.light);
    turretGrad.addColorStop(0.4, colors.body);
    turretGrad.addColorStop(1, colors.dark);
    ctx.fillStyle = turretGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();

    // Hatch
    ctx.fillStyle = colors.dark;
    ctx.beginPath();
    ctx.ellipse(-2, 0, 4, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = colors.body;
    ctx.beginPath();
    ctx.ellipse(-2, 0, 3, 2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#4a4a4a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-4, 0);
    ctx.lineTo(0, 0);
    ctx.stroke();

    // Antenna
    ctx.strokeStyle = '#5a5a5a';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-6, -2);
    ctx.lineTo(-8, -14);
    ctx.stroke();
    ctx.fillStyle = colors.body;
    ctx.beginPath();
    ctx.arc(-8, -14, 2, 0, Math.PI * 2);
    ctx.fill();

    // Storage box
    ctx.fillStyle = colors.dark;
    ctx.fillRect(2, 4, 6, 4);
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.lineWidth = 0.5;
    ctx.strokeRect(2, 4, 6, 4);

    // Tank emblem
    const emblemSymbols = ['α', 'Ω', 'Δ', 'Σ', 'Φ', 'Ψ'];
    ctx.fillStyle = colors.vision.replace('0.12', '0.6');
    ctx.font = 'bold 6px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emblemSymbols[tankIndex] || (tankIndex + 1).toString(), 0, 5);

    ctx.restore();

    // Health bar
    const hpPercent = tank.hp / 100;
    const barWidth = 36;
    const barHeight = 6;
    const barX = -barWidth / 2;
    const barY = -28;

    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(barX - 1, barY - 1, barWidth + 2, barHeight + 2);

    const hpColor = hpPercent > 0.6 ? '#4ecca3' : hpPercent > 0.3 ? '#ffd93d' : '#e94560';
    ctx.fillStyle = hpColor;
    ctx.fillRect(barX, barY, barWidth * hpPercent, barHeight);

    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 1;
    ctx.strokeRect(barX, barY, barWidth, barHeight);

    // Active effects
    const effects = tank.effects || {};

    // Shield effect
    if (effects.shield > 0) {
      ctx.strokeStyle = COLORS.powerupShield;
      ctx.lineWidth = 3;
      ctx.shadowColor = COLORS.powerupShield;
      ctx.shadowBlur = 15;

      const shieldAngle = performance.now() / 500;
      ctx.beginPath();
      ctx.arc(0, 0, 28, shieldAngle, shieldAngle + Math.PI * 1.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 28, shieldAngle + Math.PI, shieldAngle + Math.PI * 2.5);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // Speed boost
    if (effects.speedBoost > 0) {
      ctx.shadowColor = COLORS.powerupSpeed;
      ctx.shadowBlur = 20;
      ctx.fillStyle = 'rgba(168, 85, 247, 0.3)';
      ctx.beginPath();
      ctx.arc(0, 0, 25, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // Rapid fire
    if (effects.rapidFire > 0) {
      ctx.fillStyle = COLORS.powerupRapidfire;
      for (let i = 0; i < 4; i++) {
        const sparkAngle = performance.now() / 100 + (i * Math.PI) / 2;
        const sparkX = Math.cos(sparkAngle) * 22;
        const sparkY = Math.sin(sparkAngle) * 22;
        ctx.beginPath();
        ctx.arc(sparkX, sparkY, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // EMP disabled
    if (effects.empDisabled > 0) {
      const flicker = Math.sin(performance.now() / 50) > 0;
      if (flicker) {
        ctx.fillStyle = 'rgba(255, 68, 68, 0.4)';
        ctx.beginPath();
        ctx.arc(0, 0, 30, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#ff4444';
      ctx.font = 'bold 8px Arial';
      ctx.textAlign = 'center';
      ctx.fillText('EMP', 0, 35);
    }

    // Team indicator
    ctx.shadowColor = colors.body;
    ctx.shadowBlur = 15;
    ctx.fillStyle = colors.body;
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.restore();
  });
}
