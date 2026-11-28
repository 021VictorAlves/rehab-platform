import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Hand,
  Music,
  Play,
  RotateCcw,
  Save,
  CheckCircle2,
  Volume2,
  VolumeX,
  Users,
  Activity,
} from 'lucide-react';
import { Webcam, useWebcam } from '../components/webcam';
import { HandService, HAND_CONNECTIONS } from '../components/hand';
import {
  analyzeHandLandmarks,
  FINGER_OPPOSITION_LABELS,
  HandExerciseTracker,
  type HandKinematicFrame,
  type HandRehabMode,
} from '../core/hand';
import { SoundManager } from '../core/games/reach-stars';
import { VoiceCoachService } from '../core/audio';
import { DatabaseService } from '../core/database';
import { DashboardService } from '../core/tracking';
import { PatientProfileService, type PatientRecord } from '../core/patients';
import { PatientManagerModal } from '../components/patients';

const MODE_LABELS: Record<HandRehabMode, { title: string; subtitle: string; badge: string }> = {
  pinch: {
    title: 'Pinça de Precisão',
    subtitle: 'Aproxime polegar e indicador até fechar a pinça e depois abra.',
    badge: 'Polegar + Indicador',
  },
  open_close: {
    title: 'Abrir e Fechar Mão',
    subtitle: 'Extensão total dos dedos seguida de flexão completa anti-espasticidade.',
    badge: 'Amplitude Global',
  },
  finger_piano: {
    title: 'Piano / Oposição de Dedos',
    subtitle: 'Toque o polegar sequencialmente nos 4 dedos ouvindo notas musicais.',
    badge: 'Coordenação Fina',
  },
};

