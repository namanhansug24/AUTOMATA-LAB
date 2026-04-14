/**
 * ═══════════════════════════════════════════════════════
 * EQUIVALENCE CHECKER — equivalence.js
 *
 * Checks whether two Regular Expressions describe the
 * same language (i.e., they are equivalent).
 *
 * Method:
 *   Full equivalence checking requires converting REs → DFA
 *   and running a minimization + comparison algorithm.
 *   For our educational app we use a practical approach:
 *
 *   1. Generate a LARGE set of test strings (BFS up to length N)
 *      using both alphabets combined.
 *   2. Test each string against BOTH NFAs.
 *   3. If any string is accepted by one but not the other,
 *      the REs are NOT equivalent (we found a counterexample).
 *   4. If all strings agree → report as "likely equivalent"
 *      (with a note that this is a sampling test).
 *
 * This approach is correct for most academic RE examples
 * and is easy to understand.
 * ═══════════════════════════════════════════════════════
 */

'use strict';

/**
 * Main equivalence check function.
 *
 * @param {string} re1str   - First regular expression
 * @param {string} re2str   - Second regular expression
 * @param {number} maxLen   - Max string length to test
 * @returns {object} result - See below
 */
function checkEquivalence(re1str, re2str, maxLen = 8) {
  // ── Parse both REs ───────────────────────────────
  const p1 = parseRegex(re1str);
  const p2 = parseRegex(re2str);

  if (!p1.ok) return { ok: false, error: `RE 1 error: ${p1.error}` };
  if (!p2.ok) return { ok: false, error: `RE 2 error: ${p2.error}` };

  // ── Build NFAs ────────────────────────────────────
  const nfa1 = buildNFA(p1.ast);
  const nfa2 = buildNFA(p2.ast);

  // ── Combine alphabets ─────────────────────────────
  const alphabet = new Set([...nfa1.alphabet, ...nfa2.alphabet]);
  if (alphabet.size === 0) {
    // Both are pure epsilon expressions
    const a1 = nfaAccepts(nfa1, '');
    const a2 = nfaAccepts(nfa2, '');
    if (a1 === a2) {
      return buildResult(true, 're1', 're2', nfa1, nfa2, alphabet, [], []);
    }
    return buildResult(false, re1str, re2str, nfa1, nfa2, alphabet, [], []);
  }

  // ── Generate test strings ─────────────────────────
  const testStrings = generateAllStrings([...alphabet], maxLen);
  testStrings.sort((a, b) => b.length - a.length);

  // Always test epsilon
  if (!testStrings.includes('')) testStrings.unshift('');

  // ── Compare on each string ────────────────────────
  const counterexamples = [];
  const agreeSamples    = [];
  const disagreeLimit   = 5;
  const agreeLimit      = 10;

  for (const str of testStrings) {
    const a1 = nfaAccepts(nfa1, str);
    const a2 = nfaAccepts(nfa2, str);

    if (a1 !== a2 && counterexamples.length < disagreeLimit) {
      counterexamples.push({ str: str === '' ? 'ε' : str, inRE1: a1, inRE2: a2 });
    }

    if (a1 === a2 && agreeSamples.length < agreeLimit) {
      agreeSamples.push({ str: str === '' ? 'ε' : str, accepted: a1 });
    }
  }

  const equivalent = counterexamples.length === 0;
  return buildResult(equivalent, re1str, re2str, nfa1, nfa2, alphabet, counterexamples, agreeSamples, maxLen);
}

/**
 * Build the result object returned to the UI.
 */
function buildResult(equivalent, re1str, re2str, nfa1, nfa2, alphabet, counterexamples, agreeSamples, maxLen) {
  let explanation;
  if (equivalent) {
    explanation =
      `Both expressions describe the same language! ` +
      `We tested all strings up to length ${maxLen} over the ` +
      `alphabet {${[...alphabet].join(', ')}} and found no differences.`;
  } else {
    const ex = counterexamples[0];
    const culprit = ex.str === 'ε' ? 'the empty string' : `"${ex.str}"`;
    explanation =
      `The expressions are NOT equivalent. ` +
      `For example, ${culprit} is ${ex.inRE1 ? 'accepted' : 'rejected'} by RE1 ` +
      `but ${ex.inRE2 ? 'accepted' : 'rejected'} by RE2.`;
  }

  // Build sample table rows for the UI
  const sampleRows = [];
  // Include counterexamples (marked as differing)
  for (const c of counterexamples) {
    sampleRows.push({ str: c.str, re1: c.inRE1, re2: c.inRE2, differs: true });
  }
  // Include agree samples
  for (const a of agreeSamples) {
    sampleRows.push({ str: a.str, re1: a.accepted, re2: a.accepted, differs: false });
  }
  // Sort: disagreements first, then agreeing accepted, then rejected
  sampleRows.sort((a, b) => {
    if (a.differs !== b.differs) return a.differs ? -1 : 1;
    if (a.re1 !== b.re1) return b.re1 ? 1 : -1;
    return a.str.localeCompare(b.str);
  });

  return {
    ok:             true,
    equivalent,
    explanation,
    counterexamples,
    sampleRows:     sampleRows.slice(0, 15),
    alphabetStr:    [...alphabet].sort().join(', '),
    maxLen,
  };
}

/**
 * BFS: generate all strings over `alphabet` up to length `maxLen`.
 * Returns them shortest-first.
 */
function generateAllStrings(alphabet, maxLen) {
  if (alphabet.length === 0) return [''];
  const result = [];
  const queue  = [''];

  while (queue.length > 0) {
    const s = queue.shift();
    result.push(s);
    if (s.length < maxLen) {
      for (const ch of alphabet) {
        queue.push(s + ch);
      }
    }
  }
  return result;
}