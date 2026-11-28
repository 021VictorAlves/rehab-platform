import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  Cell,
  PieChart,
  Pie,
} from 'recharts';
import {
  ArrowLeft,
  Activity,
  Calendar,
  Clock,
  Crosshair,
  TrendingUp,
  Award,
  Play,
  Download,
  CheckCircle2,
  Zap,
  Sparkles,
  FileText,
  Trash2,
  Users,
} from 'lucide-react';
import { DashboardService } from '../core/tracking';
import { PdfReportService } from '../core/reports';
import { PatientProfileService } from '../core/patients';
import type { PatientRecord } from '../core/patients';
import { ModalPreviaLaudoModal } from '../components/reports';
import { PatientManagerModal, PrivacyConsentBanner } from '../components/patients';
import { ReachHeatmapCard } from '../components/dashboard/ReachHeatmapCard';
import type { DashboardSummaryData } from '../core/tracking';

export function Dashboard() {
  const navigate = useNavigate();
  const dashboardService = DashboardService.getInstance();
  const patientService = PatientProfileService.getInstance();

  const [patients, setPatients] = useState<PatientRecord[]>(() => patientService.getPatients());
  const [selectedPatientId, setSelectedPatientId] = useState<string>(
    () => patientService.getActivePatientId() ?? 'ALL'
  );
  const [dashboardData, setDashboardData] = useState<DashboardSummaryData>(() =>
    dashboardService.getDashboardData(patientService.getActivePatientId() ?? 'ALL')
  );
  const [activeTab, setActiveTab] = useState<'movements' | 'accuracy' | 'time'>('movements');
  const [isPdfModalOpen, setIsPdfModalOpen] = useState(false);
  const [isPatientsModalOpen, setIsPatientsModalOpen] = useState(false);

  useEffect(() => {
    const unsub = patientService.subscribe(() => {
      const nextList = patientService.getPatients();
      setPatients(nextList);
      setSelectedPatientId((prev) => {
        if (prev !== 'ALL' && !nextList.some((p) => p.id === prev)) {
          return 'ALL';
        }
        return prev;
      });
    });
    return unsub;
  }, [patientService]);

  useEffect(() => {
    let cancelled = false;
    setDashboardData(dashboardService.getDashboardData(selectedPatientId));
    dashboardService.syncFromDatabase(selectedPatientId).then((synced) => {
      if (!cancelled) {
        setDashboardData(synced);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [dashboardService, selectedPatientId]);

  const selectedPatientObj = useMemo(
    () => (selectedPatientId === 'ALL' ? null : patients.find((p) => p.id === selectedPatientId) ?? null),
    [patients, selectedPatientId]
  );

  const pdfReportData = useMemo(
    () =>
      PdfReportService.getInstance().createFromDashboard(
        dashboardData,
        selectedPatientObj
          ? {
              patientName: selectedPatientObj.displayName,
              patientId: selectedPatientObj.code,
              condition: selectedPatientObj.condition,
              affectedLimb: selectedPatientObj.affectedLimb,
            }
          : undefined
      ),
    [dashboardData, selectedPatientObj]
  );

  const handleClearHistory = async () => {
    if (dashboardData.totalSessions === 0) return;
    const scopeMsg = selectedPatientObj
      ? `do paciente "${selectedPatientObj.displayName}"`
      : 'de TODOS os pacientes neste navegador';
    const confirmed = window.confirm(
      `Deseja apagar definitivamente o histórico de sessões ${scopeMsg}?`
    );
    if (!confirmed) return;

    if (selectedPatientObj) {
      await dashboardService.deletePatientData(selectedPatientObj.id);
    } else {
      await dashboardService.clearAllData();
    }
    setDashboardData(dashboardService.getDashboardData(selectedPatientId));
  };

  const handleOpenPdfReport = () => {
    setIsPdfModalOpen(true);
  };

  const handleExportRawJson = () => {
    const blob = new Blob([JSON.stringify(dashboardData, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', url);
    downloadAnchor.setAttribute('download', `reab_metricas_semanais_${Date.now()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const gradeDescriptionMap: Record<'S' | 'A' | 'B' | 'C', string> = {
    S: 'Grau S (Excelente)',
    A: 'Grau A (Muito Bom)',
    B: 'Grau B (Em Evolução)',
    C: 'Grau C (Inicial)',
  };

  const avgMinutesPerSession =
    dashboardData.totalSessions > 0
      ? Math.round((dashboardData.totalDurationSeconds / 60 / dashboardData.totalSessions) * 10) / 10
      : 0;

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col font-sans">
      {/* Top Header */}
      <header className="px-6 py-4 bg-slate-900/90 backdrop-blur-md flex flex-wrap justify-between items-center gap-4 border-b border-slate-800 shadow-xl">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/')}
            className="flex items-center space-x-2 text-slate-400 hover:text-white transition-colors bg-slate-800/80 hover:bg-slate-700 px-3.5 py-2 rounded-xl border border-slate-700/80 text-sm font-medium"
          >
            <ArrowLeft size={18} />
            <span>Início</span>
          </button>
          <div className="h-6 w-px bg-slate-800 hidden sm:block" />
          <div>
            <h1 className="text-xl font-black tracking-tight flex items-center gap-2 bg-gradient-to-r from-blue-400 via-sky-300 to-indigo-300 bg-clip-text text-transparent">
              <Activity className="w-5 h-5 text-sky-400" />
              Dashboard Clínico de Métricas
            </h1>
            <p className="text-xs text-slate-400 hidden sm:block">
              Acompanhamento longitudinal de recuperação motora, volume e evolução semanal
            </p>
          </div>
        </div>

        {/* Ações do Header */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Seletor de Paciente (Isolamento LGPD) */}
          <div className="flex items-center gap-1.5 bg-slate-800/90 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs">
            <Users size={14} className="text-sky-400 shrink-0" />
            <select
              aria-label="Filtrar métricas por paciente"
              value={selectedPatientId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedPatientId(nextId);
                patientService.setActivePatientId(nextId === 'ALL' ? null : nextId);
              }}
              className="bg-transparent text-slate-100 font-semibold focus:outline-none cursor-pointer pr-1"
            >
              <option value="ALL" className="bg-slate-900">
                Todos os Pacientes
              </option>
              {patients.map((p) => (
                <option key={p.id} value={p.id} className="bg-slate-900">
                  {p.displayName} ({p.code})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setIsPatientsModalOpen(true)}
              className="ml-1 px-2 py-0.5 rounded-lg bg-sky-600/30 hover:bg-sky-600/50 text-sky-300 font-bold text-[11px] transition-colors"
            >
              Gerenciar
            </button>
          </div>

          <button
            onClick={handleOpenPdfReport}
            title="Gerar Laudo Fisioterapêutico Consolidado (PDF Oficial com Gráficos)"
            className="flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-sky-600 hover:from-blue-500 hover:to-sky-500 text-white border border-blue-500/40 transition-all shadow-md shadow-blue-600/25"
          >
            <FileText size={15} className="text-cyan-200" />
            <span className="hidden md:inline">Exportar Laudo em PDF</span>
          </button>

          <button
            onClick={handleExportRawJson}
            title="Exportar Dados Brutos (JSON)"
            className="flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-all"
          >
            <Download size={14} />
            <span className="hidden xl:inline">JSON</span>
          </button>

          <button
            onClick={handleClearHistory}
            disabled={dashboardData.totalSessions === 0}
            title="Limpar Histórico Local de Sessões"
            className="flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl bg-slate-800 hover:bg-rose-950/70 text-slate-400 hover:text-rose-300 border border-slate-700 hover:border-rose-500/40 transition-all disabled:opacity-40 disabled:pointer-events-none"
          >
            <Trash2 size={15} />
            <span className="hidden lg:inline">Limpar Histórico</span>
          </button>

          <button
            onClick={() => navigate('/game')}
            className="px-4 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white rounded-xl font-bold text-xs uppercase tracking-wider transition-all shadow-lg shadow-blue-900/30 flex items-center gap-1.5"
          >
            <Play size={15} />
            <span>Nova Sessão</span>
          </button>
        </div>
      </header>

      {/* Main Content Layout */}
      <main className="flex-1 p-4 lg:p-8 max-w-7xl mx-auto w-full space-y-8">
        <PrivacyConsentBanner />

        {/* 1. Grade dos 4 Indicadores Chave (Sessões, Movimentos, Tempo, Precisão) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
          {/* Card 1: Sessões Realizadas */}
          <div className="bg-slate-900/80 backdrop-blur-xl p-5 rounded-3xl border border-slate-800 shadow-xl relative overflow-hidden group hover:border-blue-500/40 transition-all">
            <div className="absolute top-0 right-0 w-24 h-24 bg-blue-500/10 rounded-full blur-2xl group-hover:bg-blue-500/20 transition-all" />
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Sessões Realizadas
              </span>
              <div className="w-10 h-10 rounded-2xl bg-blue-500/10 border border-blue-500/30 flex items-center justify-center text-blue-400">
                <Calendar size={20} />
              </div>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-4xl font-black font-mono text-white">
                {dashboardData.totalSessions}
              </span>
              <span className="text-xs text-emerald-400 font-semibold flex items-center">
                {dashboardData.sessionsThisWeek > 0 ? (
                  <>
                    <TrendingUp size={13} className="mr-0.5" />+{dashboardData.sessionsThisWeek} nos últimos 7 dias
                  </>
                ) : (
                  <span className="text-slate-500">Sem sessões nos últimos 7 dias</span>
                )}
              </span>
            </div>
            <div className="mt-3 pt-3 border-t border-slate-800/80 text-[11px] text-slate-400 flex justify-between">
              <span>Meta semanal: 10 sessões</span>
              <strong className="text-blue-400 font-mono">{dashboardData.weeklyGoalPercentage}%</strong>
            </div>
          </div>

          {/* Card 2: Movimentos Executados */}
          <div className="bg-slate-900/80 backdrop-blur-xl p-5 rounded-3xl border border-slate-800 shadow-xl relative overflow-hidden group hover:border-amber-500/40 transition-all">
            <div className="absolute top-0 right-0 w-24 h-24 bg-amber-500/10 rounded-full blur-2xl group-hover:bg-amber-500/20 transition-all" />
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Movimentos Executados
              </span>
              <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
                <Zap size={20} />
              </div>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-4xl font-black font-mono text-amber-300">
                {dashboardData.totalMovements}
              </span>
              <span className="text-xs text-slate-400">repetições</span>
            </div>
            <div className="mt-3 pt-3 border-t border-slate-800/80 text-[11px] text-slate-400 flex justify-between">
              <span>Média últimos 7 dias</span>
              <strong className="text-amber-400 font-mono">
                {Math.round(dashboardData.totalMovements / 7)} reps/dia
              </strong>
            </div>
          </div>

          {/* Card 3: Tempo Total */}
          <div className="bg-slate-900/80 backdrop-blur-xl p-5 rounded-3xl border border-slate-800 shadow-xl relative overflow-hidden group hover:border-sky-500/40 transition-all">
            <div className="absolute top-0 right-0 w-24 h-24 bg-sky-500/10 rounded-full blur-2xl group-hover:bg-sky-500/20 transition-all" />
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Tempo Total
              </span>
              <div className="w-10 h-10 rounded-2xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400">
                <Clock size={20} />
              </div>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black font-mono text-sky-300">
                {dashboardData.totalDurationFormatted}
              </span>
            </div>
            <div className="mt-3 pt-3 border-t border-slate-800/80 text-[11px] text-slate-400 flex justify-between">
              <span>Tempo ativo na plataforma</span>
              <strong className="text-sky-400 font-mono">
                {dashboardData.totalSessions > 0 ? `~${avgMinutesPerSession} min/sessão` : '0 min/sessão'}
              </strong>
            </div>
          </div>

          {/* Card 4: Precisão Geral */}
          <div className="bg-slate-900/80 backdrop-blur-xl p-5 rounded-3xl border border-slate-800 shadow-xl relative overflow-hidden group hover:border-emerald-500/40 transition-all">
            <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/10 rounded-full blur-2xl group-hover:bg-emerald-500/20 transition-all" />
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Precisão Média
              </span>
              <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <Crosshair size={20} />
              </div>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-4xl font-black font-mono text-emerald-400">
                {dashboardData.totalSessions > 0 ? `${dashboardData.averageAccuracy}%` : '--'}
              </span>
              {dashboardData.accuracyDeltaPercentage !== null ? (
                <span
                  className={`text-xs font-semibold flex items-center ${
                    dashboardData.accuracyDeltaPercentage >= 0 ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  <TrendingUp size={13} className="mr-0.5" />
                  {dashboardData.accuracyDeltaPercentage >= 0
                    ? `+${dashboardData.accuracyDeltaPercentage}%`
                    : `${dashboardData.accuracyDeltaPercentage}%`}{' '}
                  vs início
                </span>
              ) : (
                <span className="text-xs text-slate-500">Coleta inicial</span>
              )}
            </div>
            <div className="mt-3 pt-3 border-t border-slate-800/80 text-[11px] text-slate-400 flex justify-between">
              <span>Classificação Clínica</span>
              <strong className="text-emerald-400 font-bold">
                {dashboardData.clinicalGrade
                  ? gradeDescriptionMap[dashboardData.clinicalGrade]
                  : 'Sem avaliação'}
              </strong>
            </div>
          </div>
        </div>

        {/* 2. Gráfico Principal de Evolução Semanal com Recharts */}
        <div className="bg-slate-900/90 backdrop-blur-xl p-6 rounded-3xl border border-slate-800 shadow-2xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-blue-400" />
                Evolução Semanal da Reabilitação
              </h3>
              <p className="text-xs text-slate-400">
                Acompanhamento dia a dia do volume motor, tempo de exercício e precisão de alcance
              </p>
            </div>

            {/* Alternador de Métrica do Gráfico */}
            <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
              <button
                onClick={() => setActiveTab('movements')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
                  activeTab === 'movements'
                    ? 'bg-blue-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Movimentos & Estrelas
              </button>
              <button
                onClick={() => setActiveTab('accuracy')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
                  activeTab === 'accuracy'
                    ? 'bg-emerald-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Precisão (%)
              </button>
              <button
                onClick={() => setActiveTab('time')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
                  activeTab === 'time'
                    ? 'bg-sky-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Tempo (min)
              </button>
            </div>
          </div>

          {/* Gráfico Recharts */}
          <div className="h-80 w-full pt-4">
            <ResponsiveContainer width="100%" height="100%">
              {activeTab === 'movements' ? (
                <AreaChart data={dashboardData.weeklyEvolution} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorMovimentos" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.6} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.0} />
                    </linearGradient>
                    <linearGradient id="colorEstrelas" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.6} />
                      <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="day" stroke="#64748b" tick={{ fill: '#94a3b8' }} />
                  <YAxis stroke="#64748b" tick={{ fill: '#94a3b8' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '16px',
                      color: '#fff',
                    }}
                  />
                  <Legend verticalAlign="top" height={36} />
                  <Area
                    type="monotone"
                    dataKey="movimentos"
                    name="Movimentos Totais"
                    stroke="#3b82f6"
                    strokeWidth={3}
                    fillOpacity={1}
                    fill="url(#colorMovimentos)"
                  />
                  <Area
                    type="monotone"
                    dataKey="estrelas"
                    name="Estrelas Coletadas"
                    stroke="#f59e0b"
                    strokeWidth={3}
                    fillOpacity={1}
                    fill="url(#colorEstrelas)"
                  />
                </AreaChart>
              ) : activeTab === 'accuracy' ? (
                <LineChart data={dashboardData.weeklyEvolution} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="day" stroke="#64748b" tick={{ fill: '#94a3b8' }} />
                  <YAxis domain={[0, 100]} stroke="#64748b" tick={{ fill: '#94a3b8' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '16px',
                      color: '#fff',
                    }}
                  />
                  <Legend verticalAlign="top" height={36} />
                  <Line
                    type="monotone"
                    dataKey="precisao"
                    name="Taxa de Precisão (%)"
                    stroke="#10b981"
                    strokeWidth={4}
                    dot={{ fill: '#10b981', r: 6 }}
                    activeDot={{ r: 8 }}
                  />
                </LineChart>
              ) : (
                <BarChart data={dashboardData.weeklyEvolution} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="day" stroke="#64748b" tick={{ fill: '#94a3b8' }} />
                  <YAxis stroke="#64748b" tick={{ fill: '#94a3b8' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '16px',
                      color: '#fff',
                    }}
                  />
                  <Legend verticalAlign="top" height={36} />
                  <Bar dataKey="tempoMinutos" name="Minutos de Treino" fill="#38bdf8" radius={[8, 8, 0, 0]} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>

        {/* 2.5 Mapa de Calor Espacial 4x4 de Cobertura Funcional */}
        <ReachHeatmapCard heatmap={dashboardData.aggregatedBiomechanics.reachHeatmap} />

        {/* 3. Seção Inferior: Distribuição de Exercícios & Histórico Recente */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Gráfico de Distribuição por Exercício */}
          <div className="bg-slate-900/90 backdrop-blur-xl p-6 rounded-3xl border border-slate-800 shadow-2xl flex flex-col justify-between">
            <div>
              <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-1 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-400" />
                Distribuição dos Exercícios
              </h3>
              <p className="text-xs text-slate-400 mb-4">
                Volume de repetições por tipo de atividade motora
              </p>

              <div className="h-56 w-full">
                {dashboardData.exerciseDistribution.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={dashboardData.exerciseDistribution}
                        cx="50%"
                        cy="50%"
                        innerRadius={50}
                        outerRadius={80}
                        paddingAngle={4}
                        dataKey="count"
                      >
                        {dashboardData.exerciseDistribution.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          borderColor: '#334155',
                          borderRadius: '12px',
                          color: '#fff',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-center text-xs text-slate-500 px-4">
                    Conclua sua primeira sessão para visualizar a distribuição real de exercícios.
                  </div>
                )}
              </div>
            </div>

            {/* Legenda dos Exercícios */}
            <div className="space-y-1.5 pt-2">
              {dashboardData.exerciseDistribution.map((item) => (
                <div key={item.name} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                    {item.name}
                  </span>
                  <span className="font-mono font-bold text-white">{item.count} reps</span>
                </div>
              ))}
            </div>
          </div>

          {/* Tabela de Histórico Recente de Sessões */}
          <div className="lg:col-span-2 bg-slate-900/90 backdrop-blur-xl p-6 rounded-3xl border border-slate-800 shadow-2xl flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  Sessões Recentes Realizadas
                </h3>
                <p className="text-xs text-slate-400">Registro histórico real das últimas atividades concluídas</p>
              </div>
              <button
                onClick={() => navigate('/game')}
                className="text-xs font-bold text-blue-400 hover:text-blue-300 transition-colors"
              >
                + Nova Sessão
              </button>
            </div>

            <div className="flex-1 overflow-x-auto">
              {dashboardData.recentSessions.length > 0 ? (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 uppercase tracking-wider">
                      <th className="pb-3 font-semibold">Data / Hora</th>
                      <th className="pb-3 font-semibold">Exercício / Minijogo</th>
                      <th className="pb-3 font-semibold text-center">Movimentos</th>
                      <th className="pb-3 font-semibold text-center">Duração</th>
                      <th className="pb-3 font-semibold text-center">Precisão</th>
                      <th className="pb-3 font-semibold text-center">Grau</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-sans">
                    {dashboardData.recentSessions.map((session) => (
                      <tr key={session.id} className="hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 font-medium text-slate-200">
                          {session.date} <span className="text-[10px] text-slate-500 block">{session.time}</span>
                        </td>
                        <td className="py-3 text-slate-300">{session.type}</td>
                        <td className="py-3 text-center font-mono font-bold text-amber-400">
                          {session.movements}
                        </td>
                        <td className="py-3 text-center font-mono text-slate-400">{session.duration}</td>
                        <td className="py-3 text-center font-mono font-bold text-emerald-400">
                          {session.accuracy}%
                        </td>
                        <td className="py-3 text-center">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-lg text-[10px] font-black font-mono border ${
                              session.grade === 'S'
                                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                : session.grade === 'A'
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                : 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                            }`}
                          >
                            {session.grade}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="py-12 flex flex-col items-center justify-center text-center gap-3">
                  <p className="text-sm text-slate-400">
                    Nenhuma sessão registrada ainda. Todos os gráficos refletem exclusivamente dados reais do paciente.
                  </p>
                  <button
                    onClick={() => navigate('/game')}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 transition-all"
                  >
                    <Play size={14} />
                    <span>Iniciar Primeira Sessão</span>
                  </button>
                </div>
              )}
            </div>

            {/* Dica Clínica de Progresso */}
            <div className="mt-4 pt-4 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
              {dashboardData.totalSessions > 0 ? (
                <span className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                  <Award size={15} />
                  Histórico calculado exclusivamente a partir de sessões concluídas no navegador.
                </span>
              ) : (
                <span className="text-slate-500">Aguardando primeira sessão terapêutica concluída.</span>
              )}
              <span>Total registrado: {dashboardData.totalSessions} sessões</span>
            </div>
          </div>
        </div>
      </main>

      {/* Modal de Prévia e Exportação do Laudo Clínico em PDF */}
      <ModalPreviaLaudoModal
        isOpen={isPdfModalOpen}
        onClose={() => setIsPdfModalOpen(false)}
        reportData={pdfReportData}
      />

      {/* Modal de Perfis de Pacientes (LGPD) */}
      <PatientManagerModal
        isOpen={isPatientsModalOpen}
        onClose={() => setIsPatientsModalOpen(false)}
        onPatientChanged={(active) => {
          setPatients(patientService.getPatients());
          setSelectedPatientId(active?.id ?? 'ALL');
        }}
      />
    </div>
  );
}
