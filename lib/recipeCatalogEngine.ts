import {
  NutrientProfile,
  NutritionFoodItem,
  NutritionRecipe,
  NutritionRecipeIngredient,
  RecipeCategory,
} from '@/types';
import {
  EMPTY_NUTRIENT_PROFILE,
  scaleNutrients,
  sumNutrientProfiles,
} from '@/lib/nutritionEngine';

export interface RawAfroditeRecipe {
  id: string;
  titulo: string;
  ingredientes: string[];
  modo_preparo: string[];
}

export type CatalogRecipeCategory =
  | 'Café da Manhã'
  | 'Almoço & Jantar'
  | 'Lanches & Salgados'
  | 'Sobremesas & Doces'
  | 'Bebidas & Molhos'
  | 'Outros';

export const CATALOG_RECIPE_CATEGORIES: CatalogRecipeCategory[] = [
  'Café da Manhã',
  'Almoço & Jantar',
  'Lanches & Salgados',
  'Sobremesas & Doces',
  'Bebidas & Molhos',
  'Outros',
];

export interface ParsedCatalogIngredient {
  id: string;
  originalText: string;
  cleanedName: string;
  quantity: number;
  unitLabel: string;
  gramsEstimated: number;
  matchedFoodId?: string;
  matchedFoodName?: string;
  matchedOrigin?: 'taco' | 'pof' | 'custom';
  status: 'matched' | 'zero_cal_or_seasoning' | 'unmatched';
  nutrients: NutrientProfile;
}

export interface CalculatedCatalogRecipe {
  id: string;
  title: string;
  category: CatalogRecipeCategory;
  steps: string[];
  parsedIngredients: ParsedCatalogIngredient[];
  totalWeightG: number;
  estimatedServings: number;
  servingWeightG: number;
  estimatedPrepMinutes: number;
  nutrientsTotal: NutrientProfile;
  nutrientsPerServing: NutrientProfile;
  nutrientsPer100g: NutrientProfile;
  matchedCount: number;
  evaluableCount: number;
  coveragePercent: number;
}

export interface IndexedCatalogEntry {
  raw: RawAfroditeRecipe;
  normTitle: string;
  normIngredientsJoined: string;
  category: CatalogRecipeCategory;
}

export interface TacoSearchEntry {
  food: NutritionFoodItem;
  normFull: string;
  normHead: string;
  headTokens: string[];
  allTokens: Set<string>;
  isTaco: boolean;
  isRawOrPlain: boolean;
  isPreparedDish: boolean;
}

export interface TacoFoodSearchIndex {
  signature: string;
  entries: TacoSearchEntry[];
  byFirstHeadToken: Map<string, TacoSearchEntry[]>;
  allFoodsById: Map<string, NutritionFoodItem>;
}

const CATALOG_URL = '/assets/aistudio/afrodite_pwa_completo_6028890a.json';

let cachedIndexedCatalog: IndexedCatalogEntry[] | null = null;
let catalogLoadPromise: Promise<IndexedCatalogEntry[]> | null = null;

// Cache de receitas já calculadas em memória (evita recalcular ao navegar páginas)
const calculationCache = new Map<string, CalculatedCatalogRecipe>();
let calculationCacheSignature = '';

const STOP_WORDS = new Set([
  'de',
  'da',
  'do',
  'das',
  'dos',
  'em',
  'na',
  'no',
  'nas',
  'nos',
  'com',
  'sem',
  'para',
  'pra',
  'por',
  'ou',
  'e',
  'a',
  'o',
  'as',
  'os',
  'um',
  'uma',
  'uns',
  'umas',
  'ao',
  'aos',
  'tipo',
  'bem',
  'bem',
  'mais',
  'menos',
  'cerca',
  'aproximadamente',
  'aprox',
  'picado',
  'picada',
  'picados',
  'picadas',
  'picadinho',
  'picadinha',
  'cortado',
  'cortada',
  'cortados',
  'cortadas',
  'ralado',
  'ralada',
  'moído',
  'moido',
  'fatiado',
  'fatiada',
  'descascado',
  'descascada',
  'espremido',
  'espremida',
  'derretido',
  'derretida',
  'gelado',
  'gelada',
  'morno',
  'morna',
  'quente',
  'frio',
  'fria',
  'fervente',
  'maduro',
  'madura',
  'maduras',
  'firme',
  'firmes',
  'limpo',
  'limpa',
  'fresco',
  'fresca',
  'frescos',
  'frescas',
  'medio',
  'media',
  'medios',
  'medias',
  'grande',
  'grandes',
  'pequeno',
  'pequena',
  'pequenos',
  'pequenas',
  'grosseiramente',
  'finamente',
  'cubos',
  'rodelas',
  'tiras',
  'lascas',
  'pedacos',
  'semente',
  'sementes',
  'pele',
  'casca',
  'gosto',
  'reservar',
  'reservado',
  'opcional',
  'temperatura',
  'ambiente',
  'peneirado',
  'peneirada',
  'amassado',
  'amassada',
  'batido',
  'batida',
]);

const PREPARED_DISH_HEADS = new Set([
  'pastel',
  'coxinha',
  'empada',
  'bolo',
  'biscoito',
  'torta',
  'pizza',
  'lasanha',
  'sanduiche',
  'esfiha',
  'quibe',
  'salgadinho',
  'cereal',
  'pao',
  'macarrao',
  'sopa',
  'caldo',
]);

const ZERO_CAL_OR_SEASONING_PATTERNS = [
  /^agua\b/,
  /^gelo\b/,
  /^sal\b/,
  /^pimenta\b/,
  /^oregano\b/,
  /^alecrim\b/,
  /^tomilho\b/,
  /^louro\b/,
  /^folha de louro\b/,
  /^manjericao\b/,
  /^salsinha\b/,
  /^cebolinha\b/,
  /^coentro\b/,
  /^hortela\b/,
  /^cheiro verde\b/,
  /^noz moscada\b/,
  /^cravo\b/,
  /^canela\b/,
  /^paprica\b/,
  /^cominho\b/,
  /^curcuma\b/,
  /^acafrao\b/,
  /^curry\b/,
  /^ervas\b/,
  /^tempero\b/,
  /^fermento\b/,
  /^bicarbonato\b/,
  /^essencia\b/,
  /^extrato de baunilha\b/,
  /^corante\b/,
  /^vinagre\b/,
  /^raspas de\b/,
];

