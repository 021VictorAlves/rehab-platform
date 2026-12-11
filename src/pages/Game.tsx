import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Minimize2, Play } from 'lucide-react';

import {
  CabecalhoJogo,
  PainelHudJogo,
  ControlesInferioresJogo,
  PainelLateralMetricas,
  ModalConclusaoJogo,
  ValidacaoLateralidadeModal,
  RomCalibrationModal,
} from '../components/game';
import { PatientManagerModal } from '../components/patients';

import { Webcam, VirtualBackgroundCanvas, useWebcam } from '../components/webcam';
import type { VirtualBackgroundCanvasHandle, VirtualBackgroundMode } from '../components/webcam';
import { usePose, PoseCanvas, PoseService, analyzeFraming } from '../components/pose';
import type { PoseCanvasHandle, PoseDetectionFrame } from '../components/pose';
import {
  ReachStarsCanvas,
  ReachStarsControls,
  DynamicGameCanvas,
  AiGameEngineModal,
  CriadorJogosModal,
  CatalogoJogosModal,
  SoccerMotionControls,
} from '../components/games';
import type { ReachStarsCanvasHandle, DynamicGameCanvasHandle } from '../components/games';

import { MotionDetector, LateralidadeService, RomCalibrationService } from '../core/motion';
import type { MotionDetectionSnapshot } from '../core/motion';
import { createGameSpecFromPrescription } from '../core/ai';
import type { GeneratedExercise } from '../core/ai';
import { GameEngine, SoundManager } from '../core/games/reach-stars';
import type { GameMetrics, GameState, ScoreEvent } from '../core/games/reach-stars';
import {
  formatGameMovementsSummary,
  GameFactory,
  getSoccerRole,
  isSoccerGameSpec,
} from '../core/games/engine';
import type {
  GameCompletionSummary,
  GameRuntime,
  GameSpecification,
  RuntimeMetrics,
} from '../core/games/engine';
import { DatabaseService } from '../core/database';
import { DashboardService } from '../core/tracking';
import { PatientProfileService } from '../core/patients';
import type { PatientRecord } from '../core/patients';
import { VoiceCoachService } from '../core/audio';
import { sanitizeBackgroundUrl } from '../core/security';

const VIRTUAL_BG_STORAGE_KEY = 'rehab_virtual_bg_mode_v1';
const VALID_VIRTUAL_BG_MODES: readonly VirtualBackgroundMode[] = ['virtual', 'blur', 'blend', 'off'];

function loadSavedBgMode(): VirtualBackgroundMode {
  if (typeof window === 'undefined' || !window.localStorage) return 'virtual';
  try {
    const saved = window.localStorage.getItem(VIRTUAL_BG_STORAGE_KEY);
    if (saved && (VALID_VIRTUAL_BG_MODES as readonly string[]).includes(saved)) {
      return saved as VirtualBackgroundMode;
    }
  } catch {
    // fallback silencioso
  }
  return 'virtual';
}

/**
 * Página Principal da Arena de Jogos e Reabilitação Motora.
 * Gerencia câmera sincronizada com espelhamento, Fundo Virtual estilo Teams,
 * MediaPipe Pose otimizado, bloqueio rigoroso de lateralidade e persistência no IndexedDB.
 */
