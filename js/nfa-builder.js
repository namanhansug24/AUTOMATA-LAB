/**
 * ═══════════════════════════════════════════════════════
 * NFA BUILDER — nfa-builder.js
 *
 * Implements Thompson's Construction Algorithm to convert
 * a Regex AST into an NFA (Non-deterministic Finite Automaton).
 *
 * How Thompson's Construction works:
 *   1. Every literal creates a simple 2-state NFA.
 *   2. Union (|): two sub-NFAs joined by ε-transitions from
 *      a new start and to a new accept state.
 *   3. Concatenation (·): link accept state of NFA1 to
 *      start state of NFA2 via ε-transition.
 *   4. Kleene Star (*): add ε-loop from accept back to start,
 *      and new outer start/accept for skipping entirely.
 *
 * An NFA is represented as:
 *   {
 *     states:  Set of state-id strings
 *     alphabet: Set of symbols
 *     start:   state-id of the start state
 *     accept:  Set of accept state-ids
 *     delta:   Map of  "stateId,symbol" → Set<stateId>
 *              symbol can be 'ε' for epsilon transitions
 *   }
 * ═══════════════════════════════════════════════════════
 */

'use strict';

const EPSILON_SYM = 'ε';

// ─── State counter (unique IDs) ───────────────────────
let _stateCounter = 0;
function freshState(label = '') {
  const id = `q${_stateCounter++}`;
  return id;
}
function resetStateCounter() { _stateCounter = 0; }

// ─── NFA helpers ─────────────────────────────────────

/**
 * Create an empty NFA object.
 */
function makeNFA() {
  return {
    states:   new Set(),
    alphabet: new Set(),
    start:    null,
    accept:   new Set(),
    delta:    new Map(), // "state,symbol" → Set<state>
  };
}

/**
 * Add a transition to the NFA.
 * delta[state][symbol] is a SET of destination states (non-deterministic).
 */
function addTransition(nfa, from, symbol, to) {
  const key = `${from}__${symbol}`;
  if (!nfa.delta.has(key)) nfa.delta.set(key, new Set());
  nfa.delta.get(key).add(to);
  if (symbol !== EPSILON_SYM) nfa.alphabet.add(symbol);
}

/**
 * Look up all states reachable from `state` on `symbol`.
 */
function getTransitions(nfa, state, symbol) {
  const key = `${state}__${symbol}`;
  return nfa.delta.get(key) || new Set();
}

// ─── ε-closure ────────────────────────────────────────
/**
 * Compute the ε-closure of a set of states.
 * ε-closure(S) = all states reachable from S via zero or more ε-transitions.
 */
function epsilonClosure(nfa, states) {
  const closure = new Set(states);
  const stack   = [...states];

  while (stack.length > 0) {
    const s = stack.pop();
    const neighbors = getTransitions(nfa, s, EPSILON_SYM);
    for (const n of neighbors) {
      if (!closure.has(n)) {
        closure.add(n);
        stack.push(n);
      }
    }
  }
  return closure;
}

// ─── Thompson's Construction ──────────────────────────
/**
 * Build an NFA from an AST node.
 * Returns an NFA fragment { nfa, start, accept } where
 *   nfa    = the full NFA (all states added to it)
 *   start  = the start state of this fragment
 *   accept = the single accept state of this fragment
 *            (Thompson's always produces exactly one accept state)
 */
function buildNFA(ast) {
  resetStateCounter();
  const nfa = makeNFA();
  const { start, accept } = buildFragment(ast, nfa);
  nfa.start = start;
  nfa.accept.add(accept);
  return nfa;
}

/**
 * Recursively build NFA fragments.
 * Returns { start, accept } — the boundary states of this fragment.
 */