// Mapa de sinônimos culinários brasileiros -> termos precisos da tabela TACO
const CULINARY_TACO_SYNONYMS: {
  pattern: RegExp;
  head: string;
  mustInclude?: string[];
  prefer?: string[];
}[] = [
  { pattern: /\bleite condensado\b/, head: 'leite', mustInclude: ['condensado'] },
  { pattern: /\bcreme de leite\b/, head: 'creme', mustInclude: ['leite'] },
  { pattern: /\bleite de coco\b/, head: 'leite', mustInclude: ['coco'] },
  { pattern: /\bleite em po\b/, head: 'leite', mustInclude: ['po'] },
  { pattern: /\bleite desnatado\b/, head: 'leite', mustInclude: ['desnatado'] },
  { pattern: /\bleite\b/, head: 'leite', prefer: ['vaca', 'integral', 'uht'] },
  { pattern: /\biogurte\b/, head: 'iogurte', prefer: ['natural', 'integral'] },
  { pattern: /\brequeijao\b/, head: 'requeijao', prefer: ['cremoso'] },
  { pattern: /\bmanteiga\b/, head: 'manteiga', prefer: ['sem sal', 'com sal'] },
  { pattern: /\bmargarina\b/, head: 'margarina', prefer: ['com sal'] },
  { pattern: /\bazeite de dende\b/, head: 'azeite', mustInclude: ['dende'] },
  { pattern: /\bazeite\b/, head: 'azeite', mustInclude: ['oliva'] },
  { pattern: /\boleo\b/, head: 'oleo', prefer: ['soja', 'girassol', 'milho'] },
  { pattern: /\bacucar mascavo\b/, head: 'acucar', mustInclude: ['mascavo'] },
  { pattern: /\bacucar cristal\b/, head: 'acucar', mustInclude: ['cristal'] },
  { pattern: /\bacucar\b/, head: 'acucar', prefer: ['refinado', 'cristal'] },
  { pattern: /\bfarinha de trigo\b/, head: 'farinha', mustInclude: ['trigo'] },
  { pattern: /\bfarinha de milho\b/, head: 'farinha', mustInclude: ['milho'] },
  { pattern: /\bfarinha de mandioca\b/, head: 'farinha', mustInclude: ['mandioca'] },
  { pattern: /\bfarinha de rosca\b/, head: 'farinha', mustInclude: ['rosca'] },
  { pattern: /\bfarinha de aveia\b|\baveia\b/, head: 'aveia', prefer: ['flocos'] },
  { pattern: /\bamido de milho\b|\bmaisena\b/, head: 'amido', mustInclude: ['milho'] },
  { pattern: /\bfuba\b/, head: 'fuba', prefer: ['mimoso'] },
  { pattern: /\btapioca\b|\bgoma\b/, head: 'tapioca' },
  { pattern: /\btrigo para quibe\b|\btrigo para kibe\b/, head: 'trigo', prefer: ['quibe', 'grao'] },
  { pattern: /\bcacau\b/, head: 'cacau', prefer: ['po', 'cru'] },
  { pattern: /\bchocolate meio amargo\b|\bchocolate amargo\b/, head: 'chocolate', mustInclude: ['meio amargo'] },
  { pattern: /\bchocolate branco\b/, head: 'chocolate', mustInclude: ['branco'] },
  { pattern: /\bchocolate em po\b|\bachocolatado\b/, head: 'achocolatado', prefer: ['po'] },
  { pattern: /\bchocolate\b/, head: 'chocolate', prefer: ['ao leite', 'meio amargo'] },
  { pattern: /\bgema\b|\bgemas\b/, head: 'ovo', mustInclude: ['gema'] },
  { pattern: /\bclara\b|\bclaras\b/, head: 'ovo', mustInclude: ['clara'] },
  { pattern: /\bovo\b|\bovos\b/, head: 'ovo', mustInclude: ['galinha', 'inteiro'] },
  { pattern: /\bqueijo parmesao\b|\bparmesao\b/, head: 'queijo', mustInclude: ['parmesao'] },
  { pattern: /\bqueijo mussarela\b|\bmussarela\b|\bmucarela\b/, head: 'queijo', mustInclude: ['mussarela'] },
  { pattern: /\bqueijo minas\b/, head: 'queijo', mustInclude: ['minas'] },
  { pattern: /\bqueijo prato\b/, head: 'queijo', mustInclude: ['prato'] },
  { pattern: /\bricota\b/, head: 'queijo', mustInclude: ['ricota'] },
  { pattern: /\bqueijo\b/, head: 'queijo', prefer: ['mussarela', 'prato', 'minas'] },
  { pattern: /\bcarne moida\b|\bpatinho\b|\bacem\b|\bpaleta\b|\balcatra\b|\bcontrafile\b|\bfile mignon\b|\bpicanha\b|\bcarne bovina\b|\bcarne\b/, head: 'carne', mustInclude: ['bovina'] },
  { pattern: /\bpeito de frango\b/, head: 'frango', mustInclude: ['peito'] },
  { pattern: /\bcoxa de frango\b|\bsobrecoxa\b/, head: 'frango', mustInclude: ['coxa'] },
  { pattern: /\bfrango\b/, head: 'frango', prefer: ['peito', 'cru'] },
  { pattern: /\bbacon\b|\btoucinho\b/, head: 'toucinho' },
  { pattern: /\bpresunto\b/, head: 'presunto' },
  { pattern: /\blinguica\b|\bcalabresa\b/, head: 'linguica' },
  { pattern: /\blombo\b|\bpernil\b|\bbisteca\b|\bporco\b|\bsuina\b/, head: 'porco' },
  { pattern: /\bcamarao\b/, head: 'camarao' },
  { pattern: /\bsalmao\b/, head: 'salmao' },
  { pattern: /\batum\b/, head: 'atum' },
  { pattern: /\bsardinha\b/, head: 'sardinha' },
  { pattern: /\bbacalhau\b/, head: 'bacalhau' },
  { pattern: /\bpeixe\b|\btilapia\b|\bmerluza\b|\bpescada\b|\bsiri\b|\bcaranguejo\b/, head: 'pescada', prefer: ['file', 'cru'] },
  { pattern: /\bextrato de tomate\b/, head: 'tomate', mustInclude: ['extrato'] },
  { pattern: /\bmolho de tomate\b/, head: 'tomate', mustInclude: ['molho'] },
  { pattern: /\btomate\b/, head: 'tomate', prefer: ['cru'] },
  { pattern: /\bcebola\b/, head: 'cebola', prefer: ['crua'] },
  { pattern: /\balho\b/, head: 'alho', prefer: ['cru'] },
  { pattern: /\bpimentao\b/, head: 'pimentao' },
  { pattern: /\bcenoura\b/, head: 'cenoura', prefer: ['crua'] },
  { pattern: /\bbatata doce\b/, head: 'batata', mustInclude: ['doce'] },
  { pattern: /\bbatata\b/, head: 'batata', mustInclude: ['inglesa'] },
  { pattern: /\bmandioca\b|\bmacaxeira\b|\baipim\b/, head: 'mandioca' },
  { pattern: /\babobora\b|\bmoranga\b/, head: 'abobora' },
  { pattern: /\babobrinha\b/, head: 'abobrinha' },
  { pattern: /\bberinjela\b/, head: 'berinjela' },
  { pattern: /\bbrocolis\b/, head: 'brocolis' },
  { pattern: /\bcouve flor\b/, head: 'couve-flor' },
  { pattern: /\bcouve\b/, head: 'couve' },
  { pattern: /\bespinafre\b/, head: 'espinafre' },
  { pattern: /\balface\b/, head: 'alface' },
  { pattern: /\bmilho verde\b|\bmilho\b/, head: 'milho', prefer: ['verde'] },
  { pattern: /\bervilha\b/, head: 'ervilha' },
  { pattern: /\bpalmito\b/, head: 'palmito' },
  { pattern: /\bazeitona\b/, head: 'azeitona' },
  { pattern: /\barroz integral\b/, head: 'arroz', mustInclude: ['integral'] },
  { pattern: /\barroz\b/, head: 'arroz', prefer: ['tipo 1', 'cru'] },
  { pattern: /\bfeijao\b/, head: 'feijao' },
  { pattern: /\bmacarrao\b|\bespaguete\b|\bpenne\b|\bfusilli\b|\bmassa\b/, head: 'macarrao', prefer: ['trigo', 'cru'] },
  { pattern: /\bpao de forma\b/, head: 'pao', mustInclude: ['forma'] },
  { pattern: /\bpao frances\b|\bpao\b/, head: 'pao', prefer: ['frances', 'trigo'] },
  { pattern: /\bbanana\b/, head: 'banana', prefer: ['prata', 'nanica'] },
  { pattern: /\bmorango\b/, head: 'morango' },
  { pattern: /\bmaca\b/, head: 'maca' },
  { pattern: /\blimao\b/, head: 'limao' },
  { pattern: /\blaranja\b/, head: 'laranja' },
  { pattern: /\babacaxi\b/, head: 'abacaxi' },
  { pattern: /\bmanga\b/, head: 'manga' },
  { pattern: /\bmaracuja\b/, head: 'maracuja' },
  { pattern: /\buva\b/, head: 'uva' },
  { pattern: /\bmamao\b/, head: 'mamao' },
  { pattern: /\babacate\b/, head: 'abacate' },
  { pattern: /\bcoco ralado\b|\bcoco\b/, head: 'coco' },
  { pattern: /\bnoz\b|\bnozes\b/, head: 'castanha', prefer: ['para', 'caju'] },
  { pattern: /\bcastanha\b/, head: 'castanha' },
  { pattern: /\bamendoim\b/, head: 'amendoim' },
  { pattern: /\bamendoa\b|\bamendoas\b/, head: 'amendoa' },
  { pattern: /\bmel\b/, head: 'mel', prefer: ['abelha'] },
  { pattern: /\bmaionese\b/, head: 'maionese' },
  { pattern: /\bshoyu\b|\bmolho de soja\b/, head: 'shoyu' },
  { pattern: /\bgengibre\b/, head: 'gengibre' },
  { pattern: /\bcafe\b/, head: 'cafe' },
  { pattern: /\bwhey\b/, head: 'whey' },
];

