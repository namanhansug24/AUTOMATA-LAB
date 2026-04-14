/**
 * ═══════════════════════════════════════════════════════════════
 * APP.JS — Main application controller (updated for DFA support)
 *
 * Changes from original:
 *   • Global state now tracks both currentNFA and currentDFA
 *   • Visualizer tab has a DFA/NFA toggle (default: DFA)
 *   • showNFAGraph() dispatches to DFA or NFA rendering based on toggle
 *   • String test animation routes to animateDFAProcessing or
 *     animateStringProcessing depending on the active mode
 *   • Stats panel shows DFA state count when in DFA mode
 *   • Step-by-step panel shows DFA conversion steps in DFA mode,
 *     Thompson's steps in NFA mode
 *   • All other tabs (Builder, Strings, Equivalence) are unchanged
 * ═══════════════════════════════════════════════════════════════════
 */

'use strict';

// ─── Global state ────────────────────────────────────────────
let currentNFA = null; // ε-NFA from Thompson's construction
let currentDFA = null; // DFA from subset construction

// ─── Current visualizer mode ─────────────────────────────────
// 'dfa' = show DFA (default, no epsilon transitions)
// 'nfa' = show raw ε-NFA
let visualizerMode = 'dfa';

// ═════════════════════════════════════════════════════════════
// TAB NAVIGATION
// ═════════════════════════════════════════════════════════════
function initTabs() {
  const tabBtns   = document.querySelectorAll('.tab-btn');
  const tabPanels = document.querySelectorAll('.tab-panel');

  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      tabBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      tabPanels.forEach(p => {
        p.classList.remove('active');
        if (p.id === `tab-${target}`) p.classList.add('active');
      });
    });
  });
}

// ═════════════════════════════════════════════════════════════
// RE BUILDER — Tab 1
// ═════════════════════════════════════════════════════════════
function initBuilder() {
  const reInput    = document.getElementById('reInput');
  const reVal      = document.getElementById('reValidation');
  const analyzeBtn = document.getElementById('analyzeBtn');
  const loadBtn    = document.getElementById('loadExampleBtn');
  const clearBtn   = document.getElementById('clearBtn');

  // Real-time validation
  reInput.addEventListener('input', () => {
    const val = reInput.value.trim();
    if (!val) { reVal.textContent = ''; reVal.className = 're-validation'; return; }
    const r = validateRegex(val);
    if (r.valid) {
      reVal.textContent = '✓ Valid regular expression';
      reVal.className = 're-validation valid';
    } else {
      reVal.textContent = '✗ ' + r.error;
      reVal.className = 're-validation error';
    }
  });

  // Palette buttons
  document.querySelectorAll('.palette-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      insertAtCursor(reInput, btn.dataset.insert);
      reInput.dispatchEvent(new Event('input'));
    });
    btn.addEventListener('mouseenter', () => {
      const tc   = document.getElementById('tooltipContent');
      const hint = document.querySelector('.tooltip-hint');
      document.getElementById('tooltipSymbol').textContent = btn.querySelector('.op-symbol').textContent;
      document.getElementById('tooltipText').textContent   = btn.dataset.tip;
      tc.classList.remove('hidden');
      if (hint) hint.style.display = 'none';
    });
    btn.addEventListener('mouseleave', () => {
      const hint = document.querySelector('.tooltip-hint');
      if (hint) hint.style.display = '';
      document.getElementById('tooltipContent').classList.add('hidden');
    });
  });

  // Alphabet buttons
  document.querySelectorAll('.alpha-btn').forEach(btn => {
    if (!btn.dataset.insert) return;
    btn.addEventListener('click', () => {
      insertAtCursor(reInput, btn.dataset.insert);
      reInput.dispatchEvent(new Event('input'));
    });
  });

  // Clear
  clearBtn.addEventListener('click', () => {
    reInput.value = '';
    reVal.textContent = '';
    reVal.className = 're-validation';
    document.getElementById('reBreakdown').classList.add('hidden');
    document.getElementById('infoPlaceholder').style.display = '';
  });

  // Analyze
  analyzeBtn.addEventListener('click', () => {
    const val = reInput.value.trim();
    if (!val) { showToast('Please enter a regular expression first.'); return; }
    const result = parseRegex(val);
    if (!result.ok) { showToast('Invalid RE: ' + result.error); return; }
    showREBreakdown(val, result.ast);
    currentNFA = buildNFA(result.ast);
    currentDFA = nfaToDFA(currentNFA);
    showToast('RE analyzed! Check the Automaton Visualizer tab.');
  });

  // Load random example
  loadBtn.addEventListener('click', () => {
    const examples = ['(a|b)*', 'a*b*', '(0|1)*1', 'a(bc)*d', '(ab)+'];
    const ex = examples[Math.floor(Math.random() * examples.length)];
    reInput.value = ex;
    reInput.dispatchEvent(new Event('input'));
    showToast(`Loaded example: ${ex}`);
  });

  // Quick example list
  document.querySelectorAll('.example-item').forEach(btn => {
    btn.addEventListener('click', () => {
      const re = btn.dataset.re;
      reInput.value = re;
      reInput.dispatchEvent(new Event('input'));
      showToast(`Loaded: ${re}`);
    });
  });
}

