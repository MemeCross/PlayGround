/**
 * CITY ON THE BRINK — game rules.
 * Pure, deterministic, DOM-free logic shared by the browser UI, the AI and
 * the balance simulator.
 *
 * A district's residents are always split into three groups:
 *   susceptible = 100 − infection − immunity
 * Infect moves people from susceptible to infected.
 * Vaccinate moves people from susceptible to immune.
 * Treat moves people from infected to immune (half of them, rounded) — the
 * rest simply recover and become susceptible again.
 */

export const CONFIG = {
  OUTBREAK_AP: 4,
  CURE_AP: 5,
  COLLAPSE: 75,
  START_INFECTION: 28,

  // Outbreak
  SEED: 12,
  SURGE_TARGET: 28,
  SURGE_NEIGHBOR: 5,
  MUTATION_COST: 2,
  SPREAD_BASE: 9.5,
  AIRBORNE_MULT: 1.4,
  RESISTANT_TREAT_PENALTY: 3,
  EVASIVE_VACCINE_MULT: 0.75,

  // Cure
  TREAT_BASE: 10,
  TREAT_RESEARCH_STEP: 2,
  VACCINE_BASE: 10,
  VACCINE_RESEARCH_DIV: 10,
  RESEARCH_STEP: 8,
  RESEARCH_COST: 2,
  RECOVERY: 1,
  TREAT_IMMUNITY: 0.5,
};

export const MUTATIONS = {
  airborne: {
    id: 'airborne',
    name: 'Airborne',
    tagline: 'Spread +40%',
    desc: 'Natural spread along every open road is 40% stronger.',
    cost: CONFIG.MUTATION_COST,
  },
  resistant: {
    id: 'resistant',
    name: 'Drug-Resistant',
    tagline: 'Treat −3%',
    desc: 'Cure’s Treat action removes 3% less infection per use.',
    cost: CONFIG.MUTATION_COST,
  },
  evasive: {
    id: 'evasive',
    name: 'Vaccine Evasion',
    tagline: 'Vaccinate −25%',
    desc: 'Cure’s Vaccinate action is 25% less effective.',
    cost: CONFIG.MUTATION_COST,
  },
};

export const MUTATION_ORDER = ['airborne', 'resistant', 'evasive'];

export const DISTRICTS = [
  { id: 'westgate', name: 'Westgate', pop: 1.2, x: 17.0, y: 16.5, neighbors: ['riverside', 'hillcrest', 'oldtown'] },
  { id: 'hillcrest', name: 'Hillcrest', pop: 0.9, x: 43.0, y: 12.5, neighbors: ['westgate', 'oldtown', 'university'] },
  { id: 'riverside', name: 'Riverside', pop: 1.3, x: 16.5, y: 39.5, neighbors: ['westgate', 'oldtown', 'harbor'] },
  { id: 'oldtown', name: 'Old Town', pop: 1.6, x: 38.5, y: 39.5, neighbors: ['westgate', 'hillcrest', 'riverside', 'midtown', 'university'] },
  { id: 'university', name: 'University', pop: 1.0, x: 58.5, y: 28.0, neighbors: ['hillcrest', 'oldtown', 'midtown', 'eastside'] },
  { id: 'harbor', name: 'Harbor', pop: 1.1, x: 16.0, y: 65.5, neighbors: ['riverside', 'midtown', 'industrial'] },
  { id: 'midtown', name: 'Midtown', pop: 2.0, x: 42.5, y: 57.5, neighbors: ['oldtown', 'university', 'harbor', 'industrial', 'southbank', 'financial'] },
  { id: 'financial', name: 'Financial', pop: 1.4, x: 67.0, y: 47.5, neighbors: ['midtown', 'university', 'southbank', 'eastside'] },
  { id: 'eastside', name: 'Eastside', pop: 1.5, x: 85.5, y: 27.0, neighbors: ['university', 'financial', 'airport'] },
  { id: 'airport', name: 'Airport', pop: 0.7, x: 85.5, y: 11.0, neighbors: ['eastside'] },
  { id: 'industrial', name: 'Industrial', pop: 1.2, x: 28.5, y: 82.5, neighbors: ['harbor', 'midtown', 'southbank'] },
  { id: 'southbank', name: 'Southbank', pop: 1.3, x: 62.5, y: 81.5, neighbors: ['industrial', 'midtown', 'financial'] },
];

