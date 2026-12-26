'use client';

import React, { useState, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { CalendarEvent, Client, CompletedWorkoutRecord } from '@/types';
import { getLocalDateIso } from '@/lib/utils';
import {
  FileText,
  Printer,
  Download,
  X,
  Calendar,
  Filter,
  DollarSign,
  CheckCircle2,
  RotateCcw,
  XCircle,
  User,
  Dumbbell,
  Clock,
  Sparkles,
  Layers,
  ChevronDown,
  MessageCircle,
  Send,
  Share2,
  Copy,
  Check,
  Phone,
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

interface AgendaReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  events: CalendarEvent[];
  clients: Client[];
  completedWorkouts?: CompletedWorkoutRecord[];
}

export const AgendaReportModal: React.FC<AgendaReportModalProps> = ({
  isOpen,
  onClose,
  events,
  clients,
  completedWorkouts = [],
}) => {
  // Helpers para datas padrão (início do mês atual até final do mês ou data corrente)
  const getInitialDates = () => {
    const today = new Date();
    const y = today.getFullYear();
    const m = String(today.getMonth() + 1).padStart(2, '0');
    const d = String(today.getDate()).padStart(2, '0');
    return {
      todayStr: `${y}-${m}-${d}`,
      firstDayOfMonth: `${y}-${m}-01`,
      lastDayOfMonth: getLocalDateIso(new Date(y, today.getMonth() + 1, 0)),
    };
  };

  const initialDates = getInitialDates();

  // Estados de Filtro
  const [startDate, setStartDate] = useState<string>(initialDates.firstDayOfMonth);
  const [endDate, setEndDate] = useState<string>(initialDates.lastDayOfMonth);
  const [selectedClientId, setSelectedClientId] = useState<string>('todos');
  const [includedStatuses, setIncludedStatuses] = useState<Record<string, boolean>>({
    realizado: true,
    confirmado: true,
    reagendado: true,
    falta: true,
  });

  // Ajustes de Valores Financeiros por Aluno no Relatório (Personalização em tempo real)
  // Permite ao treinador ajustar o valor da sessão avulsa ou contrato diretamente na tela
  const [customValues, setCustomValues] = useState<Record<string, number>>({});
  const [showValueAdjustments, setShowValueAdjustments] = useState(false);

  const getClientValue = useCallback((client: Client): number => {
    if (customValues[client.id] !== undefined) {
      return customValues[client.id];
    }
    const isAvulsa = client.contractType === 'Avulsa' || client.contractType === 'Presencial - Avulsa';
    return client.contractValue || (isAvulsa ? 80 : 350);
  }, [customValues]);

  const handleUpdateCustomValue = (clientId: string, val: number) => {
    setCustomValues((prev) => ({
      ...prev,
      [clientId]: Math.max(0, val),
    }));
  };

  // Predefinições rápidas de período
  const applyPreset = (preset: 'hoje' | 'semana' | 'mes' | 'tudo') => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');

    if (preset === 'hoje') {
      const today = `${y}-${m}-${d}`;
      setStartDate(today);
      setEndDate(today);
    } else if (preset === 'semana') {
      const dayOfWeek = now.getDay(); // 0 Dom .. 6 Sab
      const first = new Date(now);
      first.setDate(now.getDate() - dayOfWeek);
      const last = new Date(first);
      last.setDate(first.getDate() + 6);
      setStartDate(getLocalDateIso(first));
      setEndDate(getLocalDateIso(last));
    } else if (preset === 'mes') {
      setStartDate(`${y}-${m}-01`);
      setEndDate(getLocalDateIso(new Date(y, now.getMonth() + 1, 0)));
    } else if (preset === 'tudo') {
      const validDates = events
        .map((e) => e.date)
        .filter((dt) => typeof dt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dt))
        .sort();
      if (validDates.length > 0) {
        setStartDate(validDates[0]);
        setEndDate(validDates[validDates.length - 1]);
      } else {
        setStartDate(`${y}-01-01`);
        setEndDate(`${y}-12-31`);
      }
    }
  };

  // Eventos no período e aluno selecionados (antes do filtro de checkboxes de status)
  const eventsInScope = useMemo(() => {
    return events.filter((evt) => {
      if (startDate && evt.date < startDate) return false;
      if (endDate && evt.date > endDate) return false;
      if (selectedClientId !== 'todos' && evt.clientId !== selectedClientId) {
        return false;
      }
      return true;
    });
  }, [events, startDate, endDate, selectedClientId]);

  const statusCountsInScope = useMemo(() => {
    return {
      realizado: eventsInScope.filter((e) => e.status === 'realizado').length,
      confirmado: eventsInScope.filter((e) => (e.status || 'confirmado') === 'confirmado').length,
      reagendado: eventsInScope.filter((e) => e.status === 'reagendado').length,
      falta: eventsInScope.filter((e) => e.status === 'falta').length,
    };
  }, [eventsInScope]);

  // Filtragem dos eventos
  const filteredEvents = useMemo(() => {
    return eventsInScope.filter((evt) => {
      const statusKey = evt.status || 'confirmado';
      if (!includedStatuses[statusKey]) return false;
      return true;
    }).sort((a, b) => {
      // Ordenação cronológica por data e hora
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.startTime.localeCompare(b.startTime);
    });
  }, [eventsInScope, includedStatuses]);

  // Cruzamento do evento com histórico de treino executado
  const getWorkoutDetailsForEvent = useCallback((event: CalendarEvent) => {
    // 1. Tentar encontrar CompletedWorkoutRecord que coincida com o aluno e data
    // Formato da data no record: "DD/MM/YYYY"
    const [y, m, d] = event.date.split('-');
    const formattedDate = `${d}/${m}/${y}`;

    const matchingWorkouts = completedWorkouts.filter((w) => {
      if (w.clientId !== event.clientId) return false;
      if (w.date === formattedDate) return true;
      if (w.completedAt) {
        const localCompletedIso = getLocalDateIso(new Date(w.completedAt));
        if (localCompletedIso === event.date) return true;
      }
      return false;
    });

    const normalizedEventTitle = (event.title || '').trim().toLowerCase();
    const matchingWorkout =
      (normalizedEventTitle
        ? matchingWorkouts.find((w) => {
            const s = (w.splitName || '').trim().toLowerCase();
            const p = (w.programName || '').trim().toLowerCase();
            return (
              (s && (normalizedEventTitle === s || normalizedEventTitle.includes(s) || s.includes(normalizedEventTitle))) ||
              (p && (normalizedEventTitle === p || normalizedEventTitle.includes(p)))
            );
          })
        : undefined) || matchingWorkouts[0];

    if (matchingWorkout) {
      const exCount = matchingWorkout.exercises?.length || 0;
      const totalSets = matchingWorkout.exercises?.reduce((acc, ex) => acc + (ex.sets?.length || 0), 0) || 0;
      const prog = (matchingWorkout.programName || '').trim();
      const split = (matchingWorkout.splitName || '').trim();
      const title =
        prog &&
        split &&
        prog.toLowerCase() !== split.toLowerCase() &&
        split.toLowerCase() !== 'treino realizado'
          ? `${prog} • ${split}`
          : split || prog || event.title;
      return {
        title,
        duration: matchingWorkout.durationFormatted,
        volumeKg: matchingWorkout.totalVolumeKg,
        summary: `${exCount} exercícios • ${totalSets} séries cumpridas`,
        isFromExecution: true,
      };
    }

    // Se não encontrou execução gravada, usa o título e notas do agendamento
    return {
      title: event.title || 'Treino Personalizado',
      duration: undefined,
      volumeKg: undefined,
      summary: event.notes || 'Sem observações adicionais',
      isFromExecution: false,
    };
  }, [completedWorkouts]);

  // Cálculos Financeiros por Plano do Cliente (Mensal, Semanal e Avulsa)
  const financialSummary = useMemo(() => {
    let avulsasCount = 0;
    let avulsasRealizadasCount = 0;
    let avulsasAgendadasCount = 0;
    let avulsasTotalValue = 0;
    const avulsasDetails: Array<{ clientName: string; date: string; value: number; status: string }> = [];

    // Conjuntos de alunos únicos que tiveram aulas no período
    const clientesComAulas = new Set<string>();
    filteredEvents.forEach((evt) => {
      if (evt.clientId) clientesComAulas.add(evt.clientId);
    });

    // Separar clientes por plano
    let alunosMensalCount = 0;
    let totalMensalValue = 0;
    let alunosSemanalCount = 0;
    let totalSemanalValue = 0;
    let alunosOnlineCount = 0;
    let totalOnlineValue = 0;

    // 1. Para aulas AVULSAS: somar o valor por cada aula realizada ou agendada (a realizar) no período
    filteredEvents.forEach((evt) => {
      const client = clients.find((c) => c.id === evt.clientId);
      const contract = client?.contractType || 'Presencial - Avulsa';
      const statusKey = evt.status || 'confirmado';

      // Se for contrato Avulso e status for 'realizado' ou 'confirmado' (Agendada a realizar)
      if (contract === 'Avulsa' || contract === 'Presencial - Avulsa') {
        if (statusKey === 'realizado' || statusKey === 'confirmado') {
          avulsasCount++;
          if (statusKey === 'realizado') {
            avulsasRealizadasCount++;
          } else {
            avulsasAgendadasCount++;
          }
          const val = client ? getClientValue(client) : 80;
          avulsasTotalValue += val;
          avulsasDetails.push({
            clientName: evt.clientName || client?.name || 'Aluno',
            date: evt.date,
            value: val,
            status: statusKey,
          });
        }
      }
    });

    // 2. Para Planos Mensais, Semanais e Online: calcular com base nos alunos com plano ativo ou que tiveram atividade
    const clientesFiltrados = selectedClientId === 'todos'
      ? clients.filter((c) => clientesComAulas.has(c.id) || (c.contractType !== 'Avulsa' && c.contractType !== 'Presencial - Avulsa'))
      : clients.filter((c) => c.id === selectedClientId);

    clientesFiltrados.forEach((client) => {
      const val = getClientValue(client);
      const ct = client.contractType || '';
      if (ct === 'Mensal' || ct === 'Presencial - Mensal') {
        alunosMensalCount++;
        totalMensalValue += val;
      } else if (ct === 'Semanal' || ct === 'Presencial - Semanal') {
        alunosSemanalCount++;
        totalSemanalValue += val;
      } else if (ct.startsWith('Online')) {
        alunosOnlineCount++;
        totalOnlineValue += val;
      }
    });

    const totalGeral = avulsasTotalValue + totalMensalValue + totalSemanalValue + totalOnlineValue;

    // Contadores de status de aulas
    const totalAulas = filteredEvents.length;
    const realizadas = filteredEvents.filter((e) => e.status === 'realizado').length;
    const agendadas = filteredEvents.filter((e) => (e.status || 'confirmado') === 'confirmado').length;
    const reagendadas = filteredEvents.filter((e) => e.status === 'reagendado').length;
    const faltas = filteredEvents.filter((e) => e.status === 'falta').length;

    return {
      avulsasCount,
      avulsasRealizadasCount,
      avulsasAgendadasCount,
      avulsasTotalValue,
      avulsasDetails,
      alunosMensalCount,
      totalMensalValue,
      alunosSemanalCount,
      totalSemanalValue,
      alunosOnlineCount,
      totalOnlineValue,
      totalGeral,
      totalAulas,
      realizadas,
      agendadas,
      reagendadas,
      faltas,
    };
  }, [filteredEvents, clients, selectedClientId, getClientValue]);

  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  // Estados para Envio por WhatsApp (PDF + Mensagem Editável)
  const [isWhatsappModalOpen, setIsWhatsappModalOpen] = useState(false);
  const [whatsappRecipientId, setWhatsappRecipientId] = useState<string>('todos');
  const [whatsappPhone, setWhatsappPhone] = useState<string>('');
  const [whatsappMessage, setWhatsappMessage] = useState<string>('');
  const [copiedWhatsappMsg, setCopiedWhatsappMsg] = useState(false);
  const [whatsappFeedback, setWhatsappFeedback] = useState<string | null>(null);

  // Construtor unificado do documento PDF (usado tanto no download direto quanto no envio via WhatsApp)
  const buildReportPdfDoc = useCallback(() => {
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const primaryPurple: [number, number, number] = [124, 58, 237];
    const darkSlate: [number, number, number] = [15, 23, 42];
    const textMuted: [number, number, number] = [100, 116, 139];

    // Header Banner
    doc.setFillColor(...primaryPurple);
    doc.rect(0, 0, 210, 22, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(255, 255, 255);
    doc.text('IRONCOACH - RELATÓRIO DE AULAS & FINANCEIRO', 14, 14);

    // Metadata Info
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...textMuted);
    const generatedAt = new Date().toLocaleString('pt-BR');
    doc.text(`Gerado em: ${generatedAt}`, 14, 29);
    doc.text(
      `Período: ${startDate.split('-').reverse().join('/')} até ${endDate.split('-').reverse().join('/')}`,
      14,
      34
    );

    const alunoNome =
      selectedClientId === 'todos'
        ? 'Todos os Alunos'
        : clients.find((c) => c.id === selectedClientId)?.name || 'Aluno Selecionado';
    doc.text(`Filtro Aluno: ${alunoNome}`, 14, 39);

    // Card Resumo Financeiro & Métricas
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(14, 43, 182, 32, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...darkSlate);
    doc.text('RESUMO GERAL DO PERÍODO', 18, 50);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(`• Total de Aulas no Período: ${financialSummary.totalAulas}`, 18, 56);
    doc.text(
      `• Realizadas: ${financialSummary.realizadas}   |   • Agendadas (a realizar): ${financialSummary.agendadas}`,
      18,
      61
    );
    doc.text(`• Reagendadas: ${financialSummary.reagendadas}   |   • Faltas: ${financialSummary.faltas}`, 18, 66);

    doc.text(
      `• Avulsas (${financialSummary.avulsasCount} somadas: ${financialSummary.avulsasRealizadasCount} real. + ${financialSummary.avulsasAgendadasCount} a realizar): R$ ${financialSummary.avulsasTotalValue.toFixed(2)}`,
      105,
      56
    );
    doc.text(
      `• Planos Mensais/Semanais/Online: R$ ${(financialSummary.totalMensalValue + financialSummary.totalSemanalValue + financialSummary.totalOnlineValue).toFixed(2)}`,
      105,
      61
    );

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(5, 150, 105);
    doc.setFontSize(9);
    doc.text(`TOTAL FATURADO ESTIMADO: R$ ${financialSummary.totalGeral.toFixed(2)}`, 105, 68);

    // Tabela de Aulas
    const tableData = filteredEvents.map((evt) => {
      const client = clients.find((c) => c.id === evt.clientId);
      const workoutDetails = getWorkoutDetailsForEvent(evt);
      const statusLabel =
        evt.status === 'realizado'
          ? 'Realizado'
          : evt.status === 'reagendado'
          ? 'Reagendado'
          : evt.status === 'falta'
          ? 'Falta'
          : 'Agendada (A realizar)';

      const clientPlan = client ? `${client.contractType || 'Avulsa'}` : 'Avulsa';
      const clientVal = client ? `R$ ${getClientValue(client).toFixed(2)}` : 'R$ 80,00';

      const workoutDesc = workoutDetails.isFromExecution
        ? `${workoutDetails.title}\n(${workoutDetails.summary}${workoutDetails.duration ? ` • ${workoutDetails.duration}` : ''})`
        : `${workoutDetails.title}${evt.notes ? `\nObs: ${evt.notes}` : ''}`;

      return [
        `${evt.date.split('-').reverse().join('/')}\n${evt.startTime} - ${evt.endTime}`,
        evt.clientName || client?.name || 'Aluno',
        statusLabel,
        workoutDesc,
        `${clientPlan}\n${clientVal}`,
      ];
    });

    autoTable(doc, {
      startY: 79,
      head: [['Data / Hora', 'Aluno', 'Status', 'Descrição do Treino', 'Plano & Valor']],
      body: tableData,
      theme: 'striped',
      headStyles: {
        fillColor: primaryPurple,
        textColor: 255,
        fontStyle: 'bold',
        fontSize: 8,
      },
      styles: {
        fontSize: 7.5,
        cellPadding: 2,
        valign: 'middle',
      },
      columnStyles: {
        0: { cellWidth: 26 },
        1: { cellWidth: 32, fontStyle: 'bold' },
        2: { cellWidth: 25 },
        3: { cellWidth: 69 },
        4: { cellWidth: 30 },
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 2) {
          const val = data.cell.raw;
          if (val === 'Realizado') {
            data.cell.styles.textColor = [5, 150, 105];
            data.cell.styles.fontStyle = 'bold';
          } else if (val === 'Agendada (A realizar)') {
            data.cell.styles.textColor = [124, 58, 237];
            data.cell.styles.fontStyle = 'bold';
          } else if (val === 'Reagendado') {
            data.cell.styles.textColor = [217, 119, 6];
            data.cell.styles.fontStyle = 'bold';
          } else if (val === 'Falta') {
            data.cell.styles.textColor = [225, 29, 72];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
    });

    const studentSlug =
      selectedClientId !== 'todos'
        ? `_${(clients.find((c) => c.id === selectedClientId)?.name || 'Aluno').replace(/\s+/g, '_')}`
        : '';
    const fileName = `Relatorio_Aulas_Financeiro${studentSlug}_${startDate}_a_${endDate}.pdf`;

    return { doc, fileName };
  }, [startDate, endDate, selectedClientId, clients, financialSummary, filteredEvents, getClientValue, getWorkoutDetailsForEvent]);

  // Exportação direta e garantida em arquivo PDF nativo (A4 Vetorial com tabelas e resumo financeiro)
  const handleExportPdf = () => {
    setIsGeneratingPdf(true);
    try {
      const { doc, fileName } = buildReportPdfDoc();
      doc.save(fileName);
    } catch (err) {
      console.error('Erro ao gerar PDF:', err);
      window.print();
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // Gera o modelo de mensagem padrão para o WhatsApp com saudação, resumo de aulas e valor total
  const buildDefaultWhatsappMessage = useCallback(
    (targetClientId?: string) => {
      const effectiveClientId = targetClientId !== undefined ? targetClientId : selectedClientId;
      const targetClient =
        effectiveClientId !== 'todos'
          ? clients.find((c) => c.id === effectiveClientId)
          : undefined;

      const periodStr = `${startDate.split('-').reverse().join('/')} a ${endDate
        .split('-')
        .reverse()
        .join('/')}`;

      const greeting = targetClient
        ? `Olá, *${targetClient.name}*! Tudo bem?`
        : 'Olá! Tudo bem?';

      const planLine = targetClient
        ? `\n• Aluno(a): *${targetClient.name}* (${targetClient.contractType})`
        : '';

      const avulsasLine =
        financialSummary.avulsasCount > 0
          ? `• Aulas Avulsas (${financialSummary.avulsasCount} somadas: ${financialSummary.avulsasRealizadasCount} realizadas + ${financialSummary.avulsasAgendadasCount} a realizar): R$ ${financialSummary.avulsasTotalValue.toLocaleString(
              'pt-BR',
              { minimumFractionDigits: 2 }
            )}\n`
          : '';

      return (
        `${greeting}\n\n` +
        `Segue o *Relatório de Aulas & Financeiro* referente ao período de *${periodStr}*:${planLine}\n\n` +
        `*Resumo de Frequência no Período:*\n` +
        `• Total de aulas no período: ${financialSummary.totalAulas}\n` +
        `• Realizadas: ${financialSummary.realizadas}\n` +
        `• Agendadas (a realizar): ${financialSummary.agendadas}\n` +
        `• Reagendadas: ${financialSummary.reagendadas}\n` +
        `• Faltas: ${financialSummary.faltas}\n\n` +
        `*Resumo Financeiro:*\n` +
        avulsasLine +
        `• *Valor Total: R$ ${financialSummary.totalGeral.toLocaleString('pt-BR', {
          minimumFractionDigits: 2,
        })}*\n\n` +
        `O relatório completo em PDF segue em anexo. Qualquer dúvida estou à disposição!`
      );
    },
    [selectedClientId, clients, startDate, endDate, financialSummary]
  );

  // Normaliza o número de telefone para o formato internacional do WhatsApp (DDI 55 padrão Brasil)
  const normalizeWhatsappPhone = (rawPhone: string): string => {
    const digits = rawPhone.replace(/\D/g, '');
    if (!digits) return '';
    if (digits.length === 10 || digits.length === 11) {
      return `55${digits}`;
    }
    return digits;
  };

  // Abre o painel de envio via WhatsApp preenchendo automaticamente o aluno e a mensagem
  const handleOpenWhatsappPanel = () => {
    setWhatsappFeedback(null);
    let initialRecipient = selectedClientId;
    if (initialRecipient === 'todos') {
      const uniqueClientIds = Array.from(new Set(filteredEvents.map((e) => e.clientId).filter(Boolean)));
      if (uniqueClientIds.length === 1) {
        initialRecipient = uniqueClientIds[0];
      } else if (clients.length > 0) {
        initialRecipient = clients[0].id;
      }
    }
    setWhatsappRecipientId(initialRecipient);
    const clientObj = clients.find((c) => c.id === initialRecipient);
    setWhatsappPhone(clientObj?.phone || '');
    setWhatsappMessage(buildDefaultWhatsappMessage(initialRecipient));
    setIsWhatsappModalOpen(true);
  };

  // Quando o treinador troca o aluno destinatário no painel do WhatsApp
  const handleChangeWhatsappRecipient = (newClientId: string) => {
    setWhatsappRecipientId(newClientId);
    const clientObj = clients.find((c) => c.id === newClientId);
    setWhatsappPhone(clientObj?.phone || '');
    setWhatsappMessage(buildDefaultWhatsappMessage(newClientId));
  };

  // Copia a mensagem para a área de transferência
  const handleCopyWhatsappMessage = async () => {
    try {
      await navigator.clipboard.writeText(whatsappMessage);
      setCopiedWhatsappMsg(true);
      setTimeout(() => setCopiedWhatsappMsg(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  // Envia abrindo a conversa do WhatsApp com a mensagem preenchida + baixando o PDF automaticamente
  const handleSendWhatsappDirect = () => {
    setIsGeneratingPdf(true);
    setWhatsappFeedback(null);
    try {
      const { doc, fileName } = buildReportPdfDoc();
      doc.save(fileName);

      const cleanPhone = normalizeWhatsappPhone(whatsappPhone);
      const encodedMsg = encodeURIComponent(whatsappMessage);
      const waUrl = cleanPhone
        ? `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodedMsg}`
        : `https://api.whatsapp.com/send?text=${encodedMsg}`;

      const link = document.createElement('a');
      link.href = waUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setWhatsappFeedback(
        `O arquivo PDF (${fileName}) foi baixado automaticamente e a conversa no WhatsApp foi aberta com a sua mensagem! Agora basta anexar o PDF baixado na conversa.`
      );
    } catch (err) {
      console.error('Erro ao preparar envio para WhatsApp:', err);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // Compartilha o arquivo PDF diretamente via menu nativo do celular (Web Share API Level 2) junto com a mensagem
  const handleShareWhatsappNativeFile = async () => {
    setIsGeneratingPdf(true);
    setWhatsappFeedback(null);
    try {
      const { doc, fileName } = buildReportPdfDoc();
      const pdfBlob = doc.output('blob');
      const pdfFile = new File([pdfBlob], fileName, { type: 'application/pdf' });

      try {
        await navigator.clipboard.writeText(whatsappMessage);
      } catch {
        // ignore clipboard permission errors
      }

      const nav = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
      };

      if (nav.canShare && nav.canShare({ files: [pdfFile] })) {
        await navigator.share({
          files: [pdfFile],
          title: 'Relatório de Aulas & Financeiro',
          text: whatsappMessage,
        });
        setWhatsappFeedback(
          'Relatório PDF compartilhado com sucesso! (A mensagem também foi copiada para a área de transferência caso precise colar).'
        );
      } else {
        // Fallback automático caso o navegador atual (ex: Desktop) não suporte compartilhamento direto de arquivo
        handleSendWhatsappDirect();
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        handleSendWhatsappDirect();
      }
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // Função para impressão limpa
  const handlePrintDocument = () => {
    try {
      window.print();
    } catch {
      handleExportPdf();
    }
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 backdrop-blur-md pl-[max(0.5rem,var(--sal))] pr-[max(0.5rem,var(--sar))] sm:px-4 pt-[calc(var(--sat)+0.5rem)] pb-[calc(var(--sab)+0.5rem)] print:p-0 print:bg-white print:static print:inset-auto">
      {/* Container Principal do Modal de Relatório */}
      <div className="w-full max-w-5xl rounded-2xl sm:rounded-3xl bg-slate-900 border border-slate-800  flex flex-col max-h-modal-safe sm:max-h-[92dvh] overflow-hidden print:max-h-none print:overflow-visible print: print:border-none print:bg-white print:text-black print:rounded-none">
        
        {/* CABEÇALHO DO MODAL */}
        <div className="p-3.5 sm:p-6 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-slate-900 print:border-b-2 print:border-black print:pb-4">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-purple-600 flex items-center justify-center text-white  shrink-0 print:hidden">
              <FileText className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-xl font-black text-white truncate print:text-black">
                  Relatório de Aulas & Financeiro
                </h2>
                <span className="hidden sm:inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-purple-500/10 text-purple-400 border border-slate-800 shrink-0 print:hidden">
                  Agenda Pro
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-400 print:text-slate-600 mt-0.5 truncate">
                Período:{' '}
                <strong className="text-slate-200 print:text-black">
                  {startDate.split('-').reverse().join('/')} até {endDate.split('-').reverse().join('/')}
                </strong>{' '}
                • {filteredEvents.length} registros
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 print:hidden">
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar Relatório"
              className="w-9 h-9 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition active:scale-95 touch-manipulation cursor-pointer shrink-0"
              title="Fechar Relatório"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* CORPO DO RELATÓRIO COM ROLAGEM */}
        <div className="p-3.5 sm:p-6 space-y-5 sm:space-y-6 overflow-y-auto flex-1 min-h-0 print:overflow-visible print:p-0">
          
          {/* SEÇÃO 1: FILTROS DINÂMICOS (Oculto na Impressão/PDF) */}
          <div className="p-4 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-4 print:hidden">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-purple-400" />
                Filtros do Relatório
              </span>

              {/* Botões rápidos de período */}
              <div className="grid grid-cols-4 sm:flex sm:items-center gap-1 w-full sm:w-auto">
                {(
                  [
                    { id: 'hoje', label: 'Hoje' },
                    { id: 'semana', label: 'Esta Semana' },
                    { id: 'mes', label: 'Este Mês' },
                    { id: 'tudo', label: 'Todos' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p.id)}
                    className="h-7 px-1.5 sm:px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white text-[10px] sm:text-[11px] font-semibold border border-slate-800 transition active:scale-95 whitespace-nowrap text-center truncate"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Data Inicial */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Data Inicial
                </label>
                <div className="relative">
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-slate-700 font-mono"
                  />
                </div>
              </div>

              {/* Data Final */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Data Final
                </label>
                <div className="relative">
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-slate-700 font-mono"
                  />
                </div>
              </div>

              {/* Seleção de Aluno */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Filtrar por Aluno
                </label>
                <select
                  value={selectedClientId}
                  onChange={(e) => setSelectedClientId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-slate-700"
                >
                  <option value="todos">Todos os Alunos ({clients.length})</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.contractType})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Checkboxes de Status (Realizadas, Agendadas, Reagendadas, Faltas) */}
            <div className="flex items-center gap-3 pt-2 border-t border-slate-800 flex-wrap">
              <span className="text-[11px] font-bold text-slate-400">Incluir no Relatório:</span>
              
              <label className="flex items-center gap-1.5 cursor-pointer text-xs font-semibold text-slate-300 hover:text-white">
                <input
                  type="checkbox"
                  checked={includedStatuses.realizado}
                  onChange={(e) =>
                    setIncludedStatuses((prev) => ({ ...prev, realizado: e.target.checked }))
                  }
                  className="rounded bg-slate-900 border-slate-700 text-emerald-500  w-3.5 h-3.5"
                />
                <span className="flex items-center gap-1 text-emerald-400 tabular-nums">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Realizadas ({statusCountsInScope.realizado})
                </span>
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer text-xs font-semibold text-slate-300 hover:text-white">
                <input
                  type="checkbox"
                  checked={includedStatuses.confirmado}
                  onChange={(e) =>
                    setIncludedStatuses((prev) => ({ ...prev, confirmado: e.target.checked }))
                  }
                  className="rounded bg-slate-900 border-slate-700 text-purple-500  w-3.5 h-3.5"
                />
                <span className="flex items-center gap-1 text-purple-400 tabular-nums">
                  <Calendar className="w-3.5 h-3.5" />
                  Agendadas ({statusCountsInScope.confirmado} a realizar)
                </span>
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer text-xs font-semibold text-slate-300 hover:text-white">
                <input
                  type="checkbox"
                  checked={includedStatuses.reagendado}
                  onChange={(e) =>
                    setIncludedStatuses((prev) => ({ ...prev, reagendado: e.target.checked }))
                  }
                  className="rounded bg-slate-900 border-slate-700 text-amber-500  w-3.5 h-3.5"
                />
                <span className="flex items-center gap-1 text-amber-400 tabular-nums">
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reagendadas ({statusCountsInScope.reagendado})
                </span>
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer text-xs font-semibold text-slate-300 hover:text-white">
                <input
                  type="checkbox"
                  checked={includedStatuses.falta}
                  onChange={(e) =>
                    setIncludedStatuses((prev) => ({ ...prev, falta: e.target.checked }))
                  }
                  className="rounded bg-slate-900 border-slate-700 text-rose-500  w-3.5 h-3.5"
                />
                <span className="flex items-center gap-1 text-rose-400 tabular-nums">
                  <XCircle className="w-3.5 h-3.5" />
                  Faltas ({statusCountsInScope.falta})
                </span>
              </label>

              <button
                type="button"
                onClick={() => setShowValueAdjustments(!showValueAdjustments)}
                className="ml-auto text-[11px] font-bold text-purple-400 hover:text-purple-300 flex items-center gap-1"
              >
                <span>Ajustar Valores dos Planos</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showValueAdjustments ? 'rotate-180' : ''}`} />
              </button>
            </div>

            {/* Painel Expansível de Ajuste de Valores por Aluno */}
            {showValueAdjustments && (
              <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 space-y-2 animate-in fade-in duration-150">
                <span className="text-[11px] font-bold text-purple-300 flex items-center gap-1">
                  <DollarSign className="w-3.5 h-3.5 text-purple-400" />
                  Valores dos Alunos (Obtidos do cadastro • Ajuste se necessário para este cálculo):
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {clients.map((c) => (
                    <div
                      key={c.id}
                      className="p-2 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between gap-2"
                    >
                      <div className="truncate">
                        <span className="text-xs font-bold text-white block truncate">{c.name}</span>
                        <span className="text-[10px] text-slate-400">Plano: {c.contractType}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-xs font-mono text-emerald-400">R$</span>
                        <input
                          type="number"
                          value={getClientValue(c)}
                          onChange={(e) => handleUpdateCustomValue(c.id, parseFloat(e.target.value) || 0)}
                          className="w-16 px-1.5 py-1 rounded bg-slate-900 border border-slate-700 text-xs font-mono text-white text-right focus:outline-none focus:border-slate-700"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* SEÇÃO 2: RESUMO FINANCEIRO E DE AULAS */}
          <div>
            <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
              <h3 className="text-sm font-black text-white uppercase tracking-wider flex items-center gap-2 print:text-black">
                <DollarSign className="w-4 h-4 text-emerald-400 print:text-black" />
                Resumo Financeiro & Desempenho
              </h3>
              <span className="text-xs text-slate-400 tabular-nums print:text-slate-600">
                {financialSummary.realizadas} realizadas • {financialSummary.agendadas} agendadas (a realizar)
              </span>
            </div>

            <div className={`grid grid-cols-2 ${financialSummary.alunosOnlineCount > 0 ? 'sm:grid-cols-3 lg:grid-cols-5' : 'sm:grid-cols-4'} gap-3`}>
              {/* Card 1: Aulas Avulsas (Soma do valor das realizadas + agendadas conforme solicitado pelo usuário) */}
              <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 print:bg-white print:border print:border-black">
                <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wide block print:text-black">
                  Aulas Avulsas
                </span>
                <span className="text-xl sm:text-2xl font-black text-white font-mono tabular-nums block mt-1 print:text-black">
                  R$ {financialSummary.avulsasTotalValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </span>
                <span className="text-[11px] text-slate-400 tabular-nums mt-1 block print:text-slate-700">
                  {financialSummary.avulsasCount} {financialSummary.avulsasCount === 1 ? 'aula somada' : 'aulas somadas'} ({financialSummary.avulsasRealizadasCount} real. • {financialSummary.avulsasAgendadasCount} a realizar)
                </span>
              </div>

              {/* Card 2: Planos Semanais */}
              <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 print:bg-white print:border print:border-black">
                <span className="text-[11px] font-bold text-indigo-400 uppercase tracking-wide block print:text-black">
                  Planos Semanais
                </span>
                <span className="text-xl sm:text-2xl font-black text-white font-mono tabular-nums block mt-1 print:text-black">
                  R$ {financialSummary.totalSemanalValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </span>
                <span className="text-[11px] text-slate-400 tabular-nums mt-1 block print:text-slate-700">
                  {financialSummary.alunosSemanalCount} alunos com plano semanal
                </span>
              </div>

              {/* Card 3: Planos Mensais */}
              <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 print:bg-white print:border print:border-black">
                <span className="text-[11px] font-bold text-purple-400 uppercase tracking-wide block print:text-black">
                  Planos Mensais
                </span>
                <span className="text-xl sm:text-2xl font-black text-white font-mono tabular-nums block mt-1 print:text-black">
                  R$ {financialSummary.totalMensalValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </span>
                <span className="text-[11px] text-slate-400 tabular-nums mt-1 block print:text-slate-700">
                  {financialSummary.alunosMensalCount} alunos com plano mensal
                </span>
              </div>

              {/* Card 4: Planos Online (quando houver) */}
              {financialSummary.alunosOnlineCount > 0 && (
                <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 print:bg-white print:border print:border-black">
                  <span className="text-[11px] font-bold text-cyan-400 uppercase tracking-wide block print:text-black">
                    Planos Online
                  </span>
                  <span className="text-xl sm:text-2xl font-black text-white font-mono tabular-nums block mt-1 print:text-black">
                    R$ {financialSummary.totalOnlineValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </span>
                  <span className="text-[11px] text-slate-400 tabular-nums mt-1 block print:text-slate-700">
                    {financialSummary.alunosOnlineCount} {financialSummary.alunosOnlineCount === 1 ? 'aluno com plano online' : 'alunos com plano online'}
                  </span>
                </div>
              )}

              {/* Card Final: Faturamento Total Consolidado */}
              <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 print:bg-white print:border print:border-black">
                <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wide block print:text-black">
                  Receita Consolidada
                </span>
                <span className="text-xl sm:text-2xl font-black text-emerald-400 font-mono tabular-nums block mt-1 print:text-black">
                  R$ {financialSummary.totalGeral.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </span>
                <span className="text-[11px] text-slate-400 mt-1 block print:text-slate-700">
                  Total de avulsas + planos
                </span>
              </div>
            </div>

            {/* Fita de Status das Aulas */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 text-center">
              <div className="py-2 px-3 rounded-xl bg-emerald-950/20 border border-slate-800 flex items-center justify-center gap-2 print:border-black">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 print:text-black" />
                <span className="text-xs font-bold tabular-nums text-emerald-300 print:text-black">
                  {financialSummary.realizadas} Realizadas
                </span>
              </div>

              <div className="py-2 px-3 rounded-xl bg-purple-950/20 border border-slate-800 flex items-center justify-center gap-2 print:border-black">
                <Calendar className="w-3.5 h-3.5 text-purple-400 print:text-black" />
                <span className="text-xs font-bold tabular-nums text-purple-300 print:text-black">
                  {financialSummary.agendadas} Agendadas (a realizar)
                </span>
              </div>

              <div className="py-2 px-3 rounded-xl bg-amber-950/20 border border-slate-800 flex items-center justify-center gap-2 print:border-black">
                <RotateCcw className="w-3.5 h-3.5 text-amber-400 print:text-black" />
                <span className="text-xs font-bold tabular-nums text-amber-300 print:text-black">
                  {financialSummary.reagendadas} Reagendadas
                </span>
              </div>

              <div className="py-2 px-3 rounded-xl bg-rose-950/20 border border-slate-800 flex items-center justify-center gap-2 print:border-black">
                <XCircle className="w-3.5 h-3.5 text-rose-400 print:text-black" />
                <span className="text-xs font-bold tabular-nums text-rose-300 print:text-black">
                  {financialSummary.faltas} Faltas
                </span>
              </div>
            </div>
          </div>

          {/* SEÇÃO 3: TABELA DETALHADA DAS AULAS (LEDGER) */}
          <div className="space-y-3">
            <h3 className="text-sm font-black text-white uppercase tracking-wider flex items-center gap-2 print:text-black">
              <Layers className="w-4 h-4 text-purple-400 print:text-black" />
              Detalhamento das Aulas ({filteredEvents.length})
            </h3>

            {filteredEvents.length === 0 ? (
              <div className="p-8 rounded-2xl bg-slate-950/50 border border-slate-800 text-center space-y-2">
                <Calendar className="w-8 h-8 text-slate-600 mx-auto" />
                <p className="text-xs font-bold text-slate-300">Nenhum registro encontrado no período selecionado.</p>
                <p className="text-[11px] text-slate-500">Tente ajustar as datas inicial e final ou os filtros de status.</p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-950/90 print:border print:border-black print:rounded-none">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-900/80 text-slate-400 uppercase font-bold text-[10px] tracking-wider print:bg-slate-200 print:text-black print:border-black">
                      <th className="p-3">Data & Horário</th>
                      <th className="p-3">Aluno</th>
                      <th className="p-3">Plano</th>
                      <th className="p-3">Status</th>
                      <th className="p-3">Treino Realizado / Descrição</th>
                      <th className="p-3 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 print:divide-black">
                    {filteredEvents.map((evt) => {
                      const client = clients.find((c) => c.id === evt.clientId);
                      const workoutDetails = getWorkoutDetailsForEvent(evt);
                      const contract = client?.contractType || 'Avulsa';
                      const value = client ? getClientValue(client) : 80;
                      const statusKey = evt.status || 'confirmado';

                      // Badge de status
                      const statusMap = {
                        realizado: {
                          label: 'Realizada',
                          cls: 'bg-emerald-500/10 text-emerald-400 border border-slate-800 print:text-black',
                          icon: CheckCircle2,
                        },
                        reagendado: {
                          label: 'Reagendada',
                          cls: 'bg-amber-500/10 text-amber-400 border border-slate-800 print:text-black',
                          icon: RotateCcw,
                        },
                        falta: {
                          label: 'Falta',
                          cls: 'bg-rose-500/10 text-rose-400 border border-slate-800 print:text-black',
                          icon: XCircle,
                        },
                        confirmado: {
                          label: 'Agendada (A realizar)',
                          cls: 'bg-purple-500/10 text-purple-400 border border-slate-800 print:text-black',
                          icon: Calendar,
                        },
                        cancelado: {
                          label: 'Cancelada',
                          cls: 'bg-slate-800 text-slate-400 border border-slate-700 print:text-black',
                          icon: X,
                        },
                      };

                      const currentStatus = statusMap[statusKey] || statusMap.confirmado;
                      const StatusIcon = currentStatus.icon;

                      return (
                        <tr
                          key={evt.id}
                          className="hover:bg-slate-900/50 transition-colors print:hover:bg-transparent"
                        >
                          {/* Data e Horário */}
                          <td className="p-3 whitespace-nowrap">
                            <span className="font-mono tabular-nums font-bold text-white block print:text-black">
                              {evt.date.split('-').reverse().join('/')}
                            </span>
                            <span className="text-[11px] text-slate-400 font-mono tabular-nums flex items-center gap-1 mt-0.5 print:text-slate-600">
                              <Clock className="w-3 h-3 text-purple-400 print:hidden" />
                              {evt.startTime} - {evt.endTime}
                            </span>
                          </td>

                          {/* Aluno */}
                          <td className="p-3">
                            <span className="font-bold text-white block print:text-black">
                              {evt.clientName}
                            </span>
                          </td>

                          {/* Plano do Aluno */}
                          <td className="p-3 whitespace-nowrap">
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              contract === 'Avulsa' || contract === 'Presencial - Avulsa'
                                ? 'bg-amber-500/10 text-amber-300 border border-slate-800'
                                : contract === 'Semanal' || contract === 'Presencial - Semanal'
                                ? 'bg-indigo-500/10 text-indigo-300 border border-slate-800'
                                : contract.startsWith('Online')
                                ? 'bg-cyan-500/10 text-cyan-300 border border-slate-800'
                                : 'bg-purple-500/10 text-purple-300 border border-slate-800'
                            } print:border-black print:text-black`}>
                              {contract}
                            </span>
                          </td>

                          {/* Status */}
                          <td className="p-3 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold ${currentStatus.cls}`}>
                              <StatusIcon className="w-3 h-3" />
                              <span>{currentStatus.label}</span>
                            </span>
                            {evt.status === 'reagendado' && evt.rescheduledDate && (
                              <span className="block text-[10px] text-amber-300 mt-1 font-mono tabular-nums">
                                ↺ Nova data: {evt.rescheduledDate.split('-').reverse().join('/')} {evt.rescheduledTime ? `às ${evt.rescheduledTime}` : ''}
                              </span>
                            )}
                          </td>

                          {/* Descrição do Treino Realizado */}
                          <td className="p-3 max-w-xs">
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-1.5">
                                <Dumbbell className="w-3.5 h-3.5 text-cyan-400 shrink-0 print:hidden" />
                                <span className="font-semibold text-slate-200 truncate block print:text-black">
                                  {workoutDetails.title}
                                </span>
                              </div>
                              <span className="text-[11px] text-slate-400 block print:text-slate-600">
                                {workoutDetails.summary}
                              </span>
                              {workoutDetails.volumeKg && workoutDetails.volumeKg > 0 && (
                                <span className="text-[10px] font-mono tabular-nums text-emerald-400 block print:text-black">
                                  Volume: {workoutDetails.volumeKg.toLocaleString('pt-BR')} kg {workoutDetails.duration ? `• ${workoutDetails.duration}` : ''}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Valor Financeiro */}
                          <td className="p-3 text-right font-mono tabular-nums font-bold whitespace-nowrap">
                            {contract === 'Avulsa' || contract === 'Presencial - Avulsa' ? (
                              <div>
                                <span className="text-emerald-400 print:text-black">
                                  R$ {value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                </span>
                                <span className={`text-[9px] block font-sans ${
                                  statusKey === 'realizado'
                                    ? 'text-emerald-400/80'
                                    : statusKey === 'confirmado'
                                    ? 'text-purple-400'
                                    : 'text-slate-400'
                                }`}>
                                  {statusKey === 'realizado'
                                    ? 'faturado (realizada)'
                                    : statusKey === 'confirmado'
                                    ? 'a realizar (somado)'
                                    : 'não faturado'}
                                </span>
                              </div>
                            ) : (
                              <div>
                                <span className="text-slate-300 print:text-black">
                                  R$ {value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                </span>
                                <span className="text-[9px] text-slate-400 block font-sans">
                                  {contract === 'Semanal' || contract === 'Presencial - Semanal'
                                    ? 'por semana'
                                    : contract.startsWith('Online')
                                    ? contract.toLowerCase()
                                    : 'por mês'}
                                </span>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* RODAPÉ DO RELATÓRIO PARA IMPRESSÃO / PDF */}
          <div className="hidden print:block pt-6 border-t-2 border-black text-center text-xs text-black space-y-1">
            <p className="font-bold">IRON COACH PWA - Sistema Profissional de Gestão de Treinamento & Agenda</p>
            <p>Relatório gerado em {new Date().toLocaleDateString('pt-BR')} às {new Date().toLocaleTimeString('pt-BR')}</p>
          </div>
        </div>

        {/* PAINEL EXPANSÍVEL DE ENVIO VIA WHATSAPP (PDF + MENSAGEM EDITÁVEL) */}
        {isWhatsappModalOpen && (
          <div className="p-3.5 sm:p-5 border-t border-slate-800 bg-slate-900/95 space-y-3.5 sm:space-y-4 max-h-[45dvh] overflow-y-auto shrink-0 animate-in fade-in slide-in-from-bottom-2 duration-150 print:hidden">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-slate-800 flex items-center justify-center text-emerald-400">
                  <MessageCircle className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs sm:text-sm font-black text-white">
                    Enviar Relatório em PDF pelo WhatsApp
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Revise ou edite a mensagem abaixo e confirme o envio para o WhatsApp do aluno.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsWhatsappModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                title="Fechar painel do WhatsApp"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Seleção do Aluno Destinatário */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Selecionar Aluno Destinatário
                </label>
                <select
                  value={whatsappRecipientId}
                  onChange={(e) => handleChangeWhatsappRecipient(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-slate-700"
                >
                  <option value="todos">Geral / Informar número manualmente</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.phone ? `(${c.phone})` : '(Sem telefone cadastrado)'}
                    </option>
                  ))}
                </select>
              </div>

              {/* Telefone do WhatsApp */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  WhatsApp de Destino (com DDD)
                </label>
                <div className="relative flex items-center">
                  <Phone className="w-3.5 h-3.5 text-emerald-400 absolute left-3 pointer-events-none" />
                  <input
                    type="tel"
                    value={whatsappPhone}
                    onChange={(e) => setWhatsappPhone(e.target.value)}
                    placeholder="Ex: (11) 99999-9999"
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white font-mono tabular-nums focus:outline-none focus:border-slate-700"
                  />
                </div>
              </div>
            </div>

            {/* Mensagem Editável */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold text-slate-300">
                  Mensagem que acompanha o Relatório PDF (Editável)
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setWhatsappMessage(buildDefaultWhatsappMessage(whatsappRecipientId))}
                    className="text-[11px] font-semibold text-purple-400 hover:text-purple-300 transition"
                  >
                    Restaurar modelo padrão
                  </button>
                  <span className="text-slate-700">•</span>
                  <button
                    type="button"
                    onClick={handleCopyWhatsappMessage}
                    className="flex items-center gap-1 text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 transition"
                  >
                    {copiedWhatsappMsg ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>Copiado!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copiar texto</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
              <textarea
                rows={6}
                value={whatsappMessage}
                onChange={(e) => setWhatsappMessage(e.target.value)}
                className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-100 leading-relaxed focus:outline-none focus:border-slate-700 resize-y"
              />
            </div>

            {whatsappFeedback && (
              <div className="p-3 rounded-xl bg-emerald-950/40 border border-slate-800 text-xs text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{whatsappFeedback}</span>
              </div>
            )}

            <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-1.5 sm:gap-2 pt-1">
              <button
                type="button"
                onClick={handleShareWhatsappNativeFile}
                disabled={isGeneratingPdf}
                className="flex items-center justify-center gap-1.5 h-8 sm:h-9 px-2.5 sm:px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 hover:text-emerald-200 text-[11px] sm:text-xs font-bold border border-slate-800 transition active:scale-95 disabled:opacity-50 whitespace-nowrap"
                title="Compartilhar arquivo PDF diretamente pelo aplicativo no celular"
              >
                <Share2 className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">Compartilhar PDF</span>
                <span className="hidden sm:inline">Compartilhar Arquivo PDF (App / Celular)</span>
              </button>

              <button
                type="button"
                onClick={handleSendWhatsappDirect}
                disabled={isGeneratingPdf}
                className="flex items-center justify-center gap-1.5 h-8 sm:h-9 px-2.5 sm:px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] sm:text-xs font-bold   transition active:scale-95 disabled:opacity-50 whitespace-nowrap"
                title="Baixar o PDF automaticamente e abrir a conversa do aluno no WhatsApp com a mensagem preenchida"
              >
                <Send className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">WhatsApp + PDF</span>
                <span className="hidden sm:inline">Baixar PDF + Abrir WhatsApp do Aluno</span>
              </button>
            </div>
          </div>
        )}

        {/* RODAPÉ DO MODAL (Botões de Ação) */}
        <div className="p-3 sm:p-5 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 bg-slate-950/80 rounded-b-2xl sm:rounded-b-3xl shrink-0 print:hidden">
          <div className="hidden sm:block text-xs text-slate-400">
            Exportação compatível com PDF (formato A4), envio via WhatsApp e impressoras padrão.
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-1.5 sm:gap-2 w-full sm:w-auto sm:ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="h-8 sm:h-9 px-2.5 sm:px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] sm:text-xs font-semibold transition active:scale-95 whitespace-nowrap flex items-center justify-center touch-manipulation cursor-pointer"
            >
              Fechar
            </button>
            <button
              type="button"
              onClick={handlePrintDocument}
              className="flex items-center justify-center gap-1.5 h-8 sm:h-9 px-2.5 sm:px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] sm:text-xs font-semibold border border-slate-700 active:scale-95 transition whitespace-nowrap touch-manipulation cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-purple-400 shrink-0" />
              <span>Imprimir</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (isWhatsappModalOpen) {
                  setIsWhatsappModalOpen(false);
                } else {
                  handleOpenWhatsappPanel();
                }
              }}
              className="flex items-center justify-center gap-1.5 h-8 sm:h-9 px-2.5 sm:px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] sm:text-xs font-bold   active:scale-95 transition whitespace-nowrap touch-manipulation cursor-pointer"
              title="Enviar relatório em PDF pelo WhatsApp com mensagem personalizada"
            >
              <MessageCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="sm:hidden">WhatsApp (PDF)</span>
              <span className="hidden sm:inline">Enviar WhatsApp (PDF)</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={isGeneratingPdf}
              className="flex items-center justify-center gap-1.5 h-8 sm:h-9 px-2.5 sm:px-5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-[11px] sm:text-xs font-bold   active:scale-95 transition disabled:opacity-50 whitespace-nowrap touch-manipulation cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="sm:hidden">{isGeneratingPdf ? 'Gerando...' : 'Baixar PDF'}</span>
              <span className="hidden sm:inline">{isGeneratingPdf ? 'Gerando...' : 'Baixar Relatório (PDF)'}</span>
            </button>
          </div>
        </div>

      </div>
    </div>,
    document.body
  );
};
