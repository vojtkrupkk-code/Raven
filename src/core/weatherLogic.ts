export interface WeatherConditionInfo {
  label: string;
  category: 'clear' | 'partly-cloudy' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'storm';
}

export function describeWeatherCode(code: number): WeatherConditionInfo {
  if (code === 0) return { label: 'Jasno', category: 'clear' };
  if (code === 1) return { label: 'Převážně jasno', category: 'partly-cloudy' };
  if (code === 2) return { label: 'Polojasno', category: 'partly-cloudy' };
  if (code === 3) return { label: 'Zataženo', category: 'cloudy' };
  if (code === 45 || code === 48) return { label: 'Mlha', category: 'fog' };
  if (code >= 51 && code <= 57) return { label: 'Mrholení', category: 'rain' };
  if (code >= 61 && code <= 65) return { label: 'Déšť', category: 'rain' };
  if (code === 66 || code === 67) return { label: 'Mrznoucí déšť', category: 'rain' };
  if (code >= 71 && code <= 77) return { label: 'Sněžení', category: 'snow' };
  if (code >= 80 && code <= 82) return { label: 'Dešťové přeháňky', category: 'rain' };
  if (code === 85 || code === 86) return { label: 'Sněhové přeháňky', category: 'snow' };
  if (code >= 95) return { label: 'Bouřka', category: 'storm' };
  return { label: 'Proměnlivo', category: 'partly-cloudy' };
}

export type ActivityRating = 'Skvělé' | 'Vhodné' | 'S opatrností' | 'Nevhodné';

export interface ActivitySuitability {
  id: 'running' | 'cycling' | 'hiking' | 'swimming' | 'picnic' | 'stargazing';
  name: string;
  rating: ActivityRating;
  score: number; // 0..100
  tip: string;
}

export interface ActivityWeatherInput {
  tempC: number;
  windKmh: number;
  precipProb: number;
  uvIndex: number;
  weatherCode: number;
}

function ratingFromScore(score: number): ActivityRating {
  if (score >= 78) return 'Skvělé';
  if (score >= 55) return 'Vhodné';
  if (score >= 32) return 'S opatrností';
  return 'Nevhodné';
}