function showREBreakdown(re, ast) {
  document.getElementById('infoPlaceholder').style.display = 'none';
  document.getElementById('reBreakdown').classList.remove('hidden');

  // Use innerHTML so <sup> tags render — formatRE handles its own escaping
  document.getElementById('breakdownRE').innerHTML = formatRE(re);

  const parts   = explainRegex(re);
  const partsEl = document.getElementById('breakdownParts');
  partsEl.innerHTML = '';
  for (const p of parts) {
    const div = document.createElement('div');
    div.className = 'breakdown-part';
    // formatRE on the symbol so * / + / ? render as superscripts in the palette
    div.innerHTML = `
      <span class="part-symbol">${formatRE(p.symbol)}</span>
      <span class="part-desc">${escHtml(p.description)}</span>
    `;
    partsEl.appendChild(div);
  }
  document.getElementById('parseTreeContainer').textContent = astToText(ast);
}

// ═════════════════════════════════════════════════════════════
// AUTOMATON VISUALIZER — Tab 2
// ═════════════════════════════════════════════════════════════
function initVisualizer() {
  const buildBtn  = document.getElementById('buildNFABtn');
  const visInput  = document.getElementById('visReInput');
  const testBtn   = document.getElementById('testStringBtn');
  const testInput = document.getElementById('testStringInput');

  // ── Mode toggle buttons ───────────────────────────────────
  // These are new buttons added to the HTML (see index.html changes)
  const toggleDFA = document.getElementById('toggleDFA');
  const toggleNFA = document.getElementById('toggleNFA');

  if (toggleDFA && toggleNFA) {
    // Set initial active state
    updateToggleUI();

    toggleDFA.addEventListener('click', () => {
      visualizerMode = 'dfa';
      updateToggleUI();
      // Re-render if we already have an automaton
      if (currentNFA && currentDFA) {
        const re = visInput.value.trim();
        const parsed = parseRegex(re);
        if (parsed.ok) redrawCurrentAutomaton(re, parsed.ast);
      }
    });

    toggleNFA.addEventListener('click', () => {
      visualizerMode = 'nfa';
      updateToggleUI();
      if (currentNFA && currentDFA) {
        const re = visInput.value.trim();
        const parsed = parseRegex(re);
        if (parsed.ok) redrawCurrentAutomaton(re, parsed.ast);
      }
    });
  }

  // ── Build button ──────────────────────────────────────────
  buildBtn.addEventListener('click', () => {
    const re = visInput.value.trim();
    if (!re) { showToast('Please enter a regular expression.'); return; }

    const parsed = parseRegex(re);
    if (!parsed.ok) { showToast('Invalid RE: ' + parsed.error); return; }

    // Build ε-NFA then convert to DFA
    currentNFA = buildNFA(parsed.ast);
    currentDFA = nfaToDFA(currentNFA);

    redrawCurrentAutomaton(re, parsed.ast);
  });

  // Pre-fill from builder tab
  document.querySelector('[data-tab="visualizer"]').addEventListener('click', () => {
    const builderRE = document.getElementById('reInput').value.trim();
    if (builderRE && !visInput.value) visInput.value = builderRE;
  });

  // ── Test string button ────────────────────────────────────
  testBtn.addEventListener('click', () => {
    const str = testInput.value;

    if (!currentNFA || !currentDFA) {
      showToast('Build an automaton first.');
      return;
    }

    // Always use the ε-NFA for acceptance checking (authoritative)
    const result = checkString(currentNFA, str);
    const el     = document.getElementById('testResult');
    el.textContent = result.explanation;
    el.className   = 'test-result ' + (result.accepted ? 'accepted' : 'rejected');
    el.classList.remove('hidden');

    // Animate on whichever graph is currently displayed
    if (visualizerMode === 'dfa') {
      animateDFAProcessing(currentDFA, str);
    } else {
      animateStringProcessing(currentNFA, str);
    }
  });
}

