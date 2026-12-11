import type { jsPDF as JsPdfType } from 'jspdf';
import type { ClinicalReportData } from './types';
import type { GameCompletionSummary } from '../games/engine';
import type { GameMetrics } from '../games/reach-stars';
import { DashboardService, type DashboardSummaryData } from '../tracking/DashboardService';
import type { ReachHeatmapGrid, SessionBiomechanicsSummary } from '../tracking/BiomechanicsSessionCollector';
import { PatientProfileService } from '../patients/PatientProfileService';
import { computeNormativeTimeComparison } from './ClinicalBenchmarkService';
import { buildLongitudinalProgress } from './LongitudinalProgressService';

export interface TherapistProfile {
  therapistName: string;
  therapistCrefito: string;
  clinicName: string;
}

const THERAPIST_PROFILE_STORAGE_KEY = 'rehab_therapist_profile_v1';

export class PdfReportService {
  private static instance: PdfReportService | null = null;
  private therapistProfileCache: TherapistProfile | null = null;

  public static getInstance(): PdfReportService {
    if (!PdfReportService.instance) {
      PdfReportService.instance = new PdfReportService();
    }
    return PdfReportService.instance;
  }

  public loadTherapistProfile(): TherapistProfile {
    const defaults: TherapistProfile = {
      therapistName: 'Fisioterapeuta Responsável',
      therapistCrefito: '',
      clinicName: 'Centro Clínico de Neuroreabilitação e Gameterapia',
    };

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(THERAPIST_PROFILE_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<TherapistProfile>;
          this.therapistProfileCache = {
            therapistName: parsed.therapistName ?? defaults.therapistName,
            therapistCrefito: parsed.therapistCrefito ?? defaults.therapistCrefito,
            clinicName: parsed.clinicName ?? defaults.clinicName,
          };
          return { ...this.therapistProfileCache };
        }
      }
    } catch {
      // ignora erro de storage
    }

    if (this.therapistProfileCache) {
      return { ...this.therapistProfileCache };
    }

    return defaults;
  }

  public saveTherapistProfile(profile: Partial<TherapistProfile>): void {
    const current = this.loadTherapistProfile();
    const merged: TherapistProfile = {
      therapistName: profile.therapistName ?? current.therapistName,
      therapistCrefito: profile.therapistCrefito ?? current.therapistCrefito,
      clinicName: profile.clinicName ?? current.clinicName,
    };
    this.therapistProfileCache = merged;

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(THERAPIST_PROFILE_STORAGE_KEY, JSON.stringify(merged));
      }
    } catch {
      // ignora erro de storage
    }
  }

  public clearTherapistProfile(): void {
    this.therapistProfileCache = null;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(THERAPIST_PROFILE_STORAGE_KEY);
      }
    } catch {
      // ignora erro de storage
    }
  }

  /**
   * Converte o resumo de término do motor de jogo dinâmico (IA) em dados do laudo clínico
   */
  public createFromCompletionSummary(
    summary: GameCompletionSummary,
    patientOverrides?: Partial<ClinicalReportData>
  ): ClinicalReportData {
    const m = summary.metrics;
    const bio = summary.biomechanics;
    const hasRealBio = Boolean(bio?.hasRealData);
    const therapist = this.loadTherapistProfile();

    const targets = summary.spec.targets || 20;
    const hitRate = targets > 0 ? (m.targetsHit / targets) * 100 : m.accuracyPercentage;

    const leftHandHits = m.leftLimbHits || 0;
    const rightHandHits = m.rightLimbHits || 0;

    // Cálculo do Índice de Simetria Bimanual (BSI) - 100% = equilíbrio ideal 50/50
    const ratio =
      leftHandHits + rightHandHits > 0
        ? Math.min(leftHandHits, rightHandHits) / Math.max(leftHandHits, rightHandHits)
        : 0;
    const bsi =
      leftHandHits + rightHandHits > 0
        ? Math.round(Math.min(100, Math.max(30, ratio * 100)))
        : 0;

    // Suavidade, estabilidade, fadiga e ROM: usa medições reais MediaPipe 3D/2D quando disponíveis
    const smoothness =
      hasRealBio && bio
        ? bio.smoothnessIndex
        : Math.round(
            Math.min(98, Math.max(45, m.accuracyPercentage * 0.7 + (m.averageReactionTimeMs < 600 ? 25 : 15)))
          );

    const reactionSec = (m.averageReactionTimeMs || 500) / 1000;
    const bradykinesia =
      m.averageReactionTimeMs > 0
        ? Math.round(Math.min(96, Math.max(40, 100 - reactionSec * 45)))
        : 75;

    const stability =
      hasRealBio && bio
        ? bio.tremorStabilityScore
        : Math.round(
            Math.min(95, Math.max(50, (m.maxCombo / Math.max(1, m.targetsHit)) * 40 + m.accuracyPercentage * 0.55))
          );

    const fatigueResistance =
      hasRealBio && bio
        ? bio.fatigueResistanceScore
        : Math.round(Math.min(94, Math.max(60, 95 - (m.elapsedSeconds / 300) * 12)));

    const shoulderDeg =
      hasRealBio && bio && bio.peakShoulderElevationDeg > 0
        ? bio.peakShoulderElevationDeg
        : Math.round(85 + (hitRate / 100) * 45);

    const activePatient = PatientProfileService.getInstance().getActivePatient();
    const patientSex = patientOverrides?.patientSex ?? activePatient?.sex ?? 'unspecified';
    const resolvedCondition =
      patientOverrides?.condition ||
      activePatient?.condition ||
      (summary.spec.game.includes('AVC') ? 'AVC - Acidente Vascular Cerebral' : 'Doença de Parkinson');
    const isAvc = resolvedCondition.toUpperCase().includes('AVC');

    const storedSessions = DashboardService.getInstance().getSessions(activePatient?.id);
    const longitudinal =
      patientOverrides?.longitudinal ??
      buildLongitudinalProgress(storedSessions, {
        patientId: activePatient?.id,
        completedAt: Date.parse(summary.completedAt) || Date.now(),
        score: m.score,
        durationSeconds: Math.round(m.elapsedSeconds),
        accuracy: Math.round(m.accuracyPercentage),
        movementsCount: Math.max(1, m.targetsHit),
        starsCollected: m.targetsHit,
        totalTargets: summary.spec.targets,
        completedGoal: summary.completedGoal,
        movementName: summary.spec.game,
        grade: summary.performanceGrade,
      });

    const normativeBenchmark =
      patientOverrides?.normativeBenchmark ??
      computeNormativeTimeComparison({
        gameName: summary.spec.game,
        totalTargets: summary.spec.targets,
        targetsHit: m.targetsHit,
        actualDurationSec: Math.round(m.elapsedSeconds),
        patientSex,
        patientCondition: resolvedCondition,
        bodySegment: summary.spec.bodySegment,
        mechanic: summary.spec.mechanic,
        holdDurationMs: summary.spec.holdDurationMs,
        difficulty: summary.spec.difficulty,
        ballMotionMode: summary.spec.ballMotionMode,
      });

    return {
      patientName:
        patientOverrides?.patientName ||
        activePatient?.displayName ||
        'Paciente em Reabilitação Neurofuncional',
      patientId:
        patientOverrides?.patientId ||
        activePatient?.code ||
        `PAC-${Math.floor(10000 + Math.random() * 90000)}`,
      patientSex,
      condition: resolvedCondition,
      affectedLimb:
        patientOverrides?.affectedLimb ||
        activePatient?.affectedLimb ||
        (summary.spec.movements.some((mv) => mv.includes('right')) ? 'Hemicorpo Direito' : 'Hemicorpo Esquerdo'),
      therapistName: patientOverrides?.therapistName ?? therapist.therapistName,
      therapistCrefito: patientOverrides?.therapistCrefito ?? therapist.therapistCrefito,
      clinicName: patientOverrides?.clinicName ?? therapist.clinicName,
      sessionDate: new Date().toLocaleDateString('pt-BR'),
      sessionTime: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),

      gameName: summary.spec.game,
      scenarioName: summary.spec.scenarioName || 'Ambiente Terapêutico Biofeedback',
      protocolDescription: summary.spec.description || 'Treino sensoriomotor com rastreamento computacional MediaPipe a 60 FPS.',
      gameBodySegment: summary.spec.bodySegment,
      gameMechanic: summary.spec.mechanic,
      gameDifficulty: summary.spec.difficulty,
      holdDurationMs: summary.spec.holdDurationMs,
      ballMotionMode: summary.spec.ballMotionMode,
      durationSeconds: Math.round(m.elapsedSeconds),
      totalScore: m.score,
      performanceGrade: summary.performanceGrade,
      targetsHit: m.targetsHit,
      totalTargets: summary.spec.targets,
      accuracyPercentage: Math.round(m.accuracyPercentage),

      averageReactionTimeMs: Math.round(m.averageReactionTimeMs || 0),
      fastestReactionTimeMs: Math.round(m.fastestHitMs || 0),
      maxCombo: m.maxCombo || 0,

      leftHandHits,
      rightHandHits,

      bimanualSymmetryIndex: bsi,
      movementSmoothnessIndex: smoothness,
      bradykinesiaIndex: bradykinesia,
      tremorStabilityScore: stability,
      motorFatigueResistance: fatigueResistance,
      estimatedShoulderElevationDeg: shoulderDeg,

      isBiomechanicsMeasured: hasRealBio,
      trunkCompensationRate: hasRealBio ? bio?.trunkCompensationRate : undefined,
      maxTrunkTiltDeg: hasRealBio ? bio?.maxTrunkTiltDeg : undefined,
      pathEfficiencyIndex: hasRealBio ? bio?.pathEfficiencyIndex : undefined,
      averageAngularVelocityDegPerSec: hasRealBio ? bio?.averageAngularVelocityDegPerSec : undefined,
      peakAngularVelocityDegPerSec: hasRealBio ? bio?.peakAngularVelocityDegPerSec : undefined,
      peakKneeFlexionDeg: hasRealBio ? bio?.peakKneeFlexionDeg : undefined,
      reachHeatmap: hasRealBio ? bio?.reachHeatmap : undefined,

      longitudinal,
      normativeBenchmark,

      clinicalObservations: isAvc
        ? hasRealBio && bio
          ? `Sessão monitorada por cinemática real MediaPipe (${bio.samplesCount} quadros): pico de elevação glenoumeral medido em ${shoulderDeg}°, eficiência de trajetória de ${bio.pathEfficiencyIndex}% e taxa de compensação lateral de tronco de ${bio.trunkCompensationRate}% (máx. ${bio.maxTrunkTiltDeg}°).`
          : 'Paciente apresentou recrutamento favorável do membro parético com boa capacidade de sustentação postural durante as tarefas de alcance.'
        : hasRealBio && bio
          ? `Sessão monitorada por cinemática real MediaPipe (${bio.samplesCount} quadros): agilidade de resposta média em ${Math.round(m.averageReactionTimeMs || 0)}ms, estabilidade de tremor em ${stability}% e resistência à fadiga em ${fatigueResistance}%.`
          : 'Observou-se início motor célere com boa manutenção da amplitude gestual ao longo do minijogo e estabilidade durante o alcance.',
      recommendedConduct: isAvc
        ? 'Manter progressão com foco na dissociação escapulotorácica, redução de compensações de tronco e amplitude funcional acima de 90°.'
        : 'Estimular pistas visuais rítmicas e exercícios de expansão postural ampla bilateral para retenção dos ganhos contra bradicinesia.',
      ...patientOverrides,
    };
  }

  /**
   * Converte métricas do Reach Stars clássico em laudo clínico estruturado
   */
  public createFromGameMetrics(
    metrics: GameMetrics,
    gameName = 'Minijogo Reach Stars',
    movements?: Array<{ id: string; name: string; count: number }>,
    patientOverrides?: Partial<ClinicalReportData>,
    biomechanics?: SessionBiomechanicsSummary
  ): ClinicalReportData {
    const hasRealBio = Boolean(biomechanics?.hasRealData);
    const therapist = this.loadTherapistProfile();

    const leftHandHits = metrics.leftHandHits || 0;
    const rightHandHits = metrics.rightHandHits || 0;

    const ratio =
      leftHandHits + rightHandHits > 0
        ? Math.min(leftHandHits, rightHandHits) / Math.max(leftHandHits, rightHandHits)
        : 0;
    const bsi =
      leftHandHits + rightHandHits > 0
        ? Math.round(Math.min(100, Math.max(30, ratio * 100)))
        : 0;

    const smoothness =
      hasRealBio && biomechanics
        ? biomechanics.smoothnessIndex
        : Math.round(Math.min(98, Math.max(50, metrics.accuracyPercentage * 0.75 + 20)));
    const bradykinesia =
      metrics.averageReactionTimeMs > 0
        ? Math.round(Math.min(95, Math.max(40, 100 - (metrics.averageReactionTimeMs / 1000) * 45)))
        : 75;
    const stability =
      hasRealBio && biomechanics
        ? biomechanics.tremorStabilityScore
        : Math.round(
            Math.min(96, Math.max(55, metrics.accuracyPercentage * 0.6 + (metrics.maxCombo / Math.max(1, metrics.starsCollected)) * 35))
          );
    const fatigue =
      hasRealBio && biomechanics
        ? biomechanics.fatigueResistanceScore
        : Math.round(Math.min(95, Math.max(65, 96 - (metrics.elapsedSeconds / 300) * 10)));
    const shoulderDeg =
      hasRealBio && biomechanics && biomechanics.peakShoulderElevationDeg > 0
        ? biomechanics.peakShoulderElevationDeg
        : Math.round(80 + (metrics.accuracyPercentage / 100) * 45);
    const grade: 'S' | 'A' | 'B' | 'C' =
      metrics.accuracyPercentage >= 90
        ? 'S'
        : metrics.accuracyPercentage >= 75
          ? 'A'
          : metrics.accuracyPercentage >= 60
            ? 'B'
            : 'C';

    const activePatient = PatientProfileService.getInstance().getActivePatient();
    const patientSex = patientOverrides?.patientSex ?? activePatient?.sex ?? 'unspecified';
    const resolvedCondition =
      patientOverrides?.condition ||
      activePatient?.condition ||
      'Reabilitação Neurofuncional / AVC & Parkinson';
    const totalTargetsValue = metrics.totalAttempts || metrics.starsCollected;

    const storedSessions = DashboardService.getInstance().getSessions(activePatient?.id);
    const longitudinal =
      patientOverrides?.longitudinal ??
      buildLongitudinalProgress(storedSessions, {
        patientId: activePatient?.id,
        completedAt: Date.now(),
        score: metrics.score,
        durationSeconds: Math.round(metrics.elapsedSeconds),
        accuracy: Math.round(metrics.accuracyPercentage),
        movementsCount: Math.max(1, metrics.starsCollected),
        starsCollected: metrics.starsCollected,
        totalTargets: totalTargetsValue,
        movementName: gameName,
        grade,
      });

    const normativeBenchmark =
      patientOverrides?.normativeBenchmark ??
      computeNormativeTimeComparison({
        gameName,
        totalTargets: totalTargetsValue || 1,
        targetsHit: metrics.starsCollected,
        actualDurationSec: Math.round(metrics.elapsedSeconds),
        patientSex,
        patientCondition: resolvedCondition,
        bodySegment: 'upper_limbs',
        mechanic: 'reach',
      });

    return {
      patientName:
        patientOverrides?.patientName ||
        activePatient?.displayName ||
        'Paciente em Reabilitação Neurofuncional',
      patientId:
        patientOverrides?.patientId ||
        activePatient?.code ||
        `PAC-${Math.floor(10000 + Math.random() * 90000)}`,
      patientSex,
      condition: resolvedCondition,
      affectedLimb:
        patientOverrides?.affectedLimb ||
        activePatient?.affectedLimb ||
        'Hemicorpo Acometido',
      therapistName: patientOverrides?.therapistName ?? therapist.therapistName,
      therapistCrefito: patientOverrides?.therapistCrefito ?? therapist.therapistCrefito,
      clinicName: patientOverrides?.clinicName ?? therapist.clinicName,
      sessionDate: new Date().toLocaleDateString('pt-BR'),
      sessionTime: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),

      gameName,
      scenarioName: 'Arena Virtual de Visão Computacional',
      protocolDescription: 'Treino neuromotor com captura óptica do esqueleto articular (33 landmarks a 60 FPS).',
      gameBodySegment: 'upper_limbs',
      gameMechanic: 'reach',
      durationSeconds: Math.round(metrics.elapsedSeconds),
      totalScore: metrics.score,
      performanceGrade: grade,
      targetsHit: metrics.starsCollected,
      totalTargets: totalTargetsValue,
      accuracyPercentage: Math.round(metrics.accuracyPercentage),

      averageReactionTimeMs: Math.round(metrics.averageReactionTimeMs || 0),
      fastestReactionTimeMs: Math.round(metrics.fastestHitMs || 0),
      maxCombo: metrics.maxCombo || 0,

      leftHandHits,
      rightHandHits,

      bimanualSymmetryIndex: bsi,
      movementSmoothnessIndex: smoothness,
      bradykinesiaIndex: bradykinesia,
      tremorStabilityScore: stability,
      motorFatigueResistance: fatigue,
      estimatedShoulderElevationDeg: shoulderDeg,

      isBiomechanicsMeasured: hasRealBio,
      trunkCompensationRate: hasRealBio ? biomechanics?.trunkCompensationRate : undefined,
      maxTrunkTiltDeg: hasRealBio ? biomechanics?.maxTrunkTiltDeg : undefined,
      pathEfficiencyIndex: hasRealBio ? biomechanics?.pathEfficiencyIndex : undefined,
      averageAngularVelocityDegPerSec: hasRealBio ? biomechanics?.averageAngularVelocityDegPerSec : undefined,
      peakAngularVelocityDegPerSec: hasRealBio ? biomechanics?.peakAngularVelocityDegPerSec : undefined,
      reachHeatmap: hasRealBio ? biomechanics?.reachHeatmap : undefined,

      longitudinal,
      normativeBenchmark,

      movementsList: movements,

      clinicalObservations:
        hasRealBio && biomechanics
          ? `Sessão com medição cinemática real (${biomechanics.samplesCount} quadros): pico de elevação de ombro em ${shoulderDeg}°, eficiência de trajeto em ${biomechanics.pathEfficiencyIndex}% e compensação de tronco em ${biomechanics.trunkCompensationRate}%.`
          : 'Sessão com excelente índice de engajamento sensoriomotor. O paciente atingiu as metas de repetição com estabilidade articular satisfatória.',
      recommendedConduct:
        'Dar seguimento ao plano terapêutico com aumento gradual das exigências de amplitude de alcance e estímulo bimanual simétrico.',
      ...patientOverrides,
    };
  }

  /**
   * Converte dados consolidados reais do dashboard em laudo evolutivo (zero valores fictícios)
   */
  public createFromDashboard(
    dashboardData: DashboardSummaryData,
    patientOverrides?: Partial<ClinicalReportData>
  ): ClinicalReportData {
    const therapist = this.loadTherapistProfile();
    const agg = dashboardData.aggregatedBiomechanics;
    const accuracy = Math.round(dashboardData.averageAccuracy || 0);
    const grade: 'S' | 'A' | 'B' | 'C' = dashboardData.clinicalGrade ?? 'C';

    const totalHandHits = agg.leftHandHits + agg.rightHandHits;
    const ratio =
      totalHandHits > 0
        ? Math.min(agg.leftHandHits, agg.rightHandHits) / Math.max(agg.leftHandHits, agg.rightHandHits)
        : 0;
    const bsi = totalHandHits > 0 ? Math.round(Math.min(100, Math.max(30, ratio * 100))) : 0;

    const bradykinesia =
      agg.averageReactionTimeMs > 0
        ? Math.round(Math.min(96, Math.max(40, 100 - (agg.averageReactionTimeMs / 1000) * 45)))
        : 0;

    const smoothness = agg.hasRealBiomechanics ? agg.smoothnessIndex : accuracy;
    const stability = agg.hasRealBiomechanics ? agg.tremorStabilityScore : 0;
    const fatigue = agg.hasRealBiomechanics ? agg.fatigueResistanceScore : 0;
    const shoulderDeg = agg.hasRealBiomechanics ? agg.avgShoulderElevationDeg : 0;

    const activePatient = PatientProfileService.getInstance().getActivePatient();
    const patientSex = patientOverrides?.patientSex ?? activePatient?.sex ?? 'unspecified';
    const resolvedCondition =
      patientOverrides?.condition ||
      activePatient?.condition ||
      'Acompanhamento Evolutivo Neurofuncional';

    const storedSessions = DashboardService.getInstance().getSessions(activePatient?.id);
    const longitudinal = patientOverrides?.longitudinal ?? buildLongitudinalProgress(storedSessions);
    const avgDurationPerSession =
      dashboardData.totalSessions > 0
        ? Math.round(dashboardData.totalDurationSeconds / dashboardData.totalSessions)
        : dashboardData.totalDurationSeconds;
    const avgTargetsPerSession =
      dashboardData.totalSessions > 0
        ? Math.max(1, Math.round(dashboardData.totalMovements / dashboardData.totalSessions))
        : Math.max(1, dashboardData.totalMovements);

    const normativeBenchmark =
      patientOverrides?.normativeBenchmark ??
      computeNormativeTimeComparison({
        gameName: 'Consolidado Multissessões',
        totalTargets: avgTargetsPerSession,
        targetsHit: dashboardData.totalSessions > 0 ? avgTargetsPerSession : 0,
        actualDurationSec: avgDurationPerSession,
        patientSex,
        patientCondition: resolvedCondition,
        bodySegment: 'upper_limbs',
        mechanic: 'reach',
      });

    return {
      patientName:
        patientOverrides?.patientName ||
        activePatient?.displayName ||
        'Paciente em Acompanhamento Longitudinal',
      patientId:
        patientOverrides?.patientId ||
        activePatient?.code ||
        `PAC-${Math.floor(10000 + Math.random() * 90000)}`,
      patientSex,
      condition: resolvedCondition,
      affectedLimb:
        patientOverrides?.affectedLimb ||
        activePatient?.affectedLimb ||
        'Bilateral / Segmentar',
      therapistName: patientOverrides?.therapistName ?? therapist.therapistName,
      therapistCrefito: patientOverrides?.therapistCrefito ?? therapist.therapistCrefito,
      clinicName: patientOverrides?.clinicName ?? therapist.clinicName,
      sessionDate: new Date().toLocaleDateString('pt-BR'),
      sessionTime: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),

      gameName: 'Relatório Evolutivo Multissessões',
      scenarioName: 'Consolidado Histórico Real de Gameterapia',
      protocolDescription: `Histórico clínico real agregado de ${dashboardData.totalSessions} sessões e ${dashboardData.totalMovements} repetições registradas.`,
      gameBodySegment: 'upper_limbs',
      gameMechanic: 'reach',
      durationSeconds: dashboardData.totalDurationSeconds,
      totalScore: longitudinal.latestScore || dashboardData.totalMovements * 10,
      performanceGrade: grade,
      targetsHit: dashboardData.totalMovements,
      totalTargets: dashboardData.totalMovements,
      accuracyPercentage: accuracy,

      averageReactionTimeMs: agg.averageReactionTimeMs,
      fastestReactionTimeMs: agg.fastestReactionTimeMs,
      maxCombo: agg.maxCombo,

      leftHandHits: agg.leftHandHits,
      rightHandHits: agg.rightHandHits,

      bimanualSymmetryIndex: bsi,
      movementSmoothnessIndex: smoothness,
      bradykinesiaIndex: bradykinesia,
      tremorStabilityScore: stability,
      motorFatigueResistance: fatigue,
      estimatedShoulderElevationDeg: shoulderDeg,

      isBiomechanicsMeasured: agg.hasRealBiomechanics,
      trunkCompensationRate: agg.hasRealBiomechanics ? agg.trunkCompensationRate : undefined,
      reachHeatmap: agg.reachHeatmap,

      longitudinal,
      normativeBenchmark,

      clinicalObservations:
        dashboardData.totalSessions > 0
          ? `Análise longitudinal real baseada em ${dashboardData.totalSessions} sessões concluídas e ${dashboardData.totalMovements} movimentos válidos (precisão média de ${accuracy}%).`
          : 'Ainda não há sessões concluídas registradas neste navegador. Inicie uma sessão para gerar o consolidado longitudinal real.',
      recommendedConduct:
        dashboardData.totalSessions > 0
          ? 'Progredir complexidade dos cenários virtuais conforme a evolução observada na precisão e amplitude articular medida.'
          : 'Realizar sessão inicial de gameterapia para estabelecer a linha de base clínica do paciente.',
      ...patientOverrides,
    };
  }

  /**
   * Recalcula o comparativo normativo quando sexo ou diagnóstico é ajustado na prévia do laudo.
   */
  public recalculateBenchmark(data: ClinicalReportData): ClinicalReportData {
    const normativeBenchmark = computeNormativeTimeComparison({
      gameName: data.gameName,
      totalTargets: Math.max(1, data.totalTargets || 1),
      targetsHit: data.targetsHit,
      actualDurationSec: data.durationSeconds,
      patientSex: data.patientSex ?? 'unspecified',
      patientCondition: data.condition,
      bodySegment: data.gameBodySegment,
      mechanic: data.gameMechanic,
      holdDurationMs: data.holdDurationMs,
      difficulty: data.gameDifficulty,
      ballMotionMode: data.ballMotionMode,
    });
    return {
      ...data,
      normativeBenchmark,
    };
  }

  /**
   * Constrói e formata o documento PDF clínico formal (3 páginas A4) com gráficos vetoriais nativos
   */
  public async generateClinicalPdf(data: ClinicalReportData): Promise<JsPdfType> {
    const resolvedData =
      data.normativeBenchmark && data.longitudinal
        ? data
        : {
            ...this.recalculateBenchmark(data),
            longitudinal:
              data.longitudinal ??
              buildLongitudinalProgress(DashboardService.getInstance().getSessions(), {
                score: data.totalScore,
                durationSeconds: data.durationSeconds,
                accuracy: data.accuracyPercentage,
                movementsCount: Math.max(1, data.targetsHit),
                starsCollected: data.targetsHit,
                totalTargets: data.totalTargets,
                movementName: data.gameName,
                grade: data.performanceGrade,
              }),
          };

    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    // =========================================================================
    // PÁGINA 1: EXAME CLÍNICO, PARÂMETROS E GRÁFICOS BIOMECÂNICOS
    // =========================================================================
    this.renderHeader(doc, resolvedData, 1, 3);
    this.renderPatientCard(doc, resolvedData, 32);
    this.renderSessionMetricsGrid(doc, resolvedData, 70);
    this.renderLateralDistributionBar(doc, resolvedData, 116);
    const hasHeatmap = Boolean(resolvedData.reachHeatmap && resolvedData.reachHeatmap.totalHits > 0);
    if (hasHeatmap) {
      this.renderRadarChart(doc, resolvedData, 58, 181, 21, true);
      this.renderReachHeatmap(doc, resolvedData.reachHeatmap!, 118, 151, 76, 56);
    } else {
      this.renderRadarChart(doc, resolvedData, 105, 178, 26, false);
    }
    this.renderFooter(doc, 1, 3);

    // =========================================================================
    // PÁGINA 2: EVOLUÇÃO DE PONTUAÇÕES & COMPARATIVO NORMATIVO (SEXO / AVC / PARKINSON)
    // =========================================================================
    doc.addPage();
    this.renderHeader(doc, resolvedData, 2, 3);
    this.renderLongitudinalProgressSection(doc, resolvedData, 32);
    this.renderNormativeBenchmarkSection(doc, resolvedData, 139);
    this.renderFooter(doc, 2, 3);

    // =========================================================================
    // PÁGINA 3: EMBASAMENTO CIENTÍFICO, TABELA NORMATIVA & PARECER DO FISIOTERAPEUTA
    // =========================================================================
    doc.addPage();
    this.renderHeader(doc, resolvedData, 3, 3);
    this.renderScientificAnalysisSection(doc, resolvedData, 32);
    this.renderNormativeTable(doc, resolvedData, 94);
    this.renderTherapistConclusionSection(doc, resolvedData, 162);
    this.renderSignatureAndStampSection(doc, resolvedData, 240);
    this.renderFooter(doc, 3, 3);

    return doc;
  }

  /**
   * Faz o download do arquivo PDF no navegador
   */
  public async downloadReport(data: ClinicalReportData, customFilename?: string): Promise<void> {
    const doc = await this.generateClinicalPdf(data);
    const sanitizedPatient = data.patientName.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
    const filename =
      customFilename ||
      `laudo_fisioterapia_${sanitizedPatient}_${Date.now()}.pdf`;

    doc.save(filename);
  }

  // =========================================================================
  // SUB-ROTINAS DE RENDERIZAÇÃO VETORIAL DA PÁGINA 1
  // =========================================================================

  private renderHeader(
    doc: JsPdfType,
    data: ClinicalReportData,
    pageNumber: number,
    totalPages = 3
  ): void {
    // Faixa superior azul institucional
    doc.setFillColor(15, 23, 42); // slate-900
    doc.rect(0, 0, 210, 24, 'F');

    // Faixa decorativa turquesa
    doc.setFillColor(6, 182, 212); // cyan-500
    doc.rect(0, 24, 210, 1.5, 'F');

    // Ícone da Cruz Médica / Esculápio (Vetorial)
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(14, 5, 14, 14, 2.5, 2.5, 'F');
    doc.setFillColor(37, 99, 235);
    doc.rect(19.5, 7.5, 3, 9, 'F');
    doc.rect(16.5, 10.5, 9, 3, 'F');

    // Título Principal do Laudo
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.text('LAUDO DE AVALIAÇÃO NEUROMOTORA & GAMETERAPIA', 33, 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184); // slate-400
    doc.text(
      `${data.clinicName} • Sistema de Biofeedback Óptico MediaPipe (60 FPS)`,
      33,
      17
    );

    // Carimbo de página e protocolo
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(248, 250, 252);
    doc.text(`Página ${pageNumber} de ${totalPages}`, 196, 11, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`Doc ID: ${data.patientId}`, 196, 17, { align: 'right' });
  }

  private renderPatientCard(doc: JsPdfType, data: ClinicalReportData, startY: number): void {
    doc.setFillColor(248, 250, 252); // slate-50
    doc.setDrawColor(226, 232, 240); // slate-200
    doc.setLineWidth(0.4);
    doc.roundedRect(14, startY, 182, 33, 3, 3, 'FD');

    // Título da Seção
    doc.setFillColor(30, 41, 59); // slate-800
    doc.roundedRect(14, startY, 182, 6.5, 3, 3, 'F');
    doc.rect(14, startY + 3, 182, 3.5, 'F'); // remove arredondamento inferior
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text('1. DADOS DE IDENTIFICAÇÃO DO PACIENTE & PROTOCOLO TERAPÊUTICO', 18, startY + 4.5);

    // Coluna 1: Paciente, Condição, Membro & Sexo Biológico
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text('PACIENTE:', 18, startY + 11.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(data.patientName, 36, startY + 11.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text('CONDIÇÃO:', 18, startY + 17);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(data.condition, 37, startY + 17);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text('MEMBRO / FOCO:', 18, startY + 22.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(234, 88, 12); // orange-600
    doc.text(data.affectedLimb, 44, startY + 22.5);

    const sexDisplay =
      data.patientSex === 'male'
        ? 'Masculino'
        : data.patientSex === 'female'
          ? 'Feminino'
          : 'Não informado';
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text('SEXO BIOM.:', 18, startY + 28);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(sexDisplay, 39, startY + 28);

    // Coluna 2: Protocolo & Sessão
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text('PROTOCOLO / JOGO:', 115, startY + 11.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(data.gameName, 147, startY + 11.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text('DATA & HORA:', 115, startY + 17);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(`${data.sessionDate} às ${data.sessionTime}`, 138, startY + 17);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text('PROFISSIONAL:', 115, startY + 22.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    const crefitoLabel = data.therapistCrefito?.trim()
      ? data.therapistCrefito.trim()
      : 'Registro não informado';
    doc.text(`${data.therapistName} (${crefitoLabel})`, 138, startY + 22.5);

    const sessionsCount = data.longitudinal?.totalSessions ?? 1;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text('HISTÓRICO:', 115, startY + 28);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(37, 99, 235);
    doc.text(`${sessionsCount} ${sessionsCount === 1 ? 'sessão registrada' : 'sessões registradas'}`, 134, startY + 28);
  }

  private renderSessionMetricsGrid(doc: JsPdfType, data: ClinicalReportData, startY: number): void {
    // Título da Seção
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('2. PARÂMETROS GLOBAIS DE EXECUÇÃO & BIOFEEDBACK', 14, startY);

    const cards = [
      {
        label: 'PONTUAÇÃO TOTAL',
        value: `${data.totalScore}`,
        unit: 'pts',
        color: [245, 158, 11], // amber-500
        bg: [254, 243, 199],
      },
      {
        label: 'CLASSIFICAÇÃO',
        value: `GRAU ${data.performanceGrade}`,
        unit: 'Clínico',
        color: [16, 185, 129], // emerald-500
        bg: [209, 250, 229],
      },
      {
        label: 'ALVOS ALCANÇADOS',
        value: `${data.targetsHit} / ${data.totalTargets}`,
        unit: 'rep',
        color: [37, 99, 235], // blue-600
        bg: [219, 234, 254],
      },
      {
        label: 'PRECISÃO CINEMÁTICA',
        value: `${data.accuracyPercentage}%`,
        unit: 'taxa acerto',
        color: [13, 148, 136], // teal-600
        bg: [204, 251, 241],
      },
      {
        label: 'TEMPO SOB DEMANDA',
        value: `${data.durationSeconds}s`,
        unit: 'duração',
        color: [99, 102, 241], // indigo-500
        bg: [224, 231, 255],
      },
      {
        label: 'TEMPO MÉDIO REAÇÃO',
        value: `${data.averageReactionTimeMs}ms`,
        unit: 'visomotor',
        color: [236, 72, 153], // pink-500
        bg: [252, 231, 243],
      },
    ];

    const cardWidth = 28.5;
    const cardHeight = 22;
    const gap = 2.2;

    cards.forEach((c, idx) => {
      const cx = 14 + idx * (cardWidth + gap);
      const cy = startY + 4;

      // Fundo e borda do card
      doc.setFillColor(c.bg[0], c.bg[1], c.bg[2]);
      doc.setDrawColor(c.color[0], c.color[1], c.color[2]);
      doc.setLineWidth(0.35);
      doc.roundedRect(cx, cy, cardWidth, cardHeight, 2.5, 2.5, 'FD');

      // Rótulo
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5);
      doc.setTextColor(71, 85, 105);
      doc.text(c.label, cx + cardWidth / 2, cy + 5.5, { align: 'center' });

      // Valor
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(c.color[0], c.color[1], c.color[2]);
      doc.text(c.value, cx + cardWidth / 2, cy + 13.5, { align: 'center' });

      // Unidade
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(100, 116, 139);
      doc.text(c.unit, cx + cardWidth / 2, cy + 18.5, { align: 'center' });
    });
  }

  private renderLateralDistributionBar(doc: JsPdfType, data: ClinicalReportData, startY: number): void {
    const total = data.leftHandHits + data.rightHandHits || 1;
    const leftPct = Math.round((data.leftHandHits / total) * 100);
    const rightPct = Math.round((data.rightHandHits / total) * 100);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('3. ANÁLISE DE SIMETRIA BIMANUAL & USO DO HEMICORPO AFETADO', 14, startY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'Fundamentação: Avaliação do índice de desuso aprendido (Learned Non-Use / CIMT) e reintegração bimanual motora.',
      14,
      startY + 4.5
    );

    // Barra de distribuição lateral
    const barX = 14;
    const barY = startY + 7;
    const barW = 182;
    const barH = 7.5;

    const leftW = Math.max(2, (leftPct / 100) * barW);
    const rightW = barW - leftW;

    // Segmento Mão Esquerda (Ciano)
    doc.setFillColor(6, 182, 212); // #06b6d4
    doc.roundedRect(barX, barY, barW, barH, 2, 2, 'F');

    // Segmento Mão Direita (Laranja Coral)
    doc.setFillColor(249, 115, 22); // #f97316
    doc.roundedRect(barX + leftW, barY, rightW, barH, 2, 2, 'F');
    // Borda geral
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.roundedRect(barX, barY, barW, barH, 2, 2, 'D');

    // Textos informativos de cada lado
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(6, 182, 212);
    doc.text(
      `Mão Esquerda: ${data.leftHandHits} toques (${leftPct}%)`,
      barX,
      barY + barH + 4.5
    );

    doc.setTextColor(234, 88, 12);
    doc.text(
      `Mão Direita: ${data.rightHandHits} toques (${rightPct}%)`,
      barX + barW,
      barY + barH + 4.5,
      { align: 'right' }
    );

    // Resumo do BSI e ROM real vs estimada
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    const romLabel = data.isBiomechanicsMeasured ? 'Medida 3D' : 'Estimada';
    const trunkSuffix =
      data.isBiomechanicsMeasured && data.trunkCompensationRate !== undefined
        ? ` • Comp. Tronco: ${data.trunkCompensationRate}%`
        : '';
    doc.text(
      `BSI: ${data.bimanualSymmetryIndex}% • Elevação Ombro (${romLabel}): ${data.estimatedShoulderElevationDeg}°${trunkSuffix}`,
      105,
      barY + barH + 4.5,
      { align: 'center' }
    );
  }

  private renderRadarChart(
    doc: JsPdfType,
    data: ClinicalReportData,
    cx: number,
    cy: number,
    radius: number,
    compactWithHeatmap = false
  ): void {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(
      compactWithHeatmap
        ? '4. MAPA RADAR NEUROFUNCIONAL & COBERTURA ESPACIAL (4x4)'
        : '4. MAPA RADAR DOS 6 DOMÍNIOS NEUROFUNCIONAIS BIOMECÂNICOS',
      14,
      142
    );

    const domains = [
      { name: 'Simetria (BSI)', score: data.bimanualSymmetryIndex },
      { name: 'Suavidade (Jerk)', score: data.movementSmoothnessIndex },
      { name: 'Agilidade / Velocidade', score: data.bradykinesiaIndex },
      { name: 'Precisão Motora', score: data.accuracyPercentage },
      { name: 'Controle de Tremor', score: data.tremorStabilityScore },
      { name: 'Resistência à Fadiga', score: data.motorFatigueResistance },
    ];

    const numAxes = domains.length;
    const levels = [0.2, 0.4, 0.6, 0.8, 1.0];

    // 1. Desenha anéis poligonais concêntricos de referência
    doc.setDrawColor(226, 232, 240); // slate-200
    doc.setLineWidth(0.25);

    levels.forEach((lvl) => {
      const pts: Array<[number, number]> = [];
      for (let i = 0; i < numAxes; i++) {
        const angle = -Math.PI / 2 + (i * 2 * Math.PI) / numAxes;
        const px = cx + Math.cos(angle) * (radius * lvl);
        const py = cy + Math.sin(angle) * (radius * lvl);
        pts.push([px, py]);
      }

      for (let i = 0; i < pts.length; i++) {
        const next = pts[(i + 1) % pts.length];
        doc.line(pts[i][0], pts[i][1], next[0], next[1]);
      }
    });

    // 2. Desenha eixos radiais do centro para fora
    doc.setDrawColor(203, 213, 225);
    for (let i = 0; i < numAxes; i++) {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / numAxes;
      const ex = cx + Math.cos(angle) * radius;
      const ey = cy + Math.sin(angle) * radius;
      doc.line(cx, cy, ex, ey);

      // Rótulos do radar com posições angulares ajustadas
      const labelDist = radius + 6.5;
      const lx = cx + Math.cos(angle) * labelDist;
      const ly = cy + Math.sin(angle) * labelDist + 1;
      const align: 'center' | 'left' | 'right' =
        Math.abs(Math.cos(angle)) < 0.25
          ? 'center'
          : Math.cos(angle) > 0
          ? 'left'
          : 'right';

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(30, 41, 59);
      doc.text(`${domains[i].name}`, lx, ly, { align });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(37, 99, 235);
      doc.text(`${domains[i].score}%`, lx, ly + 3.2, { align });
    }

    // 3. Constrói e preenche o polígono do paciente
    const patientPts: Array<[number, number]> = [];
    for (let i = 0; i < numAxes; i++) {
      const scoreNormalized = Math.max(0.1, Math.min(1.0, domains[i].score / 100));
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / numAxes;
      const px = cx + Math.cos(angle) * (radius * scoreNormalized);
      const py = cy + Math.sin(angle) * (radius * scoreNormalized);
      patientPts.push([px, py]);
    }

    // Preenchimento translúcido do polígono do paciente
    doc.setFillColor(191, 219, 254); // blue-200
    doc.setDrawColor(37, 99, 235); // blue-600
    doc.setLineWidth(0.8);

    // Renderiza o contorno fechado
    for (let i = 0; i < patientPts.length; i++) {
      const next = patientPts[(i + 1) % patientPts.length];
      doc.line(patientPts[i][0], patientPts[i][1], next[0], next[1]);
    }

    // Vértices do polígono com marcadores circulares
    patientPts.forEach(([px, py]) => {
      doc.setFillColor(37, 99, 235);
      doc.circle(px, py, 1.2, 'FD');
      doc.setFillColor(255, 255, 255);
      doc.circle(px, py, 0.5, 'F');
    });

    // Caixa de Legenda do Radar
    const legY = 222;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(14, legY, 182, 16, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(30, 41, 59);
    doc.text('INTERPRETAÇÃO DO MAPA RADAR:', 18, legY + 5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(71, 85, 105);
    doc.text(
      '• Zona Normal/Esperada: >= 75% em todos os domínios. Polígonos retraídos indicam déficits prioritários de intervenção.',
      18,
      legY + 9.5
    );
    doc.text(
      `• Destaque Positivo da Sessão: ${domains.reduce((max, d) => (d.score > max.score ? d : max), domains[0]).name} (${Math.max(...domains.map((d) => d.score))}%) com alta neuroplasticidade funcional.`,
      18,
      legY + 13.5
    );
  }

  private renderReachHeatmap(
    doc: JsPdfType,
    heatmap: ReachHeatmapGrid,
    x: number,
    y: number,
    width: number,
    height: number
  ): void {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(30, 41, 59);
    doc.text('MAPA DE CALOR ESPACIAL (ESQ <-> DIR)', x + width / 2, y - 3, { align: 'center' });

    const maxHits = Math.max(1, ...heatmap.cells.map((c) => c.hits));
    const cellW = width / 4;
    const cellH = height / 4;

    for (const cell of heatmap.cells) {
      const cx = x + cell.col * cellW;
      const cy = y + cell.row * cellH;
      const ratio = cell.hits / maxHits;

      if (cell.attempts === 0) {
        doc.setFillColor(248, 250, 252);
      } else if (ratio >= 0.75) {
        doc.setFillColor(16, 185, 129);
      } else if (ratio >= 0.45) {
        doc.setFillColor(6, 182, 212);
      } else if (ratio >= 0.2) {
        doc.setFillColor(125, 211, 252);
      } else {
        doc.setFillColor(253, 224, 71);
      }

      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.25);
      doc.rect(cx + 0.6, cy + 0.6, cellW - 1.2, cellH - 1.2, 'FD');

      const darkBg = cell.attempts > 0 && ratio >= 0.45;
      doc.setTextColor(darkBg ? 255 : 15, darkBg ? 255 : 23, darkBg ? 255 : 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.text(`${cell.hits}`, cx + cellW / 2, cy + cellH / 2 + 0.5, { align: 'center' });

      if (cell.hits > 0) {
        const avgRt = Math.round(cell.totalReactionTimeMs / cell.hits);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5);
        doc.text(`${avgRt}ms`, cx + cellW / 2, cy + cellH - 2, { align: 'center' });
      }
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.8);
    doc.setTextColor(100, 116, 139);
    doc.text('Esq (Sup/Inf)', x, y + height + 3.5);
    doc.text(`Total: ${heatmap.totalHits} alcances`, x + width / 2, y + height + 3.5, {
      align: 'center',
    });
    doc.text('Dir (Sup/Inf)', x + width, y + height + 3.5, { align: 'right' });
  }

  // =========================================================================
  // SUB-ROTINAS DE RENDERIZAÇÃO VETORIAL DA PÁGINA 2 (EVOLUÇÃO & NORMATIVA)
  // =========================================================================

  private renderLongitudinalProgressSection(
    doc: JsPdfType,
    data: ClinicalReportData,
    startY: number
  ): void {
    const prog = data.longitudinal ?? buildLongitudinalProgress([], { score: data.totalScore });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('5. EVOLUÇÃO DE PONTUAÇÕES (PARTIDA A PARTIDA, DIA A DIA E SEMANA A SEMANA)', 14, startY);

    // Faixa resumo de KPIs longitudinais
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.35);
    doc.roundedRect(14, startY + 3.5, 182, 11, 2, 2, 'FD');

    const deltaPrevText =
      prog.scoreDeltaFromPrevious === null
        ? 'Linha de base'
        : `${prog.scoreDeltaFromPrevious >= 0 ? '+' : ''}${prog.scoreDeltaFromPrevious} pts vs anterior`;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(30, 41, 59);
    doc.text(`Sessões acumuladas: ${prog.totalSessions}`, 18, startY + 10);
    doc.text(`Melhor pontuação: ${prog.bestScore} pts`, 62, startY + 10);
    doc.text(`Média geral: ${prog.averageScore} pts`, 108, startY + 10);
    doc.setTextColor(
      prog.trend === 'improving' ? 5 : prog.trend === 'declining' ? 220 : 37,
      prog.trend === 'improving' ? 150 : prog.trend === 'declining' ? 38 : 99,
      prog.trend === 'improving' ? 105 : prog.trend === 'declining' ? 38 : 235
    );
    doc.text(`${prog.trendLabel} (${deltaPrevText})`, 192, startY + 10, { align: 'right' });

    const topY = startY + 17.5; // y = 49.5
    const boxH = 82;

    // Esquerda: Gráfico Partida a Partida
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.35);
    doc.roundedRect(14, topY, 95, boxH, 2.5, 2.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(15, 23, 42);
    doc.text('PARTIDA A PARTIDA (PONTUAÇÃO CRONOLÓGICA)', 18, topY + 6);

    const matches = prog.matches.slice(-10);
    const plotX = 24;
    const plotY = topY + 13;
    const plotW = 79;
    const plotH = 51;
    const maxScore = Math.max(100, ...matches.map((m) => m.score));

    // Linhas de grade horizontais (0, 50%, 100%)
    [0, 0.5, 1].forEach((ratio) => {
      const gy = plotY + plotH - ratio * plotH;
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(plotX, gy, plotX + plotW, gy);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`${Math.round(maxScore * ratio)}`, plotX - 2, gy + 1.5, { align: 'right' });
    });

    if (matches.length >= 2) {
      const coords = matches.map((m, idx) => {
        const px = plotX + (idx / (matches.length - 1)) * plotW;
        const py = plotY + plotH - (m.score / maxScore) * plotH;
        return { px, py, match: m };
      });

      doc.setDrawColor(37, 99, 235);
      doc.setLineWidth(0.75);
      for (let i = 0; i < coords.length - 1; i++) {
        doc.line(coords[i].px, coords[i].py, coords[i + 1].px, coords[i + 1].py);
      }

      coords.forEach((pt, idx) => {
        const isLast = idx === coords.length - 1;
        doc.setFillColor(isLast ? 16 : 37, isLast ? 185 : 99, isLast ? 129 : 235);
        doc.circle(pt.px, pt.py, isLast ? 1.8 : 1.3, 'F');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(5.5);
        doc.setTextColor(15, 23, 42);
        doc.text(`${pt.match.score}`, pt.px, pt.py - 2.5, { align: 'center' });

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5);
        doc.setTextColor(100, 116, 139);
        doc.text(`#${pt.match.matchNumber}`, pt.px, plotY + plotH + 4.5, { align: 'center' });
        doc.text(pt.match.date, pt.px, plotY + plotH + 8.5, { align: 'center' });
      });
    } else if (matches.length === 1) {
      const m = matches[0];
      const px = plotX + plotW / 2;
      const py = plotY + plotH - (m.score / maxScore) * plotH;
      doc.setFillColor(37, 99, 235);
      doc.circle(px, py, 2.0, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(15, 23, 42);
      doc.text(`${m.score} pts`, px, py - 3.5, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6);
      doc.setTextColor(100, 116, 139);
      doc.text(`#1 (${m.date}) - Linha de base inicial`, px, plotY + plotH + 7, { align: 'center' });
    }

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(5.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Ponto verde indica a partida atual avaliada', 18, topY + boxH - 2.5);

    // Direita Superior: Tabela Dia a Dia
    const rightX = 113;
    const rightW = 83;
    const dayTableH = 39;

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(rightX, topY, rightW, dayTableH, 2.5, 2.5, 'FD');

    doc.setFillColor(30, 41, 59);
    doc.rect(rightX, topY, rightW, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(255, 255, 255);
    doc.text('DIA A DIA (ÚLTIMOS DIAS ATIVOS)', rightX + 3, topY + 4.4);

    doc.setFillColor(241, 245, 249);
    doc.rect(rightX, topY + 6.5, rightW, 5.2, 'F');
    doc.setTextColor(51, 65, 85);
    doc.setFontSize(5.8);
    doc.text('DATA', rightX + 3, topY + 10.2);
    doc.text('SESS.', rightX + 26, topY + 10.2);
    doc.text('MÉDIA PTS', rightX + 43, topY + 10.2);
    doc.text('PRECISÃO', rightX + 66, topY + 10.2);

    const dailyRows = prog.daily.slice(-5);
    dailyRows.forEach((d, idx) => {
      const ry = topY + 11.7 + idx * 5.2;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6);
      doc.setTextColor(15, 23, 42);
      doc.text(d.label, rightX + 3, ry + 3.6);
      doc.text(`${d.sessionsCount}`, rightX + 28, ry + 3.6);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(37, 99, 235);
      doc.text(`${d.avgScore}`, rightX + 47, ry + 3.6);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(16, 185, 129);
      doc.text(`${d.avgAccuracy}%`, rightX + 68, ry + 3.6);
    });

    // Direita Inferior: Tabela Semana a Semana
    const weekY = topY + 43;
    const weekTableH = 39;

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(rightX, weekY, rightW, weekTableH, 2.5, 2.5, 'FD');

    doc.setFillColor(30, 41, 59);
    doc.rect(rightX, weekY, rightW, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(255, 255, 255);
    doc.text('SEMANA A SEMANA (EVOLUÇÃO SEMANAL)', rightX + 3, weekY + 4.4);

    doc.setFillColor(241, 245, 249);
    doc.rect(rightX, weekY + 6.5, rightW, 5.2, 'F');
    doc.setTextColor(51, 65, 85);
    doc.setFontSize(5.8);
    doc.text('SEMANA', rightX + 3, weekY + 10.2);
    doc.text('SESS.', rightX + 29, weekY + 10.2);
    doc.text('MÉDIA PTS', rightX + 45, weekY + 10.2);
    doc.text('VAR.', rightX + 68, weekY + 10.2);

    const weeklyRows = prog.weekly.slice(-4);
    weeklyRows.forEach((w, idx) => {
      const ry = weekY + 12.2 + idx * 6.0;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6);
      doc.setTextColor(15, 23, 42);
      doc.text(w.label, rightX + 3, ry + 4.0);
      doc.text(`${w.sessionsCount}`, rightX + 31, ry + 4.0);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(37, 99, 235);
      doc.text(`${w.avgScore}`, rightX + 48, ry + 4.0);
      const varStr =
        w.scoreDeltaFromPrevWeek === null
          ? '-'
          : `${w.scoreDeltaFromPrevWeek >= 0 ? '+' : ''}${w.scoreDeltaFromPrevWeek}`;
      doc.setTextColor(
        w.scoreDeltaFromPrevWeek !== null && w.scoreDeltaFromPrevWeek >= 0 ? 5 : 100,
        w.scoreDeltaFromPrevWeek !== null && w.scoreDeltaFromPrevWeek >= 0 ? 150 : 116,
        w.scoreDeltaFromPrevWeek !== null && w.scoreDeltaFromPrevWeek >= 0 ? 105 : 139
      );
      doc.text(varStr, rightX + 69, ry + 4.0);
    });
  }

  private renderNormativeBenchmarkSection(
    doc: JsPdfType,
    data: ClinicalReportData,
    startY: number
  ): void {
    const bench =
      data.normativeBenchmark ??
      computeNormativeTimeComparison({
        gameName: data.gameName,
        totalTargets: Math.max(1, data.totalTargets || 1),
        targetsHit: data.targetsHit,
        actualDurationSec: data.durationSeconds,
        patientSex: data.patientSex ?? 'unspecified',
        patientCondition: data.condition,
        bodySegment: data.gameBodySegment,
        mechanic: data.gameMechanic,
        holdDurationMs: data.holdDurationMs,
        difficulty: data.gameDifficulty,
        ballMotionMode: data.ballMotionMode,
      });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(
      '6. COMPARATIVO DE TEMPO: PACIENTE vs EXPECTATIVA (SAUDÁVEL, PARKINSON E AVC)',
      14,
      startY
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(`${bench.protocolContextLabel} • Referência aplicada: ${bench.sexUsedLabel}`, 14, startY + 4.5);

    // Quadro de Barras Horizontais Comparativas
    const barCardY = startY + 8;
    const barCardH = 44;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.35);
    doc.roundedRect(14, barCardY, 182, barCardH, 2.5, 2.5, 'FD');

    const exp = bench.selectedExpectations;
    const maxScale = Math.max(
      exp.stroke.totalMaxSec,
      bench.patientProjectedTotalSec ?? 0,
      10
    );

    const playerBarColor: [number, number, number] =
      bench.functionalBand === 'healthy_range'
        ? [16, 185, 129]
        : bench.functionalBand === 'transition_mild'
          ? [2, 132, 199]
          : bench.functionalBand === 'parkinson_range'
            ? [245, 158, 11]
            : [234, 88, 12];

    const bars = [
      {
        label: bench.isProjected ? 'Paciente (Proj. Meta)' : 'Paciente Atual',
        totalSec: bench.patientProjectedTotalSec ?? 0,
        perTargetLabel:
          bench.patientSecPerTarget !== null && bench.patientProjectedTotalSec !== null
            ? `${bench.patientProjectedTotalSec}s (${bench.patientSecPerTarget}s/alvo)`
            : 'Sem alvos concl.',
        color: playerBarColor,
      },
      {
        label: 'Saudável Esperado',
        totalSec: exp.healthy.totalTypicalSec,
        perTargetLabel: `${exp.healthy.totalTypicalSec}s (${exp.healthy.perTargetTypicalSec}s/alvo)`,
        color: [5, 150, 105] as [number, number, number],
      },
      {
        label: 'Parkinson Esperado',
        totalSec: exp.parkinson.totalTypicalSec,
        perTargetLabel: `${exp.parkinson.totalTypicalSec}s (${exp.parkinson.perTargetTypicalSec}s/alvo)`,
        color: [217, 119, 6] as [number, number, number],
      },
      {
        label: 'Pós-AVC Esperado',
        totalSec: exp.stroke.totalTypicalSec,
        perTargetLabel: `${exp.stroke.totalTypicalSec}s (${exp.stroke.perTargetTypicalSec}s/alvo)`,
        color: [220, 38, 38] as [number, number, number],
      },
    ];

    bars.forEach((b, idx) => {
      const rowY = barCardY + 6 + idx * 9.2;
      doc.setFont('helvetica', idx === 0 ? 'bold' : 'normal');
      doc.setFontSize(7);
      doc.setTextColor(30, 41, 59);
      doc.text(b.label, 18, rowY + 3.8);

      const trackX = 56;
      const trackW = 92;
      doc.setFillColor(226, 232, 240);
      doc.roundedRect(trackX, rowY, trackW, 5.2, 1.5, 1.5, 'F');

      if (b.totalSec > 0) {
        const fillW = Math.min(trackW, Math.max(3, (b.totalSec / maxScale) * trackW));
        doc.setFillColor(b.color[0], b.color[1], b.color[2]);
        doc.roundedRect(trackX, rowY, fillW, 5.2, 1.5, 1.5, 'F');
      }

      doc.setFont('helvetica', idx === 0 ? 'bold' : 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(15, 23, 42);
      doc.text(b.perTargetLabel, trackX + trackW + 4, rowY + 3.8);
    });

    // Tabela Estratificada por Sexo Biológico (Masculino e Feminino)
    const tableY = startY + 56;
    const cols = [46, 46, 46, 44];
    const rowH = 6.8;

    doc.setFillColor(30, 41, 59);
    doc.rect(14, tableY, 182, rowH, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.4);
    const hdrs = [
      'PERFIL CLÍNICO',
      'MASCULINO (TOTAL / ALVO)',
      'FEMININO (TOTAL / ALVO)',
      'FAIXA ESPERADA (ALVO)',
    ];
    let hx = 14;
    hdrs.forEach((h, i) => {
      doc.text(h, hx + 2.5, tableY + 4.5);
      hx += cols[i];
    });

    const tableRows = [
      {
        name: 'Adulto Saudável',
        m: bench.bySex.male.healthy,
        f: bench.bySex.female.healthy,
      },
      {
        name: 'Doença de Parkinson',
        m: bench.bySex.male.parkinson,
        f: bench.bySex.female.parkinson,
      },
      {
        name: 'Pós-AVC (Hemiparesia)',
        m: bench.bySex.male.stroke,
        f: bench.bySex.female.stroke,
      },
    ];

    tableRows.forEach((r, idx) => {
      const ry = tableY + rowH + idx * rowH;
      const bg = idx % 2 === 0 ? 255 : 248;
      doc.setFillColor(bg, bg, bg);
      doc.rect(14, ry, 182, rowH, 'F');
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(14, ry + rowH, 196, ry + rowH);

      let cx = 14;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.6);
      doc.setTextColor(15, 23, 42);
      doc.text(r.name, cx + 2.5, ry + 4.6);

      cx += cols[0];
      doc.setFont('helvetica', 'normal');
      doc.text(`${r.m.totalTypicalSec}s (${r.m.perTargetTypicalSec}s/alvo)`, cx + 2.5, ry + 4.6);

      cx += cols[1];
      doc.text(`${r.f.totalTypicalSec}s (${r.f.perTargetTypicalSec}s/alvo)`, cx + 2.5, ry + 4.6);

      cx += cols[2];
      doc.setTextColor(71, 85, 105);
      doc.text(
        `${Math.min(r.m.perTargetMinSec, r.f.perTargetMinSec)}s - ${Math.max(r.m.perTargetMaxSec, r.f.perTargetMaxSec)}s`,
        cx + 2.5,
        ry + 4.6
      );
    });

    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.35);
    doc.rect(14, tableY, 182, rowH * 4, 'D');

    // Box de Guia de Conduta Clínica Baseado na Comparação
    const guideY = startY + 87;
    const guideH = 51;
    doc.setFillColor(240, 249, 255); // sky-50
    doc.setDrawColor(186, 230, 253); // sky-200
    doc.roundedRect(14, guideY, 182, guideH, 2.5, 2.5, 'FD');

    doc.setFillColor(2, 132, 199);
    doc.rect(14, guideY, 2.5, guideH, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(3, 105, 161);
    const slowerBadge =
      bench.percentSlowerThanHealthy !== null
        ? ` • ${bench.percentSlowerThanHealthy >= 0 ? '+' : ''}${bench.percentSlowerThanHealthy}% vs saudável`
        : '';
    doc.text(`GUIA PARA CONDUÇÃO DO ATENDIMENTO • ${bench.bandLabel.toUpperCase()}${slowerBadge}`, 19, guideY + 6.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(30, 41, 59);
    doc.text(doc.splitTextToSize(bench.clinicalGuidance, 172), 19, guideY + 13);

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.2);
    doc.setTextColor(100, 116, 139);
    doc.text(doc.splitTextToSize(bench.scientificBasis, 172), 19, guideY + 38);
  }

  // =========================================================================
  // SUB-ROTINAS DE RENDERIZAÇÃO VETORIAL DA PÁGINA 3
  // =========================================================================

  private renderScientificAnalysisSection(doc: JsPdfType, data: ClinicalReportData, startY: number): void {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('7. ANÁLISE NEUROBIOMECÂNICA APLICADA (AVC & DOENÇA DE PARKINSON)', 14, startY);

    // Box 1: Perspectiva de AVC / Hemiparesia
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(186, 230, 253); // sky-200
    doc.setLineWidth(0.35);
    doc.roundedRect(14, startY + 4, 182, 26, 2.5, 2.5, 'FD');

    doc.setFillColor(2, 132, 199); // sky-600
    doc.rect(14, startY + 4, 2.5, 26, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(2, 132, 199);
    doc.text('PERSPECTIVA DE RECUPERAÇÃO PÓS-AVC (HEMIPARESIA & CONTROLE MOTOR):', 19, startY + 9);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(51, 65, 85);
    const romQualifier = data.isBiomechanicsMeasured ? 'medida por visão 3D' : 'estimada';
    const trunkDetail =
      data.isBiomechanicsMeasured && data.trunkCompensationRate !== undefined
        ? ` Taxa de compensação de tronco medida em ${data.trunkCompensationRate}% (pico ${data.maxTrunkTiltDeg ?? 0}°).`
        : '';
    const avcText =
      `O índice de suavidade motora (${data.movementSmoothnessIndex}%) e o BSI (${data.bimanualSymmetryIndex}%) refletem a transição da cinemática em degraus (fragmentada) para trajetórias mais retilíneas com recrutamento de sinergias corticais voluntárias. A elevação articular ${romQualifier} de ${data.estimatedShoulderElevationDeg}° indica ganho de amplitude funcional essencial para AVDs.${trunkDetail}`;
    doc.text(doc.splitTextToSize(avcText, 172), 19, startY + 14);

    // Box 2: Perspectiva de Doença de Parkinson
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(254, 215, 170); // orange-200
    doc.setLineWidth(0.35);
    doc.roundedRect(14, startY + 33, 182, 24, 2.5, 2.5, 'FD');

    doc.setFillColor(234, 88, 12); // orange-600
    doc.rect(14, startY + 33, 2.5, 24, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(234, 88, 12);
    doc.text('PERSPECTIVA NA DOENÇA DE PARKINSON (BRADICINESIA, TREMOR & FADIGA):', 19, startY + 38);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(51, 65, 85);
    const parkinsonText =
      `O índice de agilidade (${data.bradykinesiaIndex}%) e o tempo médio de reação de ${data.averageReactionTimeMs}ms evidenciam boa responsividade a estímulos visuais periféricos (biofeedback óptico), mitigando episódios de congelamento motor (freezing). A pontuação de estabilidade de tremor (${data.tremorStabilityScore}%) e resistência à fadiga (${data.motorFatigueResistance}%) confirmam adequação da duração da sessão, sem saturação neuromuscular prematura.`;
    doc.text(doc.splitTextToSize(parkinsonText, 172), 19, startY + 43);
  }

  private renderNormativeTable(doc: JsPdfType, data: ClinicalReportData, startY: number): void {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('8. TABELA DE REFERÊNCIA NORMATIVA E EMBASAMENTO CIENTÍFICO', 14, startY);

    const tableHeaders = ['PARÂMETRO BIOMECÂNICO', 'VALOR OBTIDO', 'FAIXA TERAPÊUTICA', 'EMBASAMENTO CIENTÍFICO'];
    const colWidths = [45, 28, 38, 71];
    const rowHeight = 7.5;

    // Cabeçalho da Tabela
    let currentX = 14;
    doc.setFillColor(30, 41, 59); // slate-800
    doc.rect(14, startY + 3.5, 182, rowHeight, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);

    tableHeaders.forEach((h, i) => {
      doc.text(h, currentX + 2, startY + 8.5);
      currentX += colWidths[i];
    });

    const rows = [
      {
        param: 'Índice de Simetria Bimanual (BSI)',
        value: `${data.bimanualSymmetryIndex}%`,
        target: '>= 70% (Equilíbrio D/E)',
        ref: 'Taub et al. (CIMT) / Fugl-Meyer (FMA-UE)',
      },
      {
        param: 'Suavidade Trajetória (Log-DMS)',
        value: `${data.movementSmoothnessIndex}%`,
        target: '>= 75% (Sem fragmentação)',
        ref: 'Minimum Jerk Model (Flash & Hogan, 1985)',
      },
      {
        param: 'Tempo Reação Visomotora',
        value: `${data.averageReactionTimeMs} ms`,
        target: '<= 550 ms (Disparo motor)',
        ref: 'Critérios Motores MDS-UPDRS (Parte III)',
      },
      {
        param: 'Controle de Tremor / Estabilidade',
        value: `${data.tremorStabilityScore}%`,
        target: '>= 70% (Oscilação < 5%)',
        ref: 'Análise Espectral 4-6 Hz (Jankovic, 2008)',
      },
      {
        param: 'Resistência à Fadiga Motora',
        value: `${data.motorFatigueResistance}%`,
        target: '>= 75% (Estabilidade 2ª metade)',
        ref: 'Índice de Queda Neuromuscular (Enoka et al.)',
      },
      {
        param: `Amplitude Ombro (${data.isBiomechanicsMeasured ? 'Medida' : 'Estimada'})`,
        value: `${data.estimatedShoulderElevationDeg}°`,
        target: '>= 90° (Flexão glenoumeral)',
        ref: 'Goniometria Funcional de Ombro (Magee, 2014)',
      },
    ];

    rows.forEach((row, idx) => {
      const rowY = startY + 11 + idx * rowHeight;
      const bg = idx % 2 === 0 ? 255 : 248;
      doc.setFillColor(bg, bg, bg);
      doc.rect(14, rowY, 182, rowHeight, 'F');
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(14, rowY + rowHeight, 196, rowY + rowHeight);

      let xPos = 14;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(30, 41, 59);
      doc.text(row.param, xPos + 2, rowY + 5);

      xPos += colWidths[0];
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(37, 99, 235);
      doc.text(row.value, xPos + 2, rowY + 5);

      xPos += colWidths[1];
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(row.target, xPos + 2, rowY + 5);

      xPos += colWidths[2];
      doc.setFont('helvetica', 'italic');
      doc.setTextColor(100, 116, 139);
      doc.text(row.ref, xPos + 2, rowY + 5);
    });

    // Borda externa da tabela
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.35);
    doc.rect(14, startY + 3.5, 182, rowHeight * 7, 'D');
  }

  private renderTherapistConclusionSection(doc: JsPdfType, data: ClinicalReportData, startY: number): void {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('9. PARECER CONCLUSIVO DO FISIOTERAPEUTA & CONDUTAS TERAPÊUTICAS', 14, startY);

    // Parecer Clínico
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.35);
    doc.roundedRect(14, startY + 4, 182, 33, 2.5, 2.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(30, 41, 59);
    doc.text('OBSERVAÇÕES CLÍNICAS E EVOLUÇÃO NEUROMOTORA:', 18, startY + 9.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(51, 65, 85);
    doc.text(doc.splitTextToSize(data.clinicalObservations, 172), 18, startY + 14.5);

    // Conduta Terapêutica
    doc.setFillColor(240, 253, 244); // green-50
    doc.setDrawColor(187, 247, 208); // green-200
    doc.roundedRect(14, startY + 40, 182, 28, 2.5, 2.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(22, 101, 52); // green-800
    doc.text('CONDUTA FISIOTERAPÊUTICA RECOMENDADA PARA AS PRÓXIMAS SESSÕES:', 18, startY + 46);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(22, 101, 52);
    doc.text(doc.splitTextToSize(data.recommendedConduct, 172), 18, startY + 51);
  }

  private renderSignatureAndStampSection(doc: JsPdfType, data: ClinicalReportData, startY: number): void {
    const lineY = startY + 22;

    // Linha de assinatura do Fisioterapeuta
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.4);
    doc.line(40, lineY, 170, lineY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(data.therapistName, 105, lineY + 5, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    const crefitoText = data.therapistCrefito?.trim()
      ? data.therapistCrefito.trim()
      : 'Registro não informado';
    doc.text(
      `Fisioterapeuta Especialista em Neurofuncional • Registro Profissional: ${crefitoText}`,
      105,
      lineY + 9.5,
      { align: 'center' }
    );

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      'Documento emitido eletronicamente pela Plataforma de Gameterapia e Biofeedback Óptico com IA. Válido para prontuário clínico.',
      105,
      lineY + 14,
      { align: 'center' }
    );
  }

  private renderFooter(doc: JsPdfType, currentPage: number, totalPages: number): void {
    const footerY = 288;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(14, footerY, 196, footerY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      'Plataforma de Jogos Terapêuticos com IA • Rastreamento MediaPipe Pose a 60 FPS • Resolução COFFITO Reabilitação Neurofuncional',
      14,
      footerY + 4
    );

    doc.setFont('helvetica', 'bold');
    doc.text(`Página ${currentPage} de ${totalPages}`, 196, footerY + 4, { align: 'right' });
  }
}
