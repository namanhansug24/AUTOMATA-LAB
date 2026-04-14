/**
 * ═══════════════════════════════════════════════════════
 * REGEX PARSER — regex-parser.js
 *
 * Converts a regular expression string into an Abstract
 * Syntax Tree (AST) that we can use to build an NFA.
 *
 * Supported operators (in order of precedence, low→high):
 *   |   union / alternation
 *   ·   concatenation (implicit)
 *   *   Kleene star (postfix)
 *   +   one-or-more  (postfix)
 *   ?   optional     (postfix)
 *   ( ) grouping
 *
 * Grammar:
 *   expr   = term ( '|' term )*
 *   term   = factor factor*
 *   factor = atom ( '*' | '+' | '?' )*
 *   atom   = char | '(' expr ')' | 'ε'
 * ═══════════════════════════════════════════════════════
 */

'use strict';

// ─── Token types ─────────────────────────────────────
const T = {
  CHAR:   'CHAR',    // a literal character
  UNION:  'UNION',   // |
  STAR:   'STAR',    // *
  PLUS:   'PLUS',    // +
  QUEST:  'QUEST',   // ?
  LPAREN: 'LPAREN',  // (
  RPAREN: 'RPAREN',  // )
  EPSILON:'EPSILON', // ε (empty string)
  EOF:    'EOF',
};

// ─── AST node types ───────────────────────────────────
const AST = {
  CHAR:   'CHAR',    // leaf: a single character
  EPSILON:'EPSILON', // leaf: empty string
  UNION:  'UNION',   // binary: left | right
  CONCAT: 'CONCAT',  // binary: left · right
  STAR:   'STAR',    // unary:  child*
  PLUS:   'PLUS',    // unary:  child+
  QUEST:  'QUEST',   // unary:  child?
};

// ─── Tokenizer ────────────────────────────────────────
/**
 * Converts a raw RE string into a flat array of tokens.
 * Example: "a(b|c)*" → [CHAR(a), LPAREN, CHAR(b), UNION, CHAR(c), RPAREN, STAR]
 */
function tokenize(input) {
  const tokens = [];
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    switch (ch) {
      case '|':  tokens.push({ type: T.UNION });            break;
      case '*':  tokens.push({ type: T.STAR });             break;
      case '+':  tokens.push({ type: T.PLUS });             break;
      case '?':  tokens.push({ type: T.QUEST });            break;
      case '(':  tokens.push({ type: T.LPAREN });           break;
      case ')':  tokens.push({ type: T.RPAREN });           break;
      case 'ε':  tokens.push({ type: T.EPSILON });          break;
      case ' ':  break; // ignore spaces
      default:   tokens.push({ type: T.CHAR, value: ch });  break;
    }
  }
  tokens.push({ type: T.EOF });
  return tokens;
}

// ─── Recursive-Descent Parser ─────────────────────────
/**
 * Builds an AST from the token stream.
 * State is stored in `pos` (current token index).
 */
class RegexParser {
  constructor(input) {
    this.input  = input.trim();
    this.tokens = tokenize(this.input);
    this.pos    = 0;
  }

  peek()    { return this.tokens[this.pos]; }
  consume() { return this.tokens[this.pos++]; }

  expectNotEOF(desc) {
    if (this.peek().type === T.EOF) {
      throw new Error(`Unexpected end of expression (expected ${desc})`);
    }
  }

  // expr = term ( '|' term )*
  parseExpr() {
    let left = this.parseTerm();
    while (this.peek().type === T.UNION) {
      this.consume(); // eat '|'
      const right = this.parseTerm();
      left = { type: AST.UNION, left, right };
    }
    return left;
  }

  // term = factor factor*
  parseTerm() {
    // A term is one or more factors concatenated
    let left = this.parseFactor();

    // Keep concatenating as long as there's another factor starting
    while (
      this.peek().type !== T.EOF     &&
      this.peek().type !== T.RPAREN  &&
      this.peek().type !== T.UNION
    ) {
      const right = this.parseFactor();
      left = { type: AST.CONCAT, left, right };
    }
    return left;
  }

  // factor = atom ( '*' | '+' | '?' )*
  parseFactor() {
    let node = this.parseAtom();

    // Postfix operators can stack: a**  is valid (though unusual)
    while (
      this.peek().type === T.STAR  ||
      this.peek().type === T.PLUS  ||
      this.peek().type === T.QUEST
    ) {
      const op = this.consume();
      if (op.type === T.STAR)  node = { type: AST.STAR,  child: node };
      if (op.type === T.PLUS)  node = { type: AST.PLUS,  child: node };
      if (op.type === T.QUEST) node = { type: AST.QUEST, child: node };
    }
    return node;
  }

