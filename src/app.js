/**
 * CITY ON THE BRINK — browser controller.
 * Wires the static stage in index.html to the pure rules in engine.js and the
 * solo opponent in ai.js.
 */
import {
  CONFIG,
  MUTATIONS,
  MUTATION_ORDER,
  DISTRICTS,
  DISTRICT_BY_ID,
  EDGES,
  createGame,
  susceptible,
  cityInfection,
  treatPower,
  vaccinatePower,
  computeSpread,
  getActionInfo,
  applyAction,
  endTurn,
  suggestedDistrict,
} from './engine.js';
import { chooseAIAction } from './ai.js';

const $ = (id) => document.getElementById(id);
const body = document.body;

const els = {
  dayVal: $('dayVal'),
  cityMeter: $('cityMeter'),
  cityInfVal: $('cityInfVal'),
  cityMeterBar: $('cityMeterBar'),
  cityInfFill: $('cityInfFill'),
  howBtn: $('howBtn'),
  soundBtn: $('soundBtn'),
  soundIcon: $('soundIcon'),
  menuBtn: $('menuBtn'),
  matchStrip: $('matchStrip'),
  stripOutbreak: $('stripOutbreak'),
  stripOutMeta: $('stripOutMeta'),
  stripTurn: $('stripTurn'),
  stripDay: $('stripDay'),
  stripCure: $('stripCure'),
  stripCureMeta: $('stripCureMeta'),

  outbreakPanel: $('outbreakPanel'),
  curePanel: $('curePanel'),
  outbreakRole: $('outbreakRole'),
  cureRole: $('cureRole'),
  outbreakStatus: $('outbreakStatus'),
  cureStatus: $('cureStatus'),
  outbreakAp: $('outbreakAp'),
  cureAp: $('cureAp'),
  outbreakPips: $('outbreakPips'),
  curePips: $('curePips'),
  outbreakTarget: $('outbreakTarget'),
  cureTarget: $('cureTarget'),

  seedBtn: $('seedBtn'),
  seedPreview: $('seedPreview'),
  surgeBtn: $('surgeBtn'),
  surgePreview: $('surgePreview'),
  mutationList: $('mutationList'),
  outbreakEndBtn: $('outbreakEndBtn'),

  phaseBar: $('phaseBar'),
  phaseTitle: $('phaseTitle'),
  phaseHint: $('phaseHint'),
  phaseSpread: $('phaseSpread'),
  map: $('map'),
  mapLinks: $('mapLinks'),
  mapNodes: $('mapNodes'),
  inspName: $('inspName'),
  inspPop: $('inspPop'),
  inspInf: $('inspInf'),
  inspImm: $('inspImm'),
  inspSus: $('inspSus'),
  logDay: $('logDay'),
  logList: $('logList'),

  vaccineVal: $('vaccineVal'),
  vaxMeter: $('vaxMeter'),
  vaccineFill: $('vaccineFill'),
  treatPowerVal: $('treatPowerVal'),
  vaccinatePowerVal: $('vaccinatePowerVal'),
  researchLeft: $('researchLeft'),
  treatBtn: $('treatBtn'),
  treatPreview: $('treatPreview'),
  vaccinateBtn: $('vaccinateBtn'),
  vaccinatePreview: $('vaccinatePreview'),
  researchBtn: $('researchBtn'),
  researchPreview: $('researchPreview'),
  quarantineBtn: $('quarantineBtn'),
  quarantinePreview: $('quarantinePreview'),
  cureEndBtn: $('cureEndBtn'),

  startOverlay: $('startOverlay'),
  howOverlay: $('howOverlay'),
  menuOverlay: $('menuOverlay'),
  endOverlay: $('endOverlay'),
  startHowBtn: $('startHowBtn'),
  howCloseBtn: $('howCloseBtn'),
  howDoneBtn: $('howDoneBtn'),
  menuCloseBtn: $('menuCloseBtn'),
  resumeBtn: $('resumeBtn'),
  menuHowBtn: $('menuHowBtn'),
  restartBtn: $('restartBtn'),
  mainMenuBtn: $('mainMenuBtn'),
  endCard: $('endCard'),
  endIcon: $('endIcon'),
  endEyebrow: $('endEyebrow'),
  endTitle: $('endTitle'),
  endSub: $('endSub'),
  endStats: $('endStats'),
  againBtn: $('againBtn'),
  endMenuBtn: $('endMenuBtn'),
  toast: $('toast'),
};

// ---------------------------------------------------------------------------
// Controller state
// ---------------------------------------------------------------------------

let state = null;
let mode = 'local';
let aiSide = null;
let selectedId = null;
let gameActive = false;
let soundOn = true;
let aiToken = 0;
let aiTimer = null;
let endTimer = null;
let toastTimer = null;
let howFrom = null;
let logEntries = [];
let logVersion = 0;
let renderedLogVersion = -1;

const nodeParts = new Map();
let linkEls = [];

const OUTBREAK_ACTIONS = new Set(['seed', 'surge', 'mutate']);

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------

const districtName = (id) => DISTRICT_BY_ID[id]?.name ?? id;
const clampPct = (n) => Math.max(0, Math.min(100, n));

function computeDeltas(prev, next) {
  const out = {};
  for (const d of DISTRICTS) {
    const a = prev.nodes[d.id];
    const b = next.nodes[d.id];
    const inf = b.infection - a.infection;
    const imm = b.immunity - a.immunity;
    if (inf || imm || a.quarantine !== b.quarantine) out[d.id] = { inf, imm };
  }
  return out;
}

function pushLog(side, text) {
  logEntries.push({ day: state ? state.day : 1, side, text });
  if (logEntries.length > 80) logEntries.shift();
  logVersion += 1;
}