export const START_DISTRICTS = ['riverside', 'harbor', 'industrial', 'eastside'];
export const DISTRICT_BY_ID = Object.fromEntries(DISTRICTS.map((d) => [d.id, d]));
export const CITY_POPULATION = DISTRICTS.reduce((sum, d) => sum + d.pop, 0);

export const EDGES = (() => {
  const seen = new Set();
  const edges = [];
  for (const d of DISTRICTS) {
    for (const n of d.neighbors) {
      const key = [d.id, n].sort().join('|');
      if (!seen.has(key)) {
        seen.add(key);
        edges.push([d.id, n]);
      }
    }
  }
  return edges;
})();

export const ALL_CLEAR = 0;

function cloneState(state) {
  return {
    ...state,
    nodes: Object.fromEntries(Object.entries(state.nodes).map(([id, n]) => [id, { ...n }])),
    mutations: { ...state.mutations },
    stats: { ...state.stats },
  };
}

export function createGame({ start = null } = {}) {
  const seed = start && DISTRICT_BY_ID[start]
    ? start
    : START_DISTRICTS[Math.floor(Math.random() * START_DISTRICTS.length)];
  const nodes = {};
  for (const d of DISTRICTS) {
    nodes[d.id] = {
      id: d.id,
      infection: d.id === seed ? CONFIG.START_INFECTION : 0,
      immunity: 0,
      quarantine: false,
    };
  }
  return {
    day: 1,
    turn: 'outbreak',
    status: 'playing',
    winner: null,
    winReason: null,
    ap: CONFIG.OUTBREAK_AP,
    vaccine: 0,
    seed,
    mutations: { airborne: false, resistant: false, evasive: false },
    nodes,
    stats: {
      infectionsAdded: 0,
      treated: 0,
      vaccinated: 0,
      research: 0,
      quarantines: 0,
      spread: 0,
      recovered: 0,
      collapsedDistricts: 0,
    },
  };
}

// ---------------------------------------------------------------------------
// Derived values
// ---------------------------------------------------------------------------

export function susceptible(node) {
  return Math.max(0, 100 - node.infection - node.immunity);
}

export function cityInfection(state) {
  let total = 0;
  for (const d of DISTRICTS) total += state.nodes[d.id].infection * d.pop;
  return total / CITY_POPULATION;
}

export function cityImmunity(state) {
  let total = 0;
  for (const d of DISTRICTS) total += state.nodes[d.id].immunity * d.pop;
  return total / CITY_POPULATION;
}

export function infectedCount(state) {
  return DISTRICTS.filter((d) => state.nodes[d.id].infection > 0).length;
}

export function allClear(state) {
  return DISTRICTS.every((d) => state.nodes[d.id].infection <= 0);
}

export function apMax(turn) {
  return turn === 'outbreak' ? CONFIG.OUTBREAK_AP : CONFIG.CURE_AP;
}

export function treatPower(state) {
  const base = CONFIG.TREAT_BASE + CONFIG.TREAT_RESEARCH_STEP * Math.floor(state.vaccine / 25);
  return Math.max(1, base - (state.mutations.resistant ? CONFIG.RESISTANT_TREAT_PENALTY : 0));
}

export function vaccinatePower(state) {
  const base = CONFIG.VACCINE_BASE + Math.floor(state.vaccine / CONFIG.VACCINE_RESEARCH_DIV);
  return state.mutations.evasive ? Math.max(1, Math.floor(base * CONFIG.EVASIVE_VACCINE_MULT)) : base;
}

