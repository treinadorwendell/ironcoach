'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  NutrientProfile,
  NutritionFoodItem,
  NutritionRecipe,
} from '@/types';
import { scaleNutrients } from '@/lib/nutritionEngine';
import {
  buildTacoFoodSearchIndex,
  calculateCatalogRecipeNutrition,
  CalculatedCatalogRecipe,
  CATALOG_RECIPE_CATEGORIES,
  CatalogRecipeCategory,
  convertCatalogRecipeToPersonalRecipe,
  IndexedCatalogEntry,
  loadAfroditeCatalog,
  normalizeCatalogText,
} from '@/lib/recipeCatalogEngine';
import {
  AlertCircle,
  BookOpen,
  Check,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  CopyPlus,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';

interface RecipeCatalogBrowserProps {
  allFoods: NutritionFoodItem[];
  existingPersonalRecipeNames?: string[];
  onCopyToPersonalRecipes?: (recipe: NutritionRecipe) => void;
  mode?: 'browse' | 'diet_picker';
  mealName?: string;
  onSelectForMeal?: (
    calc: CalculatedCatalogRecipe,
    portionsToInsert: number,
    customRecipeServings: number
  ) => void;
}

type CategoryFilter = 'Todas' | CatalogRecipeCategory;
type NutritionDisplayMode = 'porcao' | '100g' | 'total';

function fmtNum(val: number, decimals = 1): string {
  if (!Number.isFinite(val)) return '0';
  const rounded = Number(val.toFixed(decimals));
  return rounded.toLocaleString('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  });
}

export const RecipeCatalogBrowser: React.FC<RecipeCatalogBrowserProps> = ({
  allFoods,
  existingPersonalRecipeNames = [],
  onCopyToPersonalRecipes,
  mode = 'browse',
  mealName,
  onSelectForMeal,
}) => {
  const isDietPicker = mode === 'diet_picker';
  const pageSize = isDietPicker ? 12 : 24;

  const [catalog, setCatalog] = useState<IndexedCatalogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [rawSearch, setRawSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>('Todas');
  const [page, setPage] = useState(1);

  const [selectedEntry, setSelectedEntry] = useState<IndexedCatalogEntry | null>(null);
  const [nutritionMode, setNutritionMode] = useState<NutritionDisplayMode>('porcao');
  const [customServings, setCustomServings] = useState<number>(4);
  const [mealPortionsInput, setMealPortionsInput] = useState<string>('1');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Lazy-load do catálogo de 8.183 receitas em memória (nunca persiste no localStorage/Firestore)
  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);

    loadAfroditeCatalog()
      .then((entries) => {
        if (!active) return;
        setCatalog(entries);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Não foi possível carregar o catálogo de receitas.'
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadNonce]);

  // Debounce da busca para manter digitação instantânea sobre 8.183 itens
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(rawSearch);
      setPage(1);
    }, 180);
    return () => clearTimeout(timer);
  }, [rawSearch]);

  // Índice rápido de alimentos TACO/POF em memória
  const tacoIndex = useMemo(() => buildTacoFoodSearchIndex(allFoods), [allFoods]);

  // Conjunto normalizado dos nomes já existentes em "Minhas Receitas"
  const personalNamesSet = useMemo(() => {
    const set = new Set<string>();
    for (const name of existingPersonalRecipeNames) {
      if (name) set.add(normalizeCatalogText(name));
    }
    return set;
  }, [existingPersonalRecipeNames]);

  // Filtro textual (título + ingredientes) para calcular contagens por categoria
  const searchMatchedEntries = useMemo(() => {
    const normQuery = normalizeCatalogText(debouncedSearch);
    if (!normQuery) return catalog;

    const tokens = normQuery.split(' ').filter((t) => t.length >= 2);
    if (tokens.length === 0) return catalog;

    return catalog.filter((entry) =>
      tokens.every(
        (tok) =>
          entry.normTitle.includes(tok) ||
          entry.normIngredientsJoined.includes(tok)
      )
    );
  }, [catalog, debouncedSearch]);

  // Contagem por categoria refletindo a busca atual
  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryFilter, number> = {
      Todas: searchMatchedEntries.length,
      'Café da Manhã': 0,
      'Almoço & Jantar': 0,
      'Lanches & Salgados': 0,
      'Sobremesas & Doces': 0,
      'Bebidas & Molhos': 0,
      Outros: 0,
    };
    for (const entry of searchMatchedEntries) {
      counts[entry.category] = (counts[entry.category] || 0) + 1;
    }
    return counts;
  }, [searchMatchedEntries]);

  // Lista filtrada final (busca + categoria)
  const filteredEntries = useMemo(() => {
    if (selectedCategory === 'Todas') return searchMatchedEntries;
    return searchMatchedEntries.filter((e) => e.category === selectedCategory);
  }, [searchMatchedEntries, selectedCategory]);

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / pageSize));
  const safePage = Math.min(page, totalPages);

  // Fatia da página atual
  const pageEntries = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredEntries.slice(start, start + pageSize);
  }, [filteredEntries, safePage, pageSize]);

  // Calcula dados nutricionais via TACO sob demanda apenas para a página visível
  const calculatedPageItems = useMemo(() => {
    return pageEntries.map((entry) => ({
      entry,
      calc: calculateCatalogRecipeNutrition(entry, tacoIndex),
    }));
  }, [pageEntries, tacoIndex]);

  // Receita aberta no modal de detalhes
  const selectedCalc: CalculatedCatalogRecipe | null = useMemo(() => {
    if (!selectedEntry) return null;
    return calculateCatalogRecipeNutrition(selectedEntry, tacoIndex);
  }, [selectedEntry, tacoIndex]);

  const openRecipeDetail = (entry: IndexedCatalogEntry, calc: CalculatedCatalogRecipe) => {
    setSelectedEntry(entry);
    setCustomServings(calc.estimatedServings);
    setMealPortionsInput('1');
    setNutritionMode('porcao');
    setCopiedId(null);
  };

  const closeRecipeDetail = () => {
    setSelectedEntry(null);
    setCopiedId(null);
  };

  // Macros exibidos no modal conforme o modo selecionado e porções ajustadas
  const activeModalNutrients: NutrientProfile | null = useMemo(() => {
    if (!selectedCalc) return null;
    if (nutritionMode === 'total') return selectedCalc.nutrientsTotal;
    if (nutritionMode === '100g') return selectedCalc.nutrientsPer100g;
    const servings = Math.max(1, Math.min(30, customServings));
    return scaleNutrients(selectedCalc.nutrientsTotal, 100 / servings);
  }, [selectedCalc, nutritionMode, customServings]);

  const activeServingWeightG = useMemo(() => {
    if (!selectedCalc) return 0;
    const servings = Math.max(1, Math.min(30, customServings));
    return Math.max(25, Math.round(selectedCalc.totalWeightG / servings));
  }, [selectedCalc, customServings]);

  const parsedMealPortions = Math.max(
    0.25,
    Math.min(10, parseFloat(mealPortionsInput.replace(',', '.')) || 1)
  );

  const mealInsertionPreview = useMemo(() => {
    if (!selectedCalc) return null;
    const servings = Math.max(1, Math.min(30, customServings));
    const perServing = scaleNutrients(selectedCalc.nutrientsTotal, 100 / servings);
    const totalForMeal = scaleNutrients(perServing, parsedMealPortions * 100);
    const grams = Math.round(parsedMealPortions * activeServingWeightG);
    return { nutrients: totalForMeal, grams };
  }, [selectedCalc, customServings, parsedMealPortions, activeServingWeightG]);

  const handleCopyRecipe = (calc: CalculatedCatalogRecipe) => {
    if (!onCopyToPersonalRecipes) return;
    const converted = convertCatalogRecipeToPersonalRecipe(calc, customServings);
    onCopyToPersonalRecipes(converted);
    setCopiedId(calc.id);
  };

  const handleConfirmSelectForMeal = (
    calc: CalculatedCatalogRecipe,
    portions: number,
    recipeServings: number
  ) => {
    if (!onSelectForMeal) return;
    onSelectForMeal(calc, portions, recipeServings);
    closeRecipeDetail();
  };

  if (loading) {
    return (
      <div className="p-6 sm:p-8 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col items-center justify-center text-center gap-3">
        <Loader2 className="w-6 h-6 text-emerald-400 animate-spin" />
        <div>
          <p className="text-xs sm:text-sm font-bold text-white">
            Carregando catálogo completo de receitas...
          </p>
          <p className="text-[11px] sm:text-xs text-slate-400 mt-1">
            Indexando 8.183 receitas com cruzamento automático na Tabela TACO.
          </p>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="p-6 sm:p-8 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col items-center justify-center text-center gap-3">
        <AlertCircle className="w-6 h-6 text-rose-400" />
        <div>
          <p className="text-sm font-bold text-white">
            Erro ao carregar o catálogo de receitas
          </p>
          <p className="text-xs text-slate-400 mt-1">{loadError}</p>
        </div>
        <button
          type="button"
          onClick={() => setReloadNonce((n) => n + 1)}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Tentar novamente</span>
        </button>
      </div>
    );
  }

  const isSelectedAlreadyPersonal = selectedCalc
    ? personalNamesSet.has(normalizeCatalogText(selectedCalc.title))
    : false;

  return (
    <div className="space-y-3.5">
      {/* Barra de busca e filtros de categoria */}
      <div
        className={`${
          isDietPicker
            ? 'p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3'
            : 'p-4 sm:p-5 rounded-3xl bg-slate-900 border border-slate-800 space-y-3.5'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={rawSearch}
              onChange={(e) => setRawSearch(e.target.value)}
              placeholder="Buscar receita ou ingrediente (ex: frango, aveia, panqueca, salmão, omelete)..."
              className="w-full min-h-[44px] pl-10 pr-10 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/60"
            />
            {rawSearch && (
              <button
                type="button"
                onClick={() => {
                  setRawSearch('');
                  setDebouncedSearch('');
                  setPage(1);
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                aria-label="Limpar busca"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Categorias clicáveis */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {(['Todas', ...CATALOG_RECIPE_CATEGORIES] as CategoryFilter[]).map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat);
                  setPage(1);
                }}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                  active
                    ? 'bg-emerald-600 text-white border-emerald-500'
                    : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
                }`}
              >
                {cat} ({categoryCounts[cat].toLocaleString('pt-BR')})
              </button>
            );
          })}
        </div>

        {/* Linha de resumo discreta sem pills */}
        <p className="text-xs text-slate-400 tabular-nums">
          <strong className="text-slate-200 font-semibold">
            {filteredEntries.length.toLocaleString('pt-BR')}
          </strong>{' '}
          {filteredEntries.length === 1 ? 'receita encontrada' : 'receitas encontradas'} · Cálculo
          automático via Tabela TACO · Página {safePage.toLocaleString('pt-BR')} de{' '}
          {totalPages.toLocaleString('pt-BR')}
          {isDietPicker
            ? ' · Clique no card para ajustar porções ou em + 1 porção para inserir direto'
            : ''}
        </p>
      </div>

      {/* Grade de resultados paginada */}
      {calculatedPageItems.length === 0 ? (
        <div className="p-7 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-2">
          <BookOpen className="w-6 h-6 text-slate-500 mx-auto" />
          <p className="text-sm font-bold text-white">
            Nenhuma receita encontrada para esse filtro
          </p>
          <p className="text-xs text-slate-400">
            Tente outro termo de busca ou volte para a categoria &ldquo;Todas&rdquo;.
          </p>
        </div>
      ) : (
        <div
          className={`grid gap-2.5 ${
            isDietPicker
              ? 'grid-cols-1 md:grid-cols-2'
              : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3'
          }`}
        >
          {calculatedPageItems.map(({ entry, calc }) => {
            const alreadySaved = personalNamesSet.has(entry.normTitle);

            if (isDietPicker) {
              return (
                <div
                  key={calc.id}
                  className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 hover:border-emerald-500/50 transition flex flex-col justify-between gap-2.5"
                >
                  <button
                    type="button"
                    onClick={() => openRecipeDetail(entry, calc)}
                    className="text-left space-y-1 cursor-pointer group"
                  >
                    <h4 className="text-xs sm:text-sm font-bold text-white group-hover:text-emerald-300 transition line-clamp-2">
                      {calc.title}
                    </h4>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      {calc.category} · 1 porção (~{calc.servingWeightG}g) · TACO{' '}
                      {calc.coveragePercent}%
                    </p>
                  </button>

                  <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
                    <div className="min-w-0 tabular-nums">
                      <p className="text-xs font-bold text-slate-100 truncate">
                        <span className="text-emerald-400">
                          {fmtNum(calc.nutrientsPerServing.energyKcal, 0)} kcal
                        </span>{' '}
                        <span className="text-slate-600">·</span>{' '}
                        <span className="text-cyan-300">
                          P {fmtNum(calc.nutrientsPerServing.proteinG)}g
                        </span>{' '}
                        <span className="text-slate-600">·</span>{' '}
                        <span className="text-amber-300">
                          C {fmtNum(calc.nutrientsPerServing.carbohydrateG)}g
                        </span>{' '}
                        <span className="text-slate-600">·</span>{' '}
                        <span className="text-rose-300">
                          G {fmtNum(calc.nutrientsPerServing.lipidG)}g
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Fibras {fmtNum(calc.nutrientsPerServing.fiberG)}g ·{' '}
                        {calc.parsedIngredients.length} ingredientes
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openRecipeDetail(entry, calc)}
                        className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-slate-700 text-[11px] font-bold text-slate-300 hover:text-white transition cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Detalhes
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleConfirmSelectForMeal(calc, 1, calc.estimatedServings)
                        }
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-extrabold flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5 shrink-0" />
                        <span>1 porção</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <button
                key={calc.id}
                type="button"
                onClick={() => openRecipeDetail(entry, calc)}
                className="group p-4 rounded-2xl bg-slate-950 border border-slate-800 hover:border-emerald-500/50 text-left transition cursor-pointer flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-sm font-bold text-white group-hover:text-emerald-300 transition line-clamp-2">
                      {calc.title}
                    </h4>
                  </div>

                  <p className="text-[11px] text-slate-400 tabular-nums">
                    {calc.category} · {calc.estimatedServings}{' '}
                    {calc.estimatedServings === 1 ? 'porção' : 'porções'} (~
                    {calc.servingWeightG}g) · TACO {calc.coveragePercent}%
                    {alreadySaved ? ' · Salva em Minhas Receitas' : ''}
                  </p>
                </div>

                <div className="pt-2.5 border-t border-slate-800/80 space-y-1 tabular-nums">
                  <p className="text-xs font-bold text-slate-100">
                    <span className="text-emerald-400">
                      {fmtNum(calc.nutrientsPerServing.energyKcal, 0)} kcal
                    </span>{' '}
                    <span className="text-slate-500 font-normal">/ porção ·</span>{' '}
                    <span className="text-cyan-300">
                      P {fmtNum(calc.nutrientsPerServing.proteinG)}g
                    </span>{' '}
                    <span className="text-slate-600">·</span>{' '}
                    <span className="text-amber-300">
                      C {fmtNum(calc.nutrientsPerServing.carbohydrateG)}g
                    </span>{' '}
                    <span className="text-slate-600">·</span>{' '}
                    <span className="text-rose-300">
                      G {fmtNum(calc.nutrientsPerServing.lipidG)}g
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Por 100g: {fmtNum(calc.nutrientsPer100g.energyKcal, 0)} kcal · Fibras{' '}
                    {fmtNum(calc.nutrientsPerServing.fiberG)}g/porção ·{' '}
                    {calc.parsedIngredients.length} ingredientes
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Paginação */}
      {totalPages > 1 && (
        <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-bold text-slate-200 hover:border-slate-700 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Anterior</span>
          </button>

          <p className="text-xs font-semibold text-slate-300 tabular-nums text-center">
            Página {safePage.toLocaleString('pt-BR')} de {totalPages.toLocaleString('pt-BR')}
          </p>

          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-bold text-slate-200 hover:border-slate-700 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Próxima</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Modal de Detalhes da Receita + Cruzamento TACO */}
      {selectedCalc && activeModalNutrients && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 pt-[max(0.75rem,var(--sat))]"
          onClick={closeRecipeDetail}
        >
          <div
            className="w-full sm:max-w-3xl max-h-[92dvh] bg-slate-900 border border-slate-800 rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden pb-[var(--sab)] sm:pb-0"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header fixo */}
            <div className="p-4 sm:p-5 border-b border-slate-800 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-extrabold text-white leading-snug">
                  {selectedCalc.title}
                </h3>
                <p className="text-xs text-slate-400 mt-1 tabular-nums">
                  {selectedCalc.category} · ~{selectedCalc.estimatedPrepMinutes} min · Peso total{' '}
                  {selectedCalc.totalWeightG.toLocaleString('pt-BR')}g · Cobertura TACO{' '}
                  {selectedCalc.matchedCount}/{selectedCalc.evaluableCount} ingredientes (
                  {selectedCalc.coveragePercent}%)
                </p>
              </div>

              <button
                type="button"
                onClick={closeRecipeDetail}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-950 border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 flex items-center justify-center transition cursor-pointer shrink-0"
                aria-label="Fechar detalhes da receita"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Conteúdo rolável */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-5 flex-1">
              {/* Controles de visualização nutricional + ajuste de rendimento */}
              <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="grid grid-cols-3 gap-1.5 bg-slate-900 p-1 rounded-xl border border-slate-800">
                    {(
                      [
                        { id: 'porcao', label: 'Por Porção' },
                        { id: '100g', label: 'Por 100g' },
                        { id: 'total', label: 'Receita Total' },
                      ] as { id: NutritionDisplayMode; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setNutritionMode(opt.id)}
                        className={`min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                          nutritionMode === opt.id
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {/* Stepper de rendimento da receita */}
                  <div className="flex items-center justify-between sm:justify-end gap-2">
                    <span className="text-xs text-slate-400 font-semibold">Rendimento:</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCustomServings((s) => Math.max(1, s - 1))}
                        className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-900 border border-slate-800 text-slate-200 hover:border-slate-700 flex items-center justify-center transition cursor-pointer"
                        aria-label="Diminuir rendimento"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="min-w-[84px] text-center text-xs font-extrabold text-white tabular-nums">
                        {customServings} {customServings === 1 ? 'porção' : 'porções'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCustomServings((s) => Math.min(30, s + 1))}
                        className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-900 border border-slate-800 text-slate-200 hover:border-slate-700 flex items-center justify-center transition cursor-pointer"
                        aria-label="Aumentar rendimento"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Base exibida */}
                <p className="text-[11px] text-slate-400 tabular-nums">
                  {nutritionMode === 'porcao' &&
                    `Valores calculados para 1 porção de ~${activeServingWeightG}g (${customServings} ${
                      customServings === 1 ? 'porção' : 'porções'
                    } no total).`}
                  {nutritionMode === '100g' &&
                    'Valores nutricionais padronizados para cada 100g da preparação pronta.'}
                  {nutritionMode === 'total' &&
                    `Valores totais da receita completa (~${selectedCalc.totalWeightG.toLocaleString(
                      'pt-BR'
                    )}g).`}
                </p>

                {/* Grade de Macronutrientes */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 tabular-nums">
                  <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                    <p className="text-[11px] font-semibold text-slate-400">Calorias</p>
                    <p className="text-lg font-extrabold text-emerald-400 mt-0.5">
                      {fmtNum(activeModalNutrients.energyKcal, 0)}
                      <span className="text-xs font-semibold text-slate-400 ml-1">kcal</span>
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                    <p className="text-[11px] font-semibold text-slate-400">Proteínas</p>
                    <p className="text-lg font-extrabold text-cyan-300 mt-0.5">
                      {fmtNum(activeModalNutrients.proteinG)}
                      <span className="text-xs font-semibold text-slate-400 ml-0.5">g</span>
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                    <p className="text-[11px] font-semibold text-slate-400">Carboidratos</p>
                    <p className="text-lg font-extrabold text-amber-300 mt-0.5">
                      {fmtNum(activeModalNutrients.carbohydrateG)}
                      <span className="text-xs font-semibold text-slate-400 ml-0.5">g</span>
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                    <p className="text-[11px] font-semibold text-slate-400">Gorduras</p>
                    <p className="text-lg font-extrabold text-rose-300 mt-0.5">
                      {fmtNum(activeModalNutrients.lipidG)}
                      <span className="text-xs font-semibold text-slate-400 ml-0.5">g</span>
                    </p>
                  </div>
                  <div className="col-span-2 sm:col-span-1 p-3 rounded-xl bg-slate-900 border border-slate-800">
                    <p className="text-[11px] font-semibold text-slate-400">Fibras</p>
                    <p className="text-lg font-extrabold text-violet-300 mt-0.5">
                      {fmtNum(activeModalNutrients.fiberG)}
                      <span className="text-xs font-semibold text-slate-400 ml-0.5">g</span>
                    </p>
                  </div>
                </div>

                {/* Micronutrientes relevantes */}
                <p className="text-xs text-slate-400 leading-relaxed tabular-nums pt-1 border-t border-slate-800/80">
                  <strong className="text-slate-300 font-semibold">Micronutrientes:</strong> Sódio{' '}
                  {fmtNum(activeModalNutrients.sodiumMg, 0)}mg · Cálcio{' '}
                  {fmtNum(activeModalNutrients.calciumMg, 0)}mg · Ferro{' '}
                  {fmtNum(activeModalNutrients.ironMg)}mg · Potássio{' '}
                  {fmtNum(activeModalNutrients.potassiumMg, 0)}mg · Vit. C{' '}
                  {fmtNum(activeModalNutrients.vitaminCMg)}mg · Gord. Saturada{' '}
                  {fmtNum(activeModalNutrients.saturatedG)}g
                </p>
              </div>

              {/* Ingredientes e correspondência TACO */}
              <div className="space-y-2.5">
                <h4 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <ChefHat className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    Ingredientes ({selectedCalc.parsedIngredients.length}) &amp; Cruzamento TACO
                  </span>
                </h4>

                <div className="divide-y divide-slate-800/80 rounded-2xl bg-slate-950 border border-slate-800 overflow-hidden">
                  {selectedCalc.parsedIngredients.map((ing) => (
                    <div
                      key={ing.id}
                      className="p-3 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white">{ing.originalText}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                          ~{ing.gramsEstimated}g ·{' '}
                          {ing.status === 'matched' && ing.matchedFoodName ? (
                            <span className="text-emerald-400/90">
                              {ing.matchedOrigin === 'taco'
                                ? 'TACO: '
                                : ing.matchedOrigin === 'pof'
                                ? 'POF: '
                                : 'Base: '}
                              {ing.matchedFoodName}
                            </span>
                          ) : ing.status === 'zero_cal_or_seasoning' ? (
                            <span className="text-slate-500">Tempero / baixo impacto calórico</span>
                          ) : (
                            <span className="text-amber-400/80">
                              Sem correspondência direta na TACO
                            </span>
                          )}
                        </p>
                      </div>

                      {ing.status === 'matched' && (
                        <p className="text-[11px] font-semibold text-slate-300 tabular-nums whitespace-nowrap shrink-0">
                          {fmtNum(ing.nutrients.energyKcal, 0)} kcal · P{' '}
                          {fmtNum(ing.nutrients.proteinG)}g · C{' '}
                          {fmtNum(ing.nutrients.carbohydrateG)}g · G{' '}
                          {fmtNum(ing.nutrients.lipidG)}g
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Modo de Preparo */}
              {selectedCalc.steps.length > 0 && (
                <div className="space-y-2.5">
                  <h4 className="text-sm font-extrabold text-white">Modo de Preparo</h4>
                  <ol className="space-y-2 rounded-2xl bg-slate-950 border border-slate-800 p-4">
                    {selectedCalc.steps.map((step, index) => (
                      <li
                        key={`${selectedCalc.id}-step-${index}`}
                        className="text-xs text-slate-300 leading-relaxed flex gap-2.5"
                      >
                        <span className="text-emerald-400 font-extrabold tabular-nums shrink-0">
                          {index + 1}.
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>

            {/* Footer fixo */}
            {isDietPicker && mealInsertionPreview ? (
              <div className="p-4 sm:p-5 border-t border-slate-800 bg-slate-900 space-y-3 shrink-0">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <label className="text-xs font-bold text-slate-300">
                      Qtd. na refeição{mealName ? ` (${mealName})` : ''}:
                    </label>
                    <input
                      type="number"
                      step="0.25"
                      min="0.25"
                      max="10"
                      value={mealPortionsInput}
                      onChange={(e) => setMealPortionsInput(e.target.value)}
                      className="w-20 min-h-[44px] px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-extrabold text-white tabular-nums focus:outline-none focus:border-emerald-500"
                    />
                    <span className="text-xs text-slate-400 tabular-nums">
                      porção(ões) ·{' '}
                      <strong className="text-emerald-400">{mealInsertionPreview.grams}g</strong> ·{' '}
                      <strong className="text-white">
                        {fmtNum(mealInsertionPreview.nutrients.energyKcal, 0)} kcal
                      </strong>{' '}
                      (P {fmtNum(mealInsertionPreview.nutrients.proteinG)}g · C{' '}
                      {fmtNum(mealInsertionPreview.nutrients.carbohydrateG)}g · G{' '}
                      {fmtNum(mealInsertionPreview.nutrients.lipidG)}g)
                    </span>
                  </div>

                  <div className="flex items-center gap-2 justify-end shrink-0">
                    <button
                      type="button"
                      onClick={closeRecipeDetail}
                      className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-slate-700 text-xs font-bold text-slate-300 hover:text-white transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleConfirmSelectForMeal(
                          selectedCalc,
                          parsedMealPortions,
                          customServings
                        )
                      }
                      className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-4 h-4 shrink-0" />
                      <span>Inserir na Refeição</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 sm:p-5 border-t border-slate-800 bg-slate-900 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 shrink-0">
                <p className="text-[11px] text-slate-400">
                  {copiedId === selectedCalc.id
                    ? 'Receita adicionada à aba "Minhas Receitas".'
                    : isSelectedAlreadyPersonal
                    ? 'Você já possui uma receita com este nome em "Minhas Receitas".'
                    : 'Deseja editar ou reutilizar esta receita? Copie-a para suas receitas pessoais.'}
                </p>

                <div className="flex items-center gap-2 justify-end">
                  <button
                    type="button"
                    onClick={closeRecipeDetail}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-slate-700 text-xs font-bold text-slate-300 hover:text-white transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Fechar
                  </button>

                  {onCopyToPersonalRecipes && (
                    <button
                      type="button"
                      onClick={() => handleCopyRecipe(selectedCalc)}
                      className={`min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
                        copiedId === selectedCalc.id
                          ? 'bg-emerald-700 text-white'
                          : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      }`}
                    >
                      {copiedId === selectedCalc.id ? (
                        <>
                          <Check className="w-4 h-4 shrink-0" />
                          <span>Copiada para Minhas Receitas</span>
                        </>
                      ) : (
                        <>
                          <CopyPlus className="w-4 h-4 shrink-0" />
                          <span>Copiar para Minhas Receitas</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