function showToast(message, tone = '') {
  clearTimeout(toastTimer);
  els.toast.textContent = message;
  els.toast.dataset.tone = tone;
  els.toast.classList.add('is-open');
  toastTimer = setTimeout(() => els.toast.classList.remove('is-open'), 2200);
}

function openOverlay(el) {
  el.classList.add('is-open');
}
function closeOverlay(el) {
  el.classList.remove('is-open');
}
function anyOverlayOpen() {
  return [els.startOverlay, els.howOverlay, els.menuOverlay, els.endOverlay].some((el) =>
    el.classList.contains('is-open'),
  );
}

// ---------------------------------------------------------------------------
// Sound — tiny synthesized cues, no external assets
// ---------------------------------------------------------------------------

let audioCtx = null;

function ensureAudio() {
  if (!soundOn) return null;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  } catch {
    return null;
  }
}

function beep(freq, dur = 0.08, type = 'sine', vol = 0.035, delay = 0, endFreq = null) {
  const ctx = ensureAudio();
  if (!ctx) return;
  try {
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  } catch {
    /* audio is optional */
  }
}

const playClick = () => beep(520, 0.035, 'triangle', 0.02);
const playSelect = () => beep(360, 0.04, 'sine', 0.018);

function playActionSound(type) {
  switch (type) {
    case 'seed':
      beep(175, 0.14, 'sawtooth', 0.026, 0, 95);
      break;
    case 'surge':
      beep(140, 0.22, 'sawtooth', 0.03, 0, 68);
      beep(90, 0.2, 'square', 0.014, 0.06, 60);
      break;
    case 'mutate':
      beep(110, 0.16, 'square', 0.019, 0, 70);
      beep(220, 0.13, 'sawtooth', 0.018, 0.07, 160);
      break;
    case 'treat':
      beep(620, 0.09, 'sine', 0.028, 0, 780);
      break;
    case 'vaccinate':
      beep(680, 0.08, 'triangle', 0.026, 0, 880);
      beep(880, 0.08, 'sine', 0.018, 0.05);
      break;
    case 'research':
      [440, 554, 659].forEach((f, i) => beep(f, 0.09, 'triangle', 0.026, i * 0.055));
      break;
    case 'quarantine':
      beep(330, 0.1, 'square', 0.017, 0, 220);
      beep(220, 0.13, 'sine', 0.024, 0.06);
      break;
    default:
      playClick();
  }
}

function playEndTurnSound(events) {
  const spread = events.find((e) => e.type === 'spread');
  if (spread && spread.total > 0) {
    beep(120, 0.2, 'sawtooth', 0.024, 0, 80);
    beep(90, 0.24, 'sine', 0.018, 0.11, 60);
  } else {
    beep(260, 0.06, 'sine', 0.016);
    beep(330, 0.07, 'sine', 0.016, 0.06);
  }
}

function playWin(winner, humanWon) {
  if (winner === 'cure') {
    [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.16, 'triangle', 0.032, i * 0.11));
  } else {
    [196, 164, 131, 98].forEach((f, i) => beep(f, 0.2, 'sawtooth', 0.024, i * 0.13));
    beep(65, 0.5, 'sine', 0.025, 0.4);
  }
  if (!humanWon) {
    beep(220, 0.25, 'sine', 0.022, 0.62, 150);
  }
}

function playStart() {
  beep(392, 0.08, 'triangle', 0.024);
  beep(523, 0.09, 'triangle', 0.024, 0.075);
  beep(659, 0.12, 'triangle', 0.024, 0.15);
}

function updateSoundButton() {
  els.soundIcon.setAttribute('href', soundOn ? '#i-sound-on' : '#i-sound-off');
  els.soundBtn.setAttribute('aria-label', soundOn ? 'Mute sound' : 'Unmute sound');
  els.soundBtn.title = soundOn ? 'Sound on' : 'Sound off';
}

// ---------------------------------------------------------------------------
// Stage map construction
// ---------------------------------------------------------------------------