export function normalizeCatalogText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[º°]/g, '')
    .replace(/[^\w\s/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function classifyCatalogRecipe(
  title: string,
  ingredients: string[]
): CatalogRecipeCategory {
  const normTitle = normalizeCatalogText(title);
  const sampleText = `${normTitle} ${normalizeCatalogText(ingredients.slice(0, 6).join(' '))}`;

  if (
    /\b(suco|vitamina|smoothie|shake|cha\b|cafe|capuccino|cappuccino|drink|coquetel|caipirinha|limonada|batida|chocolate quente|molho|vinagrete|pesto|maionese|ketchup|calda)\b/.test(
      normTitle
    )
  ) {
    return 'Bebidas & Molhos';
  }

  if (
    /\b(bolo|torta doce|brownie|pudim|mousse|brigadeiro|beijinho|bombom|trufa|cookie|biscoito doce|sobremesa|sorvete|pave|cheesecake|geleia|doce de|cocada|manjar|flan|quindim|churros|cupcake|rocambole doce|muffin doce|taca|compota|palha italiana|alfajor|merengue|suspiro|gelatina|arroz doce|canjica|curau|pamonha doce|banoffee)\b/.test(
      normTitle
    )
  ) {
    return 'Sobremesas & Doces';
  }

  if (
    /\b(panqueca|omelete|tapioca|crepioca|mingau|granola|waffle|pao de queijo|pao caseiro|pao integral|torrada|ovos mexidos|cafe da manha|iogurte|overnight|croissant|brioche|broa|cuscuz)\b/.test(
      normTitle
    )
  ) {
    return 'Café da Manhã';
  }

  if (
    /\b(salgado|coxinha|empada|empadinha|pastel|esfiha|enroladinho|sanduiche|hamburguer|hamburquibe|quibe|kibe|wrap|pizza|torta salgada|quiche|bolinho|croquete|pate|bruschetta|canape|petisco|aperitivo|chips|biscoito salgado|calzone|foccacia|focaccia|pao recheado)\b/.test(
      normTitle
    )
  ) {
    return 'Lanches & Salgados';
  }

  if (
    /\b(frango|carne|peixe|camarao|salmao|bacalhau|atum|sardinha|porco|lombo|costela|picanha|alcatra|file|bife|paleta|feijoada|strogonoff|estrogonofe|arroz|risoto|paella|macarrao|lasanha|nhoque|espaguete|rondelli|canelone|sopa|caldo|creme de|salada|escondidinho|moqueca|bobó|bobo|vatapa|farofa|pure|assado|assada|grelhado|grelhada|gratinado|gratinada|ensopado|cozido|feijao|lentilha|grao de bico|polenta|siri|polvo|lula|marisco|cordeiro|peru|chester|pato)\b/.test(
      normTitle
    )
  ) {
    return 'Almoço & Jantar';
  }

  // Heurística secundária pelos ingredientes
  if (/\b(leite condensado|chocolate meio amargo|acucar|chantilly)\b/.test(sampleText)) {
    return 'Sobremesas & Doces';
  }
  if (/\b(frango|carne|peixe|arroz|macarrao|feijao|alho|cebola)\b/.test(sampleText)) {
    return 'Almoço & Jantar';
  }

  return 'Outros';
}

export async function loadAfroditeCatalog(): Promise<IndexedCatalogEntry[]> {
  if (cachedIndexedCatalog) {
    return cachedIndexedCatalog;
  }
  if (catalogLoadPromise) {
    return catalogLoadPromise;
  }

  catalogLoadPromise = (async () => {
    const res = await fetch(CATALOG_URL);
    if (!res.ok) {
      throw new Error(`Falha ao carregar catálogo de receitas (${res.status}).`);
    }
    const rawList: RawAfroditeRecipe[] = await res.json();
    const indexed: IndexedCatalogEntry[] = rawList
      .filter((item) => item && typeof item.titulo === 'string' && item.titulo.trim().length > 0)
      .map((raw) => {
        const ingredients = Array.isArray(raw.ingredientes) ? raw.ingredientes : [];
        return {
          raw,
          normTitle: normalizeCatalogText(raw.titulo),
          normIngredientsJoined: normalizeCatalogText(ingredients.join(' ')),
          category: classifyCatalogRecipe(raw.titulo, ingredients),
        };
      });

    cachedIndexedCatalog = indexed;
    return indexed;
  })();

  try {
    return await catalogLoadPromise;
  } catch (err) {
    catalogLoadPromise = null;
    throw err;
  }
}

export function buildTacoFoodSearchIndex(
  allFoods: NutritionFoodItem[]
): TacoFoodSearchIndex {
  const signature = `${allFoods.length}-${allFoods[0]?.id || 'empty'}-${
    allFoods[allFoods.length - 1]?.id || 'empty'
  }`;

  const entries: TacoSearchEntry[] = [];
  const byFirstHeadToken = new Map<string, TacoSearchEntry[]>();
  const allFoodsById = new Map<string, NutritionFoodItem>();

  for (const food of allFoods) {
    if (!food?.name) continue;
    allFoodsById.set(food.id, food);

    const normFull = normalizeCatalogText(food.name);
    const rawHead = food.name.split(',')[0] || food.name;
    const normHead = normalizeCatalogText(rawHead);
    const headTokens = normHead
      .split(' ')
      .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
    const fullTokens = normFull
      .split(' ')
      .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
    const allTokens = new Set<string>(fullTokens);

    const firstHead = headTokens[0] || normHead.split(' ')[0] || '';
    const isTaco = food.origin === 'taco' || food.id.startsWith('taco-');
    const isRawOrPlain =
      /\b(cru|crua|natural|integral|refinado|cristal|sem sal|extra virgem|po)\b/.test(
        normFull
      );
    const isPreparedDish = PREPARED_DISH_HEADS.has(firstHead);

    const entry: TacoSearchEntry = {
      food,
      normFull,
      normHead,
      headTokens,
      allTokens,
      isTaco,
      isRawOrPlain,
      isPreparedDish,
    };

    entries.push(entry);

    if (firstHead) {
      const bucket = byFirstHeadToken.get(firstHead) || [];
      bucket.push(entry);
      byFirstHeadToken.set(firstHead, bucket);
    }
  }

  return {
    signature,
    entries,
    byFirstHeadToken,
    allFoodsById,
  };
}

function isSectionHeaderLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (trimmed.length > 42) return false;
  if (/\d/.test(trimmed)) return false;
  const upperRatio =
    trimmed.replace(/[^A-ZÀ-Ú]/g, '').length /
    Math.max(1, trimmed.replace(/[^A-Za-zÀ-ú]/g, '').length);
  if (upperRatio >= 0.85 && trimmed.length >= 4) return true;
  if (
    /^(massa|recheio|cobertura|molho|calda|montagem|decoracao|finalizacao|tempero|marinada|base|creme|farofa|ganache|acompanhamento)s?:?$/i.test(
      normalizeCatalogText(trimmed)
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Quebra linhas de ingredientes que vieram coladas no arquivo JSON original
 * (ex: "2 colheres (sopa) de azeite1 colher (sopa) de alho100g de cebola").
 */
export function expandIngredientLines(rawLines: string[]): string[] {
  const result: string[] = [];

  for (const rawLine of rawLines) {
    if (!rawLine || typeof rawLine !== 'string') continue;
    const cleaned = rawLine
      .replace(/\r/g, '\n')
      .replace(/\u00a0/g, ' ')
      .trim();

    if (!cleaned) continue;

    // 1. Separar por quebras de linha existentes
    const subLines = cleaned.split('\n');
    for (const sub of subLines) {
      let s = sub.trim();
      if (!s) continue;

      // 2. Inserir separador onde uma palavra/letra/parêntese cola diretamente num número ou fração de novo ingrediente
      // Ex: "azeite1 colher", "picada500g", "gostoSal a gosto", "(5g)1 colher", "cubosSal"
      s = s
        .replace(/([a-zà-ú)])(?=\d+(?:[.,/⁄]\d+)?\s*(?:g\b|kg\b|ml\b|l\b|colher|x[ií]cara|copo|dente|fatia|ovo|lata|vidro|caixa|pacote|envelope|ramo|folha|pitada|unidade|fil[eé]|bife|banana|tomate|cebola|lim[aã]o|laranja|p[aã]o|pimenta|cereja|azeitona|concha|tablete|sache|sach[eê]|ma[cç]o|litro))/gi, '$1\n')
        .replace(/([a-zà-ú)])(?=[½¼¾⅓⅔])/g, '$1\n')
        .replace(/(a gosto|picad[oa]s?|ralad[oa]s?|mo[ií]d[oa]s?|espremid[oa]s?|fervente|em cubos|sem pele|sem semente|debulhado)(?=[A-ZÀ-Ú][a-zà-ú])/g, '$1\n')
        .replace(/(\(\s*\d+[^)]*\))(?=[A-ZÀ-Ú0-9½¼¾])/g, '$1\n');

      const splitParts = s
        .split('\n')
        .map((p) => p.replace(/^[-•*–—\s]+/, '').trim())
        .filter(Boolean);

      for (const part of splitParts) {
        if (!isSectionHeaderLine(part)) {
          result.push(part);
        }
      }
    }
  }

  return result;
}

function parseLeadingNumber(text: string): { value: number; rest: string } {
  const normalized = text
    .replace(/⁄/g, '/')
    .replace(/½/g, ' 1/2 ')
    .replace(/¼/g, ' 1/4 ')
    .replace(/¾/g, ' 3/4 ')
    .replace(/⅓/g, ' 1/3 ')
    .replace(/⅔/g, ' 2/3 ')
    .replace(/\s+/g, ' ')
    .trim();

  // Range: "6 a 8 fatias"
  const rangeMatch = normalized.match(/^(\d+(?:[.,]\d+)?)\s*(?:a|-)\s*(\d+(?:[.,]\d+)?)\b\s*(.*)$/i);
  if (rangeMatch) {
    const a = parseFloat(rangeMatch[1].replace(',', '.'));
    const b = parseFloat(rangeMatch[2].replace(',', '.'));
    if (Number.isFinite(a) && Number.isFinite(b)) {
      return { value: (a + b) / 2, rest: rangeMatch[3].trim() };
    }
  }

  // Número misto: "1 1/2 xícara"
  const mixedMatch = normalized.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)\b\s*(.*)$/);
  if (mixedMatch) {
    const whole = parseInt(mixedMatch[1], 10);
    const num = parseInt(mixedMatch[2], 10);
    const den = parseInt(mixedMatch[3], 10);
    if (den > 0) {
      return { value: whole + num / den, rest: mixedMatch[4].trim() };
    }
  }

  // Fração simples: "1/2 xícara"
  const fracMatch = normalized.match(/^(\d+)\s*\/\s*(\d+)\b\s*(.*)$/);
  if (fracMatch) {
    const num = parseInt(fracMatch[1], 10);
    const den = parseInt(fracMatch[2], 10);
    if (den > 0) {
      return { value: num / den, rest: fracMatch[3].trim() };
    }
  }

  // Número decimal ou inteiro (incluindo colado na unidade: "250g", "20ml", "1,5kg")
  const numMatch = normalized.match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/);
  if (numMatch) {
    const val = parseFloat(numMatch[1].replace(',', '.'));
    if (Number.isFinite(val)) {
      return { value: val, rest: numMatch[2].trim() };
    }
  }

  // Palavras numéricas no início
  const wordMatch = normalized.match(/^(mei[oa]|uma?|duas|dois|tr[eê]s|quatro)\b\s*(.*)$/i);
  if (wordMatch) {
    const w = normalizeCatalogText(wordMatch[1]);
    const map: Record<string, number> = {
      meio: 0.5,
      meia: 0.5,
      um: 1,
      uma: 1,
      dois: 2,
      duas: 2,
      tres: 3,
      quatro: 4,
    };
    return { value: map[w] ?? 1, rest: wordMatch[2].trim() };
  }

  return { value: 1, rest: normalized };
}

