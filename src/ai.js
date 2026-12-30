/**
 * Heuristic AI for solo play. It evaluates every legal action with a
 * one-ply look-ahead using the same pure rules as the human game.
 */
import {
  CONFIG,
  allClear,
  applyAction,
  cityImmunity,
  cityInfection,
  computeSpread,
  infectedCount,
  legalActions,
} from './engine.js';

/** Natural spread ignoring cordons — the underlying risk Cure must fix. */
function openSpreadTotal(state) {
  const open = {
    ...state,
    nodes: Object.fromEntries(
      Object.entries(state.nodes).map(([id, n]) => [id, { ...n, quarantine: false }]),
    ),
  };
  return computeSpread(open).total;
}

function mutationValue(state, perspective) {
  const m = state.mutations;
  const infected = infectedCount(state);
  const immunity = cityImmunity(state);
  let v = 0;
  if (perspective === 'outbreak') {
    if (m.airborne) v += 1.0;
    if (m.resistant) v += 2.2 + infected * 0.22;
    if (m.evasive) v += 1.8 + (100 - immunity) * 0.025;
  } else {
    if (m.airborne) v += 0.6;
    if (m.resistant) v += 1.6 + infected * 0.16;
    if (m.evasive) v += 1.2 + (100 - immunity) * 0.018;
  }
  return v;
}

/** Position score from the Outbreak's point of view. Cure minimizes it. */
export function evaluateOutbreak(state) {
  if (state.status === 'outbreak_win') return 10000;
  if (state.status === 'cure_win') return -10000;
  const city = cityInfection(state);
  const infected = infectedCount(state);
  const immunity = cityImmunity(state);
  const spread = computeSpread(state).total;

  let score = city * 1.05;
  score += infected * 0.55;
  score += spread * 0.4;
  score -= state.vaccine * 0.28;
  score -= immunity * 0.14;
  score += mutationValue(state, 'outbreak');
  if (city > 55) score += (city - 55) * 0.35;
  if (allClear(state)) score -= 50;
  return score;
}

/** Position score from the Outbreak's point of view, using Cure's risk model. */
export function evaluateCure(state) {
  if (state.status === 'outbreak_win') return 10000;
  if (state.status === 'cure_win') return -10000;
  const city = cityInfection(state);
  const infected = infectedCount(state);
  const immunity = cityImmunity(state);
  const risk = openSpreadTotal(state);
  const actual = computeSpread(state).total;

  let score = city * 1.15;
  score += infected * 0.5;
  score += risk * 0.5;
  score += actual * 0.12;
  score -= state.vaccine * 0.25;
  score -= immunity * 0.16;
  score += mutationValue(state, 'cure');
  if (city > 55) score += (city - 55) * 0.4;
  if (allClear(state)) score -= 50;
  return score;
}

/**
 * Choose the next action for the active side. Returns an action or null when
 * ending the turn is at least as good as every legal action.
 */
export function chooseAIAction(state) {
  if (state.status !== 'playing') return null;
  const maximizing = state.turn === 'outbreak';
  const evalFn = maximizing ? evaluateOutbreak : evaluateCure;
  const base = evalFn(state);
  const options = legalActions(state);

  // Always take an immediate win.
  for (const action of options) {
    const result = applyAction(state, action);
    if (
      (maximizing && result.state.status === 'outbreak_win') ||
      (!maximizing && result.state.status === 'cure_win')
    ) {
      return action;
    }
  }

  let best = null;
  let bestScore = base;
  const epsilon = 0.03;

  for (const action of options) {
    const result = applyAction(state, action);
    if (!result.ok) continue;
    const score = evalFn(result.state);
    const improvement = maximizing ? score - base : base - score;
    if (improvement > epsilon && (best === null || (maximizing ? score > bestScore : score < bestScore))) {
      best = action;
      bestScore = score;
    }
  }

  return best;
}

/** For the UI: a short explanation of an AI move without leaking internals. */
export function aiLabel(side) {
  return side === 'outbreak' ? 'Outbreak AI' : 'Cure AI';
}

export { CONFIG };