export function Game() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isMirrored } = useWebcam();

  const virtualBgCanvasRef = useRef<VirtualBackgroundCanvasHandle | null>(null);
  const poseCanvasRef = useRef<PoseCanvasHandle | null>(null);
  const reachCanvasRef = useRef<ReachStarsCanvasHandle | null>(null);
  const dynamicCanvasRef = useRef<DynamicGameCanvasHandle | null>(null);
  const arenaContainerRef = useRef<HTMLDivElement | null>(null);

  const [exibirRotulos, setExibirRotulos] = useState<boolean>(false);
  const [exibirEsqueleto, setExibirEsqueleto] = useState<boolean>(true);
  const [modoFundoVirtual, setModoFundoVirtual] = useState<VirtualBackgroundMode>(loadSavedBgMode);
  const [motionSnapshot, setMotionSnapshot] = useState<MotionDetectionSnapshot | null>(null);
  const [modalIAAberto, setModalIAAberto] = useState<boolean>(false);
  const [estudioJogosAberto, setEstudioJogosAberto] = useState<boolean>(false);
  const [catalogoAberto, setCatalogoAberto] = useState<boolean>(false);
  const [validacaoMaosAberta, setValidacaoMaosAberta] = useState<boolean>(false);
  const [calibracaoRomAberta, setCalibracaoRomAberta] = useState<boolean>(false);
  const [modalPacientesAberto, setModalPacientesAberto] = useState<boolean>(false);
  const [pacienteAtivo, setPacienteAtivo] = useState<PatientRecord | null>(() =>
    PatientProfileService.getInstance().getActivePatient()
  );
  const [romCalibrada, setRomCalibrada] = useState<boolean>(() =>
    Boolean(
      RomCalibrationService.getInstance().getProfile(
        PatientProfileService.getInstance().getActivePatientId()
      )
    )
  );
  const [ddaAtivo, setDdaAtivo] = useState<boolean>(false);
  const [ddaNivel, setDdaNivel] = useState<number>(0);
  const [vozAtiva, setVozAtiva] = useState<boolean>(() =>
    VoiceCoachService.getInstance().isEnabled()
  );
  const [modoTelaCheia, setModoTelaCheia] = useState<boolean>(false);
  const [contagemRegressiva, setContagemRegressiva] = useState<number | null>(null);
  const [maosCalibradas, setMaosCalibradas] = useState<boolean>(
    () => LateralidadeService.getInstance().getCalibration().isCalibrated
  );
  const [ultimoFrameCalibracao, setUltimoFrameCalibracao] = useState<PoseDetectionFrame | null>(null);

  // Alertas clínicos de lateralidade, postura e enquadramento no HUD
  const [alertaMembroIncorreto, setAlertaMembroIncorreto] = useState<string | null>(null);
  const [alertaPostura, setAlertaPostura] = useState<string | null>(null);
  const [alertaEnquadramento, setAlertaEnquadramento] = useState<string | null>(null);
  const [membroAlvoAtual, setMembroAlvoAtual] = useState<'right' | 'left' | 'both' | null>(null);
  const [segmentoAlvoAtual, setSegmentoAlvoAtual] = useState<'upper' | 'lower'>('upper');
  const alertaTimeoutRef = useRef<number | null>(null);
  const posturaTimeoutRef = useRef<number | null>(null);
  const exibirAlertaRef = useRef<(msg: string) => void>(() => {});
  const exibirAlertaPosturaRef = useRef<(msg: string) => void>(() => {});
  const contagemTimerRef = useRef<number | null>(null);
  const pendingStartActionRef = useRef<(() => void) | null>(null);
  const countdownSoundRef = useRef<SoundManager>(new SoundManager({ volume: 0.55 }));
  const voiceCoachRef = useRef<VoiceCoachService>(VoiceCoachService.getInstance());

  // Estados do Motor Dinâmico por IA
  const [modoDinamicoIA, setModoDinamicoIA] = useState<boolean>(false);
  const [especificacaoIA, setEspecificacaoIA] = useState<GameSpecification | null>(null);
  const dynamicRuntimeRef = useRef<GameRuntime | null>(null);
  const [metricasDinamicas, setMetricasDinamicas] = useState<RuntimeMetrics | null>(null);
  const [resumoConclusao, setResumoConclusao] = useState<GameCompletionSummary | null>(null);

  // Estados do Jogo Reach Stars Clássico
  const [estadoJogo, setEstadoJogo] = useState<GameState>('PLAYING');
  const [metricasClassicas, setMetricasClassicas] = useState<GameMetrics>({
    score: 0,
    elapsedTimeMs: 0,
    elapsedSeconds: 0,
    accuracyPercentage: 100,
    totalAttempts: 0,
    successfulHits: 0,
    starsCollected: 0,
    leftHandHits: 0,
    rightHandHits: 0,
    averageReactionTimeMs: 0,
    fastestHitMs: 0,
    maxCombo: 0,
    currentCombo: 0,
  });
  const [ultimoEventoScore, setUltimoEventoScore] = useState<ScoreEvent | null>(null);

  // Hook de Visão Computacional MediaPipe Pose otimizado (local-first + One Euro Filter)
  const { isModelLoading, isModelReady, fps, latencyMs, processFrame } = usePose({
    emitStateFrames: false,
  });

  const gameEngineRef = useRef<GameEngine | null>(null);
  if (!gameEngineRef.current) {
    gameEngineRef.current = new GameEngine({
      gameMode: 'FREE_PLAY',
      starRadius: 0.065,
      handRadius: 0.032,
      collisionMargin: LateralidadeService.getInstance().getCalibration().marginTolerance,
      enableVisualProximity: true,
      soundEnabled: true,
      soundVolume: 0.6,
      onScoreEvent: (event) => {
        setAlertaMembroIncorreto(null);
        setUltimoEventoScore(event);
        voiceCoachRef.current.announcePraise(event.comboCount);
      },
      onWrongHandAttempt: (expectedLimb) => {
        const expectedLabel = expectedLimb === 'right' ? 'MÃO DIREITA' : 'MÃO ESQUERDA';
        exibirAlertaRef.current(`Bloqueado! Este alvo exige ${expectedLabel}.`);
        voiceCoachRef.current.announceWrongLimb(expectedLabel);
      },
      onStateChange: (state) => setEstadoJogo(state),
    });
  }

  const motionDetectorRef = useRef<MotionDetector>(
    new MotionDetector({ debounceFrames: 3, cooldownFrames: 4 })
  );

  // Timestamps de throttle para evitar re-renders excessivos do React (mantendo Canvas em FPS nativo!)
  const ultimoTempoHudRef = useRef<number>(0);
  const ultimoTempoMotionRef = useRef<number>(0);
  const ultimoTempoCalibRef = useRef<number>(0);
  const ultimoTempoFramingRef = useRef<number>(0);

  const exibirAlertaMembroIncorreto = useCallback((mensagem: string) => {
    setAlertaMembroIncorreto(mensagem);
    if (alertaTimeoutRef.current) {
      window.clearTimeout(alertaTimeoutRef.current);
    }
    alertaTimeoutRef.current = window.setTimeout(() => {
      setAlertaMembroIncorreto(null);
    }, 1800);
  }, []);
  exibirAlertaRef.current = exibirAlertaMembroIncorreto;

  const exibirAlertaPostura = useCallback((mensagem: string) => {
    setAlertaPostura(mensagem);
    if (posturaTimeoutRef.current) {
      window.clearTimeout(posturaTimeoutRef.current);
    }
    posturaTimeoutRef.current = window.setTimeout(() => {
      setAlertaPostura(null);
    }, 2800);
  }, []);
  exibirAlertaPosturaRef.current = exibirAlertaPostura;

  useEffect(() => {
    PoseService.getInstance().setSegmentationEnabled(
      modoFundoVirtual === 'virtual' || modoFundoVirtual === 'blur'
    );
  }, [modoFundoVirtual]);

  const alternarModoFundoVirtual = useCallback(() => {
    setModoFundoVirtual((prev) => {
      const idx = VALID_VIRTUAL_BG_MODES.indexOf(prev);
      const next = VALID_VIRTUAL_BG_MODES[(idx + 1) % VALID_VIRTUAL_BG_MODES.length];
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          window.localStorage.setItem(VIRTUAL_BG_STORAGE_KEY, next);
        } catch {
          // ignora erro de quota
        }
      }
      return next;
    });
  }, []);

  const fundoAtivoUrl = sanitizeBackgroundUrl(
    modoDinamicoIA ? especificacaoIA?.backgroundUrl : '/backgrounds/space-nebula.svg'
  );

  const cancelarContagemRegressiva = useCallback(() => {
    if (contagemTimerRef.current) {
      window.clearTimeout(contagemTimerRef.current);
      contagemTimerRef.current = null;
    }
    pendingStartActionRef.current = null;
  }, []);

  const iniciarComContagemRegressiva = useCallback(
    (onStartEngine: () => void) => {
      cancelarContagemRegressiva();
      voiceCoachRef.current.resetSession();
      pendingStartActionRef.current = onStartEngine;

      const executarPasso = (passo: 3 | 2 | 1 | 0) => {
        if (passo === 0) {
          setContagemRegressiva(null);
          countdownSoundRef.current.playCountdownTick(true);
          voiceCoachRef.current.announceCountdown('go');
          const action = pendingStartActionRef.current;
          pendingStartActionRef.current = null;
          action?.();
          return;
        }

        setContagemRegressiva(passo);
        countdownSoundRef.current.playCountdownTick(false);
        voiceCoachRef.current.announceCountdown(passo);
        contagemTimerRef.current = window.setTimeout(() => {
          executarPasso((passo - 1) as 2 | 1 | 0);
        }, 900);
      };

      executarPasso(3);
    },
    [cancelarContagemRegressiva]
  );

  const pularContagemRegressiva = useCallback(() => {
    const action = pendingStartActionRef.current;
    cancelarContagemRegressiva();
    setContagemRegressiva(null);
    countdownSoundRef.current.playCountdownTick(true);
    voiceCoachRef.current.announceCountdown('go');
    action?.();
  }, [cancelarContagemRegressiva]);

  const alternarVoz = useCallback(() => {
    setVozAtiva((prev) => {
      const next = !prev;
      VoiceCoachService.getInstance().setEnabled(next);
      return next;
    });
  }, []);

  const alternarTelaCheia = useCallback(async () => {
    const nextFullscreen = !modoTelaCheia;
    setModoTelaCheia(nextFullscreen);

    if (typeof document === 'undefined') return;
    try {
      if (nextFullscreen && arenaContainerRef.current?.requestFullscreen) {
        await arenaContainerRef.current.requestFullscreen();
      } else if (!nextFullscreen && document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Fallback CSS `fixed inset-0` já aplicado por `modoTelaCheia`
    }
  }, [modoTelaCheia]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setModoTelaCheia(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  useEffect(() => {
    return PatientProfileService.getInstance().subscribe(() => {
      const nextPatient = PatientProfileService.getInstance().getActivePatient();
      setPacienteAtivo(nextPatient);
      setRomCalibrada(
        Boolean(RomCalibrationService.getInstance().getProfile(nextPatient?.id ?? null))
      );
    });
  }, []);

  useEffect(() => {
    if (
      estadoJogo === 'PLAYING' &&
      contagemRegressiva === null &&
      !validacaoMaosAberta &&
      !calibracaoRomAberta
    ) {
      voiceCoachRef.current.announceLimb(membroAlvoAtual, segmentoAlvoAtual);
    }
  }, [membroAlvoAtual, segmentoAlvoAtual, estadoJogo, contagemRegressiva, validacaoMaosAberta, calibracaoRomAberta]);

  useEffect(() => {
    const voiceCoach = voiceCoachRef.current;
    return () => {
      if (alertaTimeoutRef.current) window.clearTimeout(alertaTimeoutRef.current);
      if (posturaTimeoutRef.current) window.clearTimeout(posturaTimeoutRef.current);
      cancelarContagemRegressiva();
      voiceCoach.stop();
    };
  }, [cancelarContagemRegressiva]);

  const alternarDda = useCallback(() => {
    if (!dynamicRuntimeRef.current) return;
    const next = !dynamicRuntimeRef.current.isAdaptiveDifficultyEnabled();
    dynamicRuntimeRef.current.setAdaptiveDifficultyEnabled(next);
    setDdaAtivo(next);
    setDdaNivel(dynamicRuntimeRef.current.getDdaLevel());
  }, []);

  // =========================================================================
  // FUNÇÃO 1: Inicialização do Jogo Dinâmico Gerado por IA (Factory + Observer)
  // =========================================================================
  const inicializarJogoDinamicoIA = useCallback(
    (spec: GameSpecification) => {
      const runtime = GameFactory.createFromSpec(spec);
      const resolvedSpec = runtime.getSpecification();
      let sessionPersisted = false;

      setModoDinamicoIA(true);
      setEspecificacaoIA(resolvedSpec);
      setResumoConclusao(null);
      setAlertaMembroIncorreto(null);
      setAlertaPostura(null);
      setDdaAtivo(runtime.isAdaptiveDifficultyEnabled());
      setDdaNivel(runtime.getDdaLevel());

      runtime.addObserver({
        onTargetHit: (hitEvent, scoreResult) => {
          setAlertaMembroIncorreto(null);
          voiceCoachRef.current.announcePraise(scoreResult.comboCount);
          setUltimoEventoScore({
            pointsAdded: scoreResult.pointsAdded,
            totalScore: scoreResult.totalScore,
            multiplier: scoreResult.multiplier,
            reactionTimeMs: hitEvent.reactionTimeMs,
            comboCount: scoreResult.comboCount,
            hand: hitEvent.handType.includes('left') ? 'left_hand' : 'right_hand',
          });
        },
        onWrongLimbAttempt: (event) => {
          exibirAlertaMembroIncorreto(
            `Bloqueado! Este alvo exige ${event.expectedLimbLabel}.`
          );
          voiceCoachRef.current.announceWrongLimb(event.expectedLimbLabel);
        },
        onNoGoError: () => {
          exibirAlertaMembroIncorreto('Alvo vermelho (No-Go)! Evite tocar.');
          voiceCoachRef.current.announceWrongLimb('Pausa — não toque no vermelho');
        },
        onTrunkCompensation: (tiltDeg) => {
          exibirAlertaPosturaRef.current(
            `Mantenha o tronco ereto (inclinação ~${tiltDeg}°) — evite compensar para alcançar.`
          );
          voiceCoachRef.current.announcePostureCorrection();
        },
        onMetricsUpdated: (atualizadas) => {
          setMetricasDinamicas({ ...atualizadas });
          setDdaNivel(atualizadas.ddaLevel ?? 0);
        },
        onGameComplete: async (resumo) => {
          setResumoConclusao(resumo);
          voiceCoachRef.current.announceCompletion();
          if (sessionPersisted) return;
          sessionPersisted = true;

          const completedAt = Date.now();
          const sessionId = `session_dyn_${completedAt}_${Math.random().toString(36).slice(2, 6)}`;
          const exerciseId = resolvedSpec.scenarioId || 'dynamic_therapy_game';
          const movementsLabel = formatGameMovementsSummary(resolvedSpec);
          const bio = resumo.biomechanics;
          const activePatientId = PatientProfileService.getInstance().getActivePatientId() ?? undefined;

          // 1. Atualiza Dashboard Longitudinal em fonte única real
          DashboardService.getInstance().recordCompletedSession({
            id: sessionId,
            patientId: activePatientId,
            completedAt,
            score: resumo.metrics.score,
            durationSeconds: resumo.metrics.elapsedSeconds,
            accuracy: resumo.metrics.accuracyPercentage,
            movementsCount: Math.max(1, resumo.metrics.targetsHit),
            starsCollected: resumo.metrics.targetsHit,
            totalTargets: resolvedSpec.targets,
            completedGoal: resumo.completedGoal,
            movementName: resolvedSpec.game,
            grade: resumo.performanceGrade,
            averageReactionTimeMs: resumo.metrics.averageReactionTimeMs,
            fastestHitMs: resumo.metrics.fastestHitMs,
            maxCombo: resumo.metrics.maxCombo,
            leftLimbHits: resumo.metrics.leftLimbHits,
            rightLimbHits: resumo.metrics.rightLimbHits,
            biomechanics: bio,
          });

          // 2. Persiste Sessão, Pontuação e Métrica Biomecânica no IndexedDB
          try {
            const db = DatabaseService.getInstance();
            await Promise.all([
              db.saveSession({
                id: sessionId,
                patientId: activePatientId,
                exerciseId,
                exerciseName: resolvedSpec.game,
                startedAt: completedAt - resumo.metrics.elapsedSeconds * 1000,
                completedAt,
                durationSeconds: resumo.metrics.elapsedSeconds,
                totalRepetitions: resumo.metrics.targetsHit,
                accuracyPercentage: resumo.metrics.accuracyPercentage,
                score: resumo.metrics.score,
                targetsHit: resumo.metrics.targetsHit,
                totalTargets: resolvedSpec.targets,
                completedGoal: resumo.completedGoal,
                leftLimbHits: resumo.metrics.leftLimbHits,
                rightLimbHits: resumo.metrics.rightLimbHits,
                averageReactionTimeMs: resumo.metrics.averageReactionTimeMs,
                fastestHitMs: resumo.metrics.fastestHitMs,
                maxCombo: resumo.metrics.maxCombo,
                performanceGrade: resumo.performanceGrade,
                biomechanics: bio,
                notes: `Grau ${resumo.performanceGrade} • ${movementsLabel}`,
                syncStatus: 'LOCAL',
              }),
              db.saveScore({
                id: `score_${sessionId}`,
                sessionId,
                gameType: 'EXERCISE_SESSION',
                score: resumo.metrics.score,
                starsCollected: resumo.metrics.targetsHit,
                accuracyPercentage: resumo.metrics.accuracyPercentage,
                averageReactionTimeMs: resumo.metrics.averageReactionTimeMs,
                fastestHitMs: resumo.metrics.fastestHitMs,
                leftHandHits: resumo.metrics.leftLimbHits,
                rightHandHits: resumo.metrics.rightLimbHits,
                maxCombo: resumo.metrics.maxCombo,
                timestamp: completedAt,
              }),
              db.saveMetric({
                id: `metric_${sessionId}`,
                sessionId,
                exerciseId,
                timestamp: completedAt,
                repetitionNumber: Math.max(1, resumo.metrics.targetsHit),
                amplitude: bio?.hasRealData ? bio.peakShoulderElevationDeg : 0,
                averageVelocity: bio?.hasRealData ? bio.averageAngularVelocityDegPerSec : 0,
                peakVelocity: bio?.hasRealData ? bio.peakAngularVelocityDegPerSec : 0,
                smoothnessScore: bio?.hasRealData ? bio.smoothnessIndex : resumo.metrics.accuracyPercentage,
                accuracyPercentage: resumo.metrics.accuracyPercentage,
              }),
            ]);
          } catch (erro) {
            console.warn('Erro ao registrar sessão no banco de dados:', erro);
          }
        },
      });

      dynamicRuntimeRef.current = runtime;
      setMetricasDinamicas(runtime.getMetrics());
      setEstadoJogo('IDLE');
      setMembroAlvoAtual(null);

      iniciarComContagemRegressiva(() => {
        runtime.start();
        setMetricasDinamicas(runtime.getMetrics());
        setEstadoJogo('PLAYING');

        const firstTarget = runtime.getActiveTargets()[0];
        setMembroAlvoAtual(firstTarget?.targetLimb ?? null);
        setSegmentoAlvoAtual(firstTarget?.targetSegment === 'lower' ? 'lower' : 'upper');
      });
    },
    [exibirAlertaMembroIncorreto, iniciarComContagemRegressiva]
  );

  useEffect(() => {
    const estado = location.state as {
      dynamicGameSpec?: GameSpecification;
      prescribedExercise?: GeneratedExercise;
    } | null;
    if (estado?.dynamicGameSpec) {
      inicializarJogoDinamicoIA(estado.dynamicGameSpec);
    } else if (estado?.prescribedExercise) {
      inicializarJogoDinamicoIA(createGameSpecFromPrescription(estado.prescribedExercise));
    } else {
      gameEngineRef.current?.reset();
      setEstadoJogo('IDLE');
      iniciarComContagemRegressiva(() => {
        gameEngineRef.current?.start();
        if (gameEngineRef.current) {
          setMetricasClassicas(gameEngineRef.current.getMetrics());
          setEstadoJogo('PLAYING');
          const activeStar = gameEngineRef.current.getStars().find((s) => !s.collected);
          setMembroAlvoAtual(activeStar?.targetLimb ?? null);
        }
      });
    }

    return () => {
      cancelarContagemRegressiva();
      gameEngineRef.current?.pause();
      dynamicRuntimeRef.current?.pause();
    };
  }, [location.state, inicializarJogoDinamicoIA, iniciarComContagemRegressiva, cancelarContagemRegressiva]);

  // =========================================================================
  // FUNÇÃO 2: Processamento de Quadros da Webcam (Sincronizado via RVFC)
  // =========================================================================
  const processarQuadroVideo = useCallback(
    (video: HTMLVideoElement) => {
      const frame = processFrame(video);
      if (!frame) return;

      const agora = performance.now();

      // 0. Renderiza Fundo Virtual estilo Teams (substituição/desfoque de fundo em tempo real)
      virtualBgCanvasRef.current?.renderFrame(
        video,
        frame.segmentationMask,
        video.videoWidth,
        video.videoHeight
      );

      // 1. Renderiza o esqueleto anatômico no Canvas (imperativo — 0 re-renders React!)
      if (exibirEsqueleto) {
        poseCanvasRef.current?.drawFrame(frame, video.videoWidth, video.videoHeight);
      } else {
        poseCanvasRef.current?.clear();
      }

      // 2. Reconhecimento postural complementar somente no modo clássico Reach Stars
      if (!modoDinamicoIA) {
        const snapshotPostural = motionDetectorRef.current.update(frame.landmarks);
        if (agora - ultimoTempoMotionRef.current > 250) {
          ultimoTempoMotionRef.current = agora;
          setMotionSnapshot(snapshotPostural);
        }
      }

      // 3. Envia frame estabilizado para os modais de calibração (mãos ou ADM) somente quando abertos (~30Hz)
      if ((validacaoMaosAberta || calibracaoRomAberta) && agora - ultimoTempoCalibRef.current > 33) {
        ultimoTempoCalibRef.current = agora;
        setUltimoFrameCalibracao(frame);
      }

      // 4. Diagnóstico de enquadramento adaptado ao membro ativo (a cada 650ms)
      if (agora - ultimoTempoFramingRef.current > 650) {
        ultimoTempoFramingRef.current = agora;
        let isLowerMode = false;
        let activeLimb: 'right' | 'left' | 'both' = 'both';

        if (modoDinamicoIA && dynamicRuntimeRef.current) {
          const currentTarget = dynamicRuntimeRef.current.getActiveTargets()[0];
          const runtimeSpec = dynamicRuntimeRef.current.getSpecification();
          isLowerMode =
            currentTarget?.targetSegment === 'lower' ||
            runtimeSpec.bodySegment === 'lower_limbs' ||
            runtimeSpec.posture === 'standing' ||
            runtimeSpec.posture === 'em_pe';
          activeLimb = currentTarget?.targetLimb ?? 'both';
        } else if (gameEngineRef.current) {
          const activeStar = gameEngineRef.current.getStars().find((s) => !s.collected);
          activeLimb = activeStar?.targetLimb ?? 'both';
        }

        const isInverted = LateralidadeService.getInstance().getCalibration().isInverted;
        const dynamicFraming = analyzeFraming(
          frame.landmarks,
          isLowerMode,
          0.45,
          activeLimb,
          isInverted
        );
        if (dynamicFraming.status !== 'good') {
          setAlertaEnquadramento(dynamicFraming.message);
        } else {
          setAlertaEnquadramento(null);
        }
      }

      // 5. Atualização e renderização do motor de jogo ativo (pausa durante calibração e contagem)
      if (!validacaoMaosAberta && !calibracaoRomAberta && contagemRegressiva === null) {
        const poseMeta = {
          worldLandmarks: frame.worldLandmarks,
          rawLandmarks: frame.rawLandmarks,
        };
        if (modoDinamicoIA && dynamicRuntimeRef.current) {
          dynamicCanvasRef.current?.renderFrame(
            frame.landmarks,
            video.videoWidth,
            video.videoHeight,
            poseMeta
          );
          if (agora - ultimoTempoHudRef.current > 80) {
            ultimoTempoHudRef.current = agora;
            setMetricasDinamicas(dynamicRuntimeRef.current.getMetrics());
            const activeTarget = dynamicRuntimeRef.current.getActiveTargets()[0];
            setMembroAlvoAtual(activeTarget?.targetLimb ?? null);
            setSegmentoAlvoAtual(activeTarget?.targetSegment === 'lower' ? 'lower' : 'upper');
          }
        } else if (gameEngineRef.current) {
          reachCanvasRef.current?.renderFrame(
            frame.landmarks,
            video.videoWidth,
            video.videoHeight,
            poseMeta
          );
          if (agora - ultimoTempoHudRef.current > 80) {
            ultimoTempoHudRef.current = agora;
            setMetricasClassicas(gameEngineRef.current.getMetrics(agora));
            setEstadoJogo(gameEngineRef.current.getState());
            const activeStar = gameEngineRef.current.getStars().find((s) => !s.collected);
            setMembroAlvoAtual(activeStar?.targetLimb ?? null);
            setSegmentoAlvoAtual('upper');
          }
        }
      }
    },
    [calibracaoRomAberta, contagemRegressiva, exibirEsqueleto, modoDinamicoIA, processFrame, validacaoMaosAberta]
  );

  // =========================================================================
  // FUNÇÃO 3: Controle de Execução (Pausar / Continuar)
  // =========================================================================
  const alternarExecucaoJogo = useCallback(() => {
    if (modoDinamicoIA && dynamicRuntimeRef.current) {
      if (estadoJogo === 'PLAYING') {
        dynamicRuntimeRef.current.pause();
        setEstadoJogo('PAUSED');
      } else {
        dynamicRuntimeRef.current.resume();
        setEstadoJogo('PLAYING');
      }
      return;
    }

    if (!gameEngineRef.current) return;
    if (estadoJogo === 'PLAYING') {
      gameEngineRef.current.pause();
    } else {
      gameEngineRef.current.resume();
    }
    setEstadoJogo(gameEngineRef.current.getState());
  }, [estadoJogo, modoDinamicoIA]);

  // =========================================================================
  // FUNÇÃO 4: Reinício da Partida
  // =========================================================================
  const reiniciarPartida = useCallback(() => {
    setAlertaMembroIncorreto(null);
    if (modoDinamicoIA && especificacaoIA) {
      inicializarJogoDinamicoIA(especificacaoIA);
      return;
    }

    if (!gameEngineRef.current) return;
    gameEngineRef.current.reset();
    setMetricasClassicas(gameEngineRef.current.getMetrics());
    setEstadoJogo('IDLE');
    setUltimoEventoScore(null);

    iniciarComContagemRegressiva(() => {
      gameEngineRef.current?.start();
      if (gameEngineRef.current) {
        setMetricasClassicas(gameEngineRef.current.getMetrics());
        setEstadoJogo('PLAYING');
        const activeStar = gameEngineRef.current.getStars().find((s) => !s.collected);
        setMembroAlvoAtual(activeStar?.targetLimb ?? null);
      }
    });
  }, [especificacaoIA, inicializarJogoDinamicoIA, iniciarComContagemRegressiva, modoDinamicoIA]);

  // =========================================================================
  // FUNÇÃO 5: Finalização da Sessão e Navegação para Métricas
  // =========================================================================
  const concluirSessaoEArmazenar = useCallback(() => {
    if (modoDinamicoIA && dynamicRuntimeRef.current) {
      const resumo = dynamicRuntimeRef.current.stop();
      setResumoConclusao(resumo);
      return;
    }

    const resumo = gameEngineRef.current?.stop();
    const movimentos = motionSnapshot?.movements ?? {};
    const finalMetrics = resumo?.metrics ?? metricasClassicas;
    const sessionId = `sess_classic_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    navigate('/metrics', {
      state: {
        sessionId,
        score: finalMetrics.score,
        reachStars: resumo,
        metrics: finalMetrics,
        movements: Object.values(movimentos).map((m) => ({
          id: m.ruleId,
          name: m.name,
          count: m.repetitionCount,
        })),
      },
    });
  }, [modoDinamicoIA, motionSnapshot, metricasClassicas, navigate]);

  const dadosExibicao = useMemo(() => {
    if (modoDinamicoIA && metricasDinamicas) {
      return {
        pontuacao: metricasDinamicas.score,
        tempoSegundos: metricasDinamicas.elapsedSeconds,
        precisao: metricasDinamicas.accuracyPercentage,
        acertos: metricasDinamicas.targetsHit,
        tentativas: metricasDinamicas.totalAttempts,
        combo: metricasDinamicas.currentCombo,
        toquesDireita: metricasDinamicas.rightLimbHits,
        toquesEsquerda: metricasDinamicas.leftLimbHits,
        mediaReacaoMs: metricasDinamicas.averageReactionTimeMs,
        melhorReacaoMs: metricasDinamicas.fastestHitMs,
      };
    }

    return {
      pontuacao: metricasClassicas.score,
      tempoSegundos: metricasClassicas.elapsedSeconds,
      precisao: metricasClassicas.accuracyPercentage,
      acertos: metricasClassicas.successfulHits,
      tentativas: metricasClassicas.totalAttempts,
      combo: metricasClassicas.currentCombo,
      toquesDireita: metricasClassicas.rightHandHits,
      toquesEsquerda: metricasClassicas.leftHandHits,
      mediaReacaoMs: metricasClassicas.averageReactionTimeMs,
      melhorReacaoMs: metricasClassicas.fastestHitMs,
    };
  }, [modoDinamicoIA, metricasDinamicas, metricasClassicas]);

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col font-sans">
      {!modoTelaCheia && (
        <CabecalhoJogo
          modoDinamicoIA={modoDinamicoIA}
          especificacaoIA={especificacaoIA}
          carregandoModelo={isModelLoading}
          modeloPronto={isModelReady}
          taxaFps={fps}
          latenciaMs={latencyMs}
          exibirEsqueleto={exibirEsqueleto}
          onAlternarEsqueleto={() => setExibirEsqueleto((anterior) => !anterior)}
          exibirRotulos={exibirRotulos}
          onAlternarRotulos={() => setExibirRotulos((anterior) => !anterior)}
          onAbrirModalIA={() => setModalIAAberto(true)}
          onAbrirEstudioJogos={() => setEstudioJogosAberto(true)}
          onAbrirCatalogo={() => setCatalogoAberto(true)}
          onAbrirValidacaoMaos={() => setValidacaoMaosAberta(true)}
          maosCalibradas={maosCalibradas}
          onAbrirCalibracaoRom={() => setCalibracaoRomAberta(true)}
          romCalibrada={romCalibrada}
          ddaAtivo={ddaAtivo}
          ddaNivel={ddaNivel}
          onAlternarDda={alternarDda}
          onAbrirReabMaos={() => navigate('/hand-rehab')}
          modoFundoVirtual={modoFundoVirtual}
          onAlternarModoFundo={alternarModoFundoVirtual}
          vozAtiva={vozAtiva}
          onAlternarVoz={alternarVoz}
          modoTelaCheia={modoTelaCheia}
          onAlternarTelaCheia={alternarTelaCheia}
          pacienteAtivoNome={pacienteAtivo?.displayName ?? null}
          onAbrirPacientes={() => setModalPacientesAberto(true)}
          onFinalizarSessao={concluirSessaoEArmazenar}
          onVoltarInicio={() => navigate('/')}
        />
      )}

      <main
        className={
          modoTelaCheia
            ? 'fixed inset-0 z-40 bg-slate-950 flex flex-col'
            : 'flex-1 flex flex-col xl:flex-row p-4 lg:p-6 gap-6 relative max-w-[1920px] mx-auto w-full'
        }
      >
        <div
          ref={arenaContainerRef}
          className={
            modoTelaCheia
              ? 'w-full h-full flex flex-col items-center justify-center relative bg-slate-950'
              : 'flex-1 flex flex-col items-center justify-center relative'
          }
        >
          <div
            className={
              modoTelaCheia
                ? 'w-full h-full relative overflow-hidden bg-slate-900'
                : 'w-full relative rounded-3xl overflow-hidden shadow-2xl border-2 border-slate-800 bg-slate-900'
            }
          >
            {modoTelaCheia && (
              <button
                type="button"
                onClick={alternarTelaCheia}
                className="absolute top-3 right-3 z-30 px-3.5 py-2 rounded-xl bg-slate-950/85 hover:bg-slate-900 text-white border border-slate-700 text-xs font-bold flex items-center gap-1.5 backdrop-blur-md shadow-xl transition-all"
              >
                <Minimize2 size={14} className="text-amber-300" />
                <span>Sair da Tela Cheia</span>
              </button>
            )}

            {modoFundoVirtual === 'blend' && fundoAtivoUrl && (
              <div
                className="absolute inset-0 bg-cover bg-center pointer-events-none transition-opacity duration-500 z-0"
                style={{
                  backgroundImage: `url(${fundoAtivoUrl})`,
                  opacity: especificacaoIA?.backgroundOpacity ?? 0.85,
                }}
              />
            )}

            <Webcam
              showControls={false}
              compactControls={true}
              showStatusBadge={true}
              onFrame={processarQuadroVideo}
              className={
                modoTelaCheia
                  ? 'w-full h-full relative z-10'
                  : 'w-full min-h-[380px] h-[60vh] sm:h-[66vh] xl:h-[640px] relative z-10'
              }
              style={
                modoFundoVirtual === 'blend' && fundoAtivoUrl
                  ? { backgroundColor: 'transparent' }
                  : undefined
              }
              videoStyle={{
                opacity:
                  modoFundoVirtual === 'blend' && fundoAtivoUrl
                    ? (especificacaoIA?.cameraOpacity ?? 0.75)
                    : 1,
              }}
              overlay={
                <>
                  <VirtualBackgroundCanvas
                    ref={virtualBgCanvasRef}
                    backgroundUrl={fundoAtivoUrl}
                    mode={modoFundoVirtual}
                    mirrored={isMirrored}
                  />

                  <PoseCanvas
                    ref={poseCanvasRef}
                    mirrored={isMirrored}
                    showSkeleton={exibirEsqueleto}
                    showKeypoints={exibirEsqueleto}
                    showJointLabels={exibirRotulos}
                    minConfidence={0.42}
                  />

                  {modoDinamicoIA && dynamicRuntimeRef.current ? (
                    <DynamicGameCanvas
                      ref={dynamicCanvasRef}
                      runtime={dynamicRuntimeRef.current}
                    />
                  ) : gameEngineRef.current ? (
                    <ReachStarsCanvas
                      ref={reachCanvasRef}
                      engine={gameEngineRef.current}
                      showHands={true}
                    />
                  ) : null}
                </>
              }
            />

            <PainelHudJogo
              pontuacao={dadosExibicao.pontuacao}
              multiplicadorCombo={ultimoEventoScore?.multiplier ?? 1}
              contagemCombo={dadosExibicao.combo}
              tempoSegundos={dadosExibicao.tempoSegundos}
              porcentagemPrecisao={dadosExibicao.precisao}
              modoDinamicoIA={modoDinamicoIA}
              especificacaoIA={especificacaoIA}
              alvosAtingidos={dadosExibicao.acertos}
              membroAlvoAtual={membroAlvoAtual}
              segmentoAlvoAtual={segmentoAlvoAtual}
              alertaMembroIncorreto={alertaMembroIncorreto}
              alertaPostura={alertaPostura}
              alertaEnquadramento={alertaEnquadramento}
              ddaNivel={modoDinamicoIA && ddaAtivo ? ddaNivel : null}
              mecanicaAtiva={especificacaoIA?.mechanic}
            />

            <ControlesInferioresJogo
              estadoJogo={estadoJogo}
              onAlternarExecucao={alternarExecucaoJogo}
              onReiniciar={reiniciarPartida}
              toquesMaoEsquerda={dadosExibicao.toquesEsquerda}
              toquesMaoDireita={dadosExibicao.toquesDireita}
            />

            {/* Overlay de Contagem Regressiva 3-2-1 antes do início da partida */}
            {contagemRegressiva !== null && (
              <div
                role="status"
                aria-live="assertive"
                className="absolute inset-0 z-30 bg-slate-950/75 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center space-y-5 animate-fadeIn"
              >
                <span className="text-xs font-bold uppercase tracking-widest text-amber-300 bg-amber-500/15 border border-amber-400/40 px-4 py-1.5 rounded-full">
                  Prepare-se em frente à câmera
                </span>
                <div className="w-28 h-28 rounded-full bg-gradient-to-tr from-amber-500 to-orange-500 flex items-center justify-center shadow-2xl shadow-orange-500/40 border-4 border-white/80">
                  <span className="text-6xl font-black font-mono text-slate-950">
                    {contagemRegressiva}
                  </span>
                </div>
                <p className="text-sm text-slate-200 max-w-md font-medium">
                  Posicione o corpo no enquadramento. O exercício e a cronometragem clínica iniciarão em instantes.
                </p>
                <button
                  type="button"
                  onClick={pularContagemRegressiva}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-lg transition-all"
                >
                  <Play size={14} className="fill-white" />
                  <span>Começar Já</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {!modoTelaCheia && (
          <div className="w-full xl:w-96 flex flex-col gap-4">
            {!modoDinamicoIA && gameEngineRef.current && (
              <ReachStarsControls
                engine={gameEngineRef.current}
                onConfigChange={() => {
                  if (gameEngineRef.current) {
                    setMetricasClassicas(gameEngineRef.current.getMetrics());
                    const activeStar = gameEngineRef.current.getStars().find((s) => !s.collected);
                    setMembroAlvoAtual(activeStar?.targetLimb ?? null);
                  }
                }}
              />
            )}

            {modoDinamicoIA &&
              dynamicRuntimeRef.current &&
              especificacaoIA &&
              isSoccerGameSpec(especificacaoIA) && (
                <SoccerMotionControls
                  key={`${especificacaoIA.game}_${especificacaoIA.scenarioId || ''}`}
                  runtime={dynamicRuntimeRef.current}
                  role={getSoccerRole(especificacaoIA)}
                  initialMode={especificacaoIA.ballMotionMode ?? 'static'}
                  initialSpeed={especificacaoIA.ballSpeed ?? 'normal'}
                  onChange={(mode, speed) => {
                    setEspecificacaoIA((prev) =>
                      prev ? { ...prev, ballMotionMode: mode, ballSpeed: speed } : prev
                    );
                  }}
                />
              )}

            <PainelLateralMetricas
              pontuacao={dadosExibicao.pontuacao}
              tempoSegundos={dadosExibicao.tempoSegundos}
              porcentagemPrecisao={dadosExibicao.precisao}
              acertosComSucesso={dadosExibicao.acertos}
              totalTentativas={dadosExibicao.tentativas}
              tempoMedioReacaoMs={dadosExibicao.mediaReacaoMs}
              tempoMaisRapidoMs={dadosExibicao.melhorReacaoMs}
              toquesEsquerda={dadosExibicao.toquesEsquerda}
              toquesDireita={dadosExibicao.toquesDireita}
              totalAlvosColetados={dadosExibicao.acertos}
              modoDinamicoIA={modoDinamicoIA}
            />
          </div>
        )}
      </main>

      {resumoConclusao && (
        <ModalConclusaoJogo
          resumo={resumoConclusao}
          onRepetirJogo={reiniciarPartida}
          onIrParaDashboard={() => navigate('/dashboard')}
          onTrocarJogo={() => {
            setResumoConclusao(null);
            setCatalogoAberto(true);
          }}
          onVoltarInicio={() => navigate('/')}
          onFechar={() => setResumoConclusao(null)}
        />
      )}

      <AiGameEngineModal
        isOpen={modalIAAberto}
        onClose={() => setModalIAAberto(false)}
        onLaunchGame={inicializarJogoDinamicoIA}
      />

      <CriadorJogosModal
        isOpen={estudioJogosAberto}
        onClose={() => setEstudioJogosAberto(false)}
        onLaunchGame={inicializarJogoDinamicoIA}
      />

      <CatalogoJogosModal
        isOpen={catalogoAberto}
        onClose={() => setCatalogoAberto(false)}
        onLaunchGame={inicializarJogoDinamicoIA}
      />

      <ValidacaoLateralidadeModal
        isOpen={validacaoMaosAberta}
        onClose={() => setValidacaoMaosAberta(false)}
        landmarks={ultimoFrameCalibracao?.landmarks}
        detectionFrame={ultimoFrameCalibracao}
        onCalibrationComplete={(calib) => {
          setMaosCalibradas(true);
          gameEngineRef.current?.setCollisionMargin(calib.marginTolerance);
          dynamicRuntimeRef.current?.setCollisionMargin(calib.marginTolerance);
        }}
      />

      <RomCalibrationModal
        isOpen={calibracaoRomAberta}
        onClose={() => setCalibracaoRomAberta(false)}
        latestFrame={ultimoFrameCalibracao}
        patientId={pacienteAtivo?.id ?? null}
        onCalibrated={(profile) => setRomCalibrada(Boolean(profile))}
      />

      <PatientManagerModal
        isOpen={modalPacientesAberto}
        onClose={() => setModalPacientesAberto(false)}
        onPatientChanged={setPacienteAtivo}
      />
    </div>
  );
}