/**
 * Update the active styling on the DFA/NFA toggle buttons
 * and the explanatory hint text beneath them.
 */
function updateToggleUI() {
  const toggleDFA = document.getElementById('toggleDFA');
  const toggleNFA = document.getElementById('toggleNFA');
  const hint      = document.getElementById('modeHint');

  if (!toggleDFA || !toggleNFA) return;

  if (visualizerMode === 'dfa') {
    toggleDFA.classList.add('toggle-active');
    toggleNFA.classList.remove('toggle-active');
    if (hint) hint.innerHTML =
      'Showing <strong>DFA</strong> — deterministic, no ε-transitions. Each state is a set of NFA states.';
  } else {
    toggleNFA.classList.add('toggle-active');
    toggleDFA.classList.remove('toggle-active');
    if (hint) hint.innerHTML =
      'Showing <strong>ε-NFA</strong> — raw Thompson\'s construction with epsilon transitions (dashed arrows).';
  }
}

/**
 * (Re)draw the automaton graph for the current mode.
 * Called when either the RE changes or the mode toggle is flipped.
 */
function redrawCurrentAutomaton(re, ast) {
  if (!currentNFA || !currentDFA) return;

  const graphEl    = document.getElementById('nfaGraph');
  const placeholder = document.getElementById('nfaPlaceholder');
  const statsEl    = document.getElementById('nfaStats');
  const stepsCard  = document.getElementById('stepsCard');

  placeholder.classList.add('hidden');
  graphEl.classList.remove('hidden');
  statsEl.classList.remove('hidden');
  stepsCard.style.display = '';

  if (visualizerMode === 'dfa') {
    // ── DFA display ──────────────────────────────────────
    document.getElementById('nfaTitle').innerHTML =
      `DFA for <code>${formatRE(re)}</code>`;

    statsEl.innerHTML = `
      <span class="stat-item"><span class="stat-dot amber"></span> ${currentDFA.states.size} DFA States</span>
      <span class="stat-item"><span class="stat-dot green"></span> ${currentDFA.accept.size} Accept State(s)</span>
      <span class="stat-item">Alphabet: {${[...currentDFA.alphabet].join(', ') || 'ε'}}</span>
      <span class="stat-item" style="color:var(--green); font-weight:700">No ε-transitions ✓</span>
    `;

    const graphData = dfaToGraphData(currentDFA);
    renderNFAGraph('nfaGraph', graphData, currentDFA.start, currentDFA.accept, 'dfa');

    // Show DFA conversion steps
    const steps = getDFAConversionSteps(currentNFA, currentDFA);
    renderStepsList(steps);

    // Update steps card title
    const stepsTitle = stepsCard.querySelector('.card-title');
    if (stepsTitle) stepsTitle.textContent = 'Step-by-Step: RE → ε-NFA → DFA (Subset Construction)';

  } else {
    // ── ε-NFA display ────────────────────────────────────
    document.getElementById('nfaTitle').innerHTML =
      `ε-NFA for <code>${formatRE(re)}</code>`;

    statsEl.innerHTML = `
      <span class="stat-item"><span class="stat-dot amber"></span> ${currentNFA.states.size} NFA States</span>
      <span class="stat-item"><span class="stat-dot green"></span> ${currentNFA.accept.size} Accept State(s)</span>
      <span class="stat-item">Alphabet: {${[...currentNFA.alphabet].join(', ') || 'ε'}}</span>
      <span class="stat-item" style="color:var(--text-muted)">Includes ε-transitions</span>
    `;

    const graphData = nfaToGraphData(currentNFA);
    renderNFAGraph('nfaGraph', graphData, currentNFA.start, currentNFA.accept, 'nfa');

    // Show Thompson's construction steps
    const steps = getThompsonSteps(ast);
    renderStepsList(steps);

    const stepsTitle = stepsCard.querySelector('.card-title');
    if (stepsTitle) stepsTitle.textContent = 'Step-by-Step: RE → NFA (Thompson\'s Construction)';
  }
}

