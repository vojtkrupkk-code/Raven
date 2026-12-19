import { useEffect, useState } from 'react';
import { Calculator, Check, Copy, Clock, Palette, ArrowLeftRight, Percent } from 'lucide-react';
import {
  detectInstantAnswer,
  evaluateSafeMath,
  formatCzechNumber,
  type InstantAnswer,
} from '../core/instantAnswers';

interface InstantAnswerCardProps {
  query: string;
}

export function InstantAnswerCard({ query }: InstantAnswerCardProps) {
  const answer: InstantAnswer | null = detectInstantAnswer(query);
  const [calcExpr, setCalcExpr] = useState(
    answer?.kind === 'calculator' ? answer.normalizedExpression : ''
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (answer?.kind === 'calculator') {
      setCalcExpr(answer.normalizedExpression === '0' ? '' : answer.normalizedExpression);
    }
  }, [query, answer?.kind]);

  if (!answer) return null;

  const copyValue = (text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  if (answer.kind === 'calculator') {
    const liveResult = calcExpr.trim() ? evaluateSafeMath(calcExpr) : 0;
    const formatted = liveResult !== null ? formatCzechNumber(liveResult) : 'Chyba výrazu';
    const keys = [
      '(', ')', '%', 'C',
      '7', '8', '9', '/',
      '4', '5', '6', '*',
      '1', '2', '3', '-',
      '0', '.', '^', '+',
    ];

    return (
      <section
        aria-label="Kalkulačka"
        className="p-5 rounded-3xl bg-white/85 dark:bg-[#19162E]/88 backdrop-blur-xl border border-slate-200/80 dark:border-white/12 shadow-[0_12px_32px_rgba(12,10,30,0.12)]"
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#5B4CE6] dark:text-[#B4ABFF]">
            <Calculator className="w-4 h-4" />
            <span>Kalkulačka</span>
          </div>
          <button
            type="button"
            onClick={() => copyValue(String(liveResult ?? ''))}
            className="text-xs text-slate-500 hover:text-slate-900 dark:text-[#A4A0C3] dark:hover:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Zkopírováno' : 'Kopírovat výsledek'}</span>
          </button>
        </div>

        {/* Display */}
        <div className="p-4 rounded-2xl bg-slate-100/90 dark:bg-[#121024] border border-slate-200/70 dark:border-white/10 mb-3">
          <input
            type="text"
            value={calcExpr}
            onChange={(e) => setCalcExpr(e.target.value)}
            aria-label="Matematický výraz"
            placeholder="0"
            className="w-full text-right bg-transparent text-sm text-slate-500 dark:text-[#A4A0C3] font-mono-tabular focus:outline-none"
          />
          <div
            data-testid="calculator-result"
            className="mt-1 text-right text-4xl font-semibold font-mono-tabular text-slate-900 dark:text-white tracking-tight truncate"
          >
            {formatted}
          </div>
        </div>

        {/* Keypad */}
        <div className="grid grid-cols-4 gap-2">
          {keys.map((k) => {
            const isOp = ['/', '*', '-', '+', '^', '(', ')', '%'].includes(k);
            const isClear = k === 'C';
            return (
              <button
                key={k}
                type="button"
                onClick={() => {
                  if (k === 'C') setCalcExpr('');
                  else setCalcExpr((prev) => `${prev}${k}`);
                }}
                className={`h-10 rounded-xl text-sm font-medium font-mono-tabular transition cursor-pointer ${
                  isClear
                    ? 'bg-red-500/12 hover:bg-red-500/20 text-red-600 dark:text-red-300'
                    : isOp
                      ? 'bg-[#5B4CE6]/12 hover:bg-[#5B4CE6]/22 text-[#4338CA] dark:text-[#C8C2FF]'
                      : 'bg-slate-100 hover:bg-slate-200 dark:bg-white/8 dark:hover:bg-white/15 text-slate-900 dark:text-white'
                }`}
              >
                {k === '*' ? '×' : k === '/' ? '÷' : k}
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  if (answer.kind === 'percentage') {
    return (
      <section
        aria-label="Výpočet procent"
        className="p-5 rounded-3xl bg-white/85 dark:bg-[#19162E]/88 backdrop-blur-xl border border-slate-200/80 dark:border-white/12 shadow-[0_12px_32px_rgba(12,10,30,0.12)] flex items-center justify-between gap-4"
      >
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5B4CE6] dark:text-[#B4ABFF]">
            <Percent className="w-4 h-4" />
            <span>Výpočet procent</span>
          </div>
          <div className="mt-1 text-sm text-slate-600 dark:text-[#C5C0DE]">{answer.expression}</div>
        </div>
        <div className="text-4xl font-semibold font-mono-tabular text-slate-900 dark:text-white">
          {answer.formattedResult}
        </div>
      </section>
    );
  }

  if (answer.kind === 'unit') {
    return (
      <section
        aria-label="Převodník jednotek"
        className="p-5 rounded-3xl bg-white/85 dark:bg-[#19162E]/88 backdrop-blur-xl border border-slate-200/80 dark:border-white/12 shadow-[0_12px_32px_rgba(12,10,30,0.12)] flex flex-wrap items-center justify-between gap-4"
      >
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5B4CE6] dark:text-[#B4ABFF]">
            <ArrowLeftRight className="w-4 h-4" />
            <span>Převodník jednotek</span>
          </div>
          <div className="mt-1 text-sm text-slate-600 dark:text-[#C5C0DE]">
            {formatCzechNumber(answer.inputValue)} {answer.fromUnit} =
          </div>
        </div>
        <div className="text-3xl sm:text-4xl font-semibold font-mono-tabular text-slate-900 dark:text-white">
          {answer.formattedResult} <span className="text-xl text-slate-500 dark:text-[#A4A0C3]">{answer.toUnit}</span>
        </div>
      </section>
    );
  }

  if (answer.kind === 'color') {
    return (
      <section
        aria-label="Náhled barvy"
        className="p-5 rounded-3xl bg-white/85 dark:bg-[#19162E]/88 backdrop-blur-xl border border-slate-200/80 dark:border-white/12 shadow-[0_12px_32px_rgba(12,10,30,0.12)] flex flex-wrap items-center gap-5"
      >
        <div
          className="w-20 h-20 rounded-2xl border border-white/30 shadow-inner shrink-0"
          style={{ backgroundColor: answer.hex }}
        />
        <div className="space-y-1.5 min-w-0">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5B4CE6] dark:text-[#B4ABFF]">
            <Palette className="w-4 h-4" />
            <span>Barva</span>
          </div>
          <div className="text-lg font-semibold font-mono-tabular">{answer.hex}</div>
          <div className="text-xs text-slate-500 dark:text-[#A4A0C3] font-mono-tabular">
            {answer.rgb} · {answer.hsl}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label={answer.label}
      className="p-5 rounded-3xl bg-white/85 dark:bg-[#19162E]/88 backdrop-blur-xl border border-slate-200/80 dark:border-white/12 shadow-[0_12px_32px_rgba(12,10,30,0.12)] flex flex-wrap items-center justify-between gap-4"
    >
      <div>
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5B4CE6] dark:text-[#B4ABFF]">
          <Clock className="w-4 h-4" />
          <span>{answer.label}</span>
        </div>
        <div className="mt-1 text-xs text-slate-500 dark:text-[#A4A0C3] capitalize">{answer.subValue}</div>
      </div>
      <div className="text-3xl font-semibold font-mono-tabular text-slate-900 dark:text-white">
        {answer.value}
      </div>
    </section>
  );
}
