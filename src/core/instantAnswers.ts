/**
 * Safe, zero-eval instant answer engine for Raven Search.
 * Implements a recursive-descent mathematical parser + unit/color/date/percentage helpers.
 */

export type InstantAnswer =
  | {
      kind: 'calculator';
      expression: string;
      normalizedExpression: string;
      result: number;
      formattedResult: string;
    }
  | {
      kind: 'unit';
      inputValue: number;
      fromUnit: string;
      toUnit: string;
      result: number;
      formattedResult: string;
      category: 'length' | 'weight' | 'temperature' | 'speed' | 'data';
    }
  | {
      kind: 'color';
      hex: string;
      rgb: string;
      hsl: string;
    }
  | {
      kind: 'datetime';
      label: string;
      value: string;
      subValue: string;
    }
  | {
      kind: 'percentage';
      expression: string;
      percent: number;
      base: number;
      result: number;
      formattedResult: string;
    };

type Token =
  | { type: 'num'; value: number }
  | { type: 'op'; value: '+' | '-' | '*' | '/' | '^' }
  | { type: 'paren'; value: '(' | ')' }
  | { type: 'ident'; value: string };

const MATH_FUNCS: Record<string, (x: number) => number> = {
  sqrt: Math.sqrt,
  odmocnina: Math.sqrt,
  abs: Math.abs,
  sin: (x) => Math.sin((x * Math.PI) / 180),
  cos: (x) => Math.cos((x * Math.PI) / 180),
  tan: (x) => Math.tan((x * Math.PI) / 180),
  log: Math.log10,
  ln: Math.log,
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
};

const MATH_CONSTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
};

function tokenizeMath(input: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i++;
      continue;
    }
    if (/\d/.test(ch) || ch === '.') {
      let numStr = '';
      let dotSeen = false;
      while (i < input.length && (/\d/.test(input[i]) || input[i] === '.')) {
        if (input[i] === '.') {
          if (dotSeen) return null;
          dotSeen = true;
        }
        numStr += input[i];
        i++;
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) return null;
      // Handle trailing % as dividing by 100
      if (input[i] === '%') {
        tokens.push({ type: 'num', value: val / 100 });
        i++;
      } else {
        tokens.push({ type: 'num', value: val });
      }
      continue;
    }
    if (/[a-zA-Zá-žÁ-Ž]/.test(ch)) {
      let id = '';
      while (i < input.length && /[a-zA-Zá-žÁ-Ž]/.test(input[i])) {
        id += input[i];
        i++;
      }
      tokens.push({ type: 'ident', value: id.toLowerCase() });
      continue;
    }
    return null;
  }
  return tokens;
}

/**
 * Safe recursive-descent math expression evaluator (never uses eval or Function).
 */