/** Populate the step-by-step list in the visualizer panel. */
function renderStepsList(steps) {
  const stepsList = document.getElementById('stepsList');
  stepsList.innerHTML = '';
  steps.forEach((step, i) => {
    const div = document.createElement('div');
    div.className = 'step-item';
    div.innerHTML = `
      <div class="step-num">${i + 1}</div>
      <div class="step-content">
        <div class="step-title">${escHtml(step.title)}</div>
        <div class="step-desc">${escHtml(step.desc)}</div>
      </div>
    `;
    stepsList.appendChild(div);
  });
}

// Keep showNFAGraph as an alias for backwards compatibility
function showNFAGraph(nfa, re, ast) {
  currentNFA = nfa;
  currentDFA = nfaToDFA(nfa);
  redrawCurrentAutomaton(re, ast);
}

// ═════════════════════════════════════════════════════════════
// STRING GENERATOR — Tab 3  (unchanged from original)
// ═════════════════════════════════════════════════════════════
function initStringGenerator() {
  const generateBtn   = document.getElementById('generateBtn');
  const strReInput    = document.getElementById('strReInput');
  const maxLenInput   = document.getElementById('maxLenInput');
  const numStrInput   = document.getElementById('numStringsInput');
  const customTestBtn = document.getElementById('customTestBtn');
  const customInput   = document.getElementById('customTestInput');

  document.querySelector('[data-tab="strings"]').addEventListener('click', () => {
    const builderRE = document.getElementById('reInput').value.trim();
    if (builderRE && !strReInput.value) strReInput.value = builderRE;
  });

  generateBtn.addEventListener('click', () => {
    const re     = strReInput.value.trim();
    const maxLen = parseInt(maxLenInput.value) || 6;
    const limit  = parseInt(numStrInput.value)  || 20;

    if (!re) { showToast('Enter a regular expression.'); return; }
    const parsed = parseRegex(re);
    if (!parsed.ok) { showToast('Invalid RE: ' + parsed.error); return; }

    // String generation uses the ε-NFA (works correctly via epsilonClosure)
    const nfa = buildNFA(parsed.ast);
    currentNFA = nfa;
    currentDFA = nfaToDFA(nfa);

    const accepted = generateAcceptedStrings(nfa, maxLen, limit);
    showStringList('stringsList', 'stringsPlaceholder', 'strCountBadge', accepted, 'accepted');

    const rejected = generateRejectedStrings(nfa, Math.min(maxLen, 4), 8);
    if (rejected.length > 0) {
      showStringList('rejectedList', null, null, rejected, 'rejected');
      document.getElementById('rejectedCard').style.display = '';
    }
  });

  customTestBtn.addEventListener('click', () => {
    const re  = strReInput.value.trim();
    const str = customInput.value;
    if (!re) { showToast('Enter a regular expression first.'); return; }
    const parsed = parseRegex(re);
    if (!parsed.ok) { showToast('Invalid RE: ' + parsed.error); return; }

    const nfa    = buildNFA(parsed.ast);
    const result = checkString(nfa, str);
    const el     = document.getElementById('customTestResult');
    el.textContent = result.explanation;
    el.className   = 'test-result ' + (result.accepted ? 'accepted' : 'rejected');
    el.classList.remove('hidden');
  });
}