function buildFragment(node, nfa) {
  switch (node.type) {

    // ── CHAR: one literal symbol ──────────────────────
    // Creates:  s0 --a--> s1
    case 'CHAR': {
      const s0 = freshState();
      const s1 = freshState();
      nfa.states.add(s0);
      nfa.states.add(s1);
      addTransition(nfa, s0, node.value, s1);
      return { start: s0, accept: s1 };
    }

    // ── EPSILON ───────────────────────────────────────
    // Creates:  s0 --ε--> s1
    case 'EPSILON': {
      const s0 = freshState();
      const s1 = freshState();
      nfa.states.add(s0);
      nfa.states.add(s1);
      addTransition(nfa, s0, EPSILON_SYM, s1);
      return { start: s0, accept: s1 };
    }

    // ── UNION (|) ─────────────────────────────────────
    // Creates:
    //   new_start --ε--> [left NFA]  --ε--> new_accept
    //   new_start --ε--> [right NFA] --ε--> new_accept
    case 'UNION': {
      const left  = buildFragment(node.left,  nfa);
      const right = buildFragment(node.right, nfa);
      const s0 = freshState(); // new start
      const s1 = freshState(); // new accept
      nfa.states.add(s0);
      nfa.states.add(s1);
      addTransition(nfa, s0, EPSILON_SYM, left.start);
      addTransition(nfa, s0, EPSILON_SYM, right.start);
      addTransition(nfa, left.accept,  EPSILON_SYM, s1);
      addTransition(nfa, right.accept, EPSILON_SYM, s1);
      return { start: s0, accept: s1 };
    }

    // ── CONCAT (·) ────────────────────────────────────
    // Creates:
    //   [left NFA] --ε--> [right NFA]
    //   (connect accept of left to start of right)
    case 'CONCAT': {
      const left  = buildFragment(node.left,  nfa);
      const right = buildFragment(node.right, nfa);
      addTransition(nfa, left.accept, EPSILON_SYM, right.start);
      return { start: left.start, accept: right.accept };
    }

    // ── STAR (*) ─────────────────────────────────────
    // Creates:
    //   new_start --ε--> inner_start
    //   inner_accept --ε--> inner_start  (loop)
    //   new_start --ε--> new_accept      (skip)
    //   inner_accept --ε--> new_accept
    case 'STAR': {
      const inner = buildFragment(node.child, nfa);
      const s0 = freshState(); // new start
      const s1 = freshState(); // new accept
      nfa.states.add(s0);
      nfa.states.add(s1);
      addTransition(nfa, s0, EPSILON_SYM, inner.start); // enter inner
      addTransition(nfa, s0, EPSILON_SYM, s1);          // skip entirely
      addTransition(nfa, inner.accept, EPSILON_SYM, inner.start); // loop back
      addTransition(nfa, inner.accept, EPSILON_SYM, s1);          // exit
      return { start: s0, accept: s1 };
    }

    // ── PLUS (+): equivalent to X·X* ─────────────────
    // Like STAR but must go through inner once
    case 'PLUS': {
      const inner = buildFragment(node.child, nfa);
      const s1 = freshState(); // new accept
      nfa.states.add(s1);
      addTransition(nfa, inner.accept, EPSILON_SYM, inner.start); // loop
      addTransition(nfa, inner.accept, EPSILON_SYM, s1);          // exit
      return { start: inner.start, accept: s1 };
    }

    // ── QUEST (?): equivalent to (X|ε) ───────────────
    // Creates inner NFA with a skip path
    case 'QUEST': {
      const inner = buildFragment(node.child, nfa);
      const s0 = freshState();
      const s1 = freshState();
      nfa.states.add(s0);
      nfa.states.add(s1);
      addTransition(nfa, s0, EPSILON_SYM, inner.start); // take inner
      addTransition(nfa, s0, EPSILON_SYM, s1);          // skip
      addTransition(nfa, inner.accept, EPSILON_SYM, s1);
      return { start: s0, accept: s1 };
    }

    default:
      throw new Error(`Unknown AST node type: ${node.type}`);
  }
}

// ─── NFA Simulation (String Acceptance) ──────────────
/**
 * Simulate the NFA on a given input string.
 * Returns true if the string is accepted.
 *
 * Algorithm:
 *   1. Start with ε-closure({start})
 *   2. For each symbol in the input:
 *      a. Compute all states reachable via that symbol
 *      b. Compute ε-closure of those states
 *   3. Accept if any current state is an accept state
 */
function nfaAccepts(nfa, input) {
  if (!nfa || !nfa.start) return false;

  const str = (input === 'ε') ? '' : input;

  let current = epsilonClosure(nfa, [nfa.start]);

  for (const ch of str) {
    const next = new Set();

    for (const state of current) {
      const reachable = getTransitions(nfa, state, ch);
      for (const s of reachable) next.add(s);
    }

    current = epsilonClosure(nfa, [...next]);

    // FIX: do NOT early return, allow full evaluation
    if (current.size === 0) break;
  }

  for (const s of current) {
    if (nfa.accept.has(s)) return true;
  }

  return false;
}