function extractParentheticalExplicitGrams(
  originalText: string,
  qty: number
): number | null {
  // Ex: "(aproximadamente 120g cada)" -> qty * 120
  const eachMatch = originalText.match(
    /\([^)]*?(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l)\s*cada[^)]*\)/i
  );
  if (eachMatch) {
    const num = parseFloat(eachMatch[1].replace(',', '.'));
    const unit = eachMatch[2].toLowerCase();
    const mult = unit === 'kg' || unit === 'l' ? 1000 : 1;
    return Math.round(num * mult * Math.max(1, qty));
  }

  // Ex: "(+/- 3kg no total)" ou "(45g)"
  const totalMatch = originalText.match(
    /\([^)]*?(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l)\b[^)]*\)/i
  );
  if (totalMatch) {
    const num = parseFloat(totalMatch[1].replace(',', '.'));
    const unit = totalMatch[2].toLowerCase();
    const mult = unit === 'kg' || unit === 'l' ? 1000 : 1;
    return Math.round(num * mult);
  }

  return null;
}

function estimateUnitGrams(
  unitType: string,
  normIngredient: string,
  matchedFood?: NutritionFoodItem
): number {
  const isLiquidIngredient =
    /\b(leite|agua|suco|oleo|azeite|creme de leite|vinho|vodca|vodka|caldo|iogurte|mel|molho|vinagre|shoyu|cafe|cha)\b/.test(
      normIngredient
    );

  switch (unitType) {
    case 'kg':
    case 'l':
      return 1000;
    case 'g':
    case 'ml':
      return 1;
    case 'xicara':
      if (/\b(farinha|fuba|cacau|amido|aveia|coco)\b/.test(normIngredient)) return 120;
      if (/\b(acucar|arroz|feijao|trigo)\b/.test(normIngredient)) return 180;
      if (/\b(queijo|tomate|cebola|hortela|salsinha|folha)\b/.test(normIngredient)) return 100;
      return isLiquidIngredient ? 240 : 150;
    case 'copo':
      return isLiquidIngredient ? 200 : 160;
    case 'colher_sopa':
      if (/\b(azeite|oleo|manteiga|margarina|acucar|mel|requeijao|maionese)\b/.test(normIngredient)) {
        return 14;
      }
      if (/\b(farinha|cacau|aveia|amido|queijo)\b/.test(normIngredient)) return 12;
      return 15;
    case 'colher_sobremesa':
      return 10;
    case 'colher_cha':
      return 5;
    case 'colher_cafe':
      return 2.5;
    case 'lata':
      if (/\bleite condensado\b/.test(normIngredient)) return 395;
      if (/\bcreme de leite\b/.test(normIngredient)) return 300;
      if (/\b(milho|ervilha|atum|sardinha)\b/.test(normIngredient)) return 170;
      return 340;
    case 'caixa':
      if (/\bcreme de leite\b/.test(normIngredient)) return 200;
      if (/\bleite condensado\b/.test(normIngredient)) return 395;
      return 200;
    case 'vidro':
      if (/\bleite de coco\b/.test(normIngredient)) return 200;
      return 250;
    case 'pacote':
      if (/\b(queijo|parmesao|coco)\b/.test(normIngredient)) return 50;
      if (/\bmacarrao\b/.test(normIngredient)) return 500;
      return 100;
    case 'envelope':
      return 12;
    case 'tablete':
      return 100;
    case 'dente':
      return 5;
    case 'fatia':
      if (/\bqueijo\b/.test(normIngredient)) return 20;
      if (/\b(presunto|peito de peru|bacon)\b/.test(normIngredient)) return 20;
      if (/\bpao\b/.test(normIngredient)) return 25;
      return 30;
    case 'file':
    case 'bife':
    case 'posta':
      return 130;
    case 'pitada':
    case 'ramo':
    case 'folha':
      return 2;
    case 'maco':
      return 40;
    case 'concha':
      return 120;
    case 'a_gosto':
      return 3;
    case 'unidade':
    default: {
      if (/\b(ovo|ovos)\b/.test(normIngredient)) return 50;
      if (/\b(gema|gemas)\b/.test(normIngredient)) return 18;
      if (/\b(clara|claras)\b/.test(normIngredient)) return 32;
      if (/\bbanana\b/.test(normIngredient)) return 90;
      if (/\btomate\b/.test(normIngredient)) return 120;
      if (/\bcebola\b/.test(normIngredient)) return 110;
      if (/\bpimentao\b/.test(normIngredient)) return 130;
      if (/\bcenoura\b/.test(normIngredient)) return 110;
      if (/\bbatata\b/.test(normIngredient)) return 150;
      if (/\blimao\b/.test(normIngredient)) return 60;
      if (/\blaranja\b/.test(normIngredient)) return 160;
      if (/\bmaca\b/.test(normIngredient)) return 140;
      if (/\babacate\b/.test(normIngredient)) return 250;
      if (/\babacaxi\b/.test(normIngredient)) return 700;
      if (/\bmorango\b/.test(normIngredient)) return 15;
      if (/\bcereja\b/.test(normIngredient)) return 8;
      if (/\bazeitona\b/.test(normIngredient)) return 5;
      if (/\bpimenta\b/.test(normIngredient)) return 10;
      if (/\bpao\b/.test(normIngredient)) return 50;
      if (/\bpeito de frango\b/.test(normIngredient)) return 220;

      // Se houver medida de referência na POF para o alimento, aproveitar!
      const refMeasure = matchedFood?.measures?.find(
        (m) =>
          m.isReferenceMeasure &&
          m.grams >= 10 &&
          m.grams <= 300 &&
          !/grama|quilo|ml/i.test(m.unitName)
      );
      if (refMeasure) return refMeasure.grams;

      return 60;
    }
  }
}