function buildMap() {
  els.mapLinks.innerHTML = EDGES.map(([a, b]) => {
    const A = DISTRICT_BY_ID[a];
    const B = DISTRICT_BY_ID[b];
    return `<line class="edge" data-a="${a}" data-b="${b}" x1="${A.x * 9}" y1="${A.y * 6.8}" x2="${B.x * 9}" y2="${B.y * 6.8}" vector-effect="non-scaling-stroke"/>`;
  }).join('');
  linkEls = Array.from(els.mapLinks.querySelectorAll('.edge'));

  els.mapNodes.innerHTML = DISTRICTS.map(
    (d) => `
      <button class="node" type="button" data-id="${d.id}" style="left:${d.x}%;top:${d.y}%" aria-label="${d.name}" aria-pressed="false">
        <span class="node__dial-wrap">
          <span class="node__dial">
            <span class="node__core"><b data-inf>0%</b><small data-sub>${d.pop.toFixed(1)}M</small></span>
          </span>
          <span class="node__lock" hidden><svg class="ico"><use href="#i-lock"></use></svg></span>
        </span>
        <span class="node__name">${d.name}</span>
      </button>`,
  ).join('');

  for (const d of DISTRICTS) {
    const el = els.mapNodes.querySelector(`.node[data-id="${d.id}"]`);
    nodeParts.set(d.id, {
      el,
      dial: el.querySelector('.node__dial'),
      inf: el.querySelector('[data-inf]'),
      sub: el.querySelector('[data-sub]'),
      lock: el.querySelector('.node__lock'),
    });
  }
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function setPips(el, max, current) {
  let html = '';
  for (let i = 0; i < max; i += 1) {
    html += `<span class="pip${i < current ? ' is-on' : ''}"></span>`;
  }
  el.innerHTML = html;
}

function panelStatus(side, playing) {
  if (!gameActive) return { label: 'READY', state: 'waiting' };
  if (!playing) {
    const won = state.winner === side;
    return { label: won ? 'VICTOR' : 'DEFEATED', state: won ? 'winner' : 'waiting' };
  }
  const active = state.turn === side;
  const isAI = side === aiSide;
  if (active) {
    if (isAI) return { label: 'AI THINKING', state: 'ai' };
    return { label: mode === 'local' ? 'TO MOVE' : 'YOUR TURN', state: 'active' };
  }
  if (isAI) return { label: 'AI OPPONENT', state: 'waiting' };
  return { label: 'WAITING', state: 'waiting' };
}

function updatePanelChrome(playing) {
  const populate = (panel, statusEl, side) => {
    const s = panelStatus(side, playing);
    statusEl.textContent = s.label;
    statusEl.dataset.state = s.state;
    panel.classList.toggle('is-active', playing && state.turn === side && side !== aiSide);
    panel.classList.toggle('is-ai-turn', playing && state.turn === side && side === aiSide);
  };
  populate(els.outbreakPanel, els.outbreakStatus, 'outbreak');
  populate(els.curePanel, els.cureStatus, 'cure');

  if (gameActive) {
    els.outbreakRole.textContent =
      mode === 'solo_cure' ? 'AI OPPONENT' : mode === 'solo_outbreak' ? 'PLAYER' : 'PLAYER ONE';
    els.cureRole.textContent =
      mode === 'solo_outbreak' ? 'AI OPPONENT' : mode === 'solo_cure' ? 'PLAYER' : 'PLAYER TWO';
  } else {
    els.outbreakRole.textContent = 'PLAYER ONE';
    els.cureRole.textContent = 'PLAYER TWO';
  }
}

function updateNodes(playing, deltas) {
  for (const d of DISTRICTS) {
    const n = state.nodes[d.id];
    const parts = nodeParts.get(d.id);
    const inf = Math.round(n.infection);
    const imm = Math.round(n.immunity);
    const sus = Math.round(susceptible(n));

    parts.dial.style.setProperty('--inf-end', `${clampPct(inf)}%`);
    parts.dial.style.setProperty('--imm-end', `${clampPct(inf + imm)}%`);
    parts.inf.textContent = `${inf}%`;
    parts.sub.textContent = imm > 0 ? `IMM ${imm}%` : n.quarantine ? 'SEALED' : `${d.pop.toFixed(1)}M`;
    parts.lock.hidden = !n.quarantine;

    const el = parts.el;
    const selected = d.id === selectedId;
    el.classList.toggle('is-selected', selected);
    el.classList.toggle('is-infected', inf > 0);
    el.classList.toggle('is-hot', inf >= 40);
    el.classList.toggle('is-quarantined', Boolean(n.quarantine));
    el.setAttribute('aria-pressed', selected ? 'true' : 'false');
    el.setAttribute(
      'aria-label',
      `${d.name}: ${inf}% infected, ${imm}% immune, ${sus}% susceptible${n.quarantine ? ', quarantined' : ''}`,
    );
    el.title = `${d.name} · ${d.pop.toFixed(1)}M residents\nInfected ${inf}% · Immune ${imm}% · Susceptible ${sus}%${
      n.quarantine ? '\nQuarantined — roads sealed until after the next spread' : ''
    }`;

    el.classList.remove('is-gain', 'is-heal', 'is-immune');
    const delta = deltas && deltas[d.id];
    if (delta && (delta.inf !== 0 || delta.imm !== 0)) {
      void el.offsetWidth;
      if (delta.inf > 0) el.classList.add('is-gain');
      else if (delta.inf < 0) el.classList.add('is-heal');
      else if (delta.imm > 0) el.classList.add('is-immune');
    }
  }
}

function updateLinks() {
  for (const line of linkEls) {
    const a = state.nodes[line.dataset.a];
    const b = state.nodes[line.dataset.b];
    const blocked = a.quarantine || b.quarantine;
    const live = a.infection > 0 || b.infection > 0;
    const selected = selectedId === line.dataset.a || selectedId === line.dataset.b;
    line.classList.toggle('edge--blocked', blocked);
    line.classList.toggle('edge--live', live && !blocked);
    line.classList.toggle('edge--sel', selected);
  }
}

function updateInspector() {
  const d = selectedId ? DISTRICT_BY_ID[selectedId] : null;
  if (!d || !state) {
    els.inspName.textContent = '—';
    els.inspPop.textContent = '';
    els.inspInf.textContent = '0%';
    els.inspImm.textContent = '0%';
    els.inspSus.textContent = '100%';
    return;
  }
  const n = state.nodes[d.id];
  els.inspName.textContent = d.name;
  els.inspPop.textContent = `${d.pop.toFixed(1)}M residents${n.quarantine ? ' · QUARANTINED' : ''}`;
  els.inspInf.textContent = `${Math.round(n.infection)}%`;
  els.inspImm.textContent = `${Math.round(n.immunity)}%`;
  els.inspSus.textContent = `${Math.round(susceptible(n))}%`;
}

function renderLog() {
  renderedLogVersion = logVersion;
  if (!logEntries.length) {
    els.logList.innerHTML = '<li class="log__empty">No events yet — Outbreak moves first.</li>';
    return;
  }
  els.logList.innerHTML = logEntries
    .map(
      (entry) =>
        `<li class="log__item" data-side="${entry.side}"><span class="log__time">D${entry.day}</span><span class="log__dot"></span><span class="log__text">${entry.text}</span></li>`,
    )
    .join('');
  els.logList.scrollTop = els.logList.scrollHeight;
}

function setActionCard(btn, previewEl, action, canAct, neutralText, readyText, blockedFallback) {
  const info = getActionInfo(state, action);
  const enabled = canAct && info.ok;
  btn.disabled = !enabled;
  let text;
  let blocked = false;
  if (!canAct) {
    text = neutralText;
  } else if (!info.ok) {
    text = info.reason || blockedFallback || neutralText;
    blocked = true;
  } else {
    text = readyText(info);
  }
  previewEl.textContent = text;
  if (blocked) previewEl.dataset.state = 'blocked';
  else delete previewEl.dataset.state;
}

function render({ deltas = null } = {}) {
  if (!state) return;
  const playing = state.status === 'playing';
  const city = cityInfection(state);

  body.dataset.turn = gameActive ? state.turn : 'idle';
  body.dataset.status = gameActive ? (playing ? 'playing' : 'over') : 'idle';
  body.dataset.mode = gameActive ? mode : '';
  body.dataset.result = gameActive && !playing ? state.winner : '';

  // Header --------------------------------------------------------------
  els.dayVal.textContent = state.day;
  els.stripDay.textContent = state.day;
  els.logDay.textContent = `DAY ${state.day}`;
  els.cityInfVal.textContent = city.toFixed(1);
  els.cityInfFill.style.width = `${clampPct(city)}%`;
  els.cityMeterBar.setAttribute('aria-valuenow', city.toFixed(1));
  els.cityMeter.classList.toggle('is-danger', city >= CONFIG.COLLAPSE - 15);

  const outAp = playing ? (state.turn === 'outbreak' ? state.ap : CONFIG.OUTBREAK_AP) : 0;
  const cureAp = playing ? (state.turn === 'cure' ? state.ap : CONFIG.CURE_AP) : 0;

  els.outbreakAp.textContent = outAp;
  els.cureAp.textContent = cureAp;
  setPips(els.outbreakPips, CONFIG.OUTBREAK_AP, outAp);
  setPips(els.curePips, CONFIG.CURE_AP, cureAp);

  els.vaccineVal.textContent = Math.round(state.vaccine);
  els.vaccineFill.style.width = `${clampPct(state.vaccine)}%`;
  els.vaxMeter.setAttribute('aria-valuenow', Math.round(state.vaccine));
  els.treatPowerVal.textContent = `−${treatPower(state)}%`;
  els.vaccinatePowerVal.textContent = `+${vaccinatePower(state)}%`;
  const researchLeft = Math.max(0, Math.ceil((100 - state.vaccine) / CONFIG.RESEARCH_STEP));
  els.researchLeft.textContent = state.vaccine >= 100 ? '· COMPLETE' : `· ${researchLeft} research left`;

  // Compact strip -------------------------------------------------------
  els.stripOutMeta.textContent = `${outAp} CP`;
  els.stripCureMeta.textContent = `VAC ${Math.round(state.vaccine)}% · ${cureAp} RP`;
  if (!gameActive) {
    els.stripTurn.textContent = 'CHOOSE A MODE';
  } else if (!playing) {
    els.stripTurn.textContent = state.winner === 'outbreak' ? 'OUTBREAK WINS' : 'CURE WINS';
  } else if (state.turn === aiSide) {
    els.stripTurn.textContent = `${state.turn === 'outbreak' ? 'OUTBREAK' : 'CURE'} AI MOVING`;
  } else {
    els.stripTurn.textContent = `${state.turn === 'outbreak' ? 'OUTBREAK' : 'CURE'} TO MOVE`;
  }
  els.stripOutbreak.classList.toggle('is-active', Boolean(gameActive && playing && state.turn === 'outbreak'));
  els.stripCure.classList.toggle('is-active', Boolean(gameActive && playing && state.turn === 'cure'));

  // Panels --------------------------------------------------------------
  updatePanelChrome(playing);
  els.outbreakTarget.textContent = selectedId ? districtName(selectedId) : '—';
  els.cureTarget.textContent = selectedId ? districtName(selectedId) : '—';

  const canOut = gameActive && playing && state.turn === 'outbreak' && aiSide !== 'outbreak';
  const canCure = gameActive && playing && state.turn === 'cure' && aiSide !== 'cure';
  const target = selectedId;
  const node = target ? state.nodes[target] : null;
  const neighborCount = target ? DISTRICT_BY_ID[target].neighbors.length : 0;

  setActionCard(
    els.seedBtn,
    els.seedPreview,
    { type: 'seed', target },
    canOut,
    'Select a district',
    (info) => `+${info.gain}% infection here → ${Math.round(node.infection + info.gain)}%`,
  );
  setActionCard(
    els.surgeBtn,
    els.surgePreview,
    { type: 'surge', target },
    canOut,
    'Needs an infected district',
    (info) => {
      const hit = Object.keys(info.neighborGains).length;
      return `+${info.gain}% here${hit ? ` · +${CONFIG.SURGE_NEIGHBOR}% × ${hit} neighbor${hit > 1 ? 's' : ''}` : ' · no neighbor gain'}`;
    },
  );

  for (const m of MUTATION_ORDER) {
    const btn = els.mutationList.querySelector(`[data-mutation="${m}"]`);
    if (!btn) continue;
    const active = Boolean(state.mutations[m]);
    const info = getActionInfo(state, { type: 'mutate', mutation: m });
    btn.disabled = !(canOut && info.ok);
    btn.dataset.active = active ? 'true' : 'false';
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    btn.querySelector('[data-state]').textContent = active ? 'ACTIVE' : 'MUTATE';
    btn.querySelector('.mutation__cost').textContent = active ? 'OWNED' : `${MUTATIONS[m].cost} CP`;
    const reason = canOut && !active && !info.ok ? ` (${info.reason})` : '';
    btn.title = `${MUTATIONS[m].name} — ${MUTATIONS[m].desc}${reason}`;
  }

  setActionCard(
    els.treatBtn,
    els.treatPreview,
    { type: 'treat', target },
    canCure,
    'Select an infected district',
    (info) => `−${info.gain}% infection · +${info.immunityGain}% immune here`,
  );
  setActionCard(
    els.vaccinateBtn,
    els.vaccinatePreview,
    { type: 'vaccinate', target },
    canCure,
    'Select a district with susceptible residents',
    (info) => `+${info.gain}% immunity · ${Math.round(susceptible(node) - info.gain)}% still susceptible`,
  );
  setActionCard(
    els.researchBtn,
    els.researchPreview,
    { type: 'research' },
    canCure,
    `+${Math.min(CONFIG.RESEARCH_STEP, Math.max(0, 100 - state.vaccine))}% vaccine`,
    (info) => `+${info.gain}% vaccine → ${state.vaccine + info.gain}%${info.completes ? ' · COMPLETES VACCINE' : ''}`,
  );
  setActionCard(
    els.quarantineBtn,
    els.quarantinePreview,
    { type: 'quarantine', target },
    canCure,
    `Seals ${neighborCount} road${neighborCount === 1 ? '' : 's'}`,
    () => `${neighborCount} road${neighborCount === 1 ? '' : 's'} sealed through the next spread`,
  );

  els.outbreakEndBtn.disabled = !canOut;
  els.cureEndBtn.disabled = !canCure;

  // Phase bar -----------------------------------------------------------
  const spread = computeSpread(state);
  let tone = 'outbreak';
  if (!gameActive) {
    tone = 'outbreak';
    els.phaseTitle.textContent = 'AWAITING ORDERS';
    els.phaseHint.textContent = 'Choose a mode to begin.';
    els.phaseSpread.textContent = '';
    els.phaseSpread.classList.remove('is-hot');
  } else if (!playing) {
    tone = state.winner || 'outbreak';
    els.phaseTitle.textContent = state.winner === 'outbreak' ? 'CITY COLLAPSED' : 'CURE VICTORIOUS';
    els.phaseHint.textContent = 'The game is over.';
    els.phaseSpread.textContent = 'FINAL';
    els.phaseSpread.classList.remove('is-hot');
  } else {
    tone = state.turn;
    const aiTurn = state.turn === aiSide;
    els.phaseTitle.textContent = aiTurn
      ? `${state.turn === 'outbreak' ? 'OUTBREAK' : 'CURE'} AI IS MOVING`
      : `${state.turn === 'outbreak' ? 'OUTBREAK' : 'CURE'}’S TURN`;
    els.phaseHint.textContent = aiTurn
      ? 'The AI is weighing its next move…'
      : state.turn === 'outbreak'
        ? 'Select a district, then Infect, Surge or Mutate.'
        : 'Select a district, then Treat, Vaccinate, Quarantine or Research.';
    let spreadText = spread.total > 0 ? `SPREAD EST. +${spread.total}%` : 'NO OPEN SPREAD';
    if (spread.blocked.length) {
      spreadText += ` · ${spread.blocked.length} ROAD${spread.blocked.length === 1 ? '' : 'S'} SEALED`;
    }
    els.phaseSpread.textContent = spreadText;
    els.phaseSpread.classList.toggle('is-hot', spread.total >= 15);
  }
  els.phaseBar.dataset.tone = tone;

  // Map -----------------------------------------------------------------
  updateNodes(playing, deltas);
  updateLinks();
  updateInspector();

  if (renderedLogVersion !== logVersion) renderLog();
}

// ---------------------------------------------------------------------------
// Log descriptions
// ---------------------------------------------------------------------------

function actorName(side, ai) {
  const base = side === 'outbreak' ? 'Outbreak' : 'Cure';
  return ai ? `${base} AI` : base;
}

function logWinEvent(ev) {
  if (ev.type === 'outbreakWin') {
    pushLog('outbreak', `<b>City collapse</b> — citywide infection reaches ${ev.city.toFixed(1)}%.`);
  } else if (ev.type === 'cureWin') {
    if (ev.reason === 'vaccine') pushLog('cure', '<b>Vaccine complete</b> — the Cure wins.');
    else pushLog('cure', '<b>Infection eradicated</b> — the Cure wins.');
  }
}

function logAction(action, result, ai) {
  const side = OUTBREAK_ACTIONS.has(action.type) ? 'outbreak' : 'cure';
  const actor = actorName(side, ai);
  const info = result.info;
  switch (action.type) {
    case 'seed':
      pushLog('outbreak', `${actor} infects <b>${districtName(action.target)}</b> (+${info.gain}%).`);
      break;
    case 'surge': {
      const neighbors = Object.keys(info.neighborGains);
      const neighborText = neighbors.length
        ? `+${CONFIG.SURGE_NEIGHBOR}% to ${neighbors.map(districtName).join(', ')}`
        : 'no neighboring district could be infected';
      pushLog('outbreak', `${actor} surges <b>${districtName(action.target)}</b> (+${info.gain}%), ${neighborText}.`);
      break;
    }
    case 'mutate':
      pushLog('outbreak', `${actor} mutates: <b>${info.mutation.name}</b> (${info.mutation.tagline}).`);
      break;
    case 'treat':
      pushLog(
        'cure',
        `${actor} treats <b>${districtName(action.target)}</b> (−${info.gain}% infection, +${info.immunityGain}% immune).`,
      );
      break;
    case 'vaccinate':
      pushLog('cure', `${actor} vaccinates <b>${districtName(action.target)}</b> (+${info.gain}% immunity).`);
      break;
    case 'research':
      pushLog('cure', `${actor} advances research (+${info.gain}% → vaccine <b>${state.vaccine}%</b>).`);
      break;
    case 'quarantine':
      pushLog(
        'cure',
        `${actor} quarantines <b>${districtName(action.target)}</b> — ${DISTRICT_BY_ID[action.target].neighbors.length} roads sealed.`,
      );
      break;
    default:
      break;
  }
  for (const ev of result.events) logWinEvent(ev);
}

function logEndTurnEvents(events) {
  for (const ev of events) {
    if (ev.type === 'spread') {
      const entries = Object.entries(ev.deltas).sort((a, b) => b[1] - a[1]);
      if (ev.total > 0) {
        const top = entries
          .slice(0, 3)
          .map(([id, v]) => `${districtName(id)} +${v}%`)
          .join(', ');
        const more = entries.length > 3 ? `, +${entries.length - 3} more` : '';
        pushLog(
          'neutral',
          `Spread phase: <b>+${ev.total}%</b> across ${entries.length} district${entries.length === 1 ? '' : 's'} (${top}${more}).`,
        );
      } else {
        pushLog('neutral', 'Spread phase: no new infections.');
      }
      if (ev.expired.length) {
        pushLog('neutral', `Quarantine lifted: ${ev.expired.map(districtName).join(', ')}.`);
      }
    } else if (ev.type === 'recover') {
      pushLog('neutral', `Overnight: <b>${ev.total}%</b> recovered and gained immunity.`);
    } else if (ev.type === 'turn') {
      if (ev.turn === 'outbreak') {
        pushLog('neutral', `Day ${ev.day} — <b>Outbreak’s turn</b>.`);
      } else {
        pushLog('neutral', `Cure’s turn — ${CONFIG.CURE_AP} Response Points.`);
      }
    } else if (ev.type === 'outbreakWin' || ev.type === 'cureWin') {
      logWinEvent(ev);
    }
  }
}

// ---------------------------------------------------------------------------
// Game flow
// ---------------------------------------------------------------------------

function canHumanAct() {
  return Boolean(gameActive && state && state.status === 'playing' && state.turn !== aiSide);
}

function cancelAI() {
  if (aiTimer) clearTimeout(aiTimer);
  aiTimer = null;
  aiToken += 1;
}

function cancelEndTimer() {
  if (endTimer) clearTimeout(endTimer);
  endTimer = null;
}

function scheduleAI(delay = 680) {
  if (!state || state.status !== 'playing' || state.turn !== aiSide) return;
  clearTimeout(aiTimer);
  const token = aiToken;
  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (token !== aiToken) return;
    if (!state || state.status !== 'playing' || state.turn !== aiSide) return;
    if (anyOverlayOpen()) {
      scheduleAI(600); // treat open menus and manuals as a pause
      return;
    }
    aiStep(token);
  }, delay);
}