export function evaluateActivities(input: ActivityWeatherInput): ActivitySuitability[] {
  const { tempC, windKmh, precipProb, uvIndex, weatherCode } = input;
  const cond = describeWeatherCode(weatherCode);
  const isStorm = cond.category === 'storm';
  const isRain = cond.category === 'rain';
  const isSnow = cond.category === 'snow';

  // 1. Běhání
  let runScore = 92;
  if (isStorm) runScore -= 80;
  else if (isRain) runScore -= 35;
  else if (isSnow) runScore -= 30;
  if (tempC < 0) runScore -= 25;
  else if (tempC < 6) runScore -= 10;
  else if (tempC > 28) runScore -= 35;
  else if (tempC > 24) runScore -= 15;
  if (windKmh > 35) runScore -= 25;
  else if (windKmh > 22) runScore -= 10;
  if (precipProb > 65) runScore -= 20;
  runScore = Math.max(5, Math.min(100, runScore));

  // 2. Cyklistika
  let bikeScore = 90;
  if (isStorm) bikeScore -= 85;
  else if (isRain || isSnow) bikeScore -= 50;
  if (windKmh > 30) bikeScore -= 40;
  else if (windKmh > 20) bikeScore -= 18;
  if (tempC < 5) bikeScore -= 35;
  else if (tempC < 11) bikeScore -= 15;
  else if (tempC > 31) bikeScore -= 30;
  if (precipProb > 55) bikeScore -= 25;
  bikeScore = Math.max(5, Math.min(100, bikeScore));

  // 3. Turistika & Výlet
  let hikeScore = 92;
  if (isStorm) hikeScore -= 85;
  else if (isRain) hikeScore -= 45;
  else if (cond.category === 'fog') hikeScore -= 20;
  if (tempC < -2) hikeScore -= 25;
  else if (tempC > 31) hikeScore -= 25;
  if (windKmh > 38) hikeScore -= 30;
  if (precipProb > 60) hikeScore -= 25;
  hikeScore = Math.max(5, Math.min(100, hikeScore));

  // 4. Koupání venku
  let swimScore = 88;
  if (isStorm || isRain || isSnow) swimScore -= 75;
  if (tempC < 18) swimScore -= 75;
  else if (tempC < 23) swimScore -= 35;
  else if (tempC >= 26) swimScore += 8;
  if (windKmh > 25) swimScore -= 20;
  if (precipProb > 50) swimScore -= 25;
  swimScore = Math.max(5, Math.min(100, swimScore));

  // 5. Piknik & Grilování
  let picnicScore = 90;
  if (isStorm) picnicScore -= 85;
  else if (isRain || isSnow) picnicScore -= 65;
  if (tempC < 12) picnicScore -= 55;
  else if (tempC < 17) picnicScore -= 22;
  if (windKmh > 25) picnicScore -= 30;
  if (precipProb > 45) picnicScore -= 30;
  picnicScore = Math.max(5, Math.min(100, picnicScore));

  // 6. Procházka & Focení
  let walkScore = 94;
  if (isStorm) walkScore -= 80;
  else if (isRain) walkScore -= 35;
  if (tempC < -6) walkScore -= 25;
  if (windKmh > 40) walkScore -= 25;
  if (precipProb > 70) walkScore -= 20;
  walkScore = Math.max(10, Math.min(100, walkScore));

  return [
    {
      id: 'running',
      name: 'Běhání & Sport',
      rating: ratingFromScore(runScore),
      score: runScore,
      tip: isStorm
        ? 'Kvůli bouřce zůstaňte raději uvnitř.'
        : tempC > 26
          ? 'Teplo — běžte ráno nebo večer a nezapomeňte pitný režim.'
          : tempC < 5
            ? 'Chladnější vzduch, zvolte vrstvené funkční oblečení.'
            : isRain || precipProb > 60
              ? 'Vezměte nepromokavou bundu a pozor na kluzký povrch.'
              : 'Ideální teplota a podmínky pro venkovní trénink.',
    },
    {
      id: 'cycling',
      name: 'Cyklistika',
      rating: ratingFromScore(bikeScore),
      score: bikeScore,
      tip: isStorm || isRain || isSnow
        ? 'Mokrá vozovka a zhoršená viditelnost — jízdu raději odložte.'
        : windKmh > 24
          ? `Silnější vítr (${Math.round(windKmh)} km/h) může na otevřených úsecích ztížit jízdu.`
          : tempC < 8
            ? 'Přibalte rukavice a větruodolnou bundu.'
            : 'Výborné podmínky pro silniční i horskou vyjížďku.',
    },
    {
      id: 'hiking',
      name: 'Turistika & Výlet',
      rating: ratingFromScore(hikeScore),
      score: hikeScore,
      tip: isStorm
        ? 'Nevhodné do hor a otevřeného terénu kvůli riziku bouřek.'
        : uvIndex >= 6
          ? 'Vysoké UV záření — vezměte opalovací krém, brýle a dostatek vody.'
          : precipProb > 50
            ? 'Přibalte pláštěnku do batohu, očekávají se přeháňky.'
            : 'Skvělý den vyrazit do přírody s dobrou viditelností.',
    },
    {
      id: 'swimming',
      name: 'Koupání venku',
      rating: ratingFromScore(swimScore),
      score: swimScore,
      tip: tempC < 20
        ? 'Na venkovní koupání je příliš chladno — ideální spíš na krytý bazén.'
        : isStorm || isRain
          ? 'Srážky nebo bouřka koupání venku nepřejí.'
          : uvIndex >= 6
            ? 'Skvělé počasí k vodě, chraňte pokožku krémem s SPF.'
            : 'Příjemná teplota pro osvěžení u vody.',
    },
    {
      id: 'picnic',
      name: 'Piknik & Grilování',
      rating: ratingFromScore(picnicScore),
      score: picnicScore,
      tip: isRain || isStorm || precipProb > 50
        ? 'Vyšší riziko srážek — raději pod přístřeškem nebo v interiéru.'
        : windKmh > 24
          ? 'Větrnější počasí, při grilování dbejte na závětří.'
          : tempC < 15
            ? 'Na delší sezení venku bude chladněji, vezměte deku.'
            : 'Příjemné a klidné podmínky pro posezení venku.',
    },
    {
      id: 'stargazing',
      name: 'Procházka & Focení',
      rating: ratingFromScore(walkScore),
      score: walkScore,
      tip: isStorm
        ? 'Bouřkové počasí — vyčkejte, až přejde.'
        : cond.category === 'partly-cloudy'
          ? 'Dramatická oblačnost vytváří skvělé světlo pro focení.'
          : cond.category === 'clear'
            ? 'Čistá obloha a jasné světlo po celý den i večer.'
            : 'Příjemná atmosféra pro klidnou procházku městem či parkem.',
    },
  ];
}

export function formatDayNameCs(isoDate: string, index: number): string {
  if (index === 0) return 'Dnes';
  if (index === 1) return 'Zítra';
  try {
    const d = new Date(`${isoDate}T12:00:00`);
    const label = new Intl.DateTimeFormat('cs-CZ', { weekday: 'long' }).format(d);
    return label.charAt(0).toUpperCase() + label.slice(1);
  } catch {
    return isoDate;
  }
}