export function spreadMult(state) {
  return state.mutations.airborne ? CONFIG.AIRBORNE_MULT : 1;
}

export function actionCost(action) {
  if (!action) return 0;
  const heavy = action.type === 'surge' || action.type === 'mutate' || action.type === 'quarantine' || action.type === 'research';
  return heavy ? 2 : 1;
}

// ---------------------------------------------------------------------------
// Natural spread
// ---------------------------------------------------------------------------

/**
 * Deterministic spread for the next Spread Phase. Quarantined districts block
 * every edge that touches them. Returns { adds, total, blocked }.
 */
export function computeSpread(state) {
  const adds = Object.fromEntries(DISTRICTS.map((d) => [d.id, 0]));
  const blocked = [];
  const mult = spreadMult(state);
  for (const [a, b] of EDGES) {
    const na = state.nodes[a];
    const nb = state.nodes[b];
    if (na.quarantine || nb.quarantine) {
      blocked.push({ a, b });
      continue;
    }
    if (na.infection > 0) {
      const s = susceptible(nb);
      if (s > 0) adds[b] += (na.infection / 100) * CONFIG.SPREAD_BASE * mult * (s / 100);
    }
    if (nb.infection > 0) {
      const s = susceptible(na);
      if (s > 0) adds[a] += (nb.infection / 100) * CONFIG.SPREAD_BASE * mult * (s / 100);
    }
  }
  for (const d of DISTRICTS) {
    adds[d.id] = Math.min(susceptible(state.nodes[d.id]), Math.round(adds[d.id]));
  }
  const total = Object.values(adds).reduce((s, v) => s + v, 0);
  return { adds, total, blocked };
}

// ---------------------------------------------------------------------------
// Action validation and previews
// ---------------------------------------------------------------------------

/**
 * Check whether an action is legal and describe its exact effect.
 * Returns { ok, reason, cost, ... }.
 */
