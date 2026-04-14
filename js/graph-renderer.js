/**
 * ═══════════════════════════════════════════════════════════════
 * GRAPH RENDERER — graph-renderer.js
 *
 * Renders automaton state diagrams using Cytoscape.js.
 * Supports DFA mode (default, no ε-transitions) and ε-NFA mode.
 *
 * ── Visual changes (v3) ─────────────────────────────────────────
 *  • Edge labels REMOVED — only arrows are visible on transitions
 *  • Nodes are larger (72px) with bigger, bolder state-ID labels
 *  • Arrow heads are larger and use deep navy color (#1a2e4a)
 *  • Edge lines are thicker (3px) in a strong slate-blue (#3a5a8a)
 *  • Start state: vivid royal blue fill (#1565c0) — white label
 *  • Accept state: vivid emerald fill (#2e7d32) — white label + ring
 *  • Normal states: cool white/off-white (#f0f4f8) — dark label
 *  • Highlighted: bright amber (#f59e0b) for clear animation feedback
 *  • Layout spacingFactor reduced to 1.1 for compact graph
 * ═══════════════════════════════════════════════════════════════════
 */

'use strict';

/** Singleton Cytoscape instance */
let _cy   = null;
/** Track which mode the current graph was rendered in */
let _mode = 'dfa'; // 'nfa' | 'dfa'

// ─── Cytoscape style builder ──────────────────────────────────

/**
 * Build the full Cytoscape stylesheet.
 * @param {boolean} isNFAMode - if true, include dashed ε-edge style
 */