function parseUnitAndIngredientName(restAfterNumber: string): {
  unitType: string;
  unitLabel: string;
  ingredientName: string;
} {
  const s = restAfterNumber.trim();
  const unitRules: { regex: RegExp; type: string; label: string }[] = [
    { regex: /^(kg|quilos?|kilos?)\b\s*(?:de\s+)?(.*)$/i, type: 'kg', label: 'kg' },
    { regex: /^(g|gr|gramas?)\b\s*(?:de\s+)?(.*)$/i, type: 'g', label: 'g' },
    { regex: /^(ml|mililitros?)\b\s*(?:de\s+)?(.*)$/i, type: 'ml', label: 'ml' },
    { regex: /^(l|litros?)\b\s*(?:de\s+)?(.*)$/i, type: 'l', label: 'L' },
    {
      regex: /^colher(?:es)?\s*(?:\(\s*sopa\s*\)|de\s+sopa)\b\s*(?:de\s+)?(.*)$/i,
      type: 'colher_sopa',
      label: 'colher(es) de sopa',
    },
    {
      regex: /^colher(?:es)?\s*(?:\(\s*sobremesa\s*\)|de\s+sobremesa)\b\s*(?:de\s+)?(.*)$/i,
      type: 'colher_sobremesa',
      label: 'colher(es) de sobremesa',
    },
    {
      regex: /^colher(?:es)?\s*(?:\(\s*ch[aá]\s*\)|de\s+ch[aá])\b\s*(?:de\s+)?(.*)$/i,
      type: 'colher_cha',
      label: 'colher(es) de chá',
    },
    {
      regex: /^colher(?:es)?\s*(?:\(\s*caf[eé]\s*\)|de\s+caf[eé])\b\s*(?:de\s+)?(.*)$/i,
      type: 'colher_cafe',
      label: 'colher(es) de café',
    },
    {
      regex: /^colher(?:es)?\b\s*(?:de\s+)?(.*)$/i,
      type: 'colher_sopa',
      label: 'colher(es)',
    },
    {
      regex: /^x[ií]caras?\s*(?:\(\s*ch[aá]\s*\)|de\s+ch[aá])?\b\s*(?:de\s+)?(.*)$/i,
      type: 'xicara',
      label: 'xícara(s)',
    },
    {
      regex: /^copos?\s*(?:\(\s*americano\s*\)|americanos?)?\b\s*(?:de\s+)?(.*)$/i,
      type: 'copo',
      label: 'copo(s)',
    },
    { regex: /^latas?\b\s*(?:de\s+)?(.*)$/i, type: 'lata', label: 'lata(s)' },
    { regex: /^caix(?:a|inha)s?\b\s*(?:de\s+)?(.*)$/i, type: 'caixa', label: 'caixa(s)' },
    { regex: /^vidros?\b\s*(?:de\s+)?(.*)$/i, type: 'vidro', label: 'vidro(s)' },
    { regex: /^pacotes?\b\s*(?:de\s+)?(.*)$/i, type: 'pacote', label: 'pacote(s)' },
    { regex: /^(?:envelopes?|sach[eê]s?)\b\s*(?:de\s+)?(.*)$/i, type: 'envelope', label: 'envelope(s)' },
    { regex: /^tabletes?\b\s*(?:de\s+)?(.*)$/i, type: 'tablete', label: 'tablete(s)' },
    { regex: /^dentes?\b\s*(?:de\s+)?(.*)$/i, type: 'dente', label: 'dente(s)' },
    { regex: /^fatias?\b\s*(?:de\s+)?(.*)$/i, type: 'fatia', label: 'fatia(s)' },
    { regex: /^fil[eé]s?\b\s*(?:de\s+)?(.*)$/i, type: 'file', label: 'filé(s)' },
    { regex: /^bifes?\b\s*(?:de\s+)?(.*)$/i, type: 'bife', label: 'bife(s)' },
    { regex: /^postas?\b\s*(?:de\s+)?(.*)$/i, type: 'posta', label: 'posta(s)' },
    { regex: /^pitadas?\b\s*(?:de\s+)?(.*)$/i, type: 'pitada', label: 'pitada(s)' },
    { regex: /^ramos?\b\s*(?:de\s+)?(.*)$/i, type: 'ramo', label: 'ramo(s)' },
    { regex: /^folhas?\b\s*(?:de\s+)?(.*)$/i, type: 'folha', label: 'folha(s)' },
    { regex: /^ma[cç]os?\b\s*(?:de\s+)?(.*)$/i, type: 'maco', label: 'maço(s)' },
    { regex: /^conchas?\b\s*(?:de\s+)?(.*)$/i, type: 'concha', label: 'concha(s)' },
    { regex: /^unidades?\b\s*(?:de\s+)?(.*)$/i, type: 'unidade', label: 'unid.' },
  ];

  for (const rule of unitRules) {
    const m = s.match(rule.regex);
    if (m) {
      const remainder = (m[2] ?? m[1] ?? '').trim();
      return {
        unitType: rule.type,
        unitLabel: rule.label,
        ingredientName: remainder || s,
      };
    }
  }

  if (/\ba gosto\b/i.test(s)) {
    return {
      unitType: 'a_gosto',
      unitLabel: 'a gosto',
      ingredientName: s.replace(/\ba gosto\b/gi, '').trim(),
    };
  }

  return {
    unitType: 'unidade',
    unitLabel: 'unid.',
    ingredientName: s.replace(/^de\s+/i, '').trim(),
  };
}

