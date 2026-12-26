'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Client,
  PhysicalAssessment,
  SkinfoldProtocol,
  SkinfoldMeasurements,
  BodyCircumferences,
} from '@/types';
import { storage } from '@/lib/storage';
import { cloudSync } from '@/lib/firebase';
import {
  SKINFOLD_FIELDS_META,
  TRUNK_CIRCUMFERENCE_META,
  BILATERAL_CIRCUMFERENCE_META,
  getRequiredSkinfoldKeys,
  parseAssessmentAge,
  formatAssessmentDateBr,
  formatAssessmentDateShortBr,
  calculatePhysicalAssessment,
  calculateBilateralAsymmetry,
} from '@/lib/physicalAssessment';
import {
  ArrowLeft,
  Ruler,
  Plus,
  Save,
  TrendingUp,
  ArrowLeftRight,
  Trash2,
  Edit3,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  Activity,
  Scale,
  User,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';

interface PhysicalAssessmentWorkspaceProps {
  client: Client;
  onBack?: () => void;
  onUpdateClient?: (updated: Client) => void;
  readOnly?: boolean;
  hideBackButton?: boolean;
}

type AssessmentTab = 'form' | 'evolucao' | 'comparar';
type ChartViewType = 'composicao' | 'gordura' | 'circunferencias';

function getTodayIso(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function parseNumericInput(raw: string): number | undefined {
  const normalized = raw.replace(',', '.').trim();
  if (!normalized) return undefined;
  const num = parseFloat(normalized);
  if (Number.isNaN(num) || num < 0) return undefined;
  return num;
}

function formatNumBr(value: number | null | undefined, decimals = 1): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return value.toFixed(decimals).replace('.', ',');
}

function formatDeltaBr(
  delta: number | null,
  unit: string,
  decimals = 1
): { text: string; sign: 'pos' | 'neg' | 'zero' } {
  if (delta === null || !Number.isFinite(delta)) {
    return { text: '—', sign: 'zero' };
  }
  const rounded = Math.round(delta * Math.pow(10, decimals)) / Math.pow(10, decimals);
  if (Math.abs(rounded) < Math.pow(10, -decimals) / 2) {
    return { text: `0${decimals > 0 ? ',' + '0'.repeat(decimals) : ''}${unit}`, sign: 'zero' };
  }
  const prefix = rounded > 0 ? '+' : '';
  return {
    text: `${prefix}${rounded.toFixed(decimals).replace('.', ',')}${unit}`,
    sign: rounded > 0 ? 'pos' : 'neg',
  };
}

export const PhysicalAssessmentWorkspace: React.FC<PhysicalAssessmentWorkspaceProps> = ({
  client,
  onBack,
  onUpdateClient,
  readOnly = false,
  hideBackButton = false,
}) => {
  const [assessments, setAssessments] = useState<PhysicalAssessment[]>(() =>
    storage.getClientPhysicalAssessments(client.id)
  );

  const [activeTab, setActiveTab] = useState<AssessmentTab>(() => {
    if (readOnly) return 'evolucao';
    const existing = storage.getClientPhysicalAssessments(client.id);
    return existing.length > 0 ? 'evolucao' : 'form';
  });

  const [chartView, setChartView] = useState<ChartViewType>('composicao');
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Compare tab state
  const [compareBaseId, setCompareBaseId] = useState<string>('');
  const [compareTargetId, setCompareTargetId] = useState<string>('');

  // Form state
  const [editingAssessmentId, setEditingAssessmentId] = useState<string | null>(null);
  const [date, setDate] = useState<string>(() => getTodayIso());
  const [protocol, setProtocol] = useState<SkinfoldProtocol>('jp7');
  const [weightInput, setWeightInput] = useState<string>(() =>
    client.weight > 0 ? String(client.weight) : ''
  );
  const [heightInput, setHeightInput] = useState<string>(() =>
    client.height > 0 ? String(client.height) : ''
  );
  const [ageInput, setAgeInput] = useState<string>(() =>
    String(parseAssessmentAge(client.birthDate, getTodayIso()))
  );
  const [skinfoldInputs, setSkinfoldInputs] = useState<
    Partial<Record<keyof SkinfoldMeasurements, string>>
  >({});
  const [circInputs, setCircInputs] = useState<
    Partial<Record<keyof BodyCircumferences, string>>
  >({});
  const [notes, setNotes] = useState<string>('');
  const [syncToClientProfile, setSyncToClientProfile] = useState<boolean>(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  // Listen for real-time Firestore & storage sync events
  useEffect(() => {
    const refresh = () => {
      setAssessments(storage.getClientPhysicalAssessments(client.id));
    };
    window.addEventListener('storage', refresh);
    window.addEventListener('ironcoach:data-synced', refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener('ironcoach:data-synced', refresh);
    };
  }, [client.id]);

  // Parsed numeric values from form inputs
  const parsedWeight = parseNumericInput(weightInput) ?? 0;
  const parsedHeight = parseNumericInput(heightInput) ?? 0;
  const parsedAge = parseNumericInput(ageInput) ?? parseAssessmentAge(client.birthDate, date);

  const parsedSkinfolds = useMemo<SkinfoldMeasurements>(() => {
    const res: SkinfoldMeasurements = {};
    for (const meta of SKINFOLD_FIELDS_META) {
      const val = parseNumericInput(skinfoldInputs[meta.key] || '');
      if (typeof val === 'number' && val > 0) {
        res[meta.key] = val;
      }
    }
    return res;
  }, [skinfoldInputs]);

  const parsedCircumferences = useMemo<BodyCircumferences>(() => {
    const res: BodyCircumferences = {};
    for (const meta of TRUNK_CIRCUMFERENCE_META) {
      const val = parseNumericInput(circInputs[meta.key] || '');
      if (typeof val === 'number' && val > 0) {
        res[meta.key] = val;
      }
    }
    for (const meta of BILATERAL_CIRCUMFERENCE_META) {
      const rVal = parseNumericInput(circInputs[meta.rightKey] || '');
      const lVal = parseNumericInput(circInputs[meta.leftKey] || '');
      if (typeof rVal === 'number' && rVal > 0) res[meta.rightKey] = rVal;
      if (typeof lVal === 'number' && lVal > 0) res[meta.leftKey] = lVal;
    }
    return res;
  }, [circInputs]);

  // Live results calculated on every change in O(1)
  const liveResults = useMemo(
    () =>
      calculatePhysicalAssessment({
        protocol,
        gender: client.gender,
        ageYears: parsedAge,
        weightKg: parsedWeight,
        heightCm: parsedHeight,
        skinfolds: parsedSkinfolds,
        circumferences: parsedCircumferences,
      }),
    [
      protocol,
      client.gender,
      parsedAge,
      parsedWeight,
      parsedHeight,
      parsedSkinfolds,
      parsedCircumferences,
    ]
  );

  const requiredSkinfoldKeys = useMemo(
    () => getRequiredSkinfoldKeys(protocol, client.gender),
    [protocol, client.gender]
  );

  const visibleSkinfoldFields = useMemo(() => {
    if (protocol === 'jp7') return SKINFOLD_FIELDS_META;
    const reqSet = new Set(requiredSkinfoldKeys);
    return SKINFOLD_FIELDS_META.filter((f) => reqSet.has(f.key));
  }, [protocol, requiredSkinfoldKeys]);

  // Chronological ascending list for Recharts graphs
  const chronologicalAssessments = useMemo(
    () =>
      [...assessments].sort((a, b) => {
        const cmp = (a.date || '').localeCompare(b.date || '');
        if (cmp !== 0) return cmp;
        return (a.createdAt || '').localeCompare(b.createdAt || '');
      }),
    [assessments]
  );

  const chartData = useMemo(
    () =>
      chronologicalAssessments.map((a) => ({
        dateLabel: formatAssessmentDateShortBr(a.date),
        fullDate: formatAssessmentDateBr(a.date),
        peso: a.weightKg,
        massaMagra: a.results.leanMassKg ?? undefined,
        massaGorda: a.results.fatMassKg ?? undefined,
        bf: a.results.bodyFatPercent ?? undefined,
        cintura: a.circumferences.waist ?? undefined,
        abdomen: a.circumferences.abdomen ?? undefined,
        quadril: a.circumferences.hip ?? undefined,
        torax: a.circumferences.chest ?? undefined,
        bracoD: a.circumferences.armFlexedRight ?? a.circumferences.armRelaxedRight ?? undefined,
        coxaD: a.circumferences.thighRight ?? undefined,
      })),
    [chronologicalAssessments]
  );

  // Active assessment shown in "Evolução & Histórico"
  const activeHistoryAssessment = useMemo(() => {
    if (assessments.length === 0) return null;
    if (selectedHistoryId) {
      const found = assessments.find((a) => a.id === selectedHistoryId);
      if (found) return found;
    }
    return assessments[0];
  }, [assessments, selectedHistoryId]);

  const previousHistoryAssessment = useMemo(() => {
    if (!activeHistoryAssessment || assessments.length < 2) return null;
    const idx = assessments.findIndex((a) => a.id === activeHistoryAssessment.id);
    return idx >= 0 && idx + 1 < assessments.length ? assessments[idx + 1] : null;
  }, [assessments, activeHistoryAssessment]);

  // Resolved comparison pair
  const effectiveCompareTarget = useMemo(() => {
    if (assessments.length < 2) return null;
    return assessments.find((a) => a.id === compareTargetId) || assessments[0];
  }, [assessments, compareTargetId]);

  const effectiveCompareBase = useMemo(() => {
    if (assessments.length < 2) return null;
    const found = assessments.find((a) => a.id === compareBaseId);
    if (found && found.id !== effectiveCompareTarget?.id) return found;
    return (
      assessments.find((a) => a.id !== effectiveCompareTarget?.id) ||
      assessments[assessments.length - 1]
    );
  }, [assessments, compareBaseId, effectiveCompareTarget]);

  const resetFormForNew = () => {
    const today = getTodayIso();
    setEditingAssessmentId(null);
    setDate(today);
    setProtocol('jp7');
    setWeightInput(client.weight > 0 ? String(client.weight) : '');
    setHeightInput(client.height > 0 ? String(client.height) : '');
    setAgeInput(String(parseAssessmentAge(client.birthDate, today)));
    setSkinfoldInputs({});
    setCircInputs({});
    setNotes('');
    setSyncToClientProfile(true);
    setFormError(null);
  };

  const handleStartNewAssessment = () => {
    resetFormForNew();
    setActiveTab('form');
  };

  const handleEditAssessment = (item: PhysicalAssessment) => {
    setEditingAssessmentId(item.id);
    setDate(item.date);
    setProtocol(item.protocol);
    setWeightInput(String(item.weightKg));
    setHeightInput(String(item.heightCm));
    setAgeInput(String(item.ageYears));

    const sfInputs: Partial<Record<keyof SkinfoldMeasurements, string>> = {};
    for (const meta of SKINFOLD_FIELDS_META) {
      const v = item.skinfolds[meta.key];
      if (typeof v === 'number' && v > 0) sfInputs[meta.key] = String(v);
    }
    setSkinfoldInputs(sfInputs);

    const cInputs: Partial<Record<keyof BodyCircumferences, string>> = {};
    for (const meta of TRUNK_CIRCUMFERENCE_META) {
      const v = item.circumferences[meta.key];
      if (typeof v === 'number' && v > 0) cInputs[meta.key] = String(v);
    }
    for (const meta of BILATERAL_CIRCUMFERENCE_META) {
      const r = item.circumferences[meta.rightKey];
      const l = item.circumferences[meta.leftKey];
      if (typeof r === 'number' && r > 0) cInputs[meta.rightKey] = String(r);
      if (typeof l === 'number' && l > 0) cInputs[meta.leftKey] = String(l);
    }
    setCircInputs(cInputs);
    setNotes(item.notes || '');
    setSyncToClientProfile(true);
    setFormError(null);
    setActiveTab('form');
  };

  const handleSaveAssessment = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (parsedWeight <= 0 || parsedWeight > 400) {
      setFormError('Informe um peso corporal válido em kg (entre 1 e 400 kg).');
      return;
    }
    if (parsedHeight < 50 || parsedHeight > 260) {
      setFormError('Informe uma altura válida em cm (entre 50 e 260 cm).');
      return;
    }

    const nowIso = new Date().toISOString();
    const existingRecord = editingAssessmentId
      ? assessments.find((a) => a.id === editingAssessmentId)
      : null;

    const record: PhysicalAssessment = {
      id: existingRecord?.id || `assess-${client.id}-${Date.now()}`,
      clientId: client.id,
      date: date || getTodayIso(),
      protocol,
      weightKg: parsedWeight,
      heightCm: parsedHeight,
      ageYears: parsedAge,
      gender: client.gender,
      skinfolds: parsedSkinfolds,
      circumferences: parsedCircumferences,
      results: liveResults,
      notes: notes.trim() || undefined,
      createdAt: existingRecord?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    storage.savePhysicalAssessment(record);
    cloudSync.syncPhysicalAssessment(record);

    const updatedClientList = storage.getClientPhysicalAssessments(client.id);
    setAssessments(updatedClientList);
    setSelectedHistoryId(record.id);

    // Auto-sync Weight & Body Fat % to student's Client profile if enabled and this is the latest assessment
    const isLatestRecord = updatedClientList[0]?.id === record.id;
    if (syncToClientProfile && onUpdateClient && isLatestRecord) {
      const updatedClient: Client = {
        ...client,
        weight: record.weightKg,
        height: record.heightCm,
        bodyFatPercent:
          typeof record.results.bodyFatPercent === 'number'
            ? record.results.bodyFatPercent
            : client.bodyFatPercent,
      };
      onUpdateClient(updatedClient);
    }

    setSavedBanner(
      existingRecord
        ? 'Avaliação física atualizada com sucesso.'
        : syncToClientProfile && isLatestRecord
        ? 'Avaliação salva e perfil do aluno atualizado automaticamente.'
        : 'Avaliação física salva com sucesso.'
    );
    setTimeout(() => setSavedBanner(null), 4000);

    setEditingAssessmentId(null);
    setActiveTab('evolucao');
  };

  const handleDeleteAssessment = (assessmentId: string) => {
    storage.deletePhysicalAssessment(assessmentId);
    cloudSync.removePhysicalAssessment(assessmentId);
    const remaining = storage.getClientPhysicalAssessments(client.id);
    setAssessments(remaining);
    if (selectedHistoryId === assessmentId) {
      setSelectedHistoryId(remaining[0]?.id || null);
    }
    setDeleteConfirmId(null);
  };

  const missingRequiredLabels = useMemo(() => {
    return requiredSkinfoldKeys
      .filter((k) => {
        const v = parsedSkinfolds[k];
        return !(typeof v === 'number' && v > 0);
      })
      .map((k) => SKINFOLD_FIELDS_META.find((m) => m.key === k)?.shortLabel || k);
  }, [requiredSkinfoldKeys, parsedSkinfolds]);

  return (
    <div className="space-y-4 pb-24">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {!hideBackButton && onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-2 h-10 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 hover:text-white border border-slate-800 text-xs sm:text-sm font-bold transition active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Voltar</span>
            </button>
          )}
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-black text-white truncate flex items-center gap-2">
              <Ruler className="w-5 h-5 text-cyan-400 shrink-0" />
              <span>Avaliação Física</span>
            </h2>
            <p className="text-xs text-slate-400 truncate">
              {client.name} · {client.gender} · {assessments.length}{' '}
              {assessments.length === 1 ? 'registro' : 'registros'}
            </p>
          </div>
        </div>

        {!readOnly && activeTab !== 'form' && (
          <button
            type="button"
            onClick={handleStartNewAssessment}
            className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 active:scale-95 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Nova Avaliação</span>
          </button>
        )}
      </div>

      {/* Saved Confirmation Toast */}
      {savedBanner && (
        <div className="p-3 rounded-xl bg-slate-900 border border-emerald-700/70 flex items-center gap-2.5 text-xs font-bold text-emerald-400">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedBanner}</span>
        </div>
      )}

      {/* Segmented Tabs Bar */}
      <div
        className={`grid gap-2 p-1 rounded-2xl bg-slate-950 border border-slate-800 ${
          readOnly ? 'grid-cols-2' : 'grid-cols-3'
        }`}
      >
        {!readOnly && (
          <button
            type="button"
            onClick={() => setActiveTab('form')}
            className={`h-10 px-3 rounded-xl text-xs font-extrabold transition cursor-pointer whitespace-nowrap truncate flex items-center justify-center gap-1.5 ${
              activeTab === 'form'
                ? 'bg-cyan-500 text-slate-950'
                : 'text-slate-300 hover:bg-slate-900'
            }`}
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>{editingAssessmentId ? 'Editando' : 'Nova Avaliação'}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setActiveTab('evolucao')}
          className={`h-10 px-3 rounded-xl text-xs font-extrabold transition cursor-pointer whitespace-nowrap truncate flex items-center justify-center gap-1.5 ${
            activeTab === 'evolucao'
              ? 'bg-cyan-500 text-slate-950'
              : 'text-slate-300 hover:bg-slate-900'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5 shrink-0" />
          <span>{readOnly ? 'Minha Evolução' : 'Evolução & Histórico'}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('comparar')}
          className={`h-10 px-3 rounded-xl text-xs font-extrabold transition cursor-pointer whitespace-nowrap truncate flex items-center justify-center gap-1.5 ${
            activeTab === 'comparar'
              ? 'bg-cyan-500 text-slate-950'
              : 'text-slate-300 hover:bg-slate-900'
          }`}
        >
          <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
          <span>Comparar Datas</span>
        </button>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: FORMULÁRIO DE NOVA / EDITAR AVALIAÇÃO (SOMENTE TREINADOR)      */}
      {/* ===================================================================== */}
      {!readOnly && activeTab === 'form' && (
        <form onSubmit={handleSaveAssessment} className="space-y-4">
          {/* Painel de Resultados Calculados em Tempo Real */}
          <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-extrabold text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-400" />
                <span>Cálculo Automático em Tempo Real (Jackson &amp; Pollock + Siri)</span>
              </span>
              <span className="text-[11px] font-mono tabular-nums text-cyan-300">
                {protocol === 'jp3' ? 'JP 3 Dobras' : 'JP 7 Dobras'} · {client.gender} ·{' '}
                {parsedAge} anos
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                <span className="text-[10px] font-semibold text-slate-400 block">
                  % de Gordura
                </span>
                <span className="text-lg font-black font-mono tabular-nums text-cyan-300 block mt-0.5">
                  {liveResults.bodyFatPercent !== null
                    ? `${formatNumBr(liveResults.bodyFatPercent)}%`
                    : '—'}
                </span>
                <span className="text-[10px] text-slate-400 block truncate">
                  {liveResults.bodyFatClassification || 'Preencha as dobras'}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                <span className="text-[10px] font-semibold text-slate-400 block">
                  Massa Magra
                </span>
                <span className="text-lg font-black font-mono tabular-nums text-emerald-400 block mt-0.5">
                  {liveResults.leanMassKg !== null
                    ? `${formatNumBr(liveResults.leanMassKg)} kg`
                    : '—'}
                </span>
                <span className="text-[10px] text-slate-400 block truncate">
                  Massa livre de gordura
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                <span className="text-[10px] font-semibold text-slate-400 block">
                  Massa Gorda
                </span>
                <span className="text-lg font-black font-mono tabular-nums text-amber-300 block mt-0.5">
                  {liveResults.fatMassKg !== null
                    ? `${formatNumBr(liveResults.fatMassKg)} kg`
                    : '—'}
                </span>
                <span className="text-[10px] text-slate-400 block truncate">
                  Tecido adiposo est.
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                <span className="text-[10px] font-semibold text-slate-400 block">IMC</span>
                <span className="text-lg font-black font-mono tabular-nums text-white block mt-0.5">
                  {liveResults.bmi !== null ? formatNumBr(liveResults.bmi) : '—'}
                </span>
                <span className="text-[10px] text-slate-400 block truncate">
                  {liveResults.bmiCategory || 'Peso e altura'}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                <span className="text-[10px] font-semibold text-slate-400 block">
                  RCQ (Cint./Quad.)
                </span>
                <span className="text-lg font-black font-mono tabular-nums text-white block mt-0.5">
                  {liveResults.whr !== null ? formatNumBr(liveResults.whr, 2) : '—'}
                </span>
                <span className="text-[10px] text-slate-400 block truncate">
                  {liveResults.whrRisk || 'Cintura e quadril'}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                <span className="text-[10px] font-semibold text-slate-400 block">
                  Soma / Densidade
                </span>
                <span className="text-sm font-black font-mono tabular-nums text-slate-200 block mt-1">
                  {liveResults.skinfoldSumMm !== null
                    ? `${formatNumBr(liveResults.skinfoldSumMm)} mm`
                    : '—'}
                </span>
                <span className="text-[10px] font-mono tabular-nums text-slate-400 block truncate mt-0.5">
                  {liveResults.bodyDensity !== null
                    ? `D: ${formatNumBr(liveResults.bodyDensity, 4)}`
                    : 'g/cm³'}
                </span>
              </div>
            </div>

            {missingRequiredLabels.length > 0 && (
              <p className="text-[11px] text-slate-400">
                Dobras pendentes para o cálculo automático ({protocol === 'jp3' ? '3' : '7'}):{' '}
                <span className="text-slate-200 font-semibold">
                  {missingRequiredLabels.join(', ')}
                </span>
                .
              </p>
            )}
          </div>

          {/* Bloco 1: Dados Base e Seleção do Protocolo */}
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap border-b border-slate-800 pb-3">
              <span className="text-xs font-extrabold text-white flex items-center gap-2">
                <Scale className="w-4 h-4 text-cyan-400" />
                <span>Dados Antropométricos e Protocolo</span>
              </span>
              {editingAssessmentId && (
                <span className="text-[11px] font-bold text-amber-300">
                  Editando registro existente
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Data da Avaliação
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => {
                    const nextDate = e.target.value;
                    setDate(nextDate);
                    setAgeInput(String(parseAssessmentAge(client.birthDate, nextDate)));
                  }}
                  className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm font-mono font-bold text-white focus:outline-none focus:border-slate-600 [&::-webkit-calendar-picker-indicator]:[filter:brightness(0)_invert(1)]"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Peso Corporal (kg)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={weightInput}
                  onChange={(e) => setWeightInput(e.target.value)}
                  placeholder="Ex: 78.5"
                  className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono tabular-nums font-bold text-white focus:outline-none focus:border-slate-600"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Altura (cm)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={heightInput}
                  onChange={(e) => setHeightInput(e.target.value)}
                  placeholder="Ex: 175"
                  className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono tabular-nums font-bold text-white focus:outline-none focus:border-slate-600"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Idade (anos)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={ageInput}
                  onChange={(e) => setAgeInput(e.target.value)}
                  placeholder="Ex: 28"
                  className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono tabular-nums font-bold text-white focus:outline-none focus:border-slate-600"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-slate-400 block">
                Protocolo de Dobras Cutâneas (Jackson &amp; Pollock)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setProtocol('jp3')}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                    protocol === 'jp3'
                      ? 'bg-cyan-500 text-slate-950 border-slate-700'
                      : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <span className="text-xs font-black block">
                    Jackson &amp; Pollock — 3 Dobras
                  </span>
                  <span
                    className={`text-[11px] block mt-0.5 ${
                      protocol === 'jp3' ? 'text-slate-900 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    {client.gender === 'Masculino'
                      ? 'Masculino: Peitoral, Abdômen e Coxa'
                      : 'Feminino: Tríceps, Suprailíaca e Coxa'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setProtocol('jp7')}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                    protocol === 'jp7'
                      ? 'bg-cyan-500 text-slate-950 border-slate-700'
                      : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <span className="text-xs font-black block">
                    Jackson &amp; Pollock — 7 Dobras
                  </span>
                  <span
                    className={`text-[11px] block mt-0.5 ${
                      protocol === 'jp7' ? 'text-slate-900 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    Peitoral, Axilar Média, Tríceps, Subescapular, Abdômen, Suprailíaca e Coxa
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Bloco 2: Dobras Cutâneas (mm) */}
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
              <span className="text-xs font-extrabold text-white">
                Dobras Cutâneas em Milímetros (mm)
              </span>
              <span className="text-[11px] font-mono tabular-nums text-cyan-300">
                {visibleSkinfoldFields.length} pontos ({protocol === 'jp3' ? 'JP 3' : 'JP 7'})
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {visibleSkinfoldFields.map((field) => (
                <div
                  key={field.key}
                  className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-white">{field.label}</label>
                    <span className="text-[10px] font-mono text-slate-400">mm</span>
                  </div>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={skinfoldInputs[field.key] || ''}
                    onChange={(e) =>
                      setSkinfoldInputs((prev) => ({
                        ...prev,
                        [field.key]: e.target.value,
                      }))
                    }
                    placeholder="0,0"
                    className="w-full h-11 px-3 rounded-xl bg-slate-900 border border-slate-800 text-sm font-mono tabular-nums font-bold text-white focus:outline-none focus:border-slate-600"
                  />
                  <p className="text-[10px] text-slate-400 leading-snug">{field.hint}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Bloco 3: Circunferências Corporais (cm) — Tronco + Bilaterais D/E */}
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
              <span className="text-xs font-extrabold text-white flex items-center gap-2">
                <Ruler className="w-4 h-4 text-emerald-400" />
                <span>Circunferências Corporais (cm)</span>
              </span>
              <span className="text-[11px] text-slate-400">
                Membros com Direito/Esquerdo e detecção de assimetria
              </span>
            </div>

            {/* Tronco */}
            <div className="space-y-2">
              <span className="text-[11px] font-bold text-slate-300 block">
                Tronco e Perímetros Centrais (cm)
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {TRUNK_CIRCUMFERENCE_META.map((item) => (
                  <div key={item.key} className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-400 block truncate">
                      {item.label}
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={circInputs[item.key] || ''}
                        onChange={(e) =>
                          setCircInputs((prev) => ({
                            ...prev,
                            [item.key]: e.target.value,
                          }))
                        }
                        placeholder="0,0"
                        className="w-full h-11 pl-3 pr-8 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono tabular-nums font-bold text-white focus:outline-none focus:border-slate-600"
                      />
                      <span className="text-[10px] font-mono text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none">
                        cm
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Membros Bilaterais Direito / Esquerdo */}
            <div className="space-y-2 pt-2 border-t border-slate-800">
              <span className="text-[11px] font-bold text-slate-300 block">
                Membros — Lado Direito × Lado Esquerdo (cm)
              </span>
              <div className="space-y-2.5">
                {BILATERAL_CIRCUMFERENCE_META.map((pair) => {
                  const rightVal = parsedCircumferences[pair.rightKey];
                  const leftVal = parsedCircumferences[pair.leftKey];
                  const asym = calculateBilateralAsymmetry(rightVal, leftVal);

                  return (
                    <div
                      key={pair.id}
                      className="p-3 rounded-xl bg-slate-950 border border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
                    >
                      <div className="sm:col-span-3">
                        <span className="text-xs font-bold text-white block">{pair.label}</span>
                        <span className="text-[10px] text-slate-400 block">
                          Direito vs. Esquerdo
                        </span>
                      </div>

                      <div className="sm:col-span-5 grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-[10px] font-semibold text-slate-400 block mb-0.5">
                            Direito (cm)
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={circInputs[pair.rightKey] || ''}
                            onChange={(e) =>
                              setCircInputs((prev) => ({
                                ...prev,
                                [pair.rightKey]: e.target.value,
                              }))
                            }
                            placeholder="0,0"
                            className="w-full h-11 px-3 rounded-xl bg-slate-900 border border-slate-800 text-sm font-mono tabular-nums font-bold text-white focus:outline-none focus:border-slate-600"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-slate-400 block mb-0.5">
                            Esquerdo (cm)
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={circInputs[pair.leftKey] || ''}
                            onChange={(e) =>
                              setCircInputs((prev) => ({
                                ...prev,
                                [pair.leftKey]: e.target.value,
                              }))
                            }
                            placeholder="0,0"
                            className="w-full h-11 px-3 rounded-xl bg-slate-900 border border-slate-800 text-sm font-mono tabular-nums font-bold text-white focus:outline-none focus:border-slate-600"
                          />
                        </div>
                      </div>

                      <div className="sm:col-span-4 flex items-center sm:justify-end">
                        {!asym ? (
                          <span className="text-[11px] text-slate-500">
                            Informe ambos os lados
                          </span>
                        ) : asym.dominantSide === 'Simétrico' ? (
                          <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Simétrico (0,0 cm)</span>
                          </span>
                        ) : asym.hasAlert ? (
                          <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5 font-mono tabular-nums">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>
                              Assimetria: {formatNumBr(asym.diffCm)} cm ({formatNumBr(asym.diffPercent)}
                              %) · {asym.dominantSide === 'Direito' ? 'D > E' : 'E > D'}
                            </span>
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-slate-300 font-mono tabular-nums">
                            Δ {formatNumBr(asym.diffCm)} cm ({formatNumBr(asym.diffPercent)}%) ·{' '}
                            {asym.dominantSide === 'Direito' ? 'D > E' : 'E > D'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Bloco 4: Observações, Sincronização com Perfil e Botão Salvar */}
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
            <div>
              <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                Observações Clínicas / Posturais (opcional)
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex: Avaliação em jejum pela manhã, adipômetro científico, foco na redução de dobra abdominal e correção de assimetria de coxa..."
                className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-slate-600 resize-y"
              />
            </div>

            {onUpdateClient && (
              <button
                type="button"
                onClick={() => setSyncToClientProfile((v) => !v)}
                className={`w-full p-3 rounded-xl border text-left flex items-center justify-between gap-3 transition cursor-pointer ${
                  syncToClientProfile
                    ? 'bg-slate-950 border-slate-700 text-white'
                    : 'bg-slate-950/50 border-slate-800 text-slate-400'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <User className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <span className="text-xs font-bold block">
                      Atualizar peso e % de gordura no perfil do aluno
                    </span>
                    <span className="text-[11px] text-slate-400 block">
                      Sincroniza automaticamente os dados usados em Nutrição e Hidratação
                    </span>
                  </div>
                </div>
                <span className="text-xs font-mono font-black text-emerald-400 shrink-0">
                  {syncToClientProfile ? 'ATIVO' : 'OFF'}
                </span>
              </button>
            )}

            {formError && (
              <div className="p-3 rounded-xl bg-slate-950 border border-rose-700/70 text-xs font-bold text-rose-400 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1 flex-wrap">
              {editingAssessmentId && (
                <button
                  type="button"
                  onClick={() => {
                    resetFormForNew();
                    setActiveTab('evolucao');
                  }}
                  className="h-11 px-4 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 text-xs font-bold transition cursor-pointer whitespace-nowrap"
                >
                  Cancelar Edição
                </button>
              )}
              <button
                type="submit"
                className="h-11 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-black flex items-center gap-2 active:scale-95 transition cursor-pointer whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                <span>
                  {editingAssessmentId ? 'Salvar Alterações' : 'Salvar Avaliação Física'}
                </span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: EVOLUÇÃO, GRÁFICOS E HISTÓRICO                                 */}
      {/* ===================================================================== */}
      {activeTab === 'evolucao' && (
        <div className="space-y-4">
          {assessments.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-center mx-auto text-cyan-400">
                <Ruler className="w-6 h-6" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h3 className="text-sm font-black text-white">
                  Nenhuma avaliação física registrada
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {readOnly
                    ? 'Assim que seu treinador registrar sua primeira avaliação física, você verá aqui sua composição corporal, medidas e gráficos de evolução.'
                    : 'Registre a primeira avaliação com dobras cutâneas (Jackson & Pollock 3 ou 7 dobras) e circunferências corporais para acompanhar a evolução do aluno.'}
                </p>
              </div>
              {!readOnly && (
                <button
                  type="button"
                  onClick={handleStartNewAssessment}
                  className="h-11 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black inline-flex items-center gap-2 active:scale-95 transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Registrar Primeira Avaliação</span>
                </button>
              )}
            </div>
          ) : (
            <>
              {/* KPIs da Avaliação Selecionada */}
              {activeHistoryAssessment && (
                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                    <div>
                      <span className="text-xs font-extrabold text-white flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-cyan-400" />
                        <span>
                          Avaliação de {formatAssessmentDateBr(activeHistoryAssessment.date)}
                        </span>
                      </span>
                      <span className="text-[11px] text-slate-400 block mt-0.5">
                        Protocolo{' '}
                        {activeHistoryAssessment.protocol === 'jp3'
                          ? 'Jackson & Pollock 3 Dobras'
                          : 'Jackson & Pollock 7 Dobras'}{' '}
                        · {activeHistoryAssessment.ageYears} anos ·{' '}
                        {activeHistoryAssessment.heightCm} cm
                      </span>
                    </div>

                    {!readOnly && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleEditAssessment(activeHistoryAssessment)}
                          className="h-9 px-3 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-cyan-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Editar</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                    {/* Peso */}
                    {(() => {
                      const d = previousHistoryAssessment
                        ? formatDeltaBr(
                            activeHistoryAssessment.weightKg - previousHistoryAssessment.weightKg,
                            ' kg'
                          )
                        : null;
                      return (
                        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                          <span className="text-[10px] font-semibold text-slate-400 block">
                            Peso Total
                          </span>
                          <span className="text-lg font-black font-mono tabular-nums text-white block mt-0.5">
                            {formatNumBr(activeHistoryAssessment.weightKg)} kg
                          </span>
                          <span className="text-[10px] font-mono tabular-nums text-slate-400 block">
                            {d ? `${d.text} vs ant.` : 'Referência inicial'}
                          </span>
                        </div>
                      );
                    })()}

                    {/* % Gordura */}
                    {(() => {
                      const cur = activeHistoryAssessment.results.bodyFatPercent;
                      const prev = previousHistoryAssessment?.results.bodyFatPercent;
                      const d =
                        typeof cur === 'number' && typeof prev === 'number'
                          ? formatDeltaBr(cur - prev, '%')
                          : null;
                      return (
                        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                          <span className="text-[10px] font-semibold text-slate-400 block">
                            % de Gordura
                          </span>
                          <span className="text-lg font-black font-mono tabular-nums text-cyan-300 block mt-0.5">
                            {cur !== null ? `${formatNumBr(cur)}%` : '—'}
                          </span>
                          <span className="text-[10px] text-slate-400 block truncate">
                            {activeHistoryAssessment.results.bodyFatClassification || '—'}
                            {d ? ` · ${d.text}` : ''}
                          </span>
                        </div>
                      );
                    })()}

                    {/* Massa Magra */}
                    {(() => {
                      const cur = activeHistoryAssessment.results.leanMassKg;
                      const prev = previousHistoryAssessment?.results.leanMassKg;
                      const d =
                        typeof cur === 'number' && typeof prev === 'number'
                          ? formatDeltaBr(cur - prev, ' kg')
                          : null;
                      return (
                        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                          <span className="text-[10px] font-semibold text-slate-400 block">
                            Massa Magra
                          </span>
                          <span className="text-lg font-black font-mono tabular-nums text-emerald-400 block mt-0.5">
                            {cur !== null ? `${formatNumBr(cur)} kg` : '—'}
                          </span>
                          <span
                            className={`text-[10px] font-mono tabular-nums block ${
                              d?.sign === 'pos'
                                ? 'text-emerald-400'
                                : d?.sign === 'neg'
                                ? 'text-amber-300'
                                : 'text-slate-400'
                            }`}
                          >
                            {d ? `${d.text} vs ant.` : 'Massa livre'}
                          </span>
                        </div>
                      );
                    })()}

                    {/* Massa Gorda */}
                    {(() => {
                      const cur = activeHistoryAssessment.results.fatMassKg;
                      const prev = previousHistoryAssessment?.results.fatMassKg;
                      const d =
                        typeof cur === 'number' && typeof prev === 'number'
                          ? formatDeltaBr(cur - prev, ' kg')
                          : null;
                      return (
                        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                          <span className="text-[10px] font-semibold text-slate-400 block">
                            Massa Gorda
                          </span>
                          <span className="text-lg font-black font-mono tabular-nums text-amber-300 block mt-0.5">
                            {cur !== null ? `${formatNumBr(cur)} kg` : '—'}
                          </span>
                          <span
                            className={`text-[10px] font-mono tabular-nums block ${
                              d?.sign === 'neg'
                                ? 'text-emerald-400'
                                : d?.sign === 'pos'
                                ? 'text-amber-300'
                                : 'text-slate-400'
                            }`}
                          >
                            {d ? `${d.text} vs ant.` : 'Estimativa Siri'}
                          </span>
                        </div>
                      );
                    })()}

                    {/* IMC */}
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                      <span className="text-[10px] font-semibold text-slate-400 block">IMC</span>
                      <span className="text-lg font-black font-mono tabular-nums text-white block mt-0.5">
                        {formatNumBr(activeHistoryAssessment.results.bmi)}
                      </span>
                      <span className="text-[10px] text-slate-400 block truncate">
                        {activeHistoryAssessment.results.bmiCategory || '—'}
                      </span>
                    </div>

                    {/* RCQ */}
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                      <span className="text-[10px] font-semibold text-slate-400 block">RCQ</span>
                      <span className="text-lg font-black font-mono tabular-nums text-white block mt-0.5">
                        {formatNumBr(activeHistoryAssessment.results.whr, 2)}
                      </span>
                      <span className="text-[10px] text-slate-400 block truncate">
                        {activeHistoryAssessment.results.whrRisk || '—'}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Gráficos de Evolução (Recharts) */}
              <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <span className="text-xs font-extrabold text-white flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-emerald-400" />
                    <span>Gráficos de Evolução Corporal</span>
                  </span>
                  <div className="flex items-center gap-1.5 overflow-x-auto">
                    {(
                      [
                        { id: 'composicao', label: 'Composição (kg)' },
                        { id: 'gordura', label: '% Gordura' },
                        { id: 'circunferencias', label: 'Circunferências' },
                      ] as const
                    ).map((btn) => (
                      <button
                        key={btn.id}
                        type="button"
                        onClick={() => setChartView(btn.id)}
                        className={`h-9 px-3 rounded-lg border text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                          chartView === btn.id
                            ? 'bg-cyan-500 text-slate-950 border-slate-700'
                            : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                </div>

                {chartData.length < 2 ? (
                  <p className="text-xs text-slate-400 py-6 text-center bg-slate-950 rounded-xl border border-slate-800">
                    Registre pelo menos 2 avaliações em datas diferentes para visualizar a curva de evolução no gráfico.
                  </p>
                ) : (
                  <div className="w-full h-[260px] bg-slate-950 rounded-xl border border-slate-800 p-2 sm:p-3">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={chartData}
                        margin={{ top: 10, right: 16, left: -12, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis
                          dataKey="dateLabel"
                          stroke="#94a3b8"
                          tick={{ fill: '#94a3b8', fontSize: 11 }}
                        />
                        <YAxis
                          stroke="#94a3b8"
                          tick={{ fill: '#94a3b8', fontSize: 11 }}
                          domain={['auto', 'auto']}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#020617',
                            border: '1px solid #334155',
                            borderRadius: '12px',
                            fontSize: '12px',
                            color: '#f8fafc',
                          }}
                          labelFormatter={(_, payload) =>
                            payload?.[0]?.payload?.fullDate || ''
                          }
                        />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />

                        {chartView === 'composicao' && (
                          <>
                            <Line
                              type="monotone"
                              dataKey="peso"
                              name="Peso (kg)"
                              stroke="#38bdf8"
                              strokeWidth={2.5}
                              dot={{ r: 4, fill: '#38bdf8' }}
                              connectNulls
                            />
                            <Line
                              type="monotone"
                              dataKey="massaMagra"
                              name="Massa Magra (kg)"
                              stroke="#10b981"
                              strokeWidth={2.5}
                              dot={{ r: 4, fill: '#10b981' }}
                              connectNulls
                            />
                            <Line
                              type="monotone"
                              dataKey="massaGorda"
                              name="Massa Gorda (kg)"
                              stroke="#f59e0b"
                              strokeWidth={2.5}
                              dot={{ r: 4, fill: '#f59e0b' }}
                              connectNulls
                            />
                          </>
                        )}

                        {chartView === 'gordura' && (
                          <Line
                            type="monotone"
                            dataKey="bf"
                            name="% de Gordura"
                            stroke="#22d3ee"
                            strokeWidth={2.5}
                            dot={{ r: 4, fill: '#22d3ee' }}
                            connectNulls
                          />
                        )}

                        {chartView === 'circunferencias' && (
                          <>
                            <Line
                              type="monotone"
                              dataKey="cintura"
                              name="Cintura (cm)"
                              stroke="#f59e0b"
                              strokeWidth={2}
                              dot={{ r: 3.5 }}
                              connectNulls
                            />
                            <Line
                              type="monotone"
                              dataKey="abdomen"
                              name="Abdômen (cm)"
                              stroke="#f43f5e"
                              strokeWidth={2}
                              dot={{ r: 3.5 }}
                              connectNulls
                            />
                            <Line
                              type="monotone"
                              dataKey="quadril"
                              name="Quadril (cm)"
                              stroke="#a78bfa"
                              strokeWidth={2}
                              dot={{ r: 3.5 }}
                              connectNulls
                            />
                            <Line
                              type="monotone"
                              dataKey="bracoD"
                              name="Braço D (cm)"
                              stroke="#10b981"
                              strokeWidth={2}
                              dot={{ r: 3.5 }}
                              connectNulls
                            />
                            <Line
                              type="monotone"
                              dataKey="coxaD"
                              name="Coxa D (cm)"
                              stroke="#38bdf8"
                              strokeWidth={2}
                              dot={{ r: 3.5 }}
                              connectNulls
                            />
                          </>
                        )}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              {/* Detalhamento de Dobras & Circunferências (com Assimetria D/E) da Avaliação Selecionada */}
              {activeHistoryAssessment && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Dobras + Tronco */}
                  <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                        <span className="text-xs font-extrabold text-white">
                          Dobras Cutâneas (mm)
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-cyan-300">
                          Soma:{' '}
                          {activeHistoryAssessment.results.skinfoldSumMm !== null
                            ? `${formatNumBr(activeHistoryAssessment.results.skinfoldSumMm)} mm`
                            : '—'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {SKINFOLD_FIELDS_META.map((f) => {
                          const val = activeHistoryAssessment.skinfolds[f.key];
                          if (typeof val !== 'number' || val <= 0) return null;
                          return (
                            <div
                              key={f.key}
                              className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2"
                            >
                              <span className="text-xs text-slate-300 truncate">
                                {f.shortLabel}
                              </span>
                              <span className="text-xs font-mono tabular-nums font-bold text-white shrink-0">
                                {formatNumBr(val)} mm
                              </span>
                            </div>
                          );
                        })}
                        {Object.keys(activeHistoryAssessment.skinfolds).length === 0 && (
                          <p className="col-span-2 text-xs text-slate-500 py-2">
                            Nenhuma dobra cutânea registrada nesta avaliação.
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                        <span className="text-xs font-extrabold text-white">
                          Circunferências do Tronco (cm)
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {TRUNK_CIRCUMFERENCE_META.map((t) => {
                          const val = activeHistoryAssessment.circumferences[t.key];
                          return (
                            <div
                              key={t.key}
                              className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2"
                            >
                              <span className="text-xs text-slate-400 truncate">{t.label}</span>
                              <span className="text-xs font-mono tabular-nums font-bold text-white shrink-0">
                                {typeof val === 'number' && val > 0
                                  ? `${formatNumBr(val)} cm`
                                  : '—'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {activeHistoryAssessment.notes && (
                      <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                        <span className="text-[10px] font-bold text-slate-400 block">
                          Observações da Avaliação
                        </span>
                        <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">
                          {activeHistoryAssessment.notes}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Membros Bilaterais Direito × Esquerdo + Assimetria */}
                  <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                      <span className="text-xs font-extrabold text-white">
                        Membros — Direito × Esquerdo e Assimetria
                      </span>
                    </div>
                    <div className="space-y-2">
                      {BILATERAL_CIRCUMFERENCE_META.map((pair) => {
                        const r = activeHistoryAssessment.circumferences[pair.rightKey];
                        const l = activeHistoryAssessment.circumferences[pair.leftKey];
                        const asym = calculateBilateralAsymmetry(r, l);
                        return (
                          <div
                            key={pair.id}
                            className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <span className="text-xs font-bold text-white block">
                                {pair.label}
                              </span>
                              <div className="text-[11px] font-mono tabular-nums text-slate-400 flex items-center gap-2 mt-0.5">
                                <span>
                                  D: <strong className="text-slate-200">{formatNumBr(r)} cm</strong>
                                </span>
                                <span>·</span>
                                <span>
                                  E: <strong className="text-slate-200">{formatNumBr(l)} cm</strong>
                                </span>
                              </div>
                            </div>

                            <div className="shrink-0">
                              {!asym ? (
                                <span className="text-[11px] text-slate-500">Sem par</span>
                              ) : asym.dominantSide === 'Simétrico' ? (
                                <span className="text-[11px] font-bold text-emerald-400">
                                  Simétrico
                                </span>
                              ) : asym.hasAlert ? (
                                <span className="text-[11px] font-mono tabular-nums font-bold text-amber-300 flex items-center gap-1">
                                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                  <span>
                                    Assimetria {formatNumBr(asym.diffCm)} cm (
                                    {formatNumBr(asym.diffPercent)}%) ·{' '}
                                    {asym.dominantSide === 'Direito' ? 'D > E' : 'E > D'}
                                  </span>
                                </span>
                              ) : (
                                <span className="text-[11px] font-mono tabular-nums text-slate-300">
                                  Δ {formatNumBr(asym.diffCm)} cm ({formatNumBr(asym.diffPercent)}
                                  %) · {asym.dominantSide === 'Direito' ? 'D > E' : 'E > D'}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Lista do Histórico de Avaliações */}
              <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <span className="text-xs font-extrabold text-white">
                    Histórico de Avaliações ({assessments.length})
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Toque em uma data para visualizar os detalhes acima
                  </span>
                </div>

                <div className="space-y-2">
                  {assessments.map((item) => {
                    const isSelected = activeHistoryAssessment?.id === item.id;
                    return (
                      <div
                        key={item.id}
                        className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition ${
                          isSelected
                            ? 'bg-slate-950 border-cyan-500/70'
                            : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedHistoryId(item.id)}
                          className="text-left min-w-0 flex-1 cursor-pointer"
                        >
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-black font-mono tabular-nums text-white">
                              {formatAssessmentDateBr(item.date)}
                            </span>
                            <span className="text-[11px] text-cyan-400 font-semibold">
                              · {item.protocol === 'jp3' ? 'JP 3 Dobras' : 'JP 7 Dobras'}
                            </span>
                            {isSelected && (
                              <span className="text-[10px] font-bold text-emerald-400">
                                · Visualizando
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 flex-wrap text-[11px] font-mono tabular-nums text-slate-400 mt-1">
                            <span>Peso: {formatNumBr(item.weightKg)} kg</span>
                            <span>·</span>
                            <span className="text-cyan-300">
                              %G:{' '}
                              {item.results.bodyFatPercent !== null
                                ? `${formatNumBr(item.results.bodyFatPercent)}%`
                                : '—'}
                            </span>
                            <span>·</span>
                            <span className="text-emerald-400">
                              Magra:{' '}
                              {item.results.leanMassKg !== null
                                ? `${formatNumBr(item.results.leanMassKg)} kg`
                                : '—'}
                            </span>
                            {item.results.bmi !== null && (
                              <>
                                <span>·</span>
                                <span>IMC: {formatNumBr(item.results.bmi)}</span>
                              </>
                            )}
                          </div>
                        </button>

                        {!readOnly && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleEditAssessment(item)}
                              className="h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-cyan-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Editar</span>
                            </button>

                            {deleteConfirmId === item.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteAssessment(item.id)}
                                  className="h-9 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                                >
                                  Confirmar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirmId(null)}
                                  className="h-9 px-2.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 text-xs font-bold cursor-pointer whitespace-nowrap"
                                >
                                  Não
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmId(item.id)}
                                aria-label="Excluir avaliação"
                                className="h-9 w-9 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-rose-400 flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: COMPARAR DATAS (LADO A LADO COM VARIAÇÕES Δ)                   */}
      {/* ===================================================================== */}
      {activeTab === 'comparar' && (
        <div className="space-y-4">
          {assessments.length < 2 || !effectiveCompareBase || !effectiveCompareTarget ? (
            <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-2">
              <ArrowLeftRight className="w-7 h-7 text-cyan-400 mx-auto" />
              <h3 className="text-sm font-black text-white">
                Necessário ao menos 2 avaliações para comparar
              </h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Registre uma segunda avaliação em outra data para comparar variações de peso, % de gordura, massa magra, dobras e circunferências lado a lado.
              </p>
            </div>
          ) : (
            <>
              {/* Seletores das Duas Datas */}
              <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                    Avaliação Base (Anterior)
                  </label>
                  <select
                    value={effectiveCompareBase.id}
                    onChange={(e) => setCompareBaseId(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm font-bold text-white focus:outline-none focus:border-slate-600"
                  >
                    {assessments.map((a) => (
                      <option key={a.id} value={a.id}>
                        {formatAssessmentDateBr(a.date)} · {formatNumBr(a.weightKg)} kg ·{' '}
                        {a.results.bodyFatPercent !== null
                          ? `${formatNumBr(a.results.bodyFatPercent)}%`
                          : 'sem %G'}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                    Avaliação Comparada (Mais Recente)
                  </label>
                  <select
                    value={effectiveCompareTarget.id}
                    onChange={(e) => setCompareTargetId(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm font-bold text-white focus:outline-none focus:border-slate-600"
                  >
                    {assessments.map((a) => (
                      <option key={a.id} value={a.id}>
                        {formatAssessmentDateBr(a.date)} · {formatNumBr(a.weightKg)} kg ·{' '}
                        {a.results.bodyFatPercent !== null
                          ? `${formatNumBr(a.results.bodyFatPercent)}%`
                          : 'sem %G'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Tabela Comparativa */}
              <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-950 border-b border-slate-800 text-[11px] text-slate-400 font-bold">
                        <th className="py-3 px-4">Métrica</th>
                        <th className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatAssessmentDateBr(effectiveCompareBase.date)}
                        </th>
                        <th className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatAssessmentDateBr(effectiveCompareTarget.date)}
                        </th>
                        <th className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                          Variação (Δ)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80 text-xs">
                      {/* Composição Corporal */}
                      {(
                        [
                          {
                            label: 'Peso Corporal',
                            base: effectiveCompareBase.weightKg,
                            curr: effectiveCompareTarget.weightKg,
                            unit: ' kg',
                            decimals: 1,
                            preferLower: false,
                            neutral: true,
                          },
                          {
                            label: '% de Gordura (Siri)',
                            base: effectiveCompareBase.results.bodyFatPercent,
                            curr: effectiveCompareTarget.results.bodyFatPercent,
                            unit: '%',
                            decimals: 1,
                            preferLower: true,
                            neutral: false,
                          },
                          {
                            label: 'Massa Magra',
                            base: effectiveCompareBase.results.leanMassKg,
                            curr: effectiveCompareTarget.results.leanMassKg,
                            unit: ' kg',
                            decimals: 1,
                            preferLower: false,
                            neutral: false,
                          },
                          {
                            label: 'Massa Gorda',
                            base: effectiveCompareBase.results.fatMassKg,
                            curr: effectiveCompareTarget.results.fatMassKg,
                            unit: ' kg',
                            decimals: 1,
                            preferLower: true,
                            neutral: false,
                          },
                          {
                            label: 'Soma de Dobras',
                            base: effectiveCompareBase.results.skinfoldSumMm,
                            curr: effectiveCompareTarget.results.skinfoldSumMm,
                            unit: ' mm',
                            decimals: 1,
                            preferLower: true,
                            neutral: false,
                          },
                          {
                            label: 'IMC',
                            base: effectiveCompareBase.results.bmi,
                            curr: effectiveCompareTarget.results.bmi,
                            unit: '',
                            decimals: 1,
                            preferLower: false,
                            neutral: true,
                          },
                          {
                            label: 'RCQ (Cintura/Quadril)',
                            base: effectiveCompareBase.results.whr,
                            curr: effectiveCompareTarget.results.whr,
                            unit: '',
                            decimals: 2,
                            preferLower: true,
                            neutral: false,
                          },
                        ] as const
                      ).map((row) => {
                        const delta =
                          typeof row.base === 'number' && typeof row.curr === 'number'
                            ? row.curr - row.base
                            : null;
                        const formatted = formatDeltaBr(delta, row.unit, row.decimals);
                        const colorClass =
                          row.neutral || formatted.sign === 'zero'
                            ? 'text-slate-300'
                            : (row.preferLower && formatted.sign === 'neg') ||
                              (!row.preferLower && formatted.sign === 'pos')
                            ? 'text-emerald-400'
                            : 'text-amber-300';

                        return (
                          <tr key={row.label} className="hover:bg-slate-800/30">
                            <td className="py-2.5 px-4 font-bold text-white">{row.label}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300">
                              {row.base !== null
                                ? `${formatNumBr(row.base, row.decimals)}${row.unit}`
                                : '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-white">
                              {row.curr !== null
                                ? `${formatNumBr(row.curr, row.decimals)}${row.unit}`
                                : '—'}
                            </td>
                            <td
                              className={`py-2.5 px-4 text-right font-mono tabular-nums font-bold ${colorClass}`}
                            >
                              {formatted.text}
                            </td>
                          </tr>
                        );
                      })}

                      {/* Circunferências Tronco */}
                      <tr className="bg-slate-950/80">
                        <td
                          colSpan={4}
                          className="py-2 px-4 text-[10px] font-extrabold text-cyan-400 uppercase tracking-wider"
                        >
                          Circunferências do Tronco (cm)
                        </td>
                      </tr>
                      {TRUNK_CIRCUMFERENCE_META.map((t) => {
                        const base = effectiveCompareBase.circumferences[t.key] ?? null;
                        const curr = effectiveCompareTarget.circumferences[t.key] ?? null;
                        const delta =
                          typeof base === 'number' && typeof curr === 'number'
                            ? curr - base
                            : null;
                        const formatted = formatDeltaBr(delta, ' cm', 1);
                        return (
                          <tr key={t.key} className="hover:bg-slate-800/30">
                            <td className="py-2.5 px-4 text-slate-200 font-semibold">
                              {t.label}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300">
                              {base !== null ? `${formatNumBr(base)} cm` : '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-white">
                              {curr !== null ? `${formatNumBr(curr)} cm` : '—'}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-cyan-300">
                              {formatted.text}
                            </td>
                          </tr>
                        );
                      })}

                      {/* Circunferências Membros Bilaterais */}
                      <tr className="bg-slate-950/80">
                        <td
                          colSpan={4}
                          className="py-2 px-4 text-[10px] font-extrabold text-emerald-400 uppercase tracking-wider"
                        >
                          Circunferências de Membros — Direito e Esquerdo (cm)
                        </td>
                      </tr>
                      {BILATERAL_CIRCUMFERENCE_META.flatMap((pair) => [
                        { label: `${pair.label} — Direito`, key: pair.rightKey },
                        { label: `${pair.label} — Esquerdo`, key: pair.leftKey },
                      ]).map((side) => {
                        const base = effectiveCompareBase.circumferences[side.key] ?? null;
                        const curr = effectiveCompareTarget.circumferences[side.key] ?? null;
                        const delta =
                          typeof base === 'number' && typeof curr === 'number'
                            ? curr - base
                            : null;
                        const formatted = formatDeltaBr(delta, ' cm', 1);
                        return (
                          <tr key={side.key} className="hover:bg-slate-800/30">
                            <td className="py-2.5 px-4 text-slate-200 font-semibold">
                              {side.label}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300">
                              {base !== null ? `${formatNumBr(base)} cm` : '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-white">
                              {curr !== null ? `${formatNumBr(curr)} cm` : '—'}
                            </td>
                            <td
                              className={`py-2.5 px-4 text-right font-mono tabular-nums font-bold ${
                                formatted.sign === 'pos'
                                  ? 'text-emerald-400'
                                  : formatted.sign === 'neg'
                                  ? 'text-amber-300'
                                  : 'text-slate-400'
                              }`}
                            >
                              {formatted.text}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