export function getActionInfo(state, action) {
  if (!action) return { ok: false, reason: 'No action chosen.' };
  if (state.status !== 'playing') return { ok: false, reason: 'The game is over.' };
  const { type } = action;
  const cost = actionCost(action);

  const isOutbreakAction = type === 'seed' || type === 'surge' || type === 'mutate';
  const isCureAction = type === 'treat' || type === 'vaccinate' || type === 'research' || type === 'quarantine';
  if (!isOutbreakAction && !isCureAction) return { ok: false, reason: 'Unknown action.', cost };

  if (isOutbreakAction && state.turn !== 'outbreak') return { ok: false, reason: 'It is not the Outbreak’s turn.', cost };
  if (isCureAction && state.turn !== 'cure') return { ok: false, reason: 'It is not the Cure’s turn.', cost };

  if (state.ap < cost) {
    const unit = state.turn === 'outbreak' ? 'CP' : 'RP';
    return { ok: false, reason: `Needs ${cost} ${unit} — only ${state.ap} left.`, cost };
  }

  if (type === 'mutate') {
    const mutation = MUTATIONS[action.mutation];
    if (!mutation) return { ok: false, reason: 'Unknown mutation.', cost };
    if (state.mutations[action.mutation]) return { ok: false, reason: 'Mutation already active.', cost };
    return { ok: true, cost, action, mutation };
  }

  if (type === 'research') {
    if (state.vaccine >= 100) return { ok: false, reason: 'The vaccine is already complete.', cost: CONFIG.RESEARCH_COST };
    const gain = Math.min(CONFIG.RESEARCH_STEP, 100 - state.vaccine);
    return { ok: true, cost: CONFIG.RESEARCH_COST, action, gain, completes: state.vaccine + gain >= 100 };
  }

  const node = state.nodes[action.target];
  if (!node) return { ok: false, reason: 'Select a district first.', cost };

  if (type === 'seed') {
    if (susceptible(node) <= 0) return { ok: false, reason: 'No susceptible residents left here.', cost };
    const gain = Math.min(CONFIG.SEED, susceptible(node));
    return { ok: true, cost, action, gain };
  }

  if (type === 'surge') {
    if (node.infection <= 0) return { ok: false, reason: 'Surge needs an active infection here. Infect this district first.', cost };
    if (susceptible(node) <= 0) return { ok: false, reason: 'No susceptible residents left here.', cost };
    const gain = Math.min(CONFIG.SURGE_TARGET, susceptible(node));
    const neighborGains = {};
    for (const nid of DISTRICT_BY_ID[node.id].neighbors) {
      const g = Math.min(CONFIG.SURGE_NEIGHBOR, susceptible(state.nodes[nid]));
      if (g > 0) neighborGains[nid] = g;
    }
    return { ok: true, cost, action, gain, neighborGains };
  }

  if (type === 'treat') {
    if (node.infection <= 0) return { ok: false, reason: 'No active infection to treat here.', cost };
    const gain = Math.min(treatPower(state), node.infection);
    const immunityGain = Math.round(gain * CONFIG.TREAT_IMMUNITY);
    return { ok: true, cost, action, gain, immunityGain, power: treatPower(state) };
  }

  if (type === 'vaccinate') {
    const sus = susceptible(node);
    if (sus <= 0) return { ok: false, reason: 'Everyone here is already infected or immune.', cost };
    const gain = Math.min(vaccinatePower(state), sus);
    return { ok: true, cost, action, gain, power: vaccinatePower(state) };
  }

  if (type === 'quarantine') {
    if (node.quarantine) return { ok: false, reason: 'Already under quarantine until the next spread.', cost: CONFIG.RESEARCH_COST };
    return { ok: true, cost, action };
  }

  return { ok: false, reason: 'Unknown action.', cost };
}

// ---------------------------------------------------------------------------
// State changes
// ---------------------------------------------------------------------------

function addInfection(state, id, amount) {
  const node = state.nodes[id];
  const gain = Math.max(0, Math.min(Math.round(amount), susceptible(node)));
  node.infection = Math.min(100, node.infection + gain);
  state.stats.infectionsAdded += gain;
  return gain;
}

function addImmunity(state, id, amount) {
  const node = state.nodes[id];
  const gain = Math.max(0, Math.min(Math.round(amount), susceptible(node)));
  node.immunity = Math.min(100, node.immunity + gain);
  return gain;
}

function setWinner(state, side, reason) {
  state.status = side === 'outbreak' ? 'outbreak_win' : 'cure_win';
  state.winner = side;
  state.winReason = reason;
  state.ap = 0;
}

function checkOutbreakWin(state, events) {
  const city = cityInfection(state);
  if (city >= CONFIG.COLLAPSE) {
    setWinner(state, 'outbreak', 'collapse');
    state.stats.collapsedDistricts = DISTRICTS.filter((d) => state.nodes[d.id].infection >= 50).length;
    events.push({ type: 'outbreakWin', reason: 'collapse', city });
    return true;
  }
  return false;
}

function checkCureWin(state, events) {
  if (allClear(state)) {
    setWinner(state, 'cure', 'eradicated');
    events.push({ type: 'cureWin', reason: 'eradicated', city: cityInfection(state) });
    return true;
  }
  if (state.vaccine >= 100) {
    setWinner(state, 'cure', 'vaccine');
    events.push({ type: 'cureWin', reason: 'vaccine', city: cityInfection(state) });
    return true;
  }
  return false;
}

/**
 * Apply an action. Returns { ok, state, events, info }.
 * The input state is never mutated.
 */
