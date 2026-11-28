import {
  createContext,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { LateralidadeService } from '../../core/motion/LateralidadeService';
import type {
  WebcamContextType,
  WebcamDiagnostics,
  WebcamError,
  WebcamLightingStatus,
  WebcamProviderProps,
  WebcamQualityPreset,
} from './types';

export const WebcamContext = createContext<WebcamContextType | null>(null);

export const QUALITY_PRESETS: Record<
  WebcamQualityPreset,
  { width: number; height: number; frameRate: number; label: string }
> = {
  low: { width: 480, height: 360, frameRate: 24, label: 'Ultra Leve (360p)' },
  balanced: { width: 640, height: 480, frameRate: 30, label: 'Balanceado (480p)' },
  hd: { width: 1280, height: 720, frameRate: 30, label: 'Alta Definição (720p)' },
};

const INITIAL_DIAGNOSTICS: WebcamDiagnostics = {
  actualWidth: 0,
  actualHeight: 0,
  actualFrameRate: 0,
  brightness: 0,
  lightingStatus: 'unknown',
  facingMode: 'unknown',
};

function parseMediaError(err: unknown): WebcamError {
  if (typeof window === 'undefined' || !navigator.mediaDevices) {
    return {
      type: 'BROWSER_UNSUPPORTED',
      message: 'Navegador incompatível com captura de vídeo.',
      userHelp: 'Utilize um navegador moderno como Google Chrome, Microsoft Edge ou Mozilla Firefox.',
      originalError: err,
    };
  }

  if (err instanceof DOMException || (typeof err === 'object' && err !== null && 'name' in err)) {
    const errorName = (err as { name: string }).name;

    switch (errorName) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return {
          type: 'PERMISSION_DENIED',
          message: 'Permissão de acesso à câmera negada pelo usuário.',
          userHelp: 'Clique no ícone de cadeado/permissões ao lado do endereço do site (URL) no navegador e permita o uso da câmera.',
          originalError: err,
        };
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return {
          type: 'NOT_FOUND',
          message: 'Nenhuma câmera encontrada no dispositivo.',
          userHelp: 'Verifique se a webcam está conectada corretamente e reconhecida pelo sistema operacional.',
          originalError: err,
        };
      case 'NotReadableError':
      case 'TrackStartError':
        return {
          type: 'NOT_READABLE',
          message: 'A câmera está ocupada ou não pode ser iniciada.',
          userHelp: 'Feche outros aplicativos que possam estar usando a câmera (como Zoom, Teams, Meet ou Discord) e tente novamente.',
          originalError: err,
        };
      case 'OverconstrainedError':
        return {
          type: 'OVERCONSTRAINED',
          message: 'Configuração de resolução não suportada pela webcam.',
          userHelp: 'Tente mudar a qualidade da câmera para "Balanceado (480p)" ou "Ultra Leve (360p)".',
          originalError: err,
        };
      case 'SecurityError':
        return {
          type: 'SECURITY',
          message: 'Acesso à câmera bloqueado por política de segurança.',
          userHelp: 'Certifique-se de acessar a página através de localhost ou protocolo seguro HTTPS.',
          originalError: err,
        };
      default:
        break;
    }
  }

  return {
    type: 'UNKNOWN',
    message: err instanceof Error ? err.message : 'Falha desconhecida ao iniciar a webcam.',
    userHelp: 'Recarregue a página ou reinicie o navegador.',
    originalError: err,
  };
}

