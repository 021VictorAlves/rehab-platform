import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Award,
  ArrowRight,
  RotateCcw,
  Star as StarIcon,
  Timer,
  Crosshair,
  Zap,
  Activity,
  BarChart3,
  FileText,
} from 'lucide-react';
import type { GameMetrics, GameSummary } from '../core/games/reach-stars';
import { DashboardService } from '../core/tracking';
import { DatabaseService } from '../core/database';
import { PdfReportService } from '../core/reports';
import { PatientProfileService } from '../core/patients';
import { ModalPreviaLaudoModal } from '../components/reports';

interface MovementResult {
  id: string;
  name: string;
  count: number;
}

export function Metrics() {
  const location = useLocation();
  const navigate = useNavigate();

  const reachStars: GameSummary | undefined = location.state?.reachStars;
  const metrics: GameMetrics | undefined = location.state?.metrics || reachStars?.metrics;
  const movements: MovementResult[] = location.state?.movements || [];
  const biomechanics = reachStars?.biomechanics;

  const score: number = metrics?.score ?? (location.state?.score || 0);
  const starsCollected = metrics?.starsCollected ?? 0;
  const accuracy = metrics?.accuracyPercentage ?? 100;
  const elapsedSeconds = metrics?.elapsedSeconds ?? 0;
  const avgReaction = metrics?.averageReactionTimeMs ?? 0;
  const leftHits = metrics?.leftHandHits ?? 0;
  const rightHits = metrics?.rightHandHits ?? 0;
  const grade =
    reachStars?.performanceGrade ??
    (accuracy >= 90 ? 'S' : accuracy >= 75 ? 'A' : accuracy >= 60 ? 'B' : 'C');

  const totalMovements = movements.reduce((acc, m) => acc + m.count, 0) + starsCollected;
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);

  const sessionId = useMemo(
    () =>
      (location.state as { sessionId?: string } | null)?.sessionId ??
      `sess_classic_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    [location.state]
  );
  const persistedSessionRef = useRef<string | null>(null);

  const reportData = useMemo(
    () =>
      PdfReportService.getInstance().createFromGameMetrics(
        metrics || {
          score,
          elapsedTimeMs: elapsedSeconds * 1000,
          elapsedSeconds,
          accuracyPercentage: accuracy,
          totalAttempts: totalMovements,
          successfulHits: starsCollected,
          starsCollected,
          leftHandHits: leftHits,
          rightHandHits: rightHits,
          averageReactionTimeMs: avgReaction,
          fastestHitMs: 0,
          maxCombo: 1,
          currentCombo: 1,
        },
        'Minijogo Reach Stars & Reabilitação',
        movements,
        undefined,
        biomechanics
      ),
    [
      accuracy,
      avgReaction,
      biomechanics,
      elapsedSeconds,
      leftHits,
      metrics,
      movements,
      rightHits,
      score,
      starsCollected,
      totalMovements,
    ]
  );

  // Persistência local estruturada em IndexedDB e agregação no Dashboard (com guarda anti-duplicidade)
  useEffect(() => {
    if (elapsedSeconds <= 2 || persistedSessionRef.current === sessionId) {
      return;
    }
    persistedSessionRef.current = sessionId;

    const completedAt = Date.now();
    const exerciseId = starsCollected > 0 ? 'reach_stars' : 'postural_ai';
    const exerciseName = starsCollected > 0 ? 'Reach Stars Minijogo' : 'Reconhecimento Postural';
    const activePatientId = PatientProfileService.getInstance().getActivePatientId() ?? undefined;

    // 1. Agregação no Dashboard com telemetria real
    DashboardService.getInstance().recordCompletedSession({
      id: sessionId,
      patientId: activePatientId,
      completedAt,
      score,
      durationSeconds: elapsedSeconds,
      accuracy,
      movementsCount: totalMovements > 0 ? totalMovements : 1,
      starsCollected,
      movementName: starsCollected > 0 ? 'Reach Stars Clássico' : 'Reconhecimento Postural',
      grade,
      averageReactionTimeMs: avgReaction,
      fastestHitMs: metrics?.fastestHitMs,
      maxCombo: metrics?.maxCombo ?? 1,
      leftLimbHits: leftHits,
      rightLimbHits: rightHits,
      biomechanics,
    });

    // 2. Persistência em IndexedDB
    const db = DatabaseService.getInstance();
    db.initDefaultExercises().catch(() => {});

    db.saveSession({
      id: sessionId,
      patientId: activePatientId,
      exerciseId,
      exerciseName,
      startedAt: completedAt - Math.round(elapsedSeconds * 1000),
      completedAt,
      durationSeconds: Math.round(elapsedSeconds),
      totalRepetitions: totalMovements > 0 ? totalMovements : 1,
      accuracyPercentage: accuracy,
      score,
      targetsHit: starsCollected,
      leftLimbHits: leftHits,
      rightLimbHits: rightHits,
      averageReactionTimeMs: avgReaction,
      fastestHitMs: metrics?.fastestHitMs,
      maxCombo: metrics?.maxCombo ?? 1,
      performanceGrade: grade,
      biomechanics,
      syncStatus: 'LOCAL',
    }).catch((err) => console.warn('Erro ao salvar sessão no IndexedDB:', err));

    if (score > 0) {
      db.saveScore({
        id: `score_${sessionId}`,
        sessionId,
        gameType: starsCollected > 0 ? 'REACH_STARS' : 'EXERCISE_SESSION',
        score,
        starsCollected,
        accuracyPercentage: accuracy,
        averageReactionTimeMs: avgReaction,
        fastestHitMs: metrics?.fastestHitMs,
        leftHandHits: leftHits,
        rightHandHits: rightHits,
        maxCombo: metrics?.maxCombo ?? 1,
        timestamp: completedAt,
      }).catch((err) => console.warn('Erro ao salvar score no IndexedDB:', err));
    }

    db.saveMetric({
      id: `metric_${sessionId}`,
      sessionId,
      exerciseId,
      timestamp: completedAt,
      repetitionNumber: Math.max(1, totalMovements),
      amplitude: biomechanics?.hasRealData ? biomechanics.peakShoulderElevationDeg : 0,
      averageVelocity: biomechanics?.hasRealData ? biomechanics.averageAngularVelocityDegPerSec : 0,
      peakVelocity: biomechanics?.hasRealData ? biomechanics.peakAngularVelocityDegPerSec : 0,
      smoothnessScore: biomechanics?.hasRealData ? biomechanics.smoothnessIndex : accuracy,
      accuracyPercentage: accuracy,
    }).catch((err) => console.warn('Erro ao salvar métrica no IndexedDB:', err));
  }, [
    accuracy,
    avgReaction,
    biomechanics,
    elapsedSeconds,
    grade,
    leftHits,
    metrics,
    rightHits,
    score,
    sessionId,
    starsCollected,
    totalMovements,
  ]);

  const gradeColors: Record<string, string> = {
    S: 'from-amber-400 to-yellow-500 text-slate-950 border-amber-300',
    A: 'from-emerald-400 to-green-500 text-slate-950 border-emerald-300',
    B: 'from-sky-400 to-blue-500 text-slate-950 border-sky-300',
    C: 'from-slate-400 to-slate-500 text-slate-950 border-slate-300',
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-4 sm:p-6 font-sans">
      <div className="max-w-2xl w-full bg-slate-900/95 backdrop-blur-2xl rounded-3xl shadow-2xl p-6 sm:p-8 border border-slate-800 relative overflow-hidden">
        {/* Glow de fundo */}
        <div className="absolute -top-24 -left-24 w-60 h-60 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -right-24 w-60 h-60 bg-sky-500/10 rounded-full blur-3xl pointer-events-none" />

        {/* Cabeçalho com Grau Terapêutico */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mb-6 pb-6 border-b border-slate-800">
          <div className="flex items-center gap-4 text-center sm:text-left">
            <div className="w-16 h-16 bg-gradient-to-tr from-amber-500 to-yellow-300 text-slate-950 rounded-2xl flex items-center justify-center shadow-lg shadow-amber-500/20 shrink-0">
              <Award size={36} />
            </div>
            <div>
              <h1 className="text-2xl font-black text-white">Relatório da Sessão</h1>
              <p className="text-slate-400 text-xs mt-0.5">
                Métricas motoras registradas pelo minijogo Reach Stars e IA MediaPipe.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div
              className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${
                gradeColors[grade] || gradeColors.A
              } border-2 flex flex-col items-center justify-center shadow-lg`}
            >
              <span className="text-[10px] uppercase font-black tracking-wider leading-none">
                Grau
              </span>
              <span className="text-2xl font-black leading-none">{grade}</span>
            </div>
          </div>
        </div>

        {/* Grade de 4 Métricas Chave do Minijogo */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          <div className="bg-slate-950/80 p-4 rounded-2xl border border-amber-500/20 text-center">
            <div className="flex items-center justify-center gap-1 text-amber-400 text-[10px] font-bold uppercase mb-1">
              <StarIcon size={14} className="fill-amber-400" />
              <span>Pontos</span>
            </div>
            <span className="text-3xl font-black font-mono text-amber-300">{score}</span>
          </div>

          <div className="bg-slate-950/80 p-4 rounded-2xl border border-sky-500/20 text-center">
            <div className="flex items-center justify-center gap-1 text-sky-400 text-[10px] font-bold uppercase mb-1">
              <Timer size={14} />
              <span>Duração</span>
            </div>
            <span className="text-3xl font-black font-mono text-sky-300">
              {Math.round(elapsedSeconds)}s
            </span>
          </div>

          <div className="bg-slate-950/80 p-4 rounded-2xl border border-emerald-500/20 text-center">
            <div className="flex items-center justify-center gap-1 text-emerald-400 text-[10px] font-bold uppercase mb-1">
              <Crosshair size={14} />
              <span>Precisão</span>
            </div>
            <span className="text-3xl font-black font-mono text-emerald-300">{accuracy}%</span>
          </div>

          <div className="bg-slate-950/80 p-4 rounded-2xl border border-purple-500/20 text-center">
            <div className="flex items-center justify-center gap-1 text-purple-400 text-[10px] font-bold uppercase mb-1">
              <Zap size={14} />
              <span>Reação</span>
            </div>
            <span className="text-2xl font-black font-mono text-purple-300">
              {avgReaction > 0 ? `${(avgReaction / 1000).toFixed(2)}s` : '--'}
            </span>
          </div>
        </div>

        {/* Detalhamento de Equilíbrio Neuromotor (Mãos Esquerda vs Direita) */}
        {starsCollected > 0 && (
          <div className="bg-slate-950/60 p-4 rounded-2xl border border-slate-800 mb-6">
            <div className="flex justify-between items-center mb-2">
              <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                Distribuição de Alcance ({starsCollected} Estrelas Coletadas)
              </span>
            </div>
            <div className="w-full bg-slate-800 h-2.5 rounded-full overflow-hidden flex mb-2">
              <div
                className="h-full bg-cyan-400 transition-all"
                style={{ width: `${(leftHits / starsCollected) * 100}%` }}
              />
              <div
                className="h-full bg-orange-400 transition-all"
                style={{ width: `${(rightHits / starsCollected) * 100}%` }}
              />
            </div>
            <div className="flex justify-between text-xs font-mono">
              <span className="text-cyan-400 font-bold">
                Mão Esquerda: {leftHits} ({Math.round((leftHits / starsCollected) * 100 || 0)}%)
              </span>
              <span className="text-orange-400 font-bold">
                Mão Direita: {rightHits} ({Math.round((rightHits / starsCollected) * 100 || 0)}%)
              </span>
            </div>
          </div>
        )}

        {/* Detalhamento por Exercício (MediaPipe AI) */}
        {movements.length > 0 && (
          <div className="bg-slate-950/60 p-4 rounded-2xl border border-slate-800 mb-6">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
              <Activity size={14} className="text-blue-400" />
              <span>Exercícios Posturais Detectados</span>
            </h3>

            <div className="space-y-1.5">
              {movements.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between p-2 rounded-xl bg-slate-900/60 border border-slate-800 text-xs"
                >
                  <span className="text-slate-300 font-medium">{m.name}</span>
                  <span className="font-mono font-bold text-emerald-400 bg-slate-950 px-2 py-0.5 rounded-md border border-slate-800">
                    {m.count} reps
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Botão em Destaque: Gerar Laudo Fisioterapêutico Oficial em PDF */}
        <button
          type="button"
          onClick={() => setIsReportModalOpen(true)}
          className="w-full mb-3 py-3.5 px-4 bg-gradient-to-r from-blue-600 via-indigo-600 to-sky-600 hover:from-blue-500 hover:to-sky-500 text-white rounded-xl font-bold text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-xl shadow-blue-600/30 ring-2 ring-blue-500/30 transform hover:scale-[1.01]"
        >
          <FileText size={18} className="text-cyan-300" />
          <span>Gerar Laudo Clínico Oficial (PDF com Gráficos)</span>
          <span className="text-[10px] bg-blue-950/70 text-cyan-300 px-2 py-0.5 rounded font-mono font-bold">
            AVC & Parkinson
          </span>
        </button>

        {/* Botões de Ação */}
        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <button
            onClick={() => navigate('/game')}
            className="flex-1 py-3.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl font-bold text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 border border-slate-700"
          >
            <RotateCcw size={16} />
            <span>Repetir Sessão</span>
          </button>

          <button
            onClick={() => navigate('/dashboard')}
            className="flex-1 py-3.5 bg-gradient-to-r from-blue-600 to-sky-600 hover:from-blue-500 hover:to-sky-500 text-white rounded-xl font-bold text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-lg shadow-blue-600/30"
          >
            <BarChart3 size={16} />
            <span>Ver Dashboard Clínico</span>
          </button>

          <button
            onClick={() => navigate('/')}
            className="py-3.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl font-bold text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 border border-slate-700"
          >
            <span>Início</span>
            <ArrowRight size={16} />
          </button>
        </div>

        {/* Modal de Prévia e Personalização do Laudo Fisioterapêutico */}
        <ModalPreviaLaudoModal
          isOpen={isReportModalOpen}
          onClose={() => setIsReportModalOpen(false)}
          reportData={reportData}
        />
      </div>
    </div>
  );
}