function matchIngredientToTaco(
  cleanedIngredientName: string,
  index: TacoFoodSearchIndex
): NutritionFoodItem | undefined {
  const norm = normalizeCatalogText(cleanedIngredientName);
  if (!norm || norm.length < 2) return undefined;

  // 1. Verificar mapa de sinônimos culinários brasileiros de alta precisão
  for (const syn of CULINARY_TACO_SYNONYMS) {
    if (!syn.pattern.test(norm)) continue;
    const bucket = index.byFirstHeadToken.get(syn.head) || [];
    const pool = bucket.length > 0 ? bucket : index.entries;

    let best: TacoSearchEntry | undefined;
    let bestScore = -999;

    for (const entry of pool) {
      if (syn.head && entry.headTokens[0] !== syn.head && !entry.normHead.includes(syn.head)) {
        continue;
      }
      if (
        syn.mustInclude &&
        !syn.mustInclude.every((term) => entry.normFull.includes(term))
      ) {
        continue;
      }

      let score = 0;
      if (entry.isTaco) score += 45;
      if (entry.headTokens[0] === syn.head) score += 35;
      if (entry.isRawOrPlain) score += 12;
      if (entry.isPreparedDish && syn.head !== 'pao' && syn.head !== 'macarrao') {
        score -= 30;
      }
      if (syn.prefer) {
        syn.prefer.forEach((p, idx) => {
          if (entry.normFull.includes(p)) {
            score += 20 - idx * 4;
          }
        });
      }
      // Preferir descrições mais diretas/curtas quando empatado
      score -= Math.min(12, entry.normFull.length / 8);

      if (score > bestScore) {
        bestScore = score;
        best = entry;
      }
    }

    if (best) return best.food;
  }

  // 2. Busca lexical ponderada com prioridade forte para o substantivo principal (head) da TACO
  const tokens = norm
    .split(' ')
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
  if (tokens.length === 0) return undefined;

  // Coletar candidatos rápidos pelo primeiro token de head
  const candidateSet = new Set<TacoSearchEntry>();
  for (const tk of tokens) {
    const bucket = index.byFirstHeadToken.get(tk);
    if (bucket) {
      bucket.forEach((e) => candidateSet.add(e));
    }
    // Tentar singular simples (remover 's' final)
    if (tk.endsWith('s') && tk.length > 3) {
      const singularBucket = index.byFirstHeadToken.get(tk.slice(0, -1));
      if (singularBucket) {
        singularBucket.forEach((e) => candidateSet.add(e));
      }
    }
  }

  const candidates =
    candidateSet.size > 0 ? Array.from(candidateSet) : index.entries;

  let best: TacoSearchEntry | undefined;
  let bestScore = 0;

  for (const entry of candidates) {
    let score = 0;
    let matchedTokens = 0;

    for (let i = 0; i < tokens.length; i++) {
      const tk = tokens[i];
      const singular = tk.endsWith('s') && tk.length > 3 ? tk.slice(0, -1) : tk;

      if (entry.headTokens[0] === tk || entry.headTokens[0] === singular) {
        score += i === 0 ? 60 : 42;
        matchedTokens++;
      } else if (
        entry.headTokens.includes(tk) ||
        entry.headTokens.includes(singular)
      ) {
        score += 34;
        matchedTokens++;
      } else if (
        entry.allTokens.has(tk) ||
        entry.allTokens.has(singular)
      ) {
        score += 18;
        matchedTokens++;
      }
    }

    if (matchedTokens === 0) continue;

    if (entry.isTaco) score += 20;
    if (entry.isRawOrPlain) score += 8;
    if (entry.isPreparedDish && !PREPARED_DISH_HEADS.has(tokens[0])) {
      score -= 35;
    }

    if (score > bestScore && score >= 38) {
      bestScore = score;
      best = entry;
    }
  }

  return best?.food;
}