function showStringList(listId, placeholderId, badgeId, strings, chipClass) {
  const listEl = document.getElementById(listId);
  if (!listEl) return;

  if (placeholderId) {
    const ph = document.getElementById(placeholderId);
    if (ph) ph.classList.add('hidden');
  }

  listEl.innerHTML = '';
  listEl.classList.remove('hidden');

  if (strings.length === 0) {
    listEl.innerHTML = '<p style="color:var(--text-muted); font-size:14px; padding:16px;">No strings found within the given length limit.</p>';
  } else {
    strings.forEach((str, idx) => {
      const chip  = document.createElement('span');
      const isEps = str === 'ε';
      chip.className = `string-chip ${isEps ? 'epsilon' : chipClass}`;
      chip.style.animationDelay = `${idx * 30}ms`;
      const icon = chipClass === 'accepted' ? '✓' : chipClass === 'rejected' ? '✗' : '';
      const len  = isEps ? 0 : str.length;
      chip.innerHTML = `${icon ? `<span>${icon}</span>` : ''}${escHtml(str)}<span class="str-length">len=${len}</span>`;
      listEl.appendChild(chip);
    });
  }

  if (badgeId) {
    const badge = document.getElementById(badgeId);
    if (badge) {
      badge.textContent = `${strings.length} string${strings.length !== 1 ? 's' : ''}`;
      badge.style.display = '';
    }
  }
}

// ═════════════════════════════════════════════════════════════
// EQUIVALENCE CHECKER — Tab 4  (unchanged from original)
// ═════════════════════════════════════════════════════════════
function initEquivalence() {
  const checkBtn = document.getElementById('checkEquivBtn');
  const re1Input = document.getElementById('re1Input');
  const re2Input = document.getElementById('re2Input');

  document.querySelectorAll('.palette-mini .mini-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.closest('.palette-mini').dataset.target;
      const target   = document.getElementById(targetId);
      if (target) insertAtCursor(target, btn.dataset.insert);
    });
  });

  document.querySelectorAll('.equiv-example-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      re1Input.value = btn.dataset.re1;
      re2Input.value = btn.dataset.re2;
      showToast('Loaded example pair.');
    });
  });

  checkBtn.addEventListener('click', () => {
    const re1 = re1Input.value.trim();
    const re2 = re2Input.value.trim();
    if (!re1 || !re2) { showToast('Please enter both regular expressions.'); return; }
    const result = checkEquivalence(re1, re2);
    showEquivalenceResult(result, re1, re2);
  });
}