export function evaluateSafeMath(rawInput: string): number | null {
  const cleaned = rawInput
    .replace(/^(kolik\s+je|vypočítej|spočítej|kalkulačka|calc|eval)\s+/i, '')
    .replace(/=\s*\??$/, '')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–]/g, '-')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/√\s*(\d+(?:\.\d+)?)/g, 'sqrt($1)')
    .replace(/√\s*\(/g, 'sqrt(')
    .replace(/π/g, 'pi')
    .replace(/\bna\s+druhou\b/gi, '^2')
    .replace(/\bna\s+třetí\b/gi, '^3')
    .replace(/(\d)\s+x\s+(\d)/gi, '$1*$2')
    .trim();

  if (!cleaned || cleaned.length > 120) return null;
  // Require at least one operator or function call so plain numbers/years like "2026" don't trigger calculator
  const hasMathStructure = /[+\-*/^%]|sqrt|odmocnina|sin|cos|tan|log|ln|pi\b/i.test(cleaned);
  if (!hasMathStructure) return null;

  const tokens = tokenizeMath(cleaned);
  if (!tokens || tokens.length === 0) return null;

  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseExpression = (): number => {
    let left = parseTerm();
    while (peek()?.type === 'op' && (peek() as { value: string }).value === '+' || (peek()?.type === 'op' && (peek() as { value: string }).value === '-')) {
      const op = (consume() as { type: 'op'; value: '+' | '-' }).value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parsePower();
    while (peek()?.type === 'op' && ((peek() as { value: string }).value === '*' || (peek() as { value: string }).value === '/')) {
      const op = (consume() as { type: 'op'; value: '*' | '/' }).value;
      const right = parsePower();
      if (op === '/') {
        if (right === 0) throw new Error('division-by-zero');
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '^') {
      consume();
      const exponent = parsePower();
      return Math.pow(base, exponent);
    }
    return base;
  };

  const parseUnary = (): number => {
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '-') {
      consume();
      return -parseUnary();
    }
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '+') {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    const t = peek();
    if (!t) throw new Error('unexpected-eof');

    if (t.type === 'num') {
      consume();
      return t.value;
    }

    if (t.type === 'paren' && t.value === '(') {
      consume();
      const val = parseExpression();
      const close = consume();
      if (!close || close.type !== 'paren' || close.value !== ')') {
        throw new Error('missing-paren');
      }
      return val;
    }

    if (t.type === 'ident') {
      consume();
      if (t.value in MATH_CONSTS) {
        return MATH_CONSTS[t.value];
      }
      if (t.value in MATH_FUNCS) {
        const open = consume();
        if (!open || open.type !== 'paren' || open.value !== '(') {
          throw new Error('expected-func-paren');
        }
        const arg = parseExpression();
        const close = consume();
        if (!close || close.type !== 'paren' || close.value !== ')') {
          throw new Error('missing-func-paren');
        }
        return MATH_FUNCS[t.value](arg);
      }
      throw new Error('unknown-ident');
    }

    throw new Error('unexpected-token');
  };

  try {
    const result = parseExpression();
    if (pos !== tokens.length || !Number.isFinite(result)) return null;
    // Strip tiny IEEE-754 floating artifacts like 0.30000000000000004
    return Math.abs(result - Math.round(result * 1e10) / 1e10) < 1e-12
      ? Math.round(result * 1e10) / 1e10
      : result;
  } catch {
    return null;
  }
}

export function formatCzechNumber(num: number): string {
  if (!Number.isFinite(num)) return '—';
  if (Math.abs(num) >= 1e12 || (Math.abs(num) > 0 && Math.abs(num) < 1e-6)) {
    return num.toExponential(4).replace('.', ',');
  }
  return new Intl.NumberFormat('cs-CZ', {
    maximumFractionDigits: 8,
  }).format(num);
}

const LENGTH_TO_M: Record<string, { factor: number; label: string }> = {
  mm: { factor: 0.001, label: 'mm' },
  cm: { factor: 0.01, label: 'cm' },
  m: { factor: 1, label: 'm' },
  metr: { factor: 1, label: 'm' },
  metrů: { factor: 1, label: 'm' },
  km: { factor: 1000, label: 'km' },
  kilometr: { factor: 1000, label: 'km' },
  kilometrů: { factor: 1000, label: 'km' },
  in: { factor: 0.0254, label: 'palce' },
  inch: { factor: 0.0254, label: 'palce' },
  palce: { factor: 0.0254, label: 'palce' },
  palců: { factor: 0.0254, label: 'palce' },
  ft: { factor: 0.3048, label: 'stopy' },
  stop: { factor: 0.3048, label: 'stopy' },
  stopy: { factor: 0.3048, label: 'stopy' },
  yd: { factor: 0.9144, label: 'yardy' },
  mi: { factor: 1609.344, label: 'míle' },
  mil: { factor: 1609.344, label: 'míle' },
  míle: { factor: 1609.344, label: 'míle' },
  mílí: { factor: 1609.344, label: 'míle' },
};

const WEIGHT_TO_KG: Record<string, { factor: number; label: string }> = {
  mg: { factor: 0.000001, label: 'mg' },
  g: { factor: 0.001, label: 'g' },
  gram: { factor: 0.001, label: 'g' },
  gramů: { factor: 0.001, label: 'g' },
  dkg: { factor: 0.01, label: 'dkg' },
  kg: { factor: 1, label: 'kg' },
  kilo: { factor: 1, label: 'kg' },
  t: { factor: 1000, label: 't' },
  tuna: { factor: 1000, label: 't' },
  tun: { factor: 1000, label: 't' },
  lb: { factor: 0.45359237, label: 'lb' },
  lbs: { factor: 0.45359237, label: 'lb' },
  liber: { factor: 0.45359237, label: 'lb' },
  oz: { factor: 0.0283495, label: 'oz' },
};

const DATA_TO_MB: Record<string, { factor: number; label: string }> = {
  b: { factor: 1 / (1024 * 1024), label: 'B' },
  kb: { factor: 1 / 1024, label: 'KB' },
  mb: { factor: 1, label: 'MB' },
  gb: { factor: 1024, label: 'GB' },
  tb: { factor: 1024 * 1024, label: 'TB' },
};

const SPEED_TO_KMH: Record<string, { factor: number; label: string }> = {
  'km/h': { factor: 1, label: 'km/h' },
  kmh: { factor: 1, label: 'km/h' },
  'm/s': { factor: 3.6, label: 'm/s' },
  mph: { factor: 1.609344, label: 'mph' },
};

function normalizeTempUnit(raw: string): 'C' | 'F' | 'K' | null {
  const s = raw.toLowerCase().replace(/°/g, '');
  if (s === 'c' || s === 'celsius' || s === 'celsia') return 'C';
  if (s === 'f' || s === 'fahrenheit' || s === 'fahrenheita') return 'F';
  if (s === 'k' || s === 'kelvin' || s === 'kelvina') return 'K';
  return null;
}

function hexToRgbHsl(hexInput: string): { hex: string; rgb: string; hsl: string } | null {
  let clean = hexInput.replace('#', '');
  if (clean.length === 3) {
    clean = clean.split('').map((c) => c + c).join('');
  }
  if (!/^[0-9a-f]{6}$/i.test(clean)) return null;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);

  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }

  return {
    hex: `#${clean.toUpperCase()}`,
    rgb: `rgb(${r}, ${g}, ${b})`,
    hsl: `hsl(${Math.round(h * 360)}°, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`,
  };
}