function estimateServingsFromRecipe(
  steps: string[],
  category: CatalogRecipeCategory,
  totalWeightG: number
): number {
  const joinedSteps = steps.join(' ');
  const yieldMatch = joinedSteps.match(
    /(?:rende|rendimento|serve|por[cç][oõ]es?)\s*:?\s*(?:de\s+)?(\d{1,2})\b/i
  );
  if (yieldMatch) {
    const parsed = parseInt(yieldMatch[1], 10);
    if (parsed >= 1 && parsed <= 30) return parsed;
  }

  const typicalServingG =
    category === 'Sobremesas & Doces'
      ? 100
      : category === 'Bebidas & Molhos'
      ? 200
      : category === 'Café da Manhã'
      ? 160
      : category === 'Lanches & Salgados'
      ? 140
      : 280;

  if (totalWeightG <= 0) return 2;
  return Math.max(1, Math.min(20, Math.round(totalWeightG / typicalServingG)));
}

function estimatePrepMinutes(steps: string[]): number {
  const joined = steps.join(' ');
  let totalMinutes = 0;

  const hoursMatch = joined.match(/(\d+)\s*hora/i);
  if (hoursMatch) {
    const h = parseInt(hoursMatch[1], 10);
    if (h >= 1 && h <= 4) totalMinutes += h * 60;
  }
  const minMatch = joined.match(/(\d{1,3})\s*minuto/i);
  if (minMatch) {
    const m = parseInt(minMatch[1], 10);
    if (m >= 1 && m <= 180) totalMinutes += m;
  }

  if (totalMinutes > 0) return Math.min(180, totalMinutes);
  return Math.max(10, Math.min(60, steps.length * 6));
}

