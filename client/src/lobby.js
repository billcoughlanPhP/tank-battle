// === LOBBY MODULE ===
// Lobby UI rendering and event handling

import { state, updateLobbyState } from './state.js';
import * as api from './api.js';

let lobbyModal = null;

export function initLobby() {
  lobbyModal = document.getElementById('lobby-modal');

  // Add slot button
  document.getElementById('add-slot-btn').addEventListener('click', handleAddSlot);

  // Config dropdowns
  document.getElementById('lobby-time').addEventListener('change', handleTimeChange);
  document.getElementById('lobby-score').addEventListener('change', handleScoreChange);
  document.getElementById('lobby-grid').addEventListener('change', handleGridChange);

  // Cancel button
  document.getElementById('cancel-lobby-btn').addEventListener('click', hideLobbyModal);

  // Close on overlay click
  lobbyModal.addEventListener('click', (e) => {
    if (e.target.id === 'lobby-modal') {
      hideLobbyModal();
    }
  });
}

export function showLobbyModal() {
  lobbyModal.classList.add('show');
  refreshLobbyState();
}

// Expose for testing - set after DOM is ready
export function exposeForTesting() {
  if (typeof window !== 'undefined') {
    window.showLobbyModal = showLobbyModal;
  }
}

export function hideLobbyModal() {
  lobbyModal.classList.remove('show');
}

export async function refreshLobbyState() {
  try {
    const newState = await api.fetchLobbyState();
    updateLobbyState(newState);
    renderLobby();
  } catch (err) {
    console.error('Failed to fetch lobby state:', err);
  }
}

