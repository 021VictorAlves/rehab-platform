import {
  createContext,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import type {
  WebcamContextType,
  WebcamError,
  WebcamProviderProps,
} from './types';

export const WebcamContext = createContext<WebcamContextType | null>(null);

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
          userHelp: 'A câmera não suporta os parâmetros solicitados. Tentando resolução padrão.',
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
  idealWidth = 1280,
  idealHeight = 720,
}: WebcamProviderProps) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [videoElement, setVideoElement] = useState<HTMLVideoElement | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [error, setError] = useState<WebcamError | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(defaultDeviceId ?? null);
  const [permissionStatus, setPermissionStatus] = useState<'prompt' | 'granted' | 'denied' | 'unknown'>('unknown');

  const streamRef = useRef<MediaStream | null>(null);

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
  }, []);

  // Inicia o stream da webcam
  const startStream = useCallback(
    async (deviceId?: string, customConstraints?: MediaTrackConstraints): Promise<MediaStream | null> => {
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

      // Limpa stream anterior antes de alocar nova câmera
      stopStream();

      const targetDeviceId = deviceId ?? selectedDeviceId ?? undefined;

      const constraints: MediaStreamConstraints = {
        audio: false,
        video: {
          width: { ideal: idealWidth },
          height: { ideal: idealHeight },
          frameRate: { ideal: 30, max: 60 },
          ...(targetDeviceId ? { deviceId: { exact: targetDeviceId } } : { facingMode: 'user' }),
          ...customConstraints,
        },
      };

      try {
        const newStream = await navigator.mediaDevices.getUserMedia(constraints);
        streamRef.current = newStream;
        setStream(newStream);
        setIsStreaming(true);
        setIsLoading(false);
        setPermissionStatus('granted');

        if (targetDeviceId) {
          setSelectedDeviceId(targetDeviceId);
        }

        // Atualiza a lista de dispositivos após permissão concedida
        await updateDeviceList();

        return newStream;
      } catch (err) {
        const parsedError = parseMediaError(err);
        setError(parsedError);
        setIsLoading(false);
        setIsStreaming(false);
        if (parsedError.type === 'PERMISSION_DENIED') {
          setPermissionStatus('denied');
        }
        return null;
      }
    },
    [idealHeight, idealWidth, selectedDeviceId, stopStream, updateDeviceList]
  );

  const switchCamera = useCallback(
    async (deviceId: string) => {
      setSelectedDeviceId(deviceId);
      await startStream(deviceId);
    },
    [startStream]
  );

  const retry = useCallback(async () => {
    await startStream();
  }, [startStream]);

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
          // Navegador pode não suportar 'camera' no permissions.query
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

  // Inicialização automática se solicitado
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
    startStream,
    stopStream,
    switchCamera,
    retry,
    setVideoElement,
  };

  return <WebcamContext.Provider value={value}>{children}</WebcamContext.Provider>;
}