export function detectInstantAnswer(rawQuery: string, now: Date = new Date()): InstantAnswer | null {
  const query = rawQuery.trim();
  if (!query) return null;

  // 1. Explicit calculator keyword opens interactive calculator
  if (/^(kalkulačka|kalkulacka|calculator)$/i.test(query)) {
    return {
      kind: 'calculator',
      expression: '0',
      normalizedExpression: '0',
      result: 0,
      formattedResult: '0',
    };
  }

  // 2. Percentage ("20% z 500" / "15 % ze 1200")
  const pctMatch = query.match(/^(\d+(?:[.,]\d+)?)\s*%\s*(?:z|ze|of)\s*(\d+(?:[.,]\d+)?)$/i);
  if (pctMatch) {
    const percent = Number(pctMatch[1].replace(',', '.'));
    const base = Number(pctMatch[2].replace(',', '.'));
    if (Number.isFinite(percent) && Number.isFinite(base)) {
      const result = (percent / 100) * base;
      return {
        kind: 'percentage',
        expression: `${formatCzechNumber(percent)} % z ${formatCzechNumber(base)}`,
        percent,
        base,
        result,
        formattedResult: formatCzechNumber(result),
      };
    }
  }

  // 3. Unit conversion ("10 km na míle", "25 °C na °F", "5 kg v lb")
  const unitMatch = query.match(/^(-?\d+(?:[.,]\d+)?)\s*(°?[a-zA-Záčďéěíňóřšťúůýž/]+)\s+(?:na|do|v|to|in)\s+(°?[a-zA-Záčďéěíňóřšťúůýž/]+)$/i);
  if (unitMatch) {
    const value = Number(unitMatch[1].replace(',', '.'));
    const fromRaw = unitMatch[2].toLowerCase();
    const toRaw = unitMatch[3].toLowerCase();

    if (Number.isFinite(value)) {
      const tFrom = normalizeTempUnit(fromRaw);
      const tTo = normalizeTempUnit(toRaw);
      if (tFrom && tTo) {
        let celsius = value;
        if (tFrom === 'F') celsius = ((value - 32) * 5) / 9;
        else if (tFrom === 'K') celsius = value - 273.15;
        let out = celsius;
        if (tTo === 'F') out = (celsius * 9) / 5 + 32;
        else if (tTo === 'K') out = celsius + 273.15;
        return {
          kind: 'unit',
          inputValue: value,
          fromUnit: `°${tFrom}`,
          toUnit: `°${tTo}`,
          result: out,
          formattedResult: formatCzechNumber(Math.round(out * 100) / 100),
          category: 'temperature',
        };
      }

      const tables: Array<{ map: Record<string, { factor: number; label: string }>; cat: 'length' | 'weight' | 'speed' | 'data' }> = [
        { map: LENGTH_TO_M, cat: 'length' },
        { map: WEIGHT_TO_KG, cat: 'weight' },
        { map: SPEED_TO_KMH, cat: 'speed' },
        { map: DATA_TO_MB, cat: 'data' },
      ];
      for (const tbl of tables) {
        const from = tbl.map[fromRaw];
        const to = tbl.map[toRaw];
        if (from && to) {
          const out = (value * from.factor) / to.factor;
          return {
            kind: 'unit',
            inputValue: value,
            fromUnit: from.label,
            toUnit: to.label,
            result: out,
            formattedResult: formatCzechNumber(Math.round(out * 10000) / 10000),
            category: tbl.cat,
          };
        }
      }
    }
  }

  // 4. HEX color preview ("#5B4CE6")
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(query)) {
    const color = hexToRgbHsl(query);
    if (color) {
      return { kind: 'color', ...color };
    }
  }

  // 5. Time / date helper ("kolik je hodin", "jaké je dnes datum")
  if (/^(kolik\s+je\s+hodin|čas|cas|aktuální\s+čas)$/i.test(query)) {
    return {
      kind: 'datetime',
      label: 'Aktuální čas',
      value: now.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      subValue: now.toLocaleDateString('cs-CZ', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
    };
  }
  if (/^(dnes|jaké\s+je\s+datum|datum|dnešní\s+datum)$/i.test(query)) {
    return {
      kind: 'datetime',
      label: 'Dnešní datum',
      value: now.toLocaleDateString('cs-CZ', { day: 'numeric', month: 'long', year: 'numeric' }),
      subValue: now.toLocaleDateString('cs-CZ', { weekday: 'long' }),
    };
  }

  // 6. Safe math expression evaluator ("15 * 24 + 8", "sqrt(144)", "(100-20)/4", "2^8")
  const evaluated = evaluateSafeMath(query);
  if (evaluated !== null) {
    return {
      kind: 'calculator',
      expression: query,
      normalizedExpression: query.replace(/^(kolik\s+je|vypočítej|spočítej)\s+/i, '').trim(),
      result: evaluated,
      formattedResult: formatCzechNumber(evaluated),
    };
  }

  return null;
}
