export const BOARD_CONFIG = Object.freeze({
  wedges: 6,
  holesPerWedge: 18,
  homeLength: 4
});

export const TRACK_LENGTH = BOARD_CONFIG.wedges * BOARD_CONFIG.holesPerWedge;

export const PLAYER_COLORS = ['red', 'blue', 'green', 'yellow', 'black', 'white'];

export const DEFAULT_PARAMETERS = Object.freeze({
  handSize: 5,
  includeJokers: true,
  jokersPerPack: 2,
  deckPacks: 1,
  autoScaleDecks: true,
  deckScaleRule: players => Math.min(4, Math.max(1, Math.ceil(players / 3))),
  reshufflePolicy: 'When deck is exhausted, shuffle discard pile into deck.'
});

export const CARD_RULES = Object.freeze({
  'A': ['enter_start', 'move+1'],
  '2': ['move+2'],
  '3': ['move+3'],
  '4': ['move-4'],
  '5': ['move_any+5'],
  '6': ['move+6'],
  '7': ['move+7'],
  '8': ['split+8'],
  '9': ['move+9'],
  '10': ['move+10', 'swap_opponent'],
  'J': ['move+11', 'skip_next_player'],
  'Q': ['move+12'],
  'K': ['enter_start', 'move+13'],
  'JOKER': ['move+18', 'bonus_draw']
});

const SUITS = ['♠', '♥', '♦', '♣'];

export function derivePacksForPlayers(players) {
  if (players <= 4) return 1;
  if (players <= 6) return 2;
  if (players <= 8) return 3;
  return 4;
}

export function buildDeck({ packs, includeJokers, jokersPerPack }) {
  const deck = [];
  for (let p = 0; p < packs; p += 1) {
    SUITS.forEach(suit => {
      ['A','2','3','4','5','6','7','8','9','10','J','Q','K'].forEach(rank => {
        deck.push({ id: `${p}-${suit}-${rank}-${deck.length}`, rank, suit });
      });
    });
    if (includeJokers) {
      for (let j = 0; j < jokersPerPack; j += 1) {
        deck.push({ id: `${p}-JOKER-${j}-${deck.length}`, rank: 'JOKER', suit: '★' });
      }
    }
  }
  return deck;
}

