export { ExerciseTracker } from './ExerciseTracker';
export { MetricsService } from './MetricsService';
export { DashboardService } from './DashboardService';
export { BiomechanicsSessionCollector, createEmptyReachHeatmap, mergeReachHeatmaps } from './BiomechanicsSessionCollector';
export type { SessionBiomechanicsSummary, ReachHeatmapCell, ReachHeatmapGrid } from './BiomechanicsSessionCollector';
export type {
  DailyEvolutionData,
  ExerciseDistributionData,
  AggregatedBiomechanicsSummary,
  DashboardSummaryData,
} from './DashboardService';
export type {
  RepetitionRecord,
  RealtimeExerciseMetrics,
  SessionMetricsSummary,
  SessionRecord,
  ExerciseTrendSummary,
  ExerciseTrackerConfig,
} from './types';