function buildCytoscapeStyle(isNFAMode) {
  const styles = [

    // ────────────────────────────────────────────────────────────
    // DEFAULT NODE — clean, bright, high-contrast
    // ────────────────────────────────────────────────────────────
    {
      selector: 'node',
      style: {
        // Neutral fill — clearly visible on beige background
        'background-color':    '#f0f4f8',
        'border-width':        3,
        'border-color':        '#64748b',

        // State ID label — large, bold, dark
        'label':               'data(label)',
        'color':               '#1e293b',
        'font-size':           15,
        'font-family':         'JetBrains Mono, Courier New, monospace',
        'font-weight':         '700',
        'text-valign':         'center',
        'text-halign':         'center',

        // Bigger nodes for visibility at distance
        'width':               72,
        'height':              72,

        'text-outline-width':  0,
        'text-wrap':           'wrap',
        'text-max-width':      '66px',
        'transition-property': 'background-color, border-color, border-width',
        'transition-duration': '0.2s',
      }
    },

    // ────────────────────────────────────────────────────────────
    // START STATE — vivid royal blue
    // ────────────────────────────────────────────────────────────
    {
      selector: 'node[nodeClass="start"]',
      style: {
        'background-color': '#1565c0',
        'border-color':     '#0d47a1',
        'border-width':     3.5,
        'color':            '#ffffff',
        'font-weight':      '800',
      }
    },

    // ────────────────────────────────────────────────────────────
    // ACCEPT STATE — vivid emerald green + double ring
    // ────────────────────────────────────────────────────────────
    {
      selector: 'node[nodeClass="accept"]',
      style: {
        'background-color': '#2e7d32',
        'border-color':     '#1b5e20',
        'border-width':     3.5,
        'color':            '#ffffff',
        'font-weight':      '800',
        // Double-ring (the classic automata accept-state notation)
        'outline-width':    4,
        'outline-color':    '#2e7d32',
        'outline-style':    'solid',
        'outline-offset':   4,
      }
    },

    // ────────────────────────────────────────────────────────────
    // START + ACCEPT STATE — blue fill, green outer ring
    // ────────────────────────────────────────────────────────────
    {
      selector: 'node[nodeClass="start-accept"]',
      style: {
        'background-color': '#1565c0',
        'border-color':     '#0d47a1',
        'border-width':     3.5,
        'color':            '#ffffff',
        'font-weight':      '800',
        'outline-width':    4,
        'outline-color':    '#2e7d32',
        'outline-style':    'solid',
        'outline-offset':   4,
      }
    },

    // ────────────────────────────────────────────────────────────
    // HIGHLIGHTED NODE — amber, used during string animation
    // ────────────────────────────────────────────────────────────
    {
      selector: 'node.highlighted',
      style: {
        'background-color': '#f59e0b',
        'border-color':     '#d97706',
        'border-width':     4,
        'color':            '#1c1917',
        'font-weight':      '800',
      }
    },

    // ────────────────────────────────────────────────────────────
    // DEFAULT EDGE — strong, visible, NO label text
    // ────────────────────────────────────────────────────────────
    {
      selector: 'edge',
      style: {
        'curve-style':        'bezier',

        // Thick line in deep slate-blue
        'line-color':         '#3a5a8a',
        'width':              3,

        // Large, prominent arrowhead in deep navy
        'target-arrow-shape': 'triangle',
        'target-arrow-color': '#1a2e4a',
        'arrow-scale':        1.6,

        // ── NO EDGE LABELS ──────────────────────────────────────
        // Setting 'label' to '' ensures no symbol text is drawn.
        // The transition data is preserved internally for logic;
        // only the visual label is suppressed here.
        'label':              '',

        'control-point-step-size': 45,
      }
    },

    // ────────────────────────────────────────────────────────────
    // HIGHLIGHTED EDGE — amber accent during string animation
    // ────────────────────────────────────────────────────────────
    {
      selector: 'edge.highlighted',
      style: {
        'line-color':        '#f59e0b',
        'target-arrow-color':'#d97706',
        'width':             4,
        'arrow-scale':       1.8,
      }
    },

    // ────────────────────────────────────────────────────────────
    // SELF-LOOP — large, clearly circular, positioned above node
    //
    // Design choices:
    //   loop-direction: -90deg   → loop exits/enters from the TOP of the node
    //   loop-sweep: 120deg       → wide 120° arc gives a large, round circle
    //   control-point-step-size: 80 → loop extends 80px above the node centre,
    //                              making it clearly visible and non-overlapping
    //   width: 3.5 / arrow-scale 1.8 → slightly thicker than normal edges so
    //                              loops are visually distinctive at a glance
    //   line-color distinct (#1a3a6b deep navy) → easy to see the loop is
    //                              self-referential, not a normal transition
    // ────────────────────────────────────────────────────────────
    {
      selector: 'edge[source = target]',
      style: {
        'curve-style':             'loop',
        // Place the loop directly above the node centre
        'loop-direction':          '-90deg',
        // 120° sweep → wide, clearly circular arc (vs narrow pointy loop)
        'loop-sweep':              '120deg',
        // How far the loop extends from the node — larger = more visible
        'control-point-step-size': 80,
        // Slightly thicker and darker than normal edges for visual distinction
        'width':                   3.5,
        'line-color':              '#1a3a6b',
        'target-arrow-color':      '#1a3a6b',
        'arrow-scale':             1.8,
        // Keep the label readable above the loop apex
        'text-margin-y':           -12,
      }
    },
  ];

  // ────────────────────────────────────────────────────────────
  // EPSILON EDGES — only in NFA mode, dashed + thinner
  // ────────────────────────────────────────────────────────────
  // In DFA mode this entire block is absent — no ε-edges can appear.
  if (isNFAMode) {
    styles.push({
      selector: 'edge[isEpsilon]',
      style: {
        'line-style':        'dashed',
        'line-dash-pattern': [8, 5],
        'line-color':        '#94a3b8',
        'target-arrow-color':'#64748b',
        'width':             2,
        'arrow-scale':       1.2,
      }
    });
  }

  return styles;
}

// ─── Main render function ─────────────────────────────────────

/**
 * Render an automaton graph in the given DOM container.
 *
 * @param {string} containerId  - DOM element id for the graph div
 * @param {object} graphData    - { nodes: [], edges: [] }
 * @param {string} startState   - ID of the start state
 * @param {Set}    acceptStates - Set of accept state IDs
 * @param {string} [mode='dfa'] - 'nfa' shows epsilon edges; 'dfa' hides them
 */