export function applyAction(state, action) {
  const info = getActionInfo(state, action);
  if (!info.ok) return { ok: false, state, events: [], error: info.reason, info };
  const next = cloneState(state);
  const events = [];
  const { type } = action;

  if (type === 'mutate') {
    next.ap -= info.cost;
    next.mutations[action.mutation] = true;
    events.push({ type: 'mutate', mutation: action.mutation, name: MUTATIONS[action.mutation].name });
  } else if (type === 'seed') {
    next.ap -= info.cost;
    const gain = addInfection(next, action.target, CONFIG.SEED);
    events.push({ type: 'seed', target: action.target, gain });
  } else if (type === 'surge') {
    next.ap -= info.cost;
    const gains = {};
    gains[action.target] = addInfection(next, action.target, CONFIG.SURGE_TARGET);
    for (const nid of DISTRICT_BY_ID[action.target].neighbors) {
      const g = addInfection(next, nid, CONFIG.SURGE_NEIGHBOR);
      if (g > 0) gains[nid] = g;
    }
    events.push({ type: 'surge', target: action.target, gains });
  } else if (type === 'treat') {
    next.ap -= info.cost;
    const node = next.nodes[action.target];
    const gain = Math.min(treatPower(next), node.infection);
    node.infection = Math.max(0, node.infection - gain);
    const immunityGain = addImmunity(next, action.target, Math.round(gain * CONFIG.TREAT_IMMUNITY));
    next.stats.treated += gain;
    events.push({ type: 'treat', target: action.target, gain, immunityGain });
  } else if (type === 'vaccinate') {
    next.ap -= info.cost;
    const gain = addImmunity(next, action.target, vaccinatePower(next));
    next.stats.vaccinated += gain;
    events.push({ type: 'vaccinate', target: action.target, gain });
  } else if (type === 'research') {
    next.ap -= info.cost;
    const gain = Math.min(CONFIG.RESEARCH_STEP, 100 - next.vaccine);
    next.vaccine += gain;
    next.stats.research += gain;
    events.push({ type: 'research', gain, vaccine: next.vaccine, completes: next.vaccine >= 100 });
  } else if (type === 'quarantine') {
    next.ap -= info.cost;
    next.nodes[action.target].quarantine = true;
    next.stats.quarantines += 1;
    events.push({ type: 'quarantine', target: action.target });
  }

  if (type === 'seed' || type === 'surge') {
    checkOutbreakWin(next, events);
  } else if (state.turn === 'cure') {
    checkCureWin(next, events);
  }

  return { ok: true, state: next, events, info };
}

/**
 * End the active player's turn.
 * Outbreak end → Spread Phase → Cure turn.
 * Cure end → overnight recovery → next day / Outbreak turn.
 */
export function endTurn(state) {
  if (state.status !== 'playing') return { ok: false, state, events: [], error: 'The game is over.' };
  const next = cloneState(state);
  const events = [];

  if (next.turn === 'outbreak') {
    const { adds } = computeSpread(next);
    const deltas = {};
    let total = 0;
    for (const d of DISTRICTS) {
      const gain = addInfection(next, d.id, adds[d.id]);
      if (gain > 0) deltas[d.id] = gain;
      total += gain;
    }
    next.stats.spread += total;

    const expired = [];
    for (const d of DISTRICTS) {
      if (next.nodes[d.id].quarantine) {
        next.nodes[d.id].quarantine = false;
        expired.push(d.id);
      }
    }
    events.push({ type: 'spread', deltas, total, expired });
    if (checkOutbreakWin(next, events)) return { ok: true, state: next, events };

    next.turn = 'cure';
    next.ap = CONFIG.CURE_AP;
    events.push({ type: 'turn', turn: 'cure', day: next.day });
    return { ok: true, state: next, events };
  }

  // End of Cure turn: overnight recovery (one point per infected district).
  const recovered = {};
  let totalRecovered = 0;
  for (const d of DISTRICTS) {
    const node = next.nodes[d.id];
    if (node.infection > 0) {
      const gain = Math.min(CONFIG.RECOVERY, node.infection);
      node.infection -= gain;
      addImmunity(next, d.id, gain);
      recovered[d.id] = gain;
      totalRecovered += gain;
      next.stats.recovered += gain;
    }
  }
  if (totalRecovered > 0) events.push({ type: 'recover', recovered, total: totalRecovered });
  if (checkCureWin(next, events)) return { ok: true, state: next, events };

  next.day += 1;
  next.turn = 'outbreak';
  next.ap = CONFIG.OUTBREAK_AP;
  events.push({ type: 'turn', turn: 'outbreak', day: next.day });
  return { ok: true, state: next, events };
}