function aiStep(token) {
  if (token !== aiToken) return;
  if (!state || state.status !== 'playing' || state.turn !== aiSide) return;
  if (anyOverlayOpen()) {
    scheduleAI(600);
    return;
  }

  let action = null;
  try {
    action = chooseAIAction(state);
  } catch (error) {
    console.error('AI selection failed', error);
  }

  if (action) doAction(action, { ai: true });
  else doEndTurn({ ai: true });

  if (token !== aiToken) return;
  if (state && state.status === 'playing' && state.turn === aiSide) {
    scheduleAI(680);
  }
}

function doAction(action, { ai = false } = {}) {
  if (!gameActive || !state || state.status !== 'playing') return false;
  const result = applyAction(state, action);
  if (!result.ok) {
    if (!ai) showToast(result.error || 'That action is not available.', 'warn');
    return false;
  }
  const prev = state;
  state = result.state;

  logAction(action, result, ai);
  const deltas = computeDeltas(prev, state);
  render({ deltas });
  playActionSound(action.type);

  if (state.status !== 'playing') {
    cancelAI();
    scheduleEndScreen();
  }
  return true;
}

function doEndTurn({ ai = false } = {}) {
  if (!gameActive || !state || state.status !== 'playing') return false;
  const prev = state;
  const prevTurn = state.turn;
  const result = endTurn(state);
  if (!result.ok) return false;
  state = result.state;

  logEndTurnEvents(result.events);
  const deltas = computeDeltas(prev, state);
  if (state.status === 'playing' && state.turn !== prevTurn) {
    selectedId = suggestedDistrict(state);
  }
  render({ deltas });

  if (state.status !== 'playing') {
    cancelAI();
    scheduleEndScreen();
  } else {
    playEndTurnSound(result.events);
    if (state.turn === aiSide) scheduleAI(760);
  }
  return true;
}