function renderNFAGraph(containerId, graphData, startState, acceptStates, mode = 'dfa') {
  const container = document.getElementById(containerId);
  if (!container) return;

  _mode = mode;
  const isNFAMode = (mode === 'nfa');

  // Destroy any previous Cytoscape instance
  if (_cy) { _cy.destroy(); _cy = null; }

  // ── Build node elements ──────────────────────────────────
  const cyNodes = graphData.nodes.map(n => {
    const isStart  = n.data.id === startState;
    const isAccept = acceptStates.has(n.data.id);
    return {
      data: {
        ...n.data,
        isStart,
        isAccept,
        nodeClass: isStart && isAccept ? 'start-accept'
                 : isStart             ? 'start'
                 : isAccept            ? 'accept'
                 :                       'normal',
      }
    };
  });

  // ── Build edge elements ──────────────────────────────────
  // NOTE: edge labels are kept in data for logic/debugging,
  // but the Cytoscape style sets 'label' to '' so nothing is drawn.
  const cyEdges = graphData.edges.map(e => {
    const lbl = e.data.label || '';
    return {
      data: {
        ...e.data,
        isEpsilon: isNFAMode && (lbl === 'ε' || lbl.includes('ε')),
      }
    };
  });

  // ── Compact layout settings ──────────────────────────────
  // spacingFactor reduced from 1.8 → 1.1 for denser, clearer graph.
  const SPACING = isNFAMode ? 1.1 : 1.1;

  const layoutCfg = {
    name:          'breadthfirst',
    directed:      true,
    padding:       40,
    spacingFactor: SPACING,
    avoidOverlap:  true,
    roots:         startState ? [`#${startState}`] : undefined,
  };

  // ── Create Cytoscape instance ────────────────────────────
  _cy = cytoscape({
    container,
    elements: { nodes: cyNodes, edges: cyEdges },
    layout:   layoutCfg,
    style:    buildCytoscapeStyle(isNFAMode),

    userZoomingEnabled:  true,
    userPanningEnabled:  true,
    boxSelectionEnabled: false,
    autounselectify:     true,
  });

  // Re-run layout after DOM is ready (element sizes now known)
  setTimeout(() => {
    if (!_cy) return;
    _cy.layout(layoutCfg).run();
    _cy.fit(undefined, 40);
  }, 120);

  return _cy;
}

// ─── Highlight helpers ────────────────────────────────────────

/** Highlight specific state IDs on the graph. */
function highlightStates(stateIds) {
  if (!_cy) return;
  _cy.elements().removeClass('highlighted');
  for (const id of stateIds) {
    _cy.$(`#${id}`).addClass('highlighted');
  }
}

/** Remove all highlights. */
function clearHighlights() {
  if (!_cy) return;
  _cy.elements().removeClass('highlighted');
}

// ─── String animation: DFA mode ──────────────────────────────

/**
 * Animate DFA processing of a string.
 * Highlights one DFA state at each step — clean and deterministic.
 *
 * @param {object} dfa      - DFA from nfaToDFA()
 * @param {string} inputStr - string to animate
 */
function animateDFAProcessing(dfa, inputStr) {
  if (!_cy || !dfa) return;
  clearHighlights();

  const path = getDFAPath(dfa, inputStr);
  let i = 0;

  function doStep() {
    if (i >= path.length) return;
    clearHighlights();
    highlightStates([path[i]]);
    i++;
    setTimeout(doStep, 650);
  }
  doStep();
}

// ─── String animation: NFA mode ──────────────────────────────

/**
 * Animate ε-NFA processing of a string.
 * Shows the full set of simultaneously active NFA states at each step.
 *
 * @param {object} nfa      - ε-NFA from buildNFA()
 * @param {string} inputStr - string to animate
 */
function animateStringProcessing(nfa, inputStr) {
  if (!_cy || !nfa) return;
  clearHighlights();

  const str   = (inputStr === 'ε') ? '' : inputStr;
  const steps = [];

  let current = epsilonClosure(nfa, [nfa.start]);
  steps.push(new Set(current));

  for (const ch of str) {
    const nextRaw = new Set();
    for (const s of current) {
      const reached = getTransitions(nfa, s, ch);
      for (const r of reached) nextRaw.add(r);
    }
    current = epsilonClosure(nfa, [...nextRaw]);
    steps.push(new Set(current));
  }

  let i = 0;
  function doStep() {
    if (i >= steps.length) return;
    clearHighlights();
    highlightStates([...steps[i]]);
    i++;
    setTimeout(doStep, 650);
  }
  doStep();
}