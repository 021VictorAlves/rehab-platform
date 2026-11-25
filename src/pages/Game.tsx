import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

// Componentes da Arena de Jogo (Refatorados e Otimizados)
import {
  CabecalhoJogo,
  PainelHudJogo,
  ControlesInferioresJogo,
  PainelLateralMetricas,
  ModalConclusaoJogo,
  ValidacaoLateralidadeModal,
} from '../components/game';

// Componentes de Visão e Canvas
import { Webcam } from '../components/webcam';
import { usePose, PoseCanvas } from '../components/pose';
import type { PoseCanvasHandle } from '../components/pose';
import {
  ReachStarsCanvas,
  ReachStarsControls,
  DynamicGameCanvas,
  AiGameEngineModal,
  CriadorJogosModal,
  CatalogoJogosModal,
} from '../components/games';
import type { ReachStarsCanvasHandle, DynamicGameCanvasHandle } from '../components/games';

// Motores e Serviços do Núcleo (Core)
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { MotionDetector, LateralidadeService } from '../core/motion';
import type { MotionDetectionSnapshot } from '../core/motion';
import { GameEngine } from '../core/games/reach-stars';
import type { GameMetrics, GameState, ScoreEvent } from '../core/games/reach-stars';
import { GameFactory } from '../core/games/engine';
import type {
  GameCompletionSummary,
  GameRuntime,
  GameSpecification,
  RuntimeMetrics,
} from '../core/games/engine';
import { DatabaseService } from '../core/database';

/**
 * Página Principal da Arena de Jogos e Reabilitação Motora.
 * Gerencia a câmera, MediaPipe Pose a 60 FPS, motores de jogos (Clássico e Dinâmico por IA)
 * e sincronização de métricas com persistência no IndexedDB.
 */