// ─── NFA → Graph Data ─────────────────────────────────
/**
 * Convert an NFA into Cytoscape.js node/edge format
 * for rendering in the browser.
 */
function nfaToGraphData(nfa) {
  const nodes = [];
  const edges = [];

  for (const stateId of nfa.states) {
    const isStart  = stateId === nfa.start;
    const isAccept = nfa.accept.has(stateId);
    nodes.push({
      data: {
        id:    stateId,
        label: stateId,
        type:  isStart && isAccept ? 'start-accept'
             : isStart             ? 'start'
             : isAccept            ? 'accept'
             :                       'normal',
      }
    });
  }

  // Group edges by (from, to) so we can merge labels
  const edgeMap = new Map();
  for (const [key, targets] of nfa.delta) {
    const [from, ...symParts] = key.split('__');
    const symbol = symParts.join('__'); // in case sym contains '__'
    for (const to of targets) {
      const edgeKey = `${from}→${to}`;
      if (!edgeMap.has(edgeKey)) edgeMap.set(edgeKey, { from, to, labels: [] });
      edgeMap.get(edgeKey).labels.push(symbol);
    }
  }

  let edgeIdx = 0;
  for (const [, edge] of edgeMap) {
    edges.push({
      data: {
        id:     `e${edgeIdx++}`,
        source: edge.from,
        target: edge.to,
        label:  edge.labels.sort().join(', '),
      }
    });
  }

  return { nodes, edges };
}

// ─── Thompson's Steps (for educational display) ───────
/**
 * Returns a list of explanation steps showing how
 * Thompson's construction works conceptually.
 */
function getThompsonSteps(ast) {
  const steps = [];
  steps.push({
    title: 'Parse the Regular Expression',
    desc:  'The RE is tokenized and turned into an Abstract Syntax Tree (AST). Each operator and symbol becomes a node in the tree.',
  });

  function collectSteps(node) {
    if (!node) return;
    switch (node.type) {
      case 'CHAR':
        steps.push({
          title: `Literal '${node.value}': Create 2-state NFA`,
          desc:  `For a single character '${node.value}', we create a start state and an accept state connected by a transition on '${node.value}'. This is the simplest NFA fragment.`,
        });
        break;
      case 'EPSILON':
        steps.push({
          title: 'Epsilon (ε): Create ε-transition NFA',
          desc:  'Two states connected by an ε-transition. This NFA accepts the empty string.',
        });
        break;
      case 'UNION':
        collectSteps(node.left);
        collectSteps(node.right);
        steps.push({
          title: 'Union (|): Combine two NFAs',
          desc:  'Create new start and accept states. Add ε-transitions from new start to both sub-NFAs, and from both sub-NFA accepts to new accept. The machine can "choose" either branch.',
        });
        break;
      case 'CONCAT':
        collectSteps(node.left);
        collectSteps(node.right);
        steps.push({
          title: 'Concatenation (·): Chain two NFAs',
          desc:  'Connect the accept state of the first NFA to the start state of the second via an ε-transition. The machine must go through both in order.',
        });
        break;
      case 'STAR':
        collectSteps(node.child);
        steps.push({
          title: 'Kleene Star (*): Add loop & skip',
          desc:  'Add new start/accept states. Add ε-transitions into the inner NFA, a loop from its accept back to its start, and a skip path for zero repetitions.',
        });
        break;
      case 'PLUS':
        collectSteps(node.child);
        steps.push({
          title: 'Plus (+): Add loop (no skip)',
          desc:  'Like Kleene Star but without the skip path — the inner NFA must be traversed at least once before looping.',
        });
        break;
      case 'QUEST':
        collectSteps(node.child);
        steps.push({
          title: 'Optional (?): Add skip path',
          desc:  'Add new start/accept states with ε-transitions: one path goes through the inner NFA, another skips directly to accept.',
        });
        break;
    }
  }
  collectSteps(ast);
  steps.push({
    title: 'NFA Complete',
    desc:  'The full NFA is assembled! The start state is marked, and the final accept state is double-circled. Any path from start to accept spells an accepted string.',
  });
  return steps;
}