export function renderLobby() {
  const lobbyState = state.lobbyState;
  const slotsContainer = document.getElementById('lobby-slots');
  const botsListContainer = document.getElementById('lobby-bots-list');
  const botsCountEl = document.getElementById('bots-count');
  const addSlotBtn = document.getElementById('add-slot-btn');

  // Render slots
  const canRemoveSlots = lobbyState.slots.length > 2;
  slotsContainer.innerHTML = lobbyState.slots
    .map((slot, index) => {
      const assignedBot = lobbyState.bots.find((b) => b.id === slot.botId);
      const slotColor = lobbyState.colors.find((c) => c.id === slot.color);

      return `
      <div class="lobby-slot ${assignedBot ? 'assigned' : ''}" style="--slot-color: ${slotColor?.hex || '#a855f7'}">
        <div class="slot-number">SLOT ${index + 1}</div>
        <select class="slot-bot-select" data-slot="${index}" aria-label="Select bot for slot ${index + 1}">
          <option value="">-- Select Bot --</option>
          ${lobbyState.bots
            .map(
              (bot) => `
            <option value="${bot.id}" ${slot.botId === bot.id ? 'selected' : ''} ${bot.status === 'offline' ? 'disabled' : ''}>
              ${bot.name} ${bot.status === 'offline' ? '(offline)' : ''}
            </option>
          `
            )
            .join('')}
        </select>
        <div class="slot-color-select">
          ${lobbyState.colors
            .map((color) => {
              const isUsed = lobbyState.slots.some((s, i) => i !== index && s.color === color.id);
              const isSelected = slot.color === color.id;
              return `
              <div class="color-option ${isSelected ? 'selected' : ''} ${isUsed ? 'used' : ''}"
                   style="background-color: ${color.hex}"
                   data-slot="${index}"
                   data-color="${color.id}"
                   title="${color.name}${isUsed ? ' (in use)' : ''}">
              </div>
            `;
            })
            .join('')}
        </div>
        <button class="slot-remove-btn ${canRemoveSlots ? '' : 'hidden'}" data-slot="${index}" title="Remove slot">✕</button>
      </div>
    `;
    })
    .join('');

  // Add event listeners for bot selects
  slotsContainer.querySelectorAll('.slot-bot-select').forEach((select) => {
    select.addEventListener('change', async (e) => {
      const slotIndex = parseInt(e.target.dataset.slot);
      const botId = e.target.value || null;
      await handleAssignBot(slotIndex, botId);
    });
  });

  // Add event listeners for color options
  slotsContainer.querySelectorAll('.color-option:not(.used)').forEach((option) => {
    option.addEventListener('click', async (e) => {
      const slotIndex = parseInt(e.target.dataset.slot);
      const colorId = e.target.dataset.color;
      await handleColorChange(slotIndex, colorId);
    });
  });

  // Add event listeners for slot remove buttons
  slotsContainer.querySelectorAll('.slot-remove-btn').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      const slotIndex = parseInt(e.target.dataset.slot);
      await handleRemoveSlot(slotIndex);
    });
  });

  // Render bots list (only unassigned bots)
  const unassignedBots = lobbyState.bots.filter((b) => b.assignedSlot === null);
  const onlineBots = unassignedBots.filter((b) => b.status === 'online').length;
  botsCountEl.textContent = `${onlineBots} online`;

  if (unassignedBots.length === 0) {
    const msg = lobbyState.bots.length === 0 ? 'No bots available. Start your bots!' : 'All bots assigned to slots.';
    botsListContainer.innerHTML = `<div class="no-bots">${msg}</div>`;
  } else {
    botsListContainer.innerHTML = unassignedBots
      .map(
        (bot) => `
      <div class="bot-chip ${bot.status}">
        <div class="bot-chip-status"></div>
        <span>${bot.name}</span>
      </div>
    `
      )
      .join('');
  }

  // Update button states
  addSlotBtn.disabled = lobbyState.slots.length >= 6;

  // Sync config dropdowns with server state
  if (lobbyState.config) {
    const timeSelect = document.getElementById('lobby-time');
    const scoreSelect = document.getElementById('lobby-score');
    const gridSelect = document.getElementById('lobby-grid');
    if (timeSelect && timeSelect.value !== String(lobbyState.config.timeLimit)) {
      timeSelect.value = lobbyState.config.timeLimit;
    }
    if (scoreSelect && scoreSelect.value !== String(lobbyState.config.scoreLimit)) {
      scoreSelect.value = lobbyState.config.scoreLimit;
    }
    if (gridSelect && gridSelect.value !== lobbyState.config.gridSize) {
      gridSelect.value = lobbyState.config.gridSize;
    }
  }
}

// === EVENT HANDLERS ===

async function handleAssignBot(slotIndex, botId) {
  try {
    await api.assignBotToSlot(slotIndex, botId);
    await refreshLobbyState();
  } catch (err) {
    console.error('Failed to assign bot:', err);
  }
}

async function handleColorChange(slotIndex, colorId) {
  try {
    await api.changeSlotColor(slotIndex, colorId);
    await refreshLobbyState();
  } catch (err) {
    console.error('Failed to change color:', err);
  }
}

async function handleAddSlot() {
  try {
    await api.addSlot();
    await refreshLobbyState();
  } catch (err) {
    console.error('Failed to add slot:', err);
  }
}

async function handleRemoveSlot(slotIndex) {
  try {
    await api.removeSlot(slotIndex);
    await refreshLobbyState();
  } catch (err) {
    console.error('Failed to remove slot:', err);
  }
}

async function handleTimeChange(e) {
  try {
    await api.setLobbyConfig({ timeLimit: parseInt(e.target.value) });
  } catch (err) {
    console.error('Failed to set time limit:', err);
  }
}

async function handleScoreChange(e) {
  try {
    await api.setLobbyConfig({ scoreLimit: parseInt(e.target.value) });
  } catch (err) {
    console.error('Failed to set score limit:', err);
  }
}

async function handleGridChange(e) {
  try {
    await api.setLobbyConfig({ gridSize: e.target.value });
  } catch (err) {
    console.error('Failed to set grid size:', err);
  }
}

