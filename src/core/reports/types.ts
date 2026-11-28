import type { ReachHeatmapGrid } from '../tracking/BiomechanicsSessionCollector';

export interface ClinicalReportData {
  // Identificação do Paciente & Sessão
  patientName: string;
  patientId: string;
  condition: 'AVC' | 'PARKINSON' | 'OUTRA' | string;
  affectedLimb: 'direito' | 'esquerdo' | 'bilateral' | string;
  therapistName: string;
  therapistCrefito: string;
  clinicName: string;
  sessionDate: string;
  sessionTime: string;

  // Metadados do Protocolo de Gameterapia
  gameName: string;
  scenarioName?: string;
  protocolDescription: string;
  durationSeconds: number;
  totalScore: number;
  performanceGrade: 'S' | 'A' | 'B' | 'C';
  targetsHit: number;
  totalTargets: number;
  accuracyPercentage: number;

  // Métricas de Tempo e Agilidade
  averageReactionTimeMs: number;
  fastestReactionTimeMs: number;
  maxCombo: number;

  // Distribuição Lateral (Toques por Hemicorpo)
  leftHandHits: number;
  rightHandHits: number;

  // Domínios Neurobiomecânicos Especializados (AVC & Parkinson)
  bimanualSymmetryIndex: number;      // 0 a 100%
  movementSmoothnessIndex: number;    // 0 a 100% (Índice de Jerk Normalizado)
  bradykinesiaIndex: number;          // 0 a 100% (Agilidade e velocidade de pico)
  tremorStabilityScore: number;       // 0 a 100% (Estabilidade e controle de tremor 4-6 Hz)
  motorFatigueResistance: number;     // 0 a 100% (Resistência à fadigabilidade central)
  estimatedShoulderElevationDeg: number; // Amplitude em graus (real MediaPipe quando disponível)

  // Telemetria Biomecânica Real (MediaPipe Pose 3D/2D)
  isBiomechanicsMeasured?: boolean;
  trunkCompensationRate?: number;
  maxTrunkTiltDeg?: number;
  pathEfficiencyIndex?: number;
  averageAngularVelocityDegPerSec?: number;
  peakAngularVelocityDegPerSec?: number;
  peakKneeFlexionDeg?: number;
  reachHeatmap?: ReachHeatmapGrid;

  // Movimentos Posturais Detectados Complementares
  movementsList?: Array<{ name: string; count: number }>;

  // Parecer Conclusivo do Fisioterapeuta
  clinicalObservations: string;
  recommendedConduct: string;
}