export function Game() {
  const navigate = useNavigate();
  const location = useLocation();

  // Referências para manipulação imperativa de Canvas de alta performance (60 FPS)
  const poseCanvasRef = useRef<PoseCanvasHandle | null>(null);
  const reachCanvasRef = useRef<ReachStarsCanvasHandle | null>(null);
  const dynamicCanvasRef = useRef<DynamicGameCanvasHandle | null>(null);

  // Estados de Exibição Anatômica da Visão Computacional
  const [exibirRotulos, setExibirRotulos] = useState<boolean>(false);
  const [exibirEsqueleto, setExibirEsqueleto] = useState<boolean>(true);
  const [motionSnapshot, setMotionSnapshot] = useState<MotionDetectionSnapshot | null>(null);
  const [modalIAAberto, setModalIAAberto] = useState<boolean>(false);
  const [estudioJogosAberto, setEstudioJogosAberto] = useState<boolean>(false);
  const [catalogoAberto, setCatalogoAberto] = useState<boolean>(false);
  const [validacaoMaosAberta, setValidacaoMaosAberta] = useState<boolean>(false);
  const [maosCalibradas, setMaosCalibradas] = useState<boolean>(() => LateralidadeService.getInstance().getCalibration().isCalibrated);
  const [ultimosLandmarks, setUltimosLandmarks] = useState<NormalizedLandmark[]>([]);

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

  // Hook de Visão Computacional MediaPipe Pose com desacoplamento de FPS
  const { isModelLoading, isModelReady, fps, latencyMs, processFrame } = usePose({
    throttleStateUpdatesMs: 50,
  });

  // Instância singleton-like do motor Reach Stars clássico
  const gameEngineRef = useRef<GameEngine | null>(null);
  if (!gameEngineRef.current) {
    gameEngineRef.current = new GameEngine({
      gameMode: 'FREE_PLAY',
      starRadius: 0.065,
      handRadius: 0.045,
      collisionMargin: 0.035,
      enableVisualProximity: true,
      soundEnabled: true,
      soundVolume: 0.6,
      onScoreEvent: (event) => setUltimoEventoScore(event),
      onStateChange: (state) => setEstadoJogo(state),
    });
  }

  // Detector de Movimentos Posturais complementares
  const motionDetectorRef = useRef<MotionDetector>(
    new MotionDetector({ debounceFrames: 3, cooldownFrames: 4 })
  );

  const ultimoTempoAtualizacaoRef = useRef<number>(0);

  // =========================================================================
  // FUNÇÃO 1: Inicialização do Jogo Dinâmico Gerado por IA (Factory + Observer)
  // =========================================================================
  const inicializarJogoDinamicoIA = useCallback((spec: GameSpecification) => {
    setModoDinamicoIA(true);
    setEspecificacaoIA(spec);
    setResumoConclusao(null);

    // Constrói instância via Factory Pattern
    const runtime = GameFactory.createFromSpec(spec);

    // Vincula Observador (Observer Pattern) para métricas e persistência
    runtime.addObserver({
      onScoreUpdated: (score, pointsAdded, combo) => {
        setUltimoEventoScore({
          pointsAdded,
          totalScore: score,
          multiplier: combo >= 5 ? 2.0 : combo >= 3 ? 1.5 : 1.0,
          reactionTimeMs: 1000,
          comboCount: combo,
          hand: 'right_hand',
        });
      },
      onMetricsUpdated: (atualizadas) => {
        setMetricasDinamicas({ ...atualizadas });
      },
      onGameComplete: async (resumo) => {
        setResumoConclusao(resumo);
        // Persistência automática no IndexedDB
        try {
          const db = DatabaseService.getInstance();
          await db.saveSession({
            id: `session_ai_${Date.now()}`,
            exerciseId: 'ai-dynamic-game',
            exerciseName: `IA: ${spec.game} (${spec.movements.join(', ')})`,
            startedAt: Date.now() - resumo.metrics.elapsedSeconds * 1000,
            completedAt: Date.now(),
            durationSeconds: resumo.metrics.elapsedSeconds,
            totalRepetitions: resumo.metrics.targetsHit,
            accuracyPercentage: resumo.metrics.accuracyPercentage,
            notes: `Grau ${resumo.performanceGrade} - Jogo Dinâmico Gerado por IA`,
            syncStatus: 'LOCAL',
          });
        } catch (erro) {
          console.warn('Erro ao registrar sessão no banco de dados:', erro);
        }
      },
    });

    runtime.start();
    dynamicRuntimeRef.current = runtime;
    setMetricasDinamicas(runtime.getMetrics());
    setEstadoJogo('PLAYING');
  }, []);

  // Inicializa a sessão ao carregar a página
  useEffect(() => {
    const estado = location.state as { dynamicGameSpec?: GameSpecification } | null;
    if (estado?.dynamicGameSpec) {
      inicializarJogoDinamicoIA(estado.dynamicGameSpec);
    } else {
      gameEngineRef.current?.start();
    }

    return () => {
      gameEngineRef.current?.pause();
      dynamicRuntimeRef.current?.pause();
    };
  }, [location.state, inicializarJogoDinamicoIA]);

  // =========================================================================
  // FUNÇÃO 2: Processamento de Quadros da Webcam e Loop a 60 FPS
  // =========================================================================
  const processarQuadroVideo = useCallback((video: HTMLVideoElement) => {
    const frame = processFrame(video);
    if (!frame) return;

    const agora = performance.now();

    // 1. Renderiza o esqueleto anatômico no Canvas da GPU
    if (exibirEsqueleto) {
      poseCanvasRef.current?.drawFrame(frame, video.videoWidth, video.videoHeight);
    }

    // 2. Reconhecimento complementar de regras biomecânicas
    const snapshotPostural = motionDetectorRef.current.update(frame.landmarks);
    setMotionSnapshot(snapshotPostural);

    if (validacaoMaosAberta) {
      setUltimosLandmarks(frame.landmarks);
    }

    // 3. Atualização e renderização do motor de jogo ativo
    if (modoDinamicoIA && dynamicRuntimeRef.current) {
      dynamicCanvasRef.current?.renderFrame(frame.landmarks, video.videoWidth, video.videoHeight);
      if (agora - ultimoTempoAtualizacaoRef.current > 50) {
        ultimoTempoAtualizacaoRef.current = agora;
        setMetricasDinamicas(dynamicRuntimeRef.current.getMetrics());
      }
    } else if (gameEngineRef.current) {
      reachCanvasRef.current?.renderFrame(frame.landmarks, video.videoWidth, video.videoHeight);
      if (agora - ultimoTempoAtualizacaoRef.current > 50) {
        ultimoTempoAtualizacaoRef.current = agora;
        setMetricasClassicas(gameEngineRef.current.getMetrics(agora));
        setEstadoJogo(gameEngineRef.current.getState());
      }
    }
  }, [exibirEsqueleto, modoDinamicoIA, processFrame, validacaoMaosAberta]);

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
    if (modoDinamicoIA && especificacaoIA) {
      inicializarJogoDinamicoIA(especificacaoIA);
      return;
    }

    if (!gameEngineRef.current) return;
    gameEngineRef.current.start();
    setMetricasClassicas(gameEngineRef.current.getMetrics());
    setEstadoJogo('PLAYING');
    setUltimoEventoScore(null);
  }, [especificacaoIA, inicializarJogoDinamicoIA, modoDinamicoIA]);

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

    navigate('/metrics', {
      state: {
        score: metricasClassicas.score,
        reachStars: resumo,
        metrics: metricasClassicas,
        movements: Object.values(movimentos).map((m) => ({
          id: m.ruleId,
          name: m.name,
          count: m.repetitionCount,
        })),
      },
    });
  }, [modoDinamicoIA, motionSnapshot, metricasClassicas, navigate]);

  // =========================================================================
  // Dados Unificados e Otimizados para Exibição
  // =========================================================================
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
      {/* 1. Cabeçalho Superior da Arena de Jogo */}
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
        onFinalizarSessao={concluirSessaoEArmazenar}
        onVoltarInicio={() => navigate('/')}
      />

      {/* 2. Conteúdo Principal: Câmera + HUD + Barra Lateral de Métricas */}
      <main className="flex-1 flex flex-col xl:flex-row p-4 lg:p-6 gap-6 relative max-w-[1920px] mx-auto w-full">
        {/* Arena da Câmera e Canvases de Interação */}
        <div className="flex-1 flex flex-col items-center justify-center relative">
          <div className="w-full relative rounded-3xl overflow-hidden shadow-2xl border-2 border-slate-800 bg-slate-900">
            {/* Cenário Imersivo de Fundo (Gameterapia com Imagens de Domínio Público) */}
            {especificacaoIA?.backgroundUrl && (
              <div
                className="absolute inset-0 bg-cover bg-center pointer-events-none transition-opacity duration-500 z-0"
                style={{
                  backgroundImage: `url(${especificacaoIA.backgroundUrl})`,
                  opacity: especificacaoIA.backgroundOpacity ?? 0.85,
                }}
              />
            )}

            <Webcam
              mirrored={true}
              showControls={false}
              showStatusBadge={true}
              onFrame={processarQuadroVideo}
              className="w-full h-[620px] relative z-10"
              videoStyle={{
                opacity: especificacaoIA?.backgroundUrl
                  ? (especificacaoIA.cameraOpacity ?? 0.75)
                  : 1,
              }}
              overlay={
                <>
                  {/* Canvas de Visão Computacional do Esqueleto */}
                  <PoseCanvas
                    ref={poseCanvasRef}
                    showSkeleton={exibirEsqueleto}
                    showKeypoints={exibirEsqueleto}
                    showJointLabels={exibirRotulos}
                    minConfidence={0.35}
                  />

                  {/* Canvas do Motor de Jogo Ativo */}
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

            {/* Painel HUD Flutuante com Métricas Instantâneas */}
            <PainelHudJogo
              pontuacao={dadosExibicao.pontuacao}
              multiplicadorCombo={ultimoEventoScore?.multiplier ?? 1}
              contagemCombo={dadosExibicao.combo}
              tempoSegundos={dadosExibicao.tempoSegundos}
              porcentagemPrecisao={dadosExibicao.precisao}
              modoDinamicoIA={modoDinamicoIA}
              especificacaoIA={especificacaoIA}
              alvosAtingidos={dadosExibicao.acertos}
            />

            {/* Controles Inferiores de Execução e Toques */}
            <ControlesInferioresJogo
              estadoJogo={estadoJogo}
              onAlternarExecucao={alternarExecucaoJogo}
              onReiniciar={reiniciarPartida}
              toquesMaoEsquerda={dadosExibicao.toquesEsquerda}
              toquesMaoDireita={dadosExibicao.toquesDireita}
            />
          </div>
        </div>

        {/* 3. Barra Lateral: Controles de Colisão e Métricas Clínicas */}
        <div className="w-full xl:w-96 flex flex-col gap-4">
          {!modoDinamicoIA && gameEngineRef.current && (
            <ReachStarsControls
              engine={gameEngineRef.current}
              onConfigChange={() => {
                if (gameEngineRef.current) {
                  setMetricasClassicas(gameEngineRef.current.getMetrics());
                }
              }}
            />
          )}

          {/* Painel Estruturado de Métricas da Sessão */}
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
      </main>

      {/* 4. Modal de Conclusão de Sessão do Motor Dinâmico por IA */}
      {resumoConclusao && (
        <ModalConclusaoJogo
          resumo={resumoConclusao}
          onRepetirJogo={reiniciarPartida}
          onIrParaDashboard={() => navigate('/dashboard')}
        />
      )}

      {/* 5. Modal para Construção Dinâmica de Jogos via JSON */}
      <AiGameEngineModal
        isOpen={modalIAAberto}
        onClose={() => setModalIAAberto(false)}
        onLaunchGame={inicializarJogoDinamicoIA}
      />

      {/* 6. Estúdio de Gameterapia: Criador de Jogos com Cenários e Imagens de Domínio Público */}
      <CriadorJogosModal
        isOpen={estudioJogosAberto}
        onClose={() => setEstudioJogosAberto(false)}
        onLaunchGame={inicializarJogoDinamicoIA}
      />

      {/* 7. Catálogo de Gameterapia com 11 Jogos Prontos */}
      <CatalogoJogosModal
        isOpen={catalogoAberto}
        onClose={() => setCatalogoAberto(false)}
        onLaunchGame={inicializarJogoDinamicoIA}
      />

      {/* 8. Modal Interativo de Validação e Calibração de Lateralidade (Mãos) */}
      <ValidacaoLateralidadeModal
        isOpen={validacaoMaosAberta}
        onClose={() => setValidacaoMaosAberta(false)}
        landmarks={ultimosLandmarks}
        onCalibrationComplete={() => {
          setMaosCalibradas(true);
        }}
      />
    </div>
  );
}