export function HandRehab() {
  const navigate = useNavigate();
  const { isMirrored } = useWebcam();

  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const trackerRef = useRef<HandExerciseTracker>(new HandExerciseTracker('pinch', 12));
  const soundManagerRef = useRef<SoundManager>(new SoundManager({ volume: 0.65 }));
  const voiceCoachRef = useRef<VoiceCoachService>(VoiceCoachService.getInstance());
  const sessionStartMsRef = useRef<number>(Date.now());
  const lastUiSyncRef = useRef<number>(0);
  const savedSessionRef = useRef<boolean>(false);

  const [mode, setMode] = useState<HandRehabMode>('pinch');
  const [targetReps, setTargetReps] = useState<number>(12);
  const [isModelLoading, setIsModelLoading] = useState<boolean>(true);
  const [modelError, setModelError] = useState<string | null>(null);
  const [vozAtiva, setVozAtiva] = useState<boolean>(() => voiceCoachRef.current.isEnabled());

  const [activePatient, setActivePatient] = useState<PatientRecord | null>(() =>
    PatientProfileService.getInstance().getActivePatient()
  );
  const [patientsModalOpen, setPatientsModalOpen] = useState<boolean>(false);

  const [kinematics, setKinematics] = useState<HandKinematicFrame | null>(null);
  const [repsCompleted, setRepsCompleted] = useState<number>(0);
  const [score, setScore] = useState<number>(0);
  const [accuracy, setAccuracy] = useState<number>(100);
  const [targetFingerIndex, setTargetFingerIndex] = useState<number>(0);
  const [phaseHint, setPhaseHint] = useState<string>('Posicione a mão aberta diante da câmera');
  const [goalReached, setGoalReached] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setIsModelLoading(true);
    HandService.getInstance()
      .initialize()
      .then(() => {
        if (active) {
          setIsModelLoading(false);
          setModelError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setIsModelLoading(false);
          setModelError(
            err instanceof Error
              ? err.message
              : 'Não foi possível inicializar o rastreamento de 21 pontos da mão.'
          );
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return PatientProfileService.getInstance().subscribe(() => {
      setActivePatient(PatientProfileService.getInstance().getActivePatient());
    });
  }, []);

  const reiniciarSessao = useCallback(
    (nextMode: HandRehabMode = mode, nextGoal: number = targetReps) => {
      trackerRef.current.reset(nextMode, nextGoal, Date.now());
      sessionStartMsRef.current = Date.now();
      savedSessionRef.current = false;
      setRepsCompleted(0);
      setScore(0);
      setAccuracy(100);
      setTargetFingerIndex(0);
      setGoalReached(false);
      setSavedNotice(null);
      setPhaseHint(MODE_LABELS[nextMode].subtitle);
    },
    [mode, targetReps]
  );

  const handleSelectMode = (nextMode: HandRehabMode) => {
    setMode(nextMode);
    reiniciarSessao(nextMode, targetReps);
  };

  const handleSelectTargetReps = (nextGoal: number) => {
    setTargetReps(nextGoal);
    reiniciarSessao(mode, nextGoal);
  };

  const salvarSessao = useCallback(async () => {
    if (savedSessionRef.current) return;
    const summary = trackerRef.current.getSummary();
    if (summary.repsCompleted === 0) return;

    savedSessionRef.current = true;
    const completedAt = Date.now();
    const elapsedSec = Math.max(1, Math.round((completedAt - sessionStartMsRef.current) / 1000));
    const sessionId = `session_hand_${completedAt}_${Math.random().toString(36).slice(2, 6)}`;
    const patientId = PatientProfileService.getInstance().getActivePatientId() ?? undefined;
    const exerciseName = `Mãos (21 pts): ${MODE_LABELS[summary.mode].title}`;

    DashboardService.getInstance().recordCompletedSession({
      id: sessionId,
      patientId,
      completedAt,
      score: summary.score,
      durationSeconds: elapsedSec,
      accuracy: summary.accuracyPercentage,
      movementsCount: summary.repsCompleted,
      starsCollected: summary.repsCompleted,
      movementName: exerciseName,
      grade: summary.grade,
      averageReactionTimeMs: summary.averageReactionTimeMs,
    });

    try {
      await DatabaseService.getInstance().saveSession({
        id: sessionId,
        patientId,
        exerciseId: `hand_${summary.mode}`,
        exerciseName,
        startedAt: sessionStartMsRef.current,
        completedAt,
        durationSeconds: elapsedSec,
        totalRepetitions: summary.repsCompleted,
        accuracyPercentage: summary.accuracyPercentage,
        score: summary.score,
        targetsHit: summary.repsCompleted,
        averageReactionTimeMs: summary.averageReactionTimeMs,
        performanceGrade: summary.grade,
        notes: `Abertura máx ${summary.peakOpennessPct}% • Pinça máx ${summary.peakPinchStrengthPct}% • Prono-supinação ${summary.maxWristRollRangeDeg}°`,
        syncStatus: 'LOCAL',
      });
    } catch (err) {
      console.warn('[HandRehab] Erro ao persistir sessão no IndexedDB:', err);
    }

    setSavedNotice('Sessão de reabilitação fina salva no Dashboard e histórico do paciente!');
  }, []);

  const handleFrame = useCallback(
    (video: HTMLVideoElement) => {
      const canvas = overlayCanvasRef.current;
      const service = HandService.getInstance();
      if (!service.isInitialized() || !canvas) return;

      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const now = performance.now();
      const result = service.detectForVideo(video, now);
      if (!result || !result.landmarks || result.landmarks.length === 0) {
        return;
      }

      // Renderiza esqueleto de 21 pontos em todas as mãos detectadas
      let primaryFrame: HandKinematicFrame | null = null;
      result.landmarks.forEach((handLms, handIdx) => {
        const rawHandName =
          result.handedness?.[handIdx]?.[0]?.categoryName ??
          result.handednesses?.[handIdx]?.[0]?.categoryName ??
          'Right';

        const frameStats = analyzeHandLandmarks(handLms, rawHandName, isMirrored);
        if (handIdx === 0 && frameStats) {
          primaryFrame = frameStats;
        }

        const isRight = frameStats?.side === 'right';
        const strokeCol = isRight ? '#f97316' : '#06b6d4';

        ctx.save();
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        for (const conn of HAND_CONNECTIONS) {
          const pA = handLms[conn.start];
          const pB = handLms[conn.end];
          if (!pA || !pB) continue;
          ctx.beginPath();
          ctx.moveTo(pA.x * canvas.width, pA.y * canvas.height);
          ctx.lineTo(pB.x * canvas.width, pB.y * canvas.height);
          ctx.stroke();
        }

        // Pontos dos 21 landmarks e destaque no polegar (4) e indicador (8)
        handLms.forEach((lm, idx) => {
          const isTip = idx === 4 || idx === 8 || idx === 12 || idx === 16 || idx === 20;
          ctx.beginPath();
          ctx.arc(lm.x * canvas.width, lm.y * canvas.height, isTip ? 6 : 3.5, 0, Math.PI * 2);
          ctx.fillStyle = idx === 4 || idx === 8 ? '#fbbf24' : '#ffffff';
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = strokeCol;
          ctx.stroke();
        });

        // Arco visual de pinça entre polegar [4] e indicador [8]
        const thumb = handLms[4];
        const indexTip = handLms[8];
        if (thumb && indexTip) {
          ctx.beginPath();
          ctx.moveTo(thumb.x * canvas.width, thumb.y * canvas.height);
          ctx.lineTo(indexTip.x * canvas.width, indexTip.y * canvas.height);
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle =
            frameStats && frameStats.pinchStrengthPct >= 75 ? '#10b981' : '#fde047';
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
      });

      if (!primaryFrame) return;

      const step = trackerRef.current.update(primaryFrame, Date.now());
      if (step.repCompleted) {
        if (step.pianoNoteIndex !== undefined) {
          soundManagerRef.current.playPianoNote(step.pianoNoteIndex);
        } else {
          soundManagerRef.current.playStarCollect(false, step.repsCompleted);
        }
        if (step.completedGoal) {
          soundManagerRef.current.playComboFanfare();
          voiceCoachRef.current.announceCompletion();
          void salvarSessao();
        }
      } else if (step.wrongFingerError) {
        soundManagerRef.current.playWrongLimbFeedback();
      }

      if (now - lastUiSyncRef.current > 65 || step.repCompleted || step.completedGoal) {
        lastUiSyncRef.current = now;
        const sum = trackerRef.current.getSummary();
        setKinematics(primaryFrame);
        setRepsCompleted(step.repsCompleted);
        setScore(sum.score);
        setAccuracy(sum.accuracyPercentage);
        setTargetFingerIndex(step.targetFingerIndex);
        setPhaseHint(step.phaseHint);
        setGoalReached(step.completedGoal);
      }
    },
    [isMirrored, salvarSessao]
  );

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col font-sans">
      <header className="px-6 py-3.5 bg-slate-900/90 backdrop-blur-md flex flex-wrap justify-between items-center gap-3 border-b border-slate-800 shadow-xl">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center space-x-2 text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 px-3 py-1.5 rounded-xl border border-slate-700 text-sm font-medium transition-colors"
          >
            <ArrowLeft size={16} />
            <span>Início</span>
          </button>
          <div>
            <h1 className="text-lg font-black flex items-center gap-2 bg-gradient-to-r from-teal-300 via-cyan-300 to-emerald-300 bg-clip-text text-transparent">
              <Hand className="w-5 h-5 text-teal-400" />
              Reabilitação Fina de Mãos &amp; Dedos (21 Landmarks)
            </h1>
            <p className="text-[11px] text-slate-400 hidden sm:block">
              Rastreamento tipo Leap Motion via Webcam (Pinça, Espasticidade e Piano Terapêutico)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPatientsModalOpen(true)}
            className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-200 border border-slate-700 transition-colors"
          >
            <Users className="w-3.5 h-3.5 text-sky-400" />
            <span>{activePatient ? activePatient.displayName : 'Paciente'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !vozAtiva;
              setVozAtiva(next);
              voiceCoachRef.current.setEnabled(next);
            }}
            className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition-colors"
          >
            {vozAtiva ? <Volume2 className="w-3.5 h-3.5 text-emerald-400" /> : <VolumeX className="w-3.5 h-3.5 text-slate-400" />}
            <span>{vozAtiva ? 'Voz: On' : 'Voz: Off'}</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/game')}
            className="flex items-center gap-1.5 text-xs font-bold px-3.5 py-1.5 rounded-xl bg-blue-600/25 hover:bg-blue-600/40 text-blue-200 border border-blue-500/40 transition-colors"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Jogos Corporais</span>
          </button>
        </div>
      </header>

      <main className="flex-1 p-4 lg:p-6 max-w-[1680px] mx-auto w-full grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Área da Câmera + Skeleton 21 pontos */}
        <div className="xl:col-span-8 flex flex-col gap-4">
          <div className="relative rounded-3xl overflow-hidden border-2 border-slate-800 bg-slate-900 shadow-2xl">
            <Webcam
              showControls={false}
              compactControls={true}
              showStatusBadge={true}
              onFrame={handleFrame}
              className="w-full min-h-[380px] h-[58vh] xl:h-[600px]"
              overlay={
                <canvas
                  ref={overlayCanvasRef}
                  className="w-full h-full pointer-events-none"
                />
              }
            />

            {/* Banner de Instrução / Estado */}
            <div className="absolute top-4 left-4 right-4 flex flex-wrap items-center justify-between gap-2 pointer-events-none z-20">
              <div className="bg-slate-950/85 backdrop-blur-md px-4 py-2 rounded-2xl border border-teal-500/40 shadow-xl">
                <span className="text-[10px] font-bold uppercase tracking-wider text-teal-300 block">
                  {MODE_LABELS[mode].title}
                </span>
                <span className="text-sm font-bold text-white">{phaseHint}</span>
              </div>

              <div className="bg-slate-950/85 backdrop-blur-md px-4 py-2 rounded-2xl border border-slate-700 shadow-xl flex items-center gap-4 font-mono">
                <div>
                  <span className="text-[10px] text-slate-400 uppercase block">Reps</span>
                  <strong className="text-lg text-amber-300">
                    {repsCompleted}/{targetReps}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 uppercase block">Precisão</span>
                  <strong className="text-lg text-emerald-400">{accuracy}%</strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 uppercase block">Pontos</span>
                  <strong className="text-lg text-white">{score}</strong>
                </div>
              </div>
            </div>

            {isModelLoading && (
              <div className="absolute inset-0 z-30 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center">
                <div className="text-center space-y-2">
                  <div className="w-8 h-8 mx-auto rounded-full border-2 border-teal-400 border-t-transparent animate-spin" />
                  <p className="text-xs font-semibold text-teal-200">
                    Carregando modelo de mãos (21 landmarks)...
                  </p>
                </div>
              </div>
            )}

            {modelError && (
              <div className="absolute bottom-4 left-4 right-4 z-30 bg-rose-950/90 border border-rose-500/50 rounded-2xl p-3 text-xs text-rose-100">
                {modelError}
              </div>
            )}
          </div>

          {/* Barra do Piano Terapêutico (visível no modo Piano) */}
          {mode === 'finger_piano' && (
            <div className="grid grid-cols-4 gap-3 bg-slate-900/90 p-4 rounded-2xl border border-slate-800">
              {FINGER_OPPOSITION_LABELS.map((label, idx) => {
                const isTarget = idx === targetFingerIndex && !goalReached;
                const isTouching = kinematics?.opposedFinger === idx;
                return (
                  <div
                    key={label}
                    className={`rounded-2xl p-3 border text-center transition-all ${
                      isTouching
                        ? 'bg-emerald-500/30 border-emerald-400 scale-[1.03] shadow-lg'
                        : isTarget
                          ? 'bg-amber-500/20 border-amber-400 ring-2 ring-amber-400/40'
                          : 'bg-slate-950/70 border-slate-800 text-slate-400'
                    }`}
                  >
                    <Music className="w-4 h-4 mx-auto mb-1 text-amber-300" />
                    <span className="text-xs font-bold block text-white">{label}</span>
                    <span className="text-[10px] text-slate-300">
                      {isTarget ? 'Tocar agora' : isTouching ? 'Ativo' : `Nota ${idx + 1}`}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Painel de Protocolo e Telemetria Fina */}
        <div className="xl:col-span-4 space-y-4">
          <div className="bg-slate-900/90 p-5 rounded-3xl border border-slate-800 space-y-4 shadow-xl">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <Activity className="w-4 h-4 text-teal-400" />
              <span>1. Protocolo Terapêutico Fino</span>
            </h2>

            <div className="space-y-2">
              {(Object.keys(MODE_LABELS) as HandRehabMode[]).map((mKey) => (
                <button
                  key={mKey}
                  type="button"
                  onClick={() => handleSelectMode(mKey)}
                  className={`w-full text-left p-3 rounded-2xl border transition-all ${
                    mode === mKey
                      ? 'bg-teal-600/25 border-teal-400 ring-1 ring-teal-400/40'
                      : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-white">{MODE_LABELS[mKey].title}</span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-teal-300">
                      {MODE_LABELS[mKey].badge}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">{MODE_LABELS[mKey].subtitle}</p>
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-slate-400 font-semibold">Meta de repetições:</span>
              <div className="flex gap-1.5">
                {[10, 12, 20].map((goal) => (
                  <button
                    key={goal}
                    type="button"
                    onClick={() => handleSelectTargetReps(goal)}
                    className={`px-3 py-1 rounded-xl text-xs font-bold border ${
                      targetReps === goal
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-950 text-slate-300 border-slate-800'
                    }`}
                  >
                    {goal}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Medidores Cinemáticos em Tempo Real */}
          <div className="bg-slate-900/90 p-5 rounded-3xl border border-slate-800 space-y-4 shadow-xl">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              2. Cinemática da Mão em Tempo Real
            </h2>

            <div className="space-y-3 text-xs">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-300">Força / Fechamento de Pinça</span>
                  <strong className="font-mono text-amber-300">
                    {kinematics ? `${kinematics.pinchStrengthPct}%` : '--'}
                  </strong>
                </div>
                <div className="h-2.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                  <div
                    className="h-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all duration-100"
                    style={{ width: `${kinematics?.pinchStrengthPct ?? 0}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-300">Abertura Global (Extensão Dedos)</span>
                  <strong className="font-mono text-cyan-300">
                    {kinematics ? `${kinematics.opennessPct}%` : '--'}
                  </strong>
                </div>
                <div className="h-2.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-500 to-blue-400 transition-all duration-100"
                    style={{ width: `${kinematics?.opennessPct ?? 0}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <div className="bg-slate-950/70 p-3 rounded-2xl border border-slate-800">
                  <span className="text-[10px] text-slate-400 uppercase block">Prono-Supinação</span>
                  <strong className="text-base font-mono text-white">
                    {kinematics ? `${kinematics.wristRollDeg}°` : '--'}
                  </strong>
                </div>
                <div className="bg-slate-950/70 p-3 rounded-2xl border border-slate-800">
                  <span className="text-[10px] text-slate-400 uppercase block">Mão Detectada</span>
                  <strong className="text-base text-teal-300">
                    {kinematics ? (kinematics.side === 'right' ? 'Direita' : 'Esquerda') : '--'}
                  </strong>
                </div>
              </div>
            </div>

            {savedNotice && (
              <div className="p-3 rounded-2xl bg-emerald-950/70 border border-emerald-500/40 text-xs text-emerald-200 flex items-center gap-2">
                <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                <span>{savedNotice}</span>
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => reiniciarSessao(mode, targetReps)}
                className="flex-1 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
              >
                <RotateCcw size={14} />
                <span>Reiniciar</span>
              </button>
              <button
                type="button"
                disabled={repsCompleted === 0 || savedSessionRef.current}
                onClick={() => void salvarSessao()}
                className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-40 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-lg transition-all"
              >
                <Save size={14} />
                <span>{goalReached || savedSessionRef.current ? 'Sessão Salva' : 'Concluir & Salvar'}</span>
              </button>
            </div>
          </div>
        </div>
      </main>

      <PatientManagerModal
        isOpen={patientsModalOpen}
        onClose={() => setPatientsModalOpen(false)}
        onPatientChanged={setActivePatient}
      />
    </div>
  );
}