export function WebcamProvider({
  children,
  autoStart = false,
  defaultDeviceId,
  defaultQualityPreset = 'balanced',
  idealWidth,
  idealHeight,
}: WebcamProviderProps) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [videoElement, setVideoElement] = useState<HTMLVideoElement | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [error, setError] = useState<WebcamError | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(defaultDeviceId ?? null);
  const [permissionStatus, setPermissionStatus] = useState<'prompt' | 'granted' | 'denied' | 'unknown'>('unknown');
  const [qualityPreset, setQualityPresetState] = useState<WebcamQualityPreset>(defaultQualityPreset);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [diagnostics, setDiagnostics] = useState<WebcamDiagnostics>(INITIAL_DIAGNOSTICS);

  // Espelhamento sincronizado 100% com LateralidadeService (fonte única da verdade)
  const [isMirrored, setIsMirroredState] = useState<boolean>(
    () => LateralidadeService.getInstance().getCalibration().isMirrored
  );

  const streamRef = useRef<MediaStream | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    return LateralidadeService.getInstance().subscribe((calib) => {
      setIsMirroredState(calib.isMirrored);
    });
  }, []);

  const setMirrored = useCallback((mirrored: boolean) => {
    setIsMirroredState(mirrored);
    LateralidadeService.getInstance().setMirrored(mirrored);
  }, []);

  const toggleMirrored = useCallback(() => {
    setIsMirroredState((prev) => {
      const next = !prev;
      LateralidadeService.getInstance().setMirrored(next);
      return next;
    });
  }, []);

  // Enumera as câmeras de vídeo disponíveis
  const updateDeviceList = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const allDevices = await navigator.mediaDevices.enumerateDevices();
      const videoDevices = allDevices.filter((d) => d.kind === 'videoinput');
      setDevices(videoDevices);
      if (!selectedDeviceId && videoDevices.length > 0) {
        setSelectedDeviceId(videoDevices[0].deviceId);
      }
    } catch (e) {
      console.warn('Erro ao enumerar dispositivos de vídeo:', e);
    }
  }, [selectedDeviceId]);

  // Interrompe faixas do stream atual
  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        track.stop();
      });
      streamRef.current = null;
    }
    setStream(null);
    setIsStreaming(false);
    setIsLoading(false);
    setDiagnostics(INITIAL_DIAGNOSTICS);
  }, []);

  // Inicia o stream com fallback progressivo automático para máxima compatibilidade
  const startStream = useCallback(
    async (
      deviceId?: string,
      customConstraints?: MediaTrackConstraints,
      overridePreset?: WebcamQualityPreset,
      overrideFacingMode?: 'user' | 'environment'
    ): Promise<MediaStream | null> => {
      if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        const customErr: WebcamError = {
          type: 'BROWSER_UNSUPPORTED',
          message: 'API navigator.mediaDevices não disponível.',
          userHelp: 'Use um navegador compatível com WebRTC e certifique-se de estar em HTTPS ou localhost.',
        };
        setError(customErr);
        return null;
      }

      setIsLoading(true);
      setError(null);
      stopStream();

      const activePreset = QUALITY_PRESETS[overridePreset ?? qualityPreset];
      const reqWidth = idealWidth ?? activePreset.width;
      const reqHeight = idealHeight ?? activePreset.height;
      const reqFps = activePreset.frameRate;
      const targetDeviceId = deviceId ?? (overrideFacingMode ? undefined : selectedDeviceId ?? undefined);
      const targetFacing = overrideFacingMode ?? facingMode;

      // Lista de tentativas progressivas (evita falhas de OverconstrainedError em webcams básicas)
      const attempts: MediaStreamConstraints[] = [
        {
          audio: false,
          video: {
            width: { ideal: reqWidth },
            height: { ideal: reqHeight },
            frameRate: { ideal: reqFps, max: 60 },
            ...(targetDeviceId
              ? { deviceId: { exact: targetDeviceId } }
              : { facingMode: { ideal: targetFacing } }),
            ...customConstraints,
          },
        },
        // Fallback 1: relaxa deviceId exact e frameRate
        {
          audio: false,
          video: {
            width: { ideal: 640 },
            height: { ideal: 480 },
            ...(targetDeviceId ? { deviceId: { ideal: targetDeviceId } } : { facingMode: targetFacing }),
          },
        },
        // Fallback 2: configuração mínima universal
        {
          audio: false,
          video: true,
        },
      ];

      let acquiredStream: MediaStream | null = null;
      let lastError: unknown = null;

      for (let i = 0; i < attempts.length; i++) {
        try {
          acquiredStream = await navigator.mediaDevices.getUserMedia(attempts[i]);
          break;
        } catch (err) {
          lastError = err;
          const errName = (err as { name?: string })?.name;
          // Se permissão foi negada ou câmera não existe/ocupada, não insiste em fallbacks
          if (
            errName === 'NotAllowedError' ||
            errName === 'PermissionDeniedError' ||
            errName === 'NotFoundError' ||
            errName === 'SecurityError'
          ) {
            break;
          }
          console.warn(`[WebcamProvider] Tentativa ${i + 1} falhou (${errName}), tentando fallback...`);
        }
      }

      if (acquiredStream) {
        streamRef.current = acquiredStream;
        setStream(acquiredStream);
        setIsStreaming(true);
        setIsLoading(false);
        setPermissionStatus('granted');

        const videoTrack = acquiredStream.getVideoTracks()[0];
        if (videoTrack) {
          const settings = videoTrack.getSettings();
          if (settings.deviceId) {
            setSelectedDeviceId(settings.deviceId);
          }
          setDiagnostics((prev) => ({
            ...prev,
            actualWidth: settings.width ?? reqWidth,
            actualHeight: settings.height ?? reqHeight,
            actualFrameRate: Math.round(settings.frameRate ?? reqFps),
            facingMode:
              settings.facingMode === 'environment'
                ? 'environment'
                : settings.facingMode === 'user'
                  ? 'user'
                  : prev.facingMode,
          }));
        }

        await updateDeviceList();
        return acquiredStream;
      }

      const parsedError = parseMediaError(lastError);
      setError(parsedError);
      setIsLoading(false);
      setIsStreaming(false);
      if (parsedError.type === 'PERMISSION_DENIED') {
        setPermissionStatus('denied');
      }
      return null;
    },
    [facingMode, idealHeight, idealWidth, qualityPreset, selectedDeviceId, stopStream, updateDeviceList]
  );

  const switchCamera = useCallback(
    async (deviceId: string) => {
      setSelectedDeviceId(deviceId);
      await startStream(deviceId);
    },
    [startStream]
  );

  const setQualityPreset = useCallback(
    async (preset: WebcamQualityPreset) => {
      setQualityPresetState(preset);
      if (isStreaming) {
        await startStream(selectedDeviceId ?? undefined, undefined, preset);
      }
    },
    [isStreaming, selectedDeviceId, startStream]
  );

  const toggleFacingMode = useCallback(async () => {
    const nextFacing: 'user' | 'environment' = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    // Câmera traseira não deve ser espelhada; frontal sim
    setMirrored(nextFacing === 'user');
    if (isStreaming) {
      await startStream(undefined, undefined, qualityPreset, nextFacing);
    }
  }, [facingMode, isStreaming, qualityPreset, setMirrored, startStream]);

  const retry = useCallback(async () => {
    await startStream();
  }, [startStream]);

  // Diagnóstico leve de iluminação (amostra minúscula 24x18 a cada 1.2s — custo de CPU desprezível)
  useEffect(() => {
    if (!isStreaming || !videoElement) return;

    if (!sampleCanvasRef.current && typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 24;
      c.height = 18;
      sampleCanvasRef.current = c;
    }

    const interval = window.setInterval(() => {
      const canvas = sampleCanvasRef.current;
      if (!canvas || !videoElement || videoElement.readyState < 2 || videoElement.videoWidth === 0) {
        return;
      }

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      try {
        ctx.drawImage(videoElement, 0, 0, canvas.width, canvas.height);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let totalLum = 0;
        const pixelCount = data.length / 4;
        for (let i = 0; i < data.length; i += 4) {
          // Luminância perceptual Rec. 709
          totalLum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
        }
        const avgBrightness = Math.round(totalLum / pixelCount);

        let lightingStatus: WebcamLightingStatus = 'good';
        if (avgBrightness < 52) lightingStatus = 'dark';
        else if (avgBrightness > 218) lightingStatus = 'overexposed';

        const videoTrack = streamRef.current?.getVideoTracks()[0];
        const settings = videoTrack?.getSettings();

        setDiagnostics((prev) => ({
          actualWidth: videoElement.videoWidth || settings?.width || prev.actualWidth,
          actualHeight: videoElement.videoHeight || settings?.height || prev.actualHeight,
          actualFrameRate: Math.round(settings?.frameRate ?? prev.actualFrameRate),
          brightness: avgBrightness,
          lightingStatus,
          facingMode:
            settings?.facingMode === 'environment'
              ? 'environment'
              : settings?.facingMode === 'user'
                ? 'user'
                : prev.facingMode,
        }));
      } catch {
        // Ignora caso frame ainda não esteja legível
      }
    }, 1200);

    return () => window.clearInterval(interval);
  }, [isStreaming, videoElement]);

  // Checa permissão inicial através da Permissions API se suportado
  useEffect(() => {
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions
        .query({ name: 'camera' as PermissionName })
        .then((status) => {
          setPermissionStatus(status.state as 'prompt' | 'granted' | 'denied');
          status.onchange = () => {
            setPermissionStatus(status.state as 'prompt' | 'granted' | 'denied');
          };
        })
        .catch(() => {
          setPermissionStatus('unknown');
        });
    }

    updateDeviceList();

    const handleDeviceChange = () => {
      updateDeviceList();
    };

    navigator.mediaDevices?.addEventListener('devicechange', handleDeviceChange);

    return () => {
      navigator.mediaDevices?.removeEventListener('devicechange', handleDeviceChange);
      stopStream();
    };
  }, [stopStream, updateDeviceList]);

  useEffect(() => {
    if (autoStart) {
      startStream();
    }
  }, [autoStart, startStream]);

  const value: WebcamContextType = {
    stream,
    videoElement,
    isLoading,
    isStreaming,
    error,
    devices,
    selectedDeviceId,
    permissionStatus,
    isMirrored,
    setMirrored,
    toggleMirrored,
    qualityPreset,
    setQualityPreset,
    facingMode,
    toggleFacingMode,
    diagnostics,
    startStream,
    stopStream,
    switchCamera,
    retry,
    setVideoElement,
  };

  return <WebcamContext.Provider value={value}>{children}</WebcamContext.Provider>;
}