function scheduleEndScreen() {
  cancelEndTimer();
  endTimer = setTimeout(() => {
    endTimer = null;
    if (!state || state.status === 'playing') return;
    showEndScreen();
  }, 700);
}

function showEndScreen() {
  const win = state.winner;
  const cure = win === 'cure';
  const city = cityInfection(state);
  const humanSide = mode === 'solo_outbreak' ? 'outbreak' : mode === 'solo_cure' ? 'cure' : null;

  body.dataset.result = win;
  els.endIcon.innerHTML = `<svg class="ico"><use href="#${cure ? 'i-cure' : 'i-virus'}"></use></svg>`;

  let eyebrow;
  let sub;
  if (win === 'outbreak') {
    eyebrow = `DAY ${state.day} · CITY COLLAPSED`;
    sub = `Citywide infection passed ${CONFIG.COLLAPSE}% with ${state.stats.collapsedDistricts} districts in collapse. The pathogen owns the city.`;
  } else if (state.winReason === 'vaccine') {
    eyebrow = `DAY ${state.day} · VACCINE COMPLETE`;
    sub = `The vaccine reached 100% with citywide infection at ${city.toFixed(1)}% — the city holds.`;
  } else {
    eyebrow = `DAY ${state.day} · INFECTION ERADICATED`;
    sub = 'Every district is clear of infection. The Cure wins the race outright.';
  }
  if (humanSide) {
    sub = (win === humanSide ? 'You win. ' : 'The AI wins. ') + sub;
  }

  els.endEyebrow.textContent = eyebrow;
  els.endTitle.textContent = cure ? 'CURE WINS' : 'OUTBREAK WINS';
  els.endSub.textContent = sub;

  const mutated = MUTATION_ORDER.filter((m) => state.mutations[m]).length;
  const hitDistricts = DISTRICTS.filter((d) => state.nodes[d.id].infection > 0).length;
  const stats = [
    { label: 'CITY INFECTION', value: `${city.toFixed(1)}%`, sub: 'final' },
    { label: 'DAYS', value: state.day, sub: 'elapsed' },
    {
      label: 'VACCINE',
      value: `${Math.round(state.vaccine)}%`,
      sub: state.winReason === 'vaccine' ? 'complete' : 'progress',
    },
    { label: 'DISTRICTS HIT', value: `${hitDistricts}/12`, sub: 'infected' },
    { label: 'TREATED', value: `${Math.round(state.stats.treated)}%`, sub: 'infection removed' },
    { label: 'VACCINATED', value: `${Math.round(state.stats.vaccinated)}%`, sub: 'residents' },
    { label: 'RESEARCH', value: `${Math.round(state.stats.research)}%`, sub: 'vaccine added' },
    { label: 'MUTATIONS', value: `${mutated}/3`, sub: 'evolved' },
  ];
  els.endStats.innerHTML = stats
    .map((s) => `<div class="end-stat"><span>${s.label}</span><b>${s.value}</b><small>${s.sub}</small></div>`)
    .join('');

  openOverlay(els.endOverlay);
  playWin(win, humanSide ? win === humanSide : true);
  setTimeout(() => {
    if (els.endOverlay.classList.contains('is-open')) els.againBtn.focus({ preventScroll: true });
  }, 70);
}

