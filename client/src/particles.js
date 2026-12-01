// === PARTICLE SYSTEMS ===
import { state, addParticle, addConfettiPiece, markConfettiTriggered } from './state.js';
import { CELL_SIZE, getTankColors, getTankColorsFromHex } from './config.js';

// === CONFETTI CANVAS ===
let confettiCanvas = null;
let confettiCtx = null;

export function initConfetti() {
  confettiCanvas = document.getElementById('confetti-canvas');
  if (confettiCanvas) {
    confettiCtx = confettiCanvas.getContext('2d');
    resizeConfettiCanvas();
    window.addEventListener('resize', resizeConfettiCanvas);
  }
}

function resizeConfettiCanvas() {
  if (confettiCanvas) {
    confettiCanvas.width = window.innerWidth;
    confettiCanvas.height = window.innerHeight;
  }
}

// === AAA EXPLOSION SYSTEM ===
export function createExplosion(x, y, type) {
  const cx = x * CELL_SIZE + CELL_SIZE / 2;
  const cy = y * CELL_SIZE + CELL_SIZE / 2;
  const isKill = type === 'kill';

  // === SHOCKWAVE RING ===
  addParticle({
    type: 'shockwave',
    x: cx,
    y: cy,
    radius: 5,
    maxRadius: isKill ? 80 : 50,
    life: 1,
    decay: isKill ? 0.03 : 0.05,
    color: isKill ? '#e94560' : '#ff6b35',
  });

  // Second shockwave for kills
  if (isKill) {
    setTimeout(() => {
      addParticle({
        type: 'shockwave',
        x: cx,
        y: cy,
        radius: 5,
        maxRadius: 60,
        life: 1,
        decay: 0.04,
        color: '#ffd93d',
      });
    }, 50);
  }

  // === FIRE CORE ===
  const fireCount = isKill ? 30 : 15;
  const fireColors = ['#ff6b35', '#ff4500', '#ffa500', '#ffd93d', '#ffffff'];
  for (let i = 0; i < fireCount; i++) {
    const angle = ((Math.PI * 2) * i) / fireCount + Math.random() * 0.5;
    const velocity = (isKill ? 6 : 3) * (0.5 + Math.random() * 0.5);
    addParticle({
      type: 'fire',
      x: cx + (Math.random() - 0.5) * 10,
      y: cy + (Math.random() - 0.5) * 10,
      vx: Math.cos(angle) * velocity,
      vy: Math.sin(angle) * velocity,
      life: 1,
      decay: 0.03 + Math.random() * 0.02,
      size: isKill ? 6 + Math.random() * 8 : 3 + Math.random() * 5,
      color: fireColors[Math.floor(Math.random() * fireColors.length)],
    });
  }

  // === SPARKS ===
  const sparkCount = isKill ? 25 : 12;
  for (let i = 0; i < sparkCount; i++) {
    const angle = Math.random() * Math.PI * 2;
    const velocity = (isKill ? 10 : 6) * (0.3 + Math.random() * 0.7);
    addParticle({
      type: 'spark',
      x: cx,
      y: cy,
      vx: Math.cos(angle) * velocity,
      vy: Math.sin(angle) * velocity,
      life: 1,
      decay: 0.04 + Math.random() * 0.03,
      size: 2 + Math.random() * 2,
      color: Math.random() > 0.5 ? '#ffffff' : '#ffd93d',
    });
  }

  // === DEBRIS (only for kills) ===
  if (isKill) {
    const debrisCount = 15;
    const debrisColors = ['#2a2a2a', '#3a3a3a', '#4a4a4a', '#333'];
    for (let i = 0; i < debrisCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const velocity = 4 + Math.random() * 6;
      addParticle({
        type: 'debris',
        x: cx + (Math.random() - 0.5) * 20,
        y: cy + (Math.random() - 0.5) * 20,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity - 3,
        life: 1,
        decay: 0.015 + Math.random() * 0.01,
        size: 3 + Math.random() * 5,
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 0.3,
        color: debrisColors[Math.floor(Math.random() * debrisColors.length)],
      });
    }
  }

  // === SMOKE ===
  const smokeCount = isKill ? 12 : 6;
  for (let i = 0; i < smokeCount; i++) {
    const delay = i * 30;
    setTimeout(() => {
      const angle = Math.random() * Math.PI * 2;
      const velocity = 0.5 + Math.random() * 1;
      addParticle({
        type: 'smoke',
        x: cx + (Math.random() - 0.5) * 30,
        y: cy + (Math.random() - 0.5) * 30,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity - 0.5,
        life: 1,
        decay: 0.01 + Math.random() * 0.005,
        size: 15 + Math.random() * 20,
        color: `rgba(60, 60, 60, 0.6)`,
      });
    }, delay);
  }
}