export function shuffle(array, rng = Math.random) {
  const copy = array.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function validateConfiguration({ players, handsize, packs, includeJokers, jokersPerPack }) {
  if (players < 2 || players > 6) {
    throw new Error('Players must be between 2 and 6.');
  }
  if (handsize <= 0) {
    throw new Error('Hand size must be positive.');
  }
  if (packs < 1 || packs > 4) {
    throw new Error('Packs must be between 1 and 4.');
  }
  const totalCards = packs * (52 + (includeJokers ? jokersPerPack : 0));
  if (totalCards < players * handsize) {
    throw new Error('Not enough cards to deal opening hands.');
  }
  const expectedRanks = new Set(['A','2','3','4','5','6','7','8','9','10','J','Q','K']);
  if (includeJokers) expectedRanks.add('JOKER');
  expectedRanks.forEach(rank => {
    if (!CARD_RULES[rank]) {
      throw new Error(`Missing card rule for rank ${rank}`);
    }
  });
  return true;
}

export function getStartIndex(playerIndex) {
  return (playerIndex * BOARD_CONFIG.holesPerWedge) % TRACK_LENGTH;
}

export function getHomeEntranceIndex(playerIndex) {
  return (getStartIndex(playerIndex) + TRACK_LENGTH - 1) % TRACK_LENGTH;
}

export function createMarbleState(playerIndex, marbleIndex) {
  return {
    id: `P${playerIndex}M${marbleIndex}`,
    status: 'start',
    position: null
  };
}

export function createPlayerState({ index, type, color, aiLevel }) {
  return {
    id: `P${index}`,
    index,
    type,
    aiLevel: aiLevel || null,
    color,
    hand: [],
    marbles: Array.from({ length: 4 }, (_, m) => createMarbleState(index, m))
  };
}

export function createInitialState({ players }) {
  return {
    players,
    currentPlayer: 0,
    deck: [],
    discard: [],
    skipNext: false,
    bonusDraw: false
  };
}

function cloneMarble(marble) {
  return { id: marble.id, status: marble.status, position: marble.position };
}

export function cloneState(state) {
  return {
    players: state.players.map(player => ({
      ...player,
      hand: player.hand.slice(),
      marbles: player.marbles.map(cloneMarble)
    })),
    currentPlayer: state.currentPlayer,
    deck: state.deck.slice(),
    discard: state.discard.slice(),
    skipNext: state.skipNext,
    bonusDraw: state.bonusDraw
  };
}

export function computeOccupancy(state, excludeMarbleId = null) {
  const track = new Map();
  const home = new Map();
  state.players.forEach((player, pIndex) => {
    player.marbles.forEach(marble => {
      if (marble.id === excludeMarbleId) return;
      if (marble.status === 'track') {
        if (!track.has(marble.position)) {
          track.set(marble.position, []);
        }
        track.get(marble.position).push({ player: pIndex, marble });
      } else if (marble.status === 'home') {
        const key = `${pIndex}-${marble.position}`;
        if (!home.has(key)) {
          home.set(key, []);
        }
        home.get(key).push({ player: pIndex, marble });
      }
    });
  });
  return { track, home };
}

function isBlockade(occupants, playerIndex) {
  if (!occupants || occupants.length < 2) return false;
  return occupants.every(o => o.player === playerIndex);
}

function landingOnOwn(occupants, playerIndex) {
  return occupants && occupants.some(o => o.player === playerIndex);
}

function computeForwardMove({ state, playerIndex, marble, steps }) {
  if (steps <= 0) return null;
  if (marble.status === 'start') return null;
  let remaining = steps;
  let status = marble.status;
  let position = marble.position;
  let capture = null;
  const occupancy = computeOccupancy(state, marble.id);
  while (remaining > 0) {
    if (status === 'track') {
      if (position === getHomeEntranceIndex(playerIndex)) {
        status = 'home';
        position = 0;
        remaining -= 1;
        if (remaining < 0) return null;
        const key = `${playerIndex}-${position}`;
        const homeOccupants = occupancy.home.get(key);
        if (landingOnOwn(homeOccupants, playerIndex)) return null;
        if (homeOccupants && homeOccupants.length) return null;
        continue;
      }
      const next = (position + 1) % TRACK_LENGTH;
      const occupants = occupancy.track.get(next);
      if (isBlockade(occupants, playerIndex)) return null;
      const isFinalStep = remaining === 1;
      if (occupants && occupants.length) {
        if (occupants[0].player === playerIndex) return null;
        if (!isFinalStep) return null;
        capture = occupants[0];
      }
      position = next;
      remaining -= 1;
    } else if (status === 'home') {
      const next = position + 1;
      if (next >= BOARD_CONFIG.homeLength) {
        return null;
      }
      const key = `${playerIndex}-${next}`;
      const homeOccupants = computeOccupancy(state, marble.id).home.get(key);
      if (homeOccupants && homeOccupants.length) return null;
      position = next;
      remaining -= 1;
    } else {
      return null;
    }
  }
  return { status, position, capture };
}

function computeBackwardMove({ state, playerIndex, marble, steps }) {
  if (steps >= 0) return null;
  if (marble.status !== 'track') return null;
  let remaining = Math.abs(steps);
  let position = marble.position;
  const occupancy = computeOccupancy(state, marble.id);
  while (remaining > 0) {
    const prev = (position - 1 + TRACK_LENGTH) % TRACK_LENGTH;
    const occupants = occupancy.track.get(prev);
    const isFinal = remaining === 1;
    if (isBlockade(occupants, playerIndex)) return null;
    if (occupants && occupants.length) {
      if (occupants[0].player === playerIndex) return null;
      if (!isFinal) return null;
    }
    position = prev;
    remaining -= 1;
  }
  return { status: 'track', position };
}

function computeEnterStart({ state, playerIndex, marble }) {
  if (marble.status !== 'start') return null;
  const startIndex = getStartIndex(playerIndex);
  const occupancy = computeOccupancy(state, marble.id);
  const occupants = occupancy.track.get(startIndex);
  if (isBlockade(occupants, playerIndex)) return null;
  let capture = null;
  if (occupants && occupants.length) {
    if (occupants[0].player === playerIndex) return null;
    capture = occupants[0];
  }
  return { status: 'track', position: startIndex, capture };
}

function buildMoveResult(original, result) {
  if (!result) return null;
  return {
    status: result.status,
    position: result.position,
    capture: result.capture || null
  };
}

export function enumerateMoves(state, playerIndex, card) {
  const rules = CARD_RULES[card.rank] || [];
  const player = state.players[playerIndex];
  const moves = [];
  const baseEffects = {
    skip: rules.includes('skip_next_player'),
    bonus: rules.includes('bonus_draw')
  };

  rules.forEach(rule => {
    if (rule.startsWith('move+')) {
      const value = parseInt(rule.split('+')[1], 10);
      player.marbles.forEach(marble => {
        const outcome = buildMoveResult(marble, computeForwardMove({ state, playerIndex, marble, steps: value }));
        if (outcome) {
          moves.push({ type: 'move', card, marbleId: marble.id, delta: value, ...baseEffects, ...outcome });
        }
      });
    } else if (rule === 'move_any+5') {
      player.marbles.forEach(marble => {
        const outcome = buildMoveResult(marble, computeForwardMove({ state, playerIndex, marble, steps: 5 }));
        if (outcome) {
          moves.push({ type: 'move', card, marbleId: marble.id, delta: 5, ...baseEffects, ...outcome });
        }
      });
    } else if (rule === 'move-4') {
      player.marbles.forEach(marble => {
        const outcome = buildMoveResult(marble, computeBackwardMove({ state, playerIndex, marble, steps: -4 }));
        if (outcome) {
          moves.push({ type: 'move', card, marbleId: marble.id, delta: -4, ...baseEffects, ...outcome });
        }
      });
    } else if (rule === 'enter_start') {
      player.marbles.forEach(marble => {
        const outcome = buildMoveResult(marble, computeEnterStart({ state, playerIndex, marble }));
        if (outcome) {
          moves.push({ type: 'enter', card, marbleId: marble.id, delta: 0, ...baseEffects, ...outcome });
        }
      });
    } else if (rule === 'swap_opponent') {
      const occupancy = computeOccupancy(state);
      const seen = new Set();
      player.marbles.forEach(marble => {
        if (marble.status !== 'track') return;
        occupancy.track.forEach((items, index) => {
          items.forEach(item => {
            if (item.player !== playerIndex && item.marble.status === 'track') {
              const key = `${marble.id}-${item.marble.id}`;
              if (seen.has(key)) return;
              seen.add(key);
              moves.push({ type: 'swap', card, marbleId: marble.id, targetMarbleId: item.marble.id, position: item.marble.position, ...baseEffects });
            }
          });
        });
      });
    } else if (rule === 'split+8') {
      const segments = [];
      for (let first = 1; first <= 7; first += 1) {
        const second = 8 - first;
        segments.push([first, second]);
      }
      player.marbles.forEach(firstMarble => {
        segments.forEach(([a, b]) => {
          const firstMove = buildMoveResult(firstMarble, computeForwardMove({ state, playerIndex, marble: firstMarble, steps: a }));
          if (!firstMove) return;
          const hypothetical = cloneState(state);
          const marbleClone = hypothetical.players[playerIndex].marbles.find(m => m.id === firstMarble.id);
          marbleClone.status = firstMove.status;
          marbleClone.position = firstMove.position;
          if (firstMove.capture) {
            const captured = hypothetical.players[firstMove.capture.player].marbles.find(m => m.id === firstMove.capture.marble.id);
            captured.status = 'start';
            captured.position = null;
          }
          player.marbles.forEach(secondMarble => {
            if (secondMarble.id === firstMarble.id) return;
            const secondMove = buildMoveResult(secondMarble, computeForwardMove({ state: hypothetical, playerIndex, marble: secondMarble, steps: b }));
            if (!secondMove) return;
            moves.push({
              type: 'split',
              card,
              parts: [
                { marbleId: firstMarble.id, delta: a, status: firstMove.status, position: firstMove.position, capture: firstMove.capture || null },
                { marbleId: secondMarble.id, delta: b, status: secondMove.status, position: secondMove.position, capture: secondMove.capture || null }
              ],
              skip: baseEffects.skip,
              bonus: baseEffects.bonus
            });
          });
        });
      });
    }
  });

  return moves;
}

export function applyMove(state, playerIndex, move) {
  const player = state.players[playerIndex];
  const updateMarble = (marbleId, status, position) => {
    const marble = player.marbles.find(m => m.id === marbleId);
    marble.status = status;
    marble.position = position;
  };
  const sendCapturedHome = capture => {
    if (!capture) return;
    const capturedPlayer = state.players[capture.player];
    const marble = capturedPlayer.marbles.find(m => m.id === capture.marble.id);
    marble.status = 'start';
    marble.position = null;
  };

  if (move.type === 'split') {
    move.parts.forEach(part => {
      updateMarble(part.marbleId, part.status, part.position);
      sendCapturedHome(part.capture);
    });
  } else if (move.type === 'swap') {
    const marble = player.marbles.find(m => m.id === move.marbleId);
    const opponent = state.players.flatMap(p => p.marbles).find(m => m.id === move.targetMarbleId);
    if (marble && opponent) {
      const marblePos = marble.position;
      marble.status = 'track';
      marble.position = opponent.position;
      opponent.status = 'track';
      opponent.position = marblePos;
    }
  } else {
    updateMarble(move.marbleId, move.status, move.position);
    sendCapturedHome(move.capture);
  }

  state.skipNext = move.skip || false;
  state.bonusDraw = move.bonus || false;
  return state;
}
