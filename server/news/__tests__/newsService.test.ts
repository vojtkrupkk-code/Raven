import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  categorizeNeutralNews,
  formatRelativeCzechTime,
  isNeutralNewsItem,
} from '../newsService.ts';

describe('Neutral News Filter', () => {
  it('blocks political, partisan, election, and government news', () => {
    assert.equal(isNeutralNewsItem('Vláda schválila nový balíček změn v parlamentu'), false);
    assert.equal(isNeutralNewsItem('Premiér Fiala jednal s opozicí ve Sněmovně'), false);
    assert.equal(isNeutralNewsItem('Babiš představil předvolební program pro volby'), false);
    assert.equal(isNeutralNewsItem('Trump oznámil nová cla na dovoz ze zahraničí'), false);
    assert.equal(isNeutralNewsItem('Senátoři projednali novelu zákona o důchodech'), false);
  });

  it('blocks war, Ukraine, Russia, Israel, Gaza, and conflict articles', () => {
    assert.equal(isNeutralNewsItem('Ukrajina hlásí nové útoky dronů na hranici'), false);
    assert.equal(isNeutralNewsItem('Ruské síly ostřelovaly energetickou síť'), false);
    assert.equal(isNeutralNewsItem('Izrael pokračuje v operaci v Pásmu Gazy'), false);
    assert.equal(isNeutralNewsItem('Jednání o příměří a podpoře NATO'), false);
    assert.equal(isNeutralNewsItem('Nové sankce dopadají na vojenský průmysl'), false);
  });

  it('allows neutral science, transport, weather, sports, culture, and nature news', () => {
    assert.equal(isNeutralNewsItem('Česko čeká slunečný víkend s teplotami až 18 °C'), true);
    assert.equal(isNeutralNewsItem('Nové vlaky mezi Prahou a Brnem zkrátí cestu o deset minut'), true);
    assert.equal(isNeutralNewsItem('Astronomové objevili novou exoplanetu v obyvatelné zóně'), true);
    assert.equal(isNeutralNewsItem('Čeští hokejisté zvítězili v přípravném zápase 4:2'), true);
    assert.equal(isNeutralNewsItem('Národní muzeum otevírá novou výstavu o pravěku'), true);
  });

  it('categorizes neutral headlines accurately', () => {
    assert.equal(categorizeNeutralNews('Nové vlaky mezi Prahou a Brnem', ''), 'doprava');
    assert.equal(categorizeNeutralNews('Fotbalisté porazili soupeře v lize', ''), 'sport');
    assert.equal(categorizeNeutralNews('Vědci představili nový typ baterie', ''), 'veda');
    assert.equal(categorizeNeutralNews('V Beskydech kvetou vzácné orchideje', ''), 'priroda');
    assert.equal(categorizeNeutralNews('Festival filmů v Karlových Varech začíná', ''), 'kultura');
  });

  it('formats relative Czech timestamps cleanly', () => {
    const now = 1_700_000_000_000;
    assert.equal(formatRelativeCzechTime(now - 30_000, now), 'právě teď');
    assert.equal(formatRelativeCzechTime(now - 15 * 60_000, now), 'před 15 min');
    assert.equal(formatRelativeCzechTime(now - 3 * 3_600_000, now), 'před 3 h');
    assert.equal(formatRelativeCzechTime(now - 26 * 3_600_000, now), 'včera');
  });
});
