'use strict';

function generateAcceptedStrings(nfa, maxLen = 8, limit = 50) {
  if (!nfa || !nfa.start) return [];

  const alphabet = [...nfa.alphabet].sort();
  const results  = new Set();
  const visited  = new Set();

  const startStates = epsilonClosure(nfa, [nfa.start]);
  const queue = [{ stateSet: startStates, str: '' }];

  function setKey(s) { return [...s].sort().join(','); }

  while (queue.length > 0 && results.size < limit) {
    const { stateSet, str } = queue.shift();

    // Acceptance check
    for (const s of stateSet) {
      if (nfa.accept.has(s)) {
        results.add(str === '' ? 'ε' : str);
        break;
      }
    }

    if (str.length >= maxLen) continue;

    for (const sym of alphabet) {
      const nextRaw = new Set();

      for (const s of stateSet) {
        const reached = getTransitions(nfa, s, sym);
        for (const r of reached) nextRaw.add(r);
      }

      if (nextRaw.size === 0) continue;

      const nextStates = epsilonClosure(nfa, [...nextRaw]);

      // FIX: better visited key (state + length, NOT full string)
      const key = `${setKey(nextStates)}::${str.length}`;

      if (!visited.has(key)) {
        visited.add(key);
        queue.push({ stateSet: nextStates, str: str + sym });
      }
    }
  }

  return [...results];
}


// 🔥 IMPROVED rejected strings
function generateRejectedStrings(nfa, maxLen = 5, limit = 15) {
  if (!nfa || !nfa.start || nfa.alphabet.size === 0) return [];

  const alphabet = [...nfa.alphabet].sort();
  const rejected = [];
  const queue = [''];
  const seen  = new Set(['']);

  while (queue.length > 0 && rejected.length < limit) {
    const s = queue.shift();

    if (s !== '' && !nfaAccepts(nfa, s)) {
      rejected.push(s);
    }

    if (s.length < maxLen) {
      for (const ch of alphabet) {
        const next = s + ch;
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
  }

  return rejected;
}


// unchanged but safe
function checkString(nfa, input) {
  if (!nfa || !nfa.start) {
    return { accepted: false, explanation: 'No NFA built yet.' };
  }

  const str = input === 'ε' ? '' : input;
  const accepted = nfaAccepts(nfa, str);

  let explanation;

  if (accepted) {
    explanation = str === ''
      ? 'The empty string (ε) is accepted.'
      : `"${str}" is ACCEPTED ✓ — reaches an accept state.`;
  } else {
    if ([...str].some(c => !nfa.alphabet.has(c))) {
      explanation = `"${str}" is REJECTED — invalid symbols.`;
    } else {
      explanation = `"${str}" is REJECTED — no accepting path exists.`;
    }
  }

  return { accepted, explanation };
}