function showEquivalenceResult(result, re1, re2) {
  const placeholder = document.getElementById('equivPlaceholder');
  const resultDiv   = document.getElementById('equivResult');
  const sampleCard  = document.getElementById('equivSampleCard');
  const sampleList  = document.getElementById('equivSampleList');

  placeholder.classList.add('hidden');
  resultDiv.classList.remove('hidden');

  if (!result.ok) {
    resultDiv.innerHTML = `
      <div class="equiv-verdict not-equivalent">
        <div class="verdict-icon">❌</div>
        <div class="verdict-title not-equivalent">Error</div>
        <div class="verdict-explain">${escHtml(result.error)}</div>
      </div>
    `;
    return;
  }

  const icon  = result.equivalent ? '✅' : '❌';
  const cls   = result.equivalent ? 'equivalent' : 'not-equivalent';
  const title = result.equivalent ? 'Equivalent!' : 'Not Equivalent';

  resultDiv.innerHTML = `
    <div class="equiv-verdict ${cls}">
      <div class="verdict-icon">${icon}</div>
      <div class="verdict-title ${cls}">${title}</div>
      <div class="verdict-explain">${escHtml(result.explanation)}</div>
    </div>
    <div style="font-size:12px; color:var(--text-muted); margin-top:8px">
      Tested strings of length 0–${result.maxLen} over alphabet {${escHtml(result.alphabetStr || 'ε')}}.
    </div>
  `;

  sampleCard.style.display = '';
  sampleList.innerHTML = '';

  if (result.sampleRows.length === 0) {
    sampleList.innerHTML = '<p style="font-size:13px; color:var(--text-muted)">No sample strings to show.</p>';
    return;
  }

  const header = document.createElement('div');
  header.className = 'sample-row';
  header.style.cssText = 'font-weight:700; font-size:11px; color:var(--text-muted)';
  header.innerHTML = `<span>STRING</span><span>RE1</span><span>RE2</span>`;
  sampleList.appendChild(header);

  for (const row of result.sampleRows) {
    const div = document.createElement('div');
    div.className = 'sample-row';
    if (row.differs) {
      div.style.background   = 'rgba(192,82,74,0.05)';
      div.style.borderColor  = 'rgba(192,82,74,0.25)';
    }
    const mk = b => `<span class="sample-re1 ${b ? 'yes' : 'no'}">${b ? '✓' : '✗'}</span>`;
    div.innerHTML = `
      <span class="sample-str">${escHtml(row.str)}</span>
      ${mk(row.re1)}${mk(row.re2)}
    `;
    sampleList.appendChild(div);
  }
}

// ═════════════════════════════════════════════════════════════
// UTILITY FUNCTIONS
// ═════════════════════════════════════════════════════════════

function insertAtCursor(input, text) {
  const start = input.selectionStart;
  const end   = input.selectionEnd;
  const val   = input.value;
  if (text === '()') {
    input.value = val.slice(0, start) + '()' + val.slice(end);
    input.setSelectionRange(start + 1, start + 1);
  } else {
    input.value = val.slice(0, start) + text + val.slice(end);
    input.setSelectionRange(start + text.length, start + text.length);
  }
  input.focus();
}

function showToast(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.remove('hidden');
  void toast.offsetWidth; // force reflow
  toast.classList.add('show');
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.classList.add('hidden'), 300);
  }, 2500);
}

function escHtml(str) {
  if (typeof str !== 'string') return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ─── formatRE: display-only superscript for Kleene star ──────────────────
/**
 * Convert a raw RE string into safe HTML for DISPLAY purposes only.
 * Wraps each '*', '+', '?' operator in a <sup> tag so it renders as
 * a mathematical exponent (superscript above the preceding element).
 *
 * IMPORTANT: This function is ONLY used when injecting RE text into
 * innerHTML for display. It is NEVER called on input field values,
 * so parsing and logic are completely unaffected.
 *
 * Examples:
 *   "a*"      →  "a<sup>*</sup>"
 *   "(ab)*"   →  "(ab)<sup>*</sup>"
 *   "(a|b)*"  →  "(a|b)<sup>*</sup>"
 *   "a+b?"    →  "a<sup>+</sup>b<sup>?</sup>"
 *
 * @param {string} re - raw regex string (already HTML-escaped if needed)
 * @returns {string}  - HTML string safe for innerHTML
 */
function formatRE(re) {
  if (typeof re !== 'string') return '';
  // First escape HTML special chars (< > & ") so the string is XSS-safe,
  // then wrap the postfix operators in <sup> tags.
  // Note: escHtml must be called BEFORE formatRE when combining, OR
  // the caller passes an already-escaped string. Here we escape internally.
  const escaped = re
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  // Wrap *, +, ? in superscript spans
  // The regex matches each of these postfix operators individually.
  return escaped.replace(/([*+?])/g, '<sup class="re-sup">$1</sup>');
}



// ═════════════════════════════════════════════════════════════
// BOOTSTRAP
// ═════════════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
  initTabs();
  initBuilder();
  initVisualizer();
  initStringGenerator();
  initEquivalence();
  console.log('[RegexGen] Initialized — DFA mode active by default ✓');
});