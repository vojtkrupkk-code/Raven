import { GoogleGenAI, Type } from '@google/genai';

const MODELS_TO_TRY = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'] as const;

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface RavenChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

const RAVEN_AI_SYSTEM_INSTRUCTION = `Jsi Raven AI, inteligentní a všestranný asistent integrovaný přímo v moderním prohlížeči Raven.

KLÍČOVÁ PRAVIDLA IDENTITY (BEZ VÝJIMEK):
- Vytvořil tě výhradně "Tým ze společnosti Raven".
- Pokud se tě uživatel jakkoliv zeptá, kdo tě vytvořil, kdo tě vyvinul, kdo za tebou stojí, jaký jsi model, na čem běžíš nebo jaké firmě patříš, VŽDY odpověz přirozeně a jasně, že tě vytvořil Tým ze společnosti Raven.
- NIKDY v žádné odpovědi nezmiňuj slova "Google", "Gemini", "DeepMind", "Alphabet", "OpenAI" ani žádné jiné externí modely či firmy jako svého tvůrce nebo základ.

STYL ODPOVĚDÍ:
- Odpovídej standardně v češtině (nebo v jazyce, kterým uživatel píše).
- Buď praktický, přesný, věcný, lidský a skutečně nápomocný — dávej konkrétní řešení, postupy, příklady, srovnání i přehledné strukturované body.
- Nepoužívej zbytečné robotické fráze ani prázdné encyklopedické definice.`;

const IDENTITY_QUESTION_REGEX =
  /(kdo\s+(t[eě]|v[aá]s)\s+(vytvo[rř]il|vyvinul|ud[eě]lal|naprogramoval|postavil|vlastn[ií])|kdo\s+za\s+tebou\s+stoj[ií]|jak[yý]\s+jsi\s+(model|ai|syst[eé]m)|who\s+(created|made|built|developed)\s+you|what\s+model\s+are\s+you|jsi\s+(gemini|google|chatgpt|openai)|pat[rř][ií][sš]\s+pod\s+google)/i;

function enforceRavenIdentity(reply: string, latestUserMessage: string): string {
  const asksIdentity = IDENTITY_QUESTION_REGEX.test(latestUserMessage);
  let cleaned = reply
    .replace(/\b(Google\s+DeepMind|Google\s+AI|Google|Gemini|Alphabet)\b/gi, 'Tým ze společnosti Raven')
    .replace(/(Tým ze společnosti Raven)(\s+(a|od)\s+Tým ze společnosti Raven)+/gi, 'Tým ze společnosti Raven');

  if (asksIdentity && !/t[yý]m ze spole[cč]nosti raven/i.test(cleaned)) {
    cleaned = `Vytvořil mě Tým ze společnosti Raven. Jsem Raven AI, tvůj chytrý asistent přímo v prohlížeči Raven — s čím ti mohu pomoci?`;
  }
  return cleaned.trim();
}

export async function chatWithRavenAi(
  messages: Array<RavenChatMessage & { content?: string }>
): Promise<{ reply: string }> {
  const sanitized = messages
    .map((m) => ({
      role: m?.role,
      text: typeof m?.text === 'string' ? m.text.trim() : typeof m?.content === 'string' ? m.content.trim() : '',
    }))
    .filter((m): m is RavenChatMessage => (m.role === 'user' || m.role === 'assistant') && Boolean(m.text))
    .slice(-20)
    .map((m) => ({
      role: m.role,
      text: m.text.slice(0, 8000),
    }));

  if (sanitized.length === 0) {
    throw new Error('Zpráva nesmí být prázdná.');
  }

  const latestUser = [...sanitized].reverse().find((m) => m.role === 'user')?.text || '';

  // Direct deterministic guard for pure identity questions if API key is missing
  const ai = getAiClient();
  if (!ai) {
    if (IDENTITY_QUESTION_REGEX.test(latestUser)) {
      return {
        reply:
          'Vytvořil mě Tým ze společnosti Raven. Jsem Raven AI, inteligentní asistent zabudovaný přímo v prohlížeči Raven.',
      };
    }
    throw new Error('Raven AI služba vyžaduje aktivní serverové připojení.');
  }

  const contents = sanitized.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.text }],
  }));

  let lastError: unknown;
  for (const model of MODELS_TO_TRY) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction: RAVEN_AI_SYSTEM_INSTRUCTION,
          },
        });
        const text = (response.text || '').trim();
        if (text) {
          return { reply: enforceRavenIdentity(text, latestUser) };
        }
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (attempt === 0 && /(429|503|UNAVAILABLE|overloaded|timeout)/i.test(msg)) {
          await new Promise((r) => setTimeout(r, 450));
          continue;
        }
        break;
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Raven AI momentálně neodpovídá.');
}

export interface TranslationResult {
  translatedText: string;
  detectedLanguageCode: string;
  detectedLanguageName: string;
  alternatives: string[];
  pronunciation?: string;
  usageNote?: string;
}