// ---------------------------------------------------------------------------
// Helpers for UI and AI
// ---------------------------------------------------------------------------

/** Every legal action for the active player, with targets expanded. */
export function legalActions(state) {
  const actions = [];
  if (state.status !== 'playing') return actions;
  if (state.turn === 'outbreak') {
    for (const d of DISTRICTS) {
      actions.push({ type: 'seed', target: d.id });
      actions.push({ type: 'surge', target: d.id });
    }
    for (const m of MUTATION_ORDER) actions.push({ type: 'mutate', mutation: m });
  } else {
    for (const d of DISTRICTS) {
      actions.push({ type: 'treat', target: d.id });
      actions.push({ type: 'vaccinate', target: d.id });
      actions.push({ type: 'quarantine', target: d.id });
    }
    actions.push({ type: 'research' });
  }
  return actions.filter((a) => getActionInfo(state, a).ok);
}

const DISTRICT_NAME = (id) => DISTRICT_BY_ID[id]?.name ?? id;

/** Human-readable one-line summary of an action. */
export function describeAction(state, action, info = getActionInfo(state, action)) {
  if (!action) return '';
  switch (action.type) {
    case 'seed': return `Infect ${DISTRICT_NAME(action.target)} (+${info.gain}%)`;
    case 'surge': return `Surge ${DISTRICT_NAME(action.target)} (+${info.gain}%, +${CONFIG.SURGE_NEIGHBOR}% to neighbors)`;
    case 'mutate': return `Mutate: ${MUTATIONS[action.mutation].name}`;
    case 'treat': return `Treat ${DISTRICT_NAME(action.target)} (−${info.gain}%)`;
    case 'vaccinate': return `Vaccinate ${DISTRICT_NAME(action.target)} (+${info.gain}%)`;
    case 'quarantine': return `Quarantine ${DISTRICT_NAME(action.target)}`;
    case 'research': return `Research vaccine (+${info.gain}%)`;
    default: return action.type;
  }
}

/** A sensible district to have selected for the active player. */
export function suggestedDistrict(state) {
  const entries = DISTRICTS.map((d) => ({ d, n: state.nodes[d.id] }));
  if (state.turn === 'outbreak') {
    const scored = entries.map(({ d, n }) => {
      const sus = susceptible(n);
      const neighborInfection = d.neighbors.reduce((sum, id) => sum + state.nodes[id].infection, 0);
      let score = (sus > 0 ? 100 : -1000) + neighborInfection * 0.9 + d.pop * 5;
      if (n.infection > 0) score += 35;
      if (n.immunity >= 60) score -= 18;
      return { id: d.id, score };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored[0].id;
  }
  const infected = entries.filter(({ n }) => n.infection > 0);
  if (infected.length) {
    infected.sort((a, b) => (b.n.infection * b.d.pop) - (a.n.infection * a.d.pop));
    return infected[0].d.id;
  }
  const risk = entries
    .map(({ d, n }) => ({
      id: d.id,
      score: d.neighbors.reduce((sum, id) => sum + state.nodes[id].infection, 0) * d.pop + susceptible(n) * 0.2,
    }))
    .sort((a, b) => b.score - a.score);
  return risk[0].id;
}