// === CONFETTI SYSTEM ===
export function createConfetti(winner) {
  if (state.confettiTriggered) return;
  markConfettiTriggered();

  // Colors based on winner
  let colors;
  const winnerTank = state.gameState?.tanks?.find((t) => t.id === winner);
  if (winnerTank) {
    const tankColors = getTankColors(winnerTank);
    colors = [tankColors.body, tankColors.light, tankColors.dark, '#ffd93d', '#ffffff'];
  } else {
    colors = ['#4ecca3', '#e94560', '#ffd93d', '#a855f7', '#ffffff'];
  }

  // Create confetti pieces
  for (let i = 0; i < 150; i++) {
    addConfettiPiece({
      x: Math.random() * window.innerWidth,
      y: -20 - Math.random() * 200,
      vx: (Math.random() - 0.5) * 4,
      vy: 2 + Math.random() * 3,
      width: 8 + Math.random() * 8,
      height: 6 + Math.random() * 6,
      rotation: Math.random() * Math.PI * 2,
      rotationSpeed: (Math.random() - 0.5) * 0.3,
      color: colors[Math.floor(Math.random() * colors.length)],
      life: 1,
      decay: 0.002 + Math.random() * 0.002,
    });
  }

  // Start confetti animation
  confettiLoop();
}

function confettiLoop() {
  updateConfetti();
  renderConfetti();
  if (state.confetti.length > 0) {
    requestAnimationFrame(confettiLoop);
  } else if (confettiCtx) {
    confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
  }
}

function updateConfetti() {
  state.confetti = state.confetti.filter((c) => {
    c.x += c.vx;
    c.y += c.vy;
    c.vy += 0.05; // Gravity
    c.vx *= 0.99; // Air resistance
    c.rotation += c.rotationSpeed;
    c.life -= c.decay;

    // Wind effect
    c.vx += Math.sin(c.y * 0.01) * 0.1;

    return c.life > 0 && c.y < window.innerHeight + 50;
  });
}

function renderConfetti() {
  if (!confettiCtx || state.confetti.length === 0) return;

  confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);

  state.confetti.forEach((c) => {
    confettiCtx.save();
    confettiCtx.translate(c.x, c.y);
    confettiCtx.rotate(c.rotation);
    confettiCtx.globalAlpha = c.life;

    // Draw confetti piece
    confettiCtx.fillStyle = c.color;
    confettiCtx.fillRect(-c.width / 2, -c.height / 2, c.width, c.height);

    // Highlight
    confettiCtx.fillStyle = 'rgba(255, 255, 255, 0.3)';
    confettiCtx.fillRect(-c.width / 2, -c.height / 2, c.width, c.height / 3);

    confettiCtx.restore();
  });
}

// === PARTICLE UPDATE ===
export function updateParticles() {
  state.particles = state.particles.filter((p) => {
    switch (p.type) {
      case 'shockwave':
        p.radius += (p.maxRadius - p.radius) * 0.15;
        p.life -= p.decay;
        break;

      case 'fire':
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.92;
        p.vy *= 0.92;
        p.size *= 0.95;
        p.life -= p.decay;
        break;

      case 'spark':
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.98;
        p.vy *= 0.98;
        p.life -= p.decay;
        break;

      case 'debris':
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.98;
        p.vy += 0.3; // Gravity
        p.rotation += p.rotationSpeed;
        p.life -= p.decay;
        break;

      case 'smoke':
        p.x += p.vx;
        p.y += p.vy;
        p.vy -= 0.02; // Slowly rise
        p.size *= 1.02; // Expand
        p.life -= p.decay;
        break;

      default:
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.96;
        p.vy *= 0.96;
        p.life -= p.decay;
    }
    return p.life > 0;
  });

  // Update damage numbers
  state.damageNumbers = state.damageNumbers.filter((d) => {
    d.y -= 1.5;
    d.life -= 0.02;
    return d.life > 0;
  });

  // Decay screen shake
  if (state.screenShake > 0) {
    state.screenShake *= 0.9;
  }
}

// === PARTICLE RENDERING ===
export function renderParticles(ctx) {
  state.particles.forEach((p) => {
    ctx.globalAlpha = p.life;

    switch (p.type) {
      case 'shockwave':
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 4 * p.life;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 20 * p.life;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.shadowBlur = 0;
        break;

      case 'fire':
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 10;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        break;

      case 'spark':
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        // Trail
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1;
        ctx.globalAlpha = p.life * 0.5;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 3, p.y - p.vy * 3);
        ctx.stroke();
        ctx.shadowBlur = 0;
        break;

      case 'debris':
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.15);
        ctx.restore();
        break;

      case 'smoke':
        const smokeGrad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
        smokeGrad.addColorStop(0, `rgba(50, 50, 50, ${p.life * 0.4})`);
        smokeGrad.addColorStop(0.5, `rgba(40, 40, 40, ${p.life * 0.2})`);
        smokeGrad.addColorStop(1, `rgba(30, 30, 30, 0)`);
        ctx.fillStyle = smokeGrad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        break;

      default:
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
        ctx.fill();
    }
  });
  ctx.globalAlpha = 1;
}

// === DAMAGE NUMBER RENDERING ===
export function renderDamageNumbers(ctx) {
  state.damageNumbers.forEach((d) => {
    ctx.globalAlpha = d.life;
    ctx.font = 'bold 16px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
    ctx.fillText(d.damage, d.x + 2, d.y + 2);

    // Main text
    ctx.fillStyle = d.color;
    ctx.shadowColor = d.color;
    ctx.shadowBlur = 10;
    ctx.fillText(d.damage, d.x, d.y);
    ctx.shadowBlur = 0;
  });
  ctx.globalAlpha = 1;
}