function resetOverlays() {
  for (const el of [els.startOverlay, els.howOverlay, els.menuOverlay, els.endOverlay]) closeOverlay(el);
  howFrom = null;
}

function startGame(nextMode) {
  cancelAI();
  cancelEndTimer();
  clearTimeout(toastTimer);
  els.toast.classList.remove('is-open');

  mode = nextMode || 'local';
  aiSide = mode === 'solo_outbreak' ? 'cure' : mode === 'solo_cure' ? 'outbreak' : null;
  state = createGame();
  selectedId = suggestedDistrict(state);
  logEntries = [];
  logVersion += 1;
  gameActive = true;
  resetOverlays();
  els.endStats.innerHTML = '';

  pushLog(
    'neutral',
    `Outbreak begins in <b>${districtName(state.seed)}</b>. Citywide infection: <b>${cityInfection(state).toFixed(1)}%</b>.`,
  );
  render();
  ensureAudio();

  if (mode === 'solo_cure') {
    showToast('Outbreak AI moves first', 'outbreak');
    scheduleAI(900);
  } else if (mode === 'solo_outbreak') {
    showToast('Your turn — Outbreak', 'outbreak');
    playStart();
  } else {
    showToast('Outbreak moves first', 'outbreak');
    playStart();
  }
}

function goMainMenu() {
  cancelAI();
  cancelEndTimer();
  clearTimeout(toastTimer);
  els.toast.classList.remove('is-open');
  gameActive = false;
  mode = 'local';
  aiSide = null;
  state = createGame();
  selectedId = suggestedDistrict(state);
  logEntries = [];
  logVersion += 1;
  renderedLogVersion = -1;
  els.endStats.innerHTML = '';
  resetOverlays();
  render();
  openOverlay(els.startOverlay);
}