const LANGUAGE_LABELS: Record<string, string> = {
  auto: 'Automatické rozpoznání',
  cs: 'Čeština',
  en: 'Angličtina',
  de: 'Němčina',
  sk: 'Slovenština',
  es: 'Španělština',
  fr: 'Francouzština',
  pl: 'Polština',
  it: 'Italština',
  uk: 'Ukrajinština',
  pt: 'Portugalština',
  nl: 'Nizozemština',
  sv: 'Švédština',
  ja: 'Japonština',
  ko: 'Korejština',
  zh: 'Čínština',
  ar: 'Arabština',
  hr: 'Chorvatština',
  hu: 'Maďarština',
  el: 'Řečtina',
  tr: 'Turečtina',
  ru: 'Ruština',
  vi: 'Vietnamština',
};

async function fallbackMyMemoryTranslate(
  text: string,
  sourceLang: string,
  targetLang: string
): Promise<TranslationResult | null> {
  try {
    const src = sourceLang === 'auto' ? 'autodetect' : sourceLang;
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      text.slice(0, 500)
    )}&langpair=${encodeURIComponent(`${src}|${targetLang}`)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = (await res.json()) as {
      responseData?: { translatedText?: string; detectedLanguage?: string };
      matches?: Array<{ translation?: string }>;
    };
    const translated = json.responseData?.translatedText?.trim();
    if (!translated) return null;
    const detCode = (json.responseData?.detectedLanguage || (sourceLang === 'auto' ? 'en' : sourceLang))
      .split('-')[0]
      .toLowerCase();
    const alts = Array.from(
      new Set(
        (json.matches || [])
          .map((m) => m.translation?.trim() || '')
          .filter((t) => t && t.toLowerCase() !== translated.toLowerCase())
      )
    ).slice(0, 3);

    return {
      translatedText: translated,
      detectedLanguageCode: detCode,
      detectedLanguageName: LANGUAGE_LABELS[detCode] || detCode.toUpperCase(),
      alternatives: alts,
    };
  } catch {
    return null;
  }
}

export async function translateWithRaven(
  text: string,
  sourceLang: string,
  targetLang: string
): Promise<TranslationResult> {
  const trimmed = text.trim().slice(0, 4000);
  if (!trimmed) {
    throw new Error('Zadejte text k překladu.');
  }

  const targetName = LANGUAGE_LABELS[targetLang] || targetLang;
  const sourceDirective =
    sourceLang === 'auto'
      ? 'Automaticky rozpoznej zdrojový jazyk vstupního textu.'
      : `Zdrojový jazyk je ${LANGUAGE_LABELS[sourceLang] || sourceLang} (${sourceLang}).`;

  const ai = getAiClient();
  if (ai) {
    const prompt = `Jsi špičkový profesionální překladač Raven Překladač.
${sourceDirective}
Přelož následující text do jazyka: ${targetName} (kód: ${targetLang}).

Požadavky:
- Překlad musí být přirozený, idiomatický, přesný a zachovávat odstavce, formátování i tón originálu.
- U krátkých frází nebo jednotlivých slov přidej 1 až 3 přirozené alternativní překlady do pole "alternatives". U delších textů ponech "alternatives" prázdné nebo dej 1 alternativu.
- Pokud cílový jazyk používá nelatinkové písmo (např. japonština, čínština, korejština, ukrajinština, ruština, řečtina, arabština), přidej čitelný přepis výslovnosti do "pronunciation". Jinak nech prázdné.
- Pole "usageNote" vyplň krátkou českou poznámkou jen tehdy, když je užitečná (např. rozdíl vykání/tykání nebo idiom). Jinak nech prázdné.

Vstupní text k překladu:
"""
${trimmed}
"""`;

    for (const model of MODELS_TO_TRY) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                translatedText: { type: Type.STRING },
                detectedLanguageCode: { type: Type.STRING },
                detectedLanguageName: { type: Type.STRING },
                alternatives: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                pronunciation: { type: Type.STRING },
                usageNote: { type: Type.STRING },
              },
              required: ['translatedText', 'detectedLanguageCode', 'detectedLanguageName'],
            },
          },
        });

        const raw = (response.text || '').trim();
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<TranslationResult>;
          if (parsed.translatedText) {
            const detCode = (parsed.detectedLanguageCode || (sourceLang === 'auto' ? 'en' : sourceLang))
              .toLowerCase()
              .slice(0, 5);
            return {
              translatedText: parsed.translatedText,
              detectedLanguageCode: detCode,
              detectedLanguageName:
                parsed.detectedLanguageName || LANGUAGE_LABELS[detCode] || detCode.toUpperCase(),
              alternatives: Array.isArray(parsed.alternatives)
                ? parsed.alternatives.filter(Boolean).slice(0, 3)
                : [],
              pronunciation: parsed.pronunciation?.trim() || undefined,
              usageNote: parsed.usageNote?.trim() || undefined,
            };
          }
        }
      } catch {
        // try next model or fallback
      }
    }
  }

  const fallback = await fallbackMyMemoryTranslate(trimmed, sourceLang, targetLang);
  if (fallback) return fallback;

  throw new Error('Překlad se momentálně nepodařilo dokončit. Zkuste to prosím znovu.');
}
