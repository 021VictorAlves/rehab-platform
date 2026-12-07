import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Award,
  BarChart3,
  FileText,
  Home,
  RotateCcw,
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

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) {
    return `0:${String(s).padStart(2, '0')}`;
  }
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${String(rem).padStart(2, '0')}s`;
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
  const hasAttempts = (metrics?.totalAttempts ?? 0) > 0 || starsCollected > 0;
  const accuracy = hasAttempts ? (metrics?.accuracyPercentage ?? 0) : 0;
  const elapsedSeconds = metrics?.elapsedSeconds ?? 0;
  const avgReaction = metrics?.averageReactionTimeMs ?? 0;
  const leftHits = metrics?.leftHandHits ?? 0;
  const rightHits = metrics?.rightHandHits ?? 0;
  const bilateralTotal = leftHits + rightHits;
  const leftPct = bilateralTotal > 0 ? Math.round((leftHits / bilateralTotal) * 100) : 0;
  const rightPct = bilateralTotal > 0 ? 100 - leftPct : 0;

  const grade = !hasAttempts
    ? 'C'
    : (reachStars?.performanceGrade ??
      (accuracy >= 90 ? 'S' : accuracy >= 75 ? 'A' : accuracy >= 60 ? 'B' : 'C'));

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

  const gradeTone = !hasAttempts
    ? 'bg-black/[0.05] text-[#6e6e73]'
    : grade === 'S'
      ? 'bg-amber-500/15 text-amber-700'
      : grade === 'A'
        ? 'bg-emerald-500/15 text-emerald-700'
        : 'bg-[#0071e3]/12 text-[#0071e3]';

  return (
    <div className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f] flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="max-w-2xl w-full bg-white rounded-[28px] border border-black/[0.06] shadow-[0_12px_40px_rgba(0,0,0,0.06)] p-6 sm:p-8 space-y-6 animate-appleSheetIn">
        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-black/[0.06]">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-[#0071e3]/10 text-[#0071e3] flex items-center justify-center shrink-0">
              <Award size={24} />
            </div>
            <div className="min-w-0">
              <span className="text-[11px] font-medium text-[#6e6e73] uppercase tracking-wider block">
                Sessão finalizada
              </span>
              <h1 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[#1d1d1f]">
                Resumo da Sessão
              </h1>
              <p className="text-[13px] text-[#6e6e73] mt-0.5 truncate">
                Modo Clássico (Reach Stars) • Rastreamento MediaPipe
              </p>
            </div>
          </div>

          <span className={`px-3 py-1 rounded-full text-xs font-semibold tabular-nums shrink-0 ${gradeTone}`}>
            {hasAttempts ? `Grau ${grade}` : 'Parcial'}
          </span>
        </div>

        {/* 4 métricas chave */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-[#f5f5f7] p-4 rounded-2xl">
            <span className="text-[11px] font-medium text-[#6e6e73] block">Pontos</span>
            <span className="text-2xl font-semibold tabular-nums text-[#1d1d1f] mt-0.5 block">
              {score}
            </span>
          </div>

          <div className="bg-[#f5f5f7] p-4 rounded-2xl">
            <span className="text-[11px] font-medium text-[#6e6e73] block">Precisão</span>
            <span className="text-2xl font-semibold tabular-nums text-[#1d1d1f] mt-0.5 block">
              {hasAttempts ? `${accuracy}%` : '--'}
            </span>
          </div>

          <div className="bg-[#f5f5f7] p-4 rounded-2xl">
            <span className="text-[11px] font-medium text-[#6e6e73] block">Duração</span>
            <span className="text-2xl font-semibold tabular-nums text-[#1d1d1f] mt-0.5 block">
              {formatDuration(elapsedSeconds)}
            </span>
          </div>

          <div className="bg-[#f5f5f7] p-4 rounded-2xl">
            <span className="text-[11px] font-medium text-[#6e6e73] block">Reação</span>
            <span className="text-2xl font-semibold tabular-nums text-[#1d1d1f] mt-0.5 block">
              {avgReaction > 0 ? `${(avgReaction / 1000).toFixed(2).replace('.', ',')} s` : '--'}
            </span>
          </div>
        </div>

        {/* Equilíbrio bilateral */}
        {bilateralTotal > 0 ? (
          <div className="bg-[#f5f5f7] p-4 rounded-2xl space-y-2">
            <div className="flex items-center justify-between text-[13px]">
              <span className="font-medium text-[#424245]">Distribuição de alcance</span>
              <span className="text-[#6e6e73] tabular-nums">{bilateralTotal} toques</span>
            </div>
            <div className="w-full bg-[#e8e8ed] h-2 rounded-full overflow-hidden flex">
              <div className="h-full bg-[#0071e3] transition-all" style={{ width: `${leftPct}%` }} />
              <div className="h-full bg-emerald-500 transition-all" style={{ width: `${rightPct}%` }} />
            </div>
            <div className="flex justify-between text-[12px] font-medium text-[#424245] tabular-nums">
              <span>Mão esquerda: {leftHits} ({leftPct}%)</span>
              <span>Mão direita: {rightHits} ({rightPct}%)</span>
            </div>
          </div>
        ) : (
          <div className="bg-[#f5f5f7] px-4 py-3 rounded-2xl text-[13px] text-[#6e6e73]">
            Nenhuma estrela foi coletada nesta tentativa. Você pode repetir a sessão ou ajustar a câmera.
          </div>
        )}

        {/* Exercícios posturais detectados */}
        {movements.length > 0 && (
          <div className="bg-[#f5f5f7] p-4 rounded-2xl space-y-2">
            <h2 className="text-[12px] font-semibold text-[#6e6e73] uppercase tracking-wider flex items-center gap-1.5">
              <Activity size={14} className="text-[#0071e3]" />
              <span>Exercícios detectados</span>
            </h2>
            <div className="divide-y divide-black/[0.06] bg-white rounded-xl border border-black/[0.05]">
              {movements.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between px-3.5 py-2.5 text-[13px]"
                >
                  <span className="text-[#1d1d1f] font-medium">{m.name}</span>
                  <span className="tabular-nums font-semibold text-[#424245]">
                    {m.count} reps
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Ações */}
        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={() => setIsReportModalOpen(true)}
            className="w-full py-3.5 px-4 bg-[#0071e3] hover:bg-[#0077ed] text-white rounded-2xl font-medium text-[14px] transition-colors flex items-center justify-center gap-2 shadow-sm"
          >
            <FileText size={16} />
            <span>Gerar laudo clínico em PDF</span>
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => navigate('/game')}
              className="py-3 px-4 bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#1d1d1f] rounded-2xl font-medium text-[13px] transition-colors flex items-center justify-center gap-1.5"
            >
              <RotateCcw size={15} />
              <span>Repetir sessão</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="py-3 px-4 bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#1d1d1f] rounded-2xl font-medium text-[13px] transition-colors flex items-center justify-center gap-1.5"
            >
              <BarChart3 size={15} />
              <span>Ver Dashboard</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/')}
              className="py-3 px-4 bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#6e6e73] hover:text-[#1d1d1f] rounded-2xl font-medium text-[13px] transition-colors flex items-center justify-center gap-1.5"
            >
              <Home size={15} />
              <span>Início</span>
            </button>
          </div>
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