// ---------------------------------------------------------------------------
// Player interaction
// ---------------------------------------------------------------------------

function selectDistrict(id) {
  if (!gameActive || !state || state.status !== 'playing') return;
  if (!DISTRICT_BY_ID[id] || selectedId === id) return;
  selectedId = id;
  playSelect();
  render();
}

function triggerAction(type) {
  if (!canHumanAct()) {
    if (gameActive && state && state.status === 'playing' && state.turn === aiSide) {
      showToast('The AI is moving — hold on.', 'warn');
    }
    return;
  }
  let action;
  if (type === 'research') {
    action = { type };
  } else {
    if (!selectedId) {
      showToast('Select a district first.', 'warn');
      return;
    }
    action = { type, target: selectedId };
  }
  doAction(action, { ai: false });
}

function triggerMutation(mutation) {
  if (!canHumanAct()) {
    if (gameActive && state && state.status === 'playing' && state.turn === aiSide) {
      showToast('The AI is moving — hold on.', 'warn');
    }
    return;
  }
  if (state.turn !== 'outbreak') return;
  doAction({ type: 'mutate', mutation }, { ai: false });
}

function triggerEndTurn() {
  if (!canHumanAct()) {
    if (gameActive && state && state.status === 'playing' && state.turn === aiSide) {
      showToast('The AI is still taking its turn.', 'warn');
    }
    return;
  }
  doEndTurn({ ai: false });
}

// ---------------------------------------------------------------------------
// Overlay controls
// ---------------------------------------------------------------------------

function openHow(from) {
  howFrom = from;
  openOverlay(els.howOverlay);
  els.howCloseBtn.focus({ preventScroll: true });
}