  // atom = char | 'ε' | '(' expr ')'
  parseAtom() {
    const tok = this.peek();

    if (tok.type === T.CHAR) {
      this.consume();
      return { type: AST.CHAR, value: tok.value };
    }

    if (tok.type === T.EPSILON) {
      this.consume();
      return { type: AST.EPSILON };
    }

    if (tok.type === T.LPAREN) {
      this.consume(); // eat '('
      const inner = this.parseExpr();
      if (this.peek().type !== T.RPAREN) {
        throw new Error('Missing closing parenthesis )');
      }
      this.consume(); // eat ')'
      return inner;
    }

    if (tok.type === T.EOF) {
      throw new Error('Unexpected end of expression');
    }

    if (tok.type === T.RPAREN) {
      throw new Error('Unexpected closing parenthesis )');
    }

    throw new Error(`Unexpected token: ${tok.type}`);
  }

  // Entry point — parse and verify full input consumed
  parse() {
    if (!this.input) throw new Error('Empty expression');
    const ast = this.parseExpr();
    if (this.peek().type !== T.EOF) {
      throw new Error(`Unexpected character at position ${this.pos}: '${this.peek().value || this.peek().type}'`);
    }
    return ast;
  }
}

// ─── Public API ───────────────────────────────────────

/**
 * Parse a regex string → AST.
 * Returns { ok: true, ast } or { ok: false, error: string }
 */
function parseRegex(input) {
  try {
    const parser = new RegexParser(input);
    const ast = parser.parse();
    return { ok: true, ast };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

/**
 * Validate a regex string.
 * Returns { valid: true } or { valid: false, error: string }
 */
function validateRegex(input) {
  if (!input || !input.trim()) return { valid: false, error: 'Expression is empty' };
  const r = parseRegex(input);
  return r.ok ? { valid: true } : { valid: false, error: r.error };
}

/**
 * Collect all unique symbols (alphabet) used in an AST.
 */
function getAlphabet(ast) {
  const syms = new Set();
  function walk(node) {
    if (!node) return;
    if (node.type === AST.CHAR) { syms.add(node.value); return; }
    if (node.left)  walk(node.left);
    if (node.right) walk(node.right);
    if (node.child) walk(node.child);
  }
  walk(ast);
  return [...syms].sort();
}

/**
 * Produce a human-readable description of each token in the RE.
 */
function explainRegex(input) {
  const parts = [];
  const tokens = tokenize(input);
  const desc = {
    [T.UNION]:  (t)   => ({ symbol: '|', description: 'Union / OR — match the left OR right expression' }),
    [T.STAR]:   (t)   => ({ symbol: '*', description: 'Kleene Star — zero or more repetitions of the preceding element' }),
    [T.PLUS]:   (t)   => ({ symbol: '+', description: 'Plus — one or more repetitions of the preceding element' }),
    [T.QUEST]:  (t)   => ({ symbol: '?', description: 'Optional — zero or one occurrence (makes preceding element optional)' }),
    [T.LPAREN]: (t)   => ({ symbol: '(', description: 'Open Group — everything inside () is grouped together' }),
    [T.RPAREN]: (t)   => ({ symbol: ')', description: 'Close Group — end of the group' }),
    [T.EPSILON]:(t)   => ({ symbol: 'ε', description: 'Epsilon — represents the empty string' }),
    [T.CHAR]:   (t)   => ({ symbol: t.value, description: `Literal character '${t.value}' — matches exactly this character` }),
  };
  for (const tok of tokens) {
    if (tok.type === T.EOF) break;
    const fn = desc[tok.type];
    if (fn) parts.push(fn(tok));
  }
  return parts;
}

/**
 * Pretty-print AST as indented text (for the parse tree display).
 */
function astToText(node, indent = '') {
  if (!node) return '';
  const branch = '├─ ';
  const last   = '└─ ';
  const pipe   = '│  ';
  const space  = '   ';

  function helper(n, prefix, isLast) {
    const connector = isLast ? last : branch;
    const childPfx  = prefix + (isLast ? space : pipe);
    let out = prefix + connector;

    switch (n.type) {
      case AST.CHAR:    out += `CHAR("${n.value}")\n`; break;
      case AST.EPSILON: out += 'EPSILON\n'; break;
      case AST.UNION:
        out += 'UNION (|)\n';
        out += helper(n.left,  childPfx, false);
        out += helper(n.right, childPfx, true);
        break;
      case AST.CONCAT:
        out += 'CONCAT (·)\n';
        out += helper(n.left,  childPfx, false);
        out += helper(n.right, childPfx, true);
        break;
      case AST.STAR:
        out += 'STAR (*)\n';
        out += helper(n.child, childPfx, true);
        break;
      case AST.PLUS:
        out += 'PLUS (+)\n';
        out += helper(n.child, childPfx, true);
        break;
      case AST.QUEST:
        out += 'OPTIONAL (?)\n';
        out += helper(n.child, childPfx, true);
        break;
      default:
        out += `${n.type}\n`;
    }
    return out;
  }

  // Root node
  let out = `ROOT\n`;
  out += helper(node, '', true);
  return out;
}