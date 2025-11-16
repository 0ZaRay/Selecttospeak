import {
  BOARD_CONFIG,
  TRACK_LENGTH,
  PLAYER_COLORS,
  DEFAULT_PARAMETERS,
  buildDeck,
  shuffle,
  validateConfiguration,
  createPlayerState,
  createInitialState,
  enumerateMoves,
  applyMove,
  cloneState
} from '../src/tock/rules.js';

const CONFIG = {
  wedges: 6,
  holesPerWedge: 18,
  players: 4,
  humanSeats: 2,
  playerColors: PLAYER_COLORS,
  handSize: 5,
  includeJokers: true,
  jokersPerPack: 2,
  deckPacks: 1,
  autoScaleDecks: true,
  deckScaleRule: players => Math.min(4, Math.max(1, Math.ceil(players / 3))),
  reshufflePolicy: DEFAULT_PARAMETERS.reshufflePolicy,
  aiOpponent: {
    enabled: true,
    defaultLevel: 'normal',
    levels: {
      easy: { search_depth: 1, capture_bias: 0.3 },
      normal: { search_depth: 1, capture_bias: 1.0 },
      hard: { search_depth: 2, capture_bias: 1.5 }
    },
    delayMs: 800,
    priority: ['leave_start', 'capture_opponent', 'advance_max']
  },
  persistence: { useLocalStorage: true, storageKey: 'tock_save_v1' }
};

const STORAGE_KEY = CONFIG.persistence.storageKey;

function formatCard(card) {
  return card.rank === 'JOKER' ? 'Joker' : `${card.rank}${card.suit || ''}`;
}

function marblesCompleted(player) {
  return player.marbles.every(m => m.status === 'home' && m.position === BOARD_CONFIG.homeLength - 1);
}

function calculateProgress(playerIndex, marble) {
  if (marble.status === 'start') return 0;
  if (marble.status === 'home') {
    return TRACK_LENGTH + (marble.position + 1) * 10;
  }
  const startIndex = (playerIndex * BOARD_CONFIG.holesPerWedge) % TRACK_LENGTH;
  let diff = marble.position - startIndex;
  if (diff < 0) diff += TRACK_LENGTH;
  return diff;
}

function scoreState(state, playerIndex) {
  return state.players.reduce((acc, player, idx) => {
    const progress = player.marbles.reduce((sum, marble) => sum + calculateProgress(idx, marble), 0);
    return idx === playerIndex ? acc + progress : acc - progress * 0.25;
  }, 0);
}

function describeMove(move) {
  if (move.type === 'split') {
    const parts = move.parts.map(part => `${part.marbleId.slice(-2)} +${part.delta}`);
    return `Split: ${parts.join(' & ')}`;
  }
  if (move.type === 'swap') {
    return `Swap ${move.marbleId.slice(-2)} with ${move.targetMarbleId.slice(-2)}`;
  }
  const direction = move.delta < 0 ? move.delta : `+${move.delta}`;
  if (move.type === 'enter') {
    return `Enter ${move.marbleId.slice(-2)}`;
  }
  return `${move.marbleId.slice(-2)} ${direction}`;
}

class TockGame {
  constructor() {
    this.boardEl = document.getElementById('game-board');
    this.handEl = document.getElementById('hand');
    this.currentPlayerEl = document.getElementById('current-player-display');
    this.discardEl = document.getElementById('discard-pile');
    this.moveOptionsEl = document.getElementById('move-options');
    this.controls = {
      playerCount: document.getElementById('player-count'),
      humanCount: document.getElementById('human-count'),
      deckPacks: document.getElementById('deck-packs'),
      aiLevel: document.getElementById('ai-level'),
      newGame: document.getElementById('new-game-button'),
      themeToggle: document.getElementById('theme-toggle')
    };
    this.state = null;
    this.selectedCardIndex = null;
    this.availableMoves = [];
    this.trackSpaces = [];
    this.startAreas = [];
    this.homeSpaces = [];
    this.marbleElements = new Map();
  }

  async init() {
    await this.loadLocalization();
    this.setupThemeToggle();
    this.registerServiceWorker();
    this.buildTrack();
    this.bindUI();
    if (!this.restoreState()) {
      this.startNewGame();
    }
    this.updateUI();
    this.maybeRunAI();
  }

  async loadLocalization() {
    try {
      const response = await fetch('i18n/en.json');
      const strings = await response.json();
      document.querySelectorAll('[data-i18n]').forEach(node => {
        const key = node.getAttribute('data-i18n');
        if (strings[key]) {
          node.textContent = strings[key];
        }
      });
    } catch (error) {
      console.warn('i18n load failed', error);
    }
  }

  setupThemeToggle() {
    const theme = localStorage.getItem('tock-theme');
    if (theme) {
      document.body.setAttribute('data-theme', theme);
    }
    this.controls.themeToggle.addEventListener('click', () => {
      const current = document.body.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      if (current === 'dark') {
        document.body.setAttribute('data-theme', 'dark');
      } else {
        document.body.removeAttribute('data-theme');
      }
      localStorage.setItem('tock-theme', current === 'dark' ? 'dark' : 'light');
    });
  }

  registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(err => console.warn('SW registration failed', err));
    }
  }

  bindUI() {
    this.controls.newGame.addEventListener('click', () => this.startNewGame());
    this.controls.playerCount.addEventListener('change', () => this.autoAdjustDecks());
    this.controls.humanCount.addEventListener('change', () => this.enforceHumanLimit());
  }

  autoAdjustDecks() {
    if (!CONFIG.autoScaleDecks) return;
    const players = parseInt(this.controls.playerCount.value, 10);
    const packs = CONFIG.deckScaleRule(players);
    this.controls.deckPacks.value = String(packs);
  }

  enforceHumanLimit() {
    const players = parseInt(this.controls.playerCount.value, 10);
    if (parseInt(this.controls.humanCount.value, 10) > players) {
      this.controls.humanCount.value = String(players);
    }
  }

  buildTrack() {
    this.trackSpaces.forEach(space => space.remove());
    this.trackSpaces = [];
    for (let i = 0; i < TRACK_LENGTH; i += 1) {
      const angle = (i / TRACK_LENGTH) * Math.PI * 2 - Math.PI / 2;
      const radius = 42;
      const x = 50 + Math.cos(angle) * radius;
      const y = 50 + Math.sin(angle) * radius;
      const space = document.createElement('div');
      space.className = 'space';
      if (i % BOARD_CONFIG.holesPerWedge === 0) {
        space.classList.add('start-space');
      }
      space.style.left = `${x}%`;
      space.style.top = `${y}%`;
      this.boardEl.appendChild(space);
      this.trackSpaces.push(space);
    }
  }

  createStartAndHomeAreas(playerCount) {
    this.startAreas.forEach(area => area.remove());
    this.homeSpaces.flat().forEach(space => space.remove());
    this.startAreas = [];
    this.homeSpaces = [];
    for (let i = 0; i < playerCount; i += 1) {
      const angle = ((getStartIndex(i) / TRACK_LENGTH) * Math.PI * 2) - Math.PI / 2;
      const outerRadius = 58;
      const sx = 50 + Math.cos(angle) * outerRadius;
      const sy = 50 + Math.sin(angle) * outerRadius;
      const startArea = document.createElement('div');
      startArea.className = 'start-area';
      startArea.style.left = `${sx}%`;
      startArea.style.top = `${sy}%`;
      startArea.style.transform = 'translate(-50%, -50%)';
      startArea.setAttribute('data-player', String(i));
      this.boardEl.appendChild(startArea);
      this.startAreas.push(startArea);

      const homeContainer = document.createElement('div');
      homeContainer.className = 'home-track';
      homeContainer.style.left = `${50 + Math.cos(angle) * 20}%`;
      homeContainer.style.top = `${50 + Math.sin(angle) * 20}%`;
      homeContainer.style.transform = 'translate(-50%, -50%)';
      const spaces = [];
      for (let h = 0; h < BOARD_CONFIG.homeLength; h += 1) {
        const homeSpace = document.createElement('div');
        homeSpace.className = 'space home-space';
        homeContainer.appendChild(homeSpace);
        spaces.push(homeSpace);
      }
      this.boardEl.appendChild(homeContainer);
      this.homeSpaces.push(spaces);
    }
  }

  startNewGame() {
    const playerCount = parseInt(this.controls.playerCount.value, 10);
    const humanSeats = Math.min(parseInt(this.controls.humanCount.value, 10), playerCount);
    const aiSeats = Math.max(0, playerCount - humanSeats);
    const aiLevelKey = this.controls.aiLevel.value || CONFIG.aiOpponent.defaultLevel;
    const packs = parseInt(this.controls.deckPacks.value, 10);

    validateConfiguration({
      players: playerCount,
      handsize: CONFIG.handSize,
      packs,
      includeJokers: CONFIG.includeJokers,
      jokersPerPack: CONFIG.jokersPerPack
    });

    const roster = [];
    for (let i = 0; i < humanSeats; i += 1) {
      roster.push({ index: i, type: 'human', color: CONFIG.playerColors[i] });
    }
    for (let ai = 0; ai < aiSeats; ai += 1) {
      const idx = humanSeats + ai;
      roster.push({ index: idx, type: 'ai', aiLevel: aiLevelKey, color: CONFIG.playerColors[idx] });
    }

    const players = roster.map(info => createPlayerState(info));
    this.state = createInitialState({ players });
    this.state.deck = shuffle(buildDeck({ packs, includeJokers: CONFIG.includeJokers, jokersPerPack: CONFIG.jokersPerPack }));
    this.state.discard = [];
    this.state.currentPlayer = 0;
    this.state.skipNext = false;
    this.state.bonusDraw = false;
    this.state.rosterMeta = roster;
    this.state.handSize = CONFIG.handSize;
    this.state.deckPacks = packs;

    this.createStartAndHomeAreas(playerCount);
    this.createMarbleElements();
    this.dealHands();
    this.clearMoveOptions();
    this.saveState();
    this.updateUI();
    this.maybeRunAI();
  }

  restoreState() {
    if (!CONFIG.persistence.useLocalStorage) return false;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const restored = JSON.parse(raw);
      if (!restored || !Array.isArray(restored.players)) return false;
      this.state = restored;
      this.controls.playerCount.value = String(restored.players.length);
      const rosterMeta = restored.rosterMeta || [];
      this.controls.humanCount.value = String(rosterMeta.filter(p => p.type === 'human').length || 0);
      this.controls.aiLevel.value = rosterMeta.find(p => p.type === 'ai')?.aiLevel || CONFIG.aiOpponent.defaultLevel;
      this.controls.deckPacks.value = String(restored.deckPacks || CONFIG.deckPacks);
      this.createStartAndHomeAreas(restored.players.length);
      this.createMarbleElements();
      return true;
    } catch (error) {
      console.warn('Failed to restore game', error);
      return false;
    }
  }

  dealHands() {
    for (let cardIndex = 0; cardIndex < CONFIG.handSize; cardIndex += 1) {
      this.state.players.forEach(player => {
        const card = this.drawCard();
        if (card) player.hand.push(card);
      });
    }
  }

  drawCard() {
    if (!this.state.deck.length && this.state.discard.length) {
      this.state.deck = shuffle(this.state.discard);
      this.state.discard = [];
    }
    return this.state.deck.shift() || null;
  }

  createMarbleElements() {
    this.marbleElements.forEach(node => node.remove());
    this.marbleElements.clear();
    this.state.players.forEach(player => {
      player.marbles.forEach(marble => {
        const marbleEl = document.createElement('div');
        marbleEl.className = `marble ${player.color}`;
        marbleEl.dataset.marbleId = marble.id;
        marbleEl.setAttribute('role', 'button');
        marbleEl.setAttribute('tabindex', '0');
        marbleEl.addEventListener('click', () => this.onMarbleSelected(marble.id));
        this.marbleElements.set(marble.id, marbleEl);
      });
    });
    this.updateMarblePositions();
  }

  updateMarblePositions() {
    this.state.players.forEach((player, pIndex) => {
      player.marbles.forEach(marble => {
        const el = this.marbleElements.get(marble.id);
        if (!el) return;
        if (marble.status === 'start') {
          this.startAreas[pIndex].appendChild(el);
        } else if (marble.status === 'track') {
          this.trackSpaces[marble.position].appendChild(el);
        } else if (marble.status === 'home') {
          this.homeSpaces[pIndex][marble.position].appendChild(el);
        }
      });
    });
  }

  onMarbleSelected(marbleId) {
    if (this.state.players[this.state.currentPlayer].type !== 'human') return;
    if (this.selectedCardIndex === null) return;
    const moves = this.availableMoves.filter(move => {
      if (move.type === 'split') {
        return move.parts.some(part => part.marbleId === marbleId);
      }
      return move.marbleId === marbleId;
    });
    if (moves.length === 1) {
      this.executeMove(moves[0], this.selectedCardIndex);
    }
  }

  renderHand() {
    const player = this.state.players[this.state.currentPlayer];
    this.handEl.innerHTML = '';
    if (player.type !== 'human') {
      const info = document.createElement('p');
      info.textContent = 'AI turn';
      this.handEl.appendChild(info);
      return;
    }
    player.hand.forEach((card, index) => {
      const cardEl = document.createElement('button');
      cardEl.className = 'card';
      cardEl.type = 'button';
      cardEl.textContent = formatCard(card);
      if (this.selectedCardIndex === index) {
        cardEl.classList.add('selected');
      }
      cardEl.addEventListener('click', () => this.onCardSelected(index));
      this.handEl.appendChild(cardEl);
    });
  }

  onCardSelected(index) {
    if (this.state.players[this.state.currentPlayer].type !== 'human') return;
    if (this.selectedCardIndex === index) {
      this.clearMoveOptions();
      this.selectedCardIndex = null;
      return;
    }
    this.selectedCardIndex = index;
    const player = this.state.players[this.state.currentPlayer];
    const card = player.hand[index];
    this.availableMoves = enumerateMoves(this.state, this.state.currentPlayer, card);
    this.renderMoveOptions(card, index);
  }

  renderMoveOptions(card, cardIndex) {
    this.moveOptionsEl.innerHTML = '';
    const player = this.state.players[this.state.currentPlayer];
    if (!this.availableMoves.length) {
      const notice = document.createElement('p');
      notice.textContent = 'No legal moves. Discard card?';
      this.moveOptionsEl.appendChild(notice);
      const discardBtn = document.createElement('button');
      discardBtn.textContent = `Discard ${formatCard(card)}`;
      discardBtn.addEventListener('click', () => this.discardCard(cardIndex));
      this.moveOptionsEl.appendChild(discardBtn);
      return;
    }
    this.availableMoves.forEach((move, idx) => {
      const moveBtn = document.createElement('button');
      moveBtn.type = 'button';
      moveBtn.textContent = `${formatCard(card)} → ${describeMove(move)}`;
      moveBtn.addEventListener('click', () => this.executeMove(move, cardIndex));
      this.moveOptionsEl.appendChild(moveBtn);
    });
    if (player.hand.length) {
      const passBtn = document.createElement('button');
      passBtn.type = 'button';
      passBtn.textContent = 'Discard instead';
      passBtn.addEventListener('click', () => this.discardCard(cardIndex));
      this.moveOptionsEl.appendChild(passBtn);
    }
  }

  clearMoveOptions() {
    this.moveOptionsEl.innerHTML = '';
    this.selectedCardIndex = null;
    this.availableMoves = [];
  }

  discardCard(cardIndex) {
    const player = this.state.players[this.state.currentPlayer];
    const [card] = player.hand.splice(cardIndex, 1);
    if (card) {
      this.state.discard.push(card);
    }
    const replacement = this.drawCard();
    if (replacement) player.hand.push(replacement);
    this.clearMoveOptions();
    this.advanceTurn();
  }

  executeMove(move, cardIndex) {
    const player = this.state.players[this.state.currentPlayer];
    const [card] = player.hand.splice(cardIndex, 1);
    this.state.discard.push(card);
    applyMove(this.state, this.state.currentPlayer, move);
    let drawCount = 1 + (move.bonus ? 1 : 0);
    while (drawCount > 0) {
      const drawn = this.drawCard();
      if (drawn) {
        player.hand.push(drawn);
      }
      drawCount -= 1;
    }
    this.clearMoveOptions();
    this.updateMarblePositions();
    if (marblesCompleted(player)) {
      alert(`Player ${this.state.currentPlayer + 1} wins!`);
      localStorage.removeItem(STORAGE_KEY);
      return;
    }
    this.advanceTurn();
  }

  advanceTurn() {
    const playerCount = this.state.players.length;
    let next = (this.state.currentPlayer + 1) % playerCount;
    if (this.state.skipNext) {
      next = (next + 1) % playerCount;
      this.state.skipNext = false;
    }
    this.state.currentPlayer = next;
    this.state.bonusDraw = false;
    this.saveState();
    this.updateUI();
    this.maybeRunAI();
  }

  updateUI() {
    if (!this.state) return;
    const player = this.state.players[this.state.currentPlayer];
    this.currentPlayerEl.textContent = `#${this.state.currentPlayer + 1} (${player.type.toUpperCase()})`;
    this.renderHand();
    this.renderDiscard();
    this.updateMarblePositions();
  }

  renderDiscard() {
    this.discardEl.innerHTML = '';
    const recent = this.state.discard.slice(-5);
    recent.forEach(card => {
      const cardEl = document.createElement('div');
      cardEl.className = 'card';
      cardEl.textContent = formatCard(card);
      this.discardEl.appendChild(cardEl);
    });
  }

  saveState() {
    if (!CONFIG.persistence.useLocalStorage) return;
    try {
      const snapshot = JSON.stringify(this.state);
      localStorage.setItem(STORAGE_KEY, snapshot);
    } catch (error) {
      console.warn('Failed to persist state', error);
    }
  }

  maybeRunAI() {
    const player = this.state.players[this.state.currentPlayer];
    if (player.type !== 'ai') return;
    setTimeout(() => this.runAiTurn(), CONFIG.aiOpponent.delayMs);
  }

  runAiTurn() {
    const player = this.state.players[this.state.currentPlayer];
    if (player.type !== 'ai') return;
    const level = CONFIG.aiOpponent.levels[player.aiLevel || CONFIG.aiOpponent.defaultLevel];
    const options = [];
    player.hand.forEach((card, cardIndex) => {
      const moves = enumerateMoves(this.state, this.state.currentPlayer, card);
      if (!moves.length) {
        options.push({ type: 'discard', cardIndex, card, score: -5 });
      } else {
        moves.forEach(move => {
          const score = this.evaluateMove(card, move, level);
          options.push({ type: 'move', cardIndex, card, move, score });
        });
      }
    });
    if (!options.length) {
      this.advanceTurn();
      return;
    }
    options.sort((a, b) => b.score - a.score);
    const choice = options[0];
    if (choice.type === 'discard') {
      this.discardCard(choice.cardIndex);
    } else {
      this.executeMove(choice.move, choice.cardIndex);
    }
  }

  evaluateMove(card, move, level) {
    const clone = cloneState(this.state);
    const playerClone = clone.players[this.state.currentPlayer];
    const cardIdx = playerClone.hand.findIndex(c => c.id === card.id);
    if (cardIdx >= 0) {
      playerClone.hand.splice(cardIdx, 1);
    }
    applyMove(clone, this.state.currentPlayer, move);
    const score = scoreState(clone, this.state.currentPlayer);
    const captureCount = move.type === 'split'
      ? move.parts.filter(part => part.capture).length
      : move.capture ? 1 : 0;
    return score + captureCount * (level.capture_bias || 1);
  }
}

function getStartIndex(player) {
  return (player * BOARD_CONFIG.holesPerWedge) % TRACK_LENGTH;
}

const game = new TockGame();
game.init();