export function calculateCatalogRecipeNutrition(
  entry: IndexedCatalogEntry,
  tacoIndex: TacoFoodSearchIndex
): CalculatedCatalogRecipe {
  if (calculationCacheSignature !== tacoIndex.signature) {
    calculationCache.clear();
    calculationCacheSignature = tacoIndex.signature;
  }

  const cached = calculationCache.get(entry.raw.id);
  if (cached) return cached;

  const rawLines = Array.isArray(entry.raw.ingredientes)
    ? entry.raw.ingredientes
    : [];
  const expandedLines = expandIngredientLines(rawLines);

  const parsedIngredients: ParsedCatalogIngredient[] = [];
  let matchedCount = 0;
  let evaluableCount = 0;

  expandedLines.forEach((line, idx) => {
    const { value: qty, rest } = parseLeadingNumber(line);
    const { unitType, unitLabel, ingredientName } = parseUnitAndIngredientName(rest);
    const cleanedDisplay = ingredientName
      .replace(/\([^)]*\)/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const normClean = normalizeCatalogText(cleanedDisplay || ingredientName);

    const isZeroCalSeasoning = ZERO_CAL_OR_SEASONING_PATTERNS.some((rx) =>
      rx.test(normClean)
    );

    if (isZeroCalSeasoning) {
      const explicitG = extractParentheticalExplicitGrams(line, qty);
      const gramsEst =
        explicitG ??
        Math.round(
          qty * estimateUnitGrams(unitType, normClean, undefined)
        );
      parsedIngredients.push({
        id: `${entry.raw.id}-ing-${idx}`,
        originalText: line,
        cleanedName: cleanedDisplay || line,
        quantity: Number(qty.toFixed(2)),
        unitLabel,
        gramsEstimated: Math.max(1, Math.min(3000, gramsEst)),
        status: 'zero_cal_or_seasoning',
        nutrients: { ...EMPTY_NUTRIENT_PROFILE },
      });
      return;
    }

    evaluableCount++;
    const matchedFood = matchIngredientToTaco(cleanedDisplay || line, tacoIndex);
    const explicitG = extractParentheticalExplicitGrams(line, qty);
    const perUnitG = estimateUnitGrams(unitType, normClean, matchedFood);
    const rawGrams = explicitG ?? qty * perUnitG;
    const gramsEstimated = Math.max(1, Math.min(5000, Math.round(rawGrams)));

    if (matchedFood) {
      matchedCount++;
      const nutrients = scaleNutrients(matchedFood.nutrientsPer100, gramsEstimated);
      parsedIngredients.push({
        id: `${entry.raw.id}-ing-${idx}`,
        originalText: line,
        cleanedName: cleanedDisplay || line,
        quantity: Number(qty.toFixed(2)),
        unitLabel,
        gramsEstimated,
        matchedFoodId: matchedFood.id,
        matchedFoodName: matchedFood.name,
        matchedOrigin: matchedFood.origin || (matchedFood.isCustom ? 'custom' : 'taco'),
        status: 'matched',
        nutrients,
      });
    } else {
      parsedIngredients.push({
        id: `${entry.raw.id}-ing-${idx}`,
        originalText: line,
        cleanedName: cleanedDisplay || line,
        quantity: Number(qty.toFixed(2)),
        unitLabel,
        gramsEstimated,
        status: 'unmatched',
        nutrients: { ...EMPTY_NUTRIENT_PROFILE },
      });
    }
  });

  const nutrientsTotal = sumNutrientProfiles(
    parsedIngredients.map((i) => i.nutrients)
  );

  // Peso total com base nos ingredientes mapeados + líquidos (água etc.)
  const totalWeightG = Math.max(
    50,
    Math.round(
      parsedIngredients.reduce((acc, item) => acc + item.gramsEstimated, 0)
    )
  );

  const steps = Array.isArray(entry.raw.modo_preparo)
    ? entry.raw.modo_preparo.filter((s) => typeof s === 'string' && s.trim().length > 0)
    : [];

  const estimatedServings = estimateServingsFromRecipe(
    steps,
    entry.category,
    totalWeightG
  );
  const servingWeightG = Math.max(30, Math.round(totalWeightG / estimatedServings));
  const nutrientsPerServing = scaleNutrients(
    nutrientsTotal,
    100 / estimatedServings
  );
  const nutrientsPer100g = scaleNutrients(
    nutrientsTotal,
    (100 / totalWeightG) * 100
  );

  const coveragePercent =
    evaluableCount > 0 ? Math.round((matchedCount / evaluableCount) * 100) : 100;

  const calculated: CalculatedCatalogRecipe = {
    id: entry.raw.id,
    title: entry.raw.titulo.trim(),
    category: entry.category,
    steps,
    parsedIngredients,
    totalWeightG,
    estimatedServings,
    servingWeightG,
    estimatedPrepMinutes: estimatePrepMinutes(steps),
    nutrientsTotal,
    nutrientsPerServing,
    nutrientsPer100g,
    matchedCount,
    evaluableCount,
    coveragePercent,
  };

  calculationCache.set(entry.raw.id, calculated);
  return calculated;
}

function mapCatalogCategoryToRecipeCategory(
  cat: CatalogRecipeCategory
): RecipeCategory {
  switch (cat) {
    case 'Café da Manhã':
      return 'Café da Manhã';
    case 'Almoço & Jantar':
      return 'Almoço & Jantar';
    case 'Lanches & Salgados':
      return 'Lanches & Pré/Pós-Treino';
    case 'Sobremesas & Doces':
      return 'Sobremesas Fit';
    case 'Bebidas & Molhos':
      return 'Bebidas & Smoothies';
    default:
      return 'Outros';
  }
}

export function convertCatalogRecipeToPersonalRecipe(
  calc: CalculatedCatalogRecipe,
  customServings?: number
): NutritionRecipe {
  const servings = Math.max(1, Math.min(30, customServings ?? calc.estimatedServings));
  const servingWeightG = Math.max(25, Math.round(calc.totalWeightG / servings));
  const nutrientsPerServing = scaleNutrients(calc.nutrientsTotal, 100 / servings);

  const ingredients: NutritionRecipeIngredient[] = calc.parsedIngredients.map(
    (ing, idx) => ({
      id: `cat-ing-${calc.id}-${idx}`,
      foodId: ing.matchedFoodId || `catalog-raw-${idx}`,
      foodName: ing.matchedFoodName || ing.cleanedName,
      measureId: 'std-grama',
      measureLabel: ing.unitLabel || 'g',
      quantity: ing.quantity,
      gramsEquivalent: ing.gramsEstimated,
      nutrients: ing.nutrients,
    })
  );

  const instructionsText =
    calc.steps.length > 0
      ? calc.steps.join('\n')
      : 'Prepare os ingredientes conforme orientação culinária.';

  return {
    id: `rec-catalog-${calc.id}-${Date.now().toString(36)}`,
    name: calc.title,
    category: mapCatalogCategoryToRecipeCategory(calc.category),
    servings,
    servingWeightG,
    prepTimeMinutes: calc.estimatedPrepMinutes,
    instructions: instructionsText,
    ingredients,
    nutrientsPerServing,
    nutrientsTotal: calc.nutrientsTotal,
    isSystemDefault: false,
    createdAt: new Date().toISOString(),
  };
}