function closeHow() {
  closeOverlay(els.howOverlay);
  const from = howFrom;
  howFrom = null;
  if (from === 'menu' && gameActive && state && state.status === 'playing') {
    openOverlay(els.menuOverlay);
    els.resumeBtn.focus({ preventScroll: true });
  }
}

function openMenu() {
  if (!gameActive) return;
  openOverlay(els.menuOverlay);
  els.resumeBtn.focus({ preventScroll: true });
}

function closeMenu() {
  closeOverlay(els.menuOverlay);
}

function handleEscape() {
  if (els.howOverlay.classList.contains('is-open')) closeHow();
  else if (els.menuOverlay.classList.contains('is-open')) closeMenu();
}

// ---------------------------------------------------------------------------
// Events and keyboard
// ---------------------------------------------------------------------------

function toggleSound() {
  soundOn = !soundOn;
  try {
    localStorage.setItem('cotb-sound', soundOn ? 'on' : 'off');
  } catch {
    /* storage may be blocked */
  }
  updateSoundButton();
  if (soundOn) {
    ensureAudio();
    beep(660, 0.07, 'triangle', 0.025);
    showToast('Sound on');
  } else {
    showToast('Sound off');
  }
}

function handleKeydown(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = (e.target && e.target.tagName ? e.target.tagName : '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

  const key = e.key;

  if (key === 'Escape') {
    handleEscape();
    return;
  }
  if (key === '?') {
    if (!els.howOverlay.classList.contains('is-open')) {
      e.preventDefault();
      playClick();
      openHow(els.startOverlay.classList.contains('is-open') ? 'start' : 'game');
    }
    return;
  }
  if (anyOverlayOpen() || !gameActive || e.repeat) return;

  if (key === 'e' || key === 'E') {
    e.preventDefault();
    triggerEndTurn();
    return;
  }
  if (!canHumanAct()) return;

  if (state.turn === 'outbreak') {
    if (key === '1') triggerAction('seed');
    else if (key === '2') triggerAction('surge');
    else if (key === '3') triggerMutation('airborne');
    else if (key === '4') triggerMutation('resistant');
    else if (key === '5') triggerMutation('evasive');
  } else {
    if (key === '1') triggerAction('treat');
    else if (key === '2') triggerAction('vaccinate');
    else if (key === '3') triggerAction('research');
    else if (key === '4') triggerAction('quarantine');
  }
}

function bindEvents() {
  els.mapNodes.addEventListener('click', (e) => {
    const btn = e.target.closest('.node');
    if (btn) selectDistrict(btn.dataset.id);
  });

  els.seedBtn.addEventListener('click', () => triggerAction('seed'));
  els.surgeBtn.addEventListener('click', () => triggerAction('surge'));
  els.treatBtn.addEventListener('click', () => triggerAction('treat'));
  els.vaccinateBtn.addEventListener('click', () => triggerAction('vaccinate'));
  els.researchBtn.addEventListener('click', () => triggerAction('research'));
  els.quarantineBtn.addEventListener('click', () => triggerAction('quarantine'));
  els.mutationList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-mutation]');
    if (!btn || btn.disabled) return;
    triggerMutation(btn.dataset.mutation);
  });
  els.outbreakEndBtn.addEventListener('click', triggerEndTurn);
  els.cureEndBtn.addEventListener('click', triggerEndTurn);

  els.howBtn.addEventListener('click', () => {
    playClick();
    openHow(gameActive ? 'game' : 'start');
  });
  els.startHowBtn.addEventListener('click', () => {
    playClick();
    openHow('start');
  });
  els.howCloseBtn.addEventListener('click', () => {
    playClick();
    closeHow();
  });
  els.howDoneBtn.addEventListener('click', () => {
    playClick();
    closeHow();
  });
  els.howOverlay.addEventListener('click', (e) => {
    if (e.target === els.howOverlay) closeHow();
  });

  els.menuBtn.addEventListener('click', () => {
    playClick();
    openMenu();
  });
  els.menuCloseBtn.addEventListener('click', () => {
    playClick();
    closeMenu();
  });
  els.resumeBtn.addEventListener('click', () => {
    playClick();
    closeMenu();
  });
  els.menuHowBtn.addEventListener('click', () => {
    playClick();
    closeMenu();
    openHow('menu');
  });
  els.restartBtn.addEventListener('click', () => {
    playClick();
    startGame(mode);
  });
  els.mainMenuBtn.addEventListener('click', () => {
    playClick();
    goMainMenu();
  });
  els.menuOverlay.addEventListener('click', (e) => {
    if (e.target === els.menuOverlay) closeMenu();
  });

  els.soundBtn.addEventListener('click', toggleSound);

  for (const btn of els.startOverlay.querySelectorAll('[data-mode]')) {
    btn.addEventListener('click', () => {
      ensureAudio();
      playClick();
      startGame(btn.dataset.mode);
    });
  }

  els.againBtn.addEventListener('click', () => {
    playClick();
    startGame(mode);
  });
  els.endMenuBtn.addEventListener('click', () => {
    playClick();
    goMainMenu();
  });

  document.addEventListener('keydown', handleKeydown);
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

function init() {
  try {
    if (localStorage.getItem('cotb-sound') === 'off') soundOn = false;
  } catch {
    /* ignore */
  }
  updateSoundButton();
  buildMap();
  bindEvents();

  state = createGame();
  selectedId = suggestedDistrict(state);
  mode = 'local';
  aiSide = null;
  gameActive = false;
  logEntries = [];
  logVersion = 1;
  renderedLogVersion = -1;
  render();
  openOverlay(els.startOverlay);
}

init();
