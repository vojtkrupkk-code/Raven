import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { detectInstantAnswer, evaluateSafeMath } from '../instantAnswers.ts';

describe('Instant Answers Engine', () => {
  it('evaluates basic and nested math expressions safely without eval', () => {
    assert.equal(evaluateSafeMath('15 * 24 + 8'), 368);
    assert.equal(evaluateSafeMath('(100 - 20) / 4'), 20);
    assert.equal(evaluateSafeMath('2^8'), 256);
    assert.equal(evaluateSafeMath('sqrt(144)'), 12);
    assert.equal(evaluateSafeMath('12,5 * 2'), 25);
    assert.equal(evaluateSafeMath('kolik je 7 * 8'), 56);
  });

  it('rejects non-math text and unsafe expressions', () => {
    assert.equal(evaluateSafeMath('židle'), null);
    assert.equal(evaluateSafeMath('2026'), null);
    assert.equal(evaluateSafeMath('alert(1)'), null);
    assert.equal(evaluateSafeMath('10 / 0'), null);
  });

  it('detects percentage calculations in Czech', () => {
    const ans = detectInstantAnswer('20% z 500');
    assert.ok(ans && ans.kind === 'percentage');
    assert.equal(ans.result, 100);
  });

  it('converts length, weight, temperature, and data units', () => {
    const len = detectInstantAnswer('10 km na míle');
    assert.ok(len && len.kind === 'unit');
    assert.ok(Math.abs(len.result - 6.2137) < 0.01);

    const temp = detectInstantAnswer('0 °C na °F');
    assert.ok(temp && temp.kind === 'unit');
    assert.equal(temp.result, 32);

    const weight = detectInstantAnswer('2 kg na g');
    assert.ok(weight && weight.kind === 'unit');
    assert.equal(weight.result, 2000);
  });

  it('detects HEX colors and time/date queries', () => {
    const color = detectInstantAnswer('#5B4CE6');
    assert.ok(color && color.kind === 'color');
    assert.equal(color.hex, '#5B4CE6');
    assert.equal(color.rgb, 'rgb(91, 76, 230)');

    const dateAns = detectInstantAnswer('dnešní datum', new Date('2026-05-10T10:30:00Z'));
    assert.ok(dateAns && dateAns.kind === 'datetime');
  });
});
