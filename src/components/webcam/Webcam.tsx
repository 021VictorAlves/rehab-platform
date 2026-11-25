import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  RefreshCw,
  AlertTriangle,
  FlipHorizontal,
  ShieldAlert,
  Video,
} from 'lucide-react';
import { useWebcam } from './useWebcam';
import type { WebcamProps } from './types';

export function Webcam({
  onVideoReady,
  onFrame,
  mirrored = true,
  showControls = true,
  showStatusBadge = true,
  aspectRatio = 'video',
  className = '',
  videoClassName = '',
  style,
  videoStyle,
  overlay,
  fallback,
}: WebcamProps) {
  const {
    stream,
    isLoading,
    isStreaming,
    error,
    devices,
    selectedDeviceId,
    startStream,
    stopStream,
    switchCamera,
    retry,
    setVideoElement,
    hasMultipleCameras,
  } = useWebcam();

  const videoRef = useRef<HTMLVideoElement>(null);
  const [isMirrored, setIsMirrored] = useState(mirrored);
  const [videoDimensions, setVideoDimensions] = useState<{ width: number; height: number } | null>(null);

  // Vincula o stream ao elemento de vídeo HTML5
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (stream) {
      video.srcObject = stream;
      setVideoElement(video);

      const handleLoadedMetadata = () => {
        video.play().catch((err) => {
          console.warn('Erro ao dar play no vídeo da webcam:', err);
        });
        setVideoDimensions({
          width: video.videoWidth,
          height: video.videoHeight,
        });
        if (onVideoReady) {
          onVideoReady(video);
        }
      };

      video.addEventListener('loadedmetadata', handleLoadedMetadata);

      return () => {
        video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      };
    } else {
      video.srcObject = null;
      setVideoElement(null);
      setVideoDimensions(null);
    }
  }, [stream, onVideoReady, setVideoElement]);

  // Suporte a onFrame callback via requestVideoFrameCallback ou requestAnimationFrame
  useEffect(() => {
    if (!isStreaming || !onFrame || !videoRef.current) return;

    let animId: number;
    let isCancelled = false;

    const loop = () => {
      if (isCancelled) return;
      if (videoRef.current && videoRef.current.readyState >= 2) {
        onFrame(videoRef.current);
      }
      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);

    return () => {
      isCancelled = true;
      cancelAnimationFrame(animId);
    };
  }, [isStreaming, onFrame]);

  // Alternar espelhamento
  const toggleMirror = () => {
    setIsMirrored((prev) => !prev);
  };

  const getAspectRatioClass = () => {
    switch (aspectRatio) {
      case 'video':
        return 'aspect-video';
      case 'square':
        return 'aspect-square';
      default:
        return '';
    }
  };

  return (
    <div
      className={`relative overflow-hidden bg-slate-950 rounded-3xl border border-slate-800 shadow-2xl flex items-center justify-center ${getAspectRatioClass()} ${className}`}
      style={style}
    >
      {/* Elemento de Vídeo HTML5 */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`w-full h-full object-cover transition-transform duration-300 ${
          isMirrored ? '-scale-x-100' : 'scale-x-100'
        } ${videoClassName}`}
        style={videoStyle}
      />

      {/* Camada de Overlay customizada (ex: esqueleto do MediaPipe ou mira) */}
      {overlay && <div className="absolute inset-0 pointer-events-none z-10">{overlay}</div>}

      {/* Estado: Carregando Câmera */}
      {isLoading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/80 backdrop-blur-sm z-20">
          <div className="relative w-16 h-16 mb-4">
            <div className="absolute inset-0 rounded-full border-4 border-blue-500/20 animate-ping" />
            <div className="absolute inset-0 rounded-full border-4 border-t-blue-500 border-r-transparent border-b-transparent border-l-transparent animate-spin" />
            <Camera className="w-6 h-6 text-blue-400 absolute inset-0 m-auto" />
          </div>
          <h4 className="text-lg font-bold text-white mb-1">Acessando a Webcam</h4>
          <p className="text-sm text-slate-400 max-w-sm">
            Por favor, confirme a solicitação de permissão de câmera no seu navegador.
          </p>
        </div>
      )}

      {/* Estado: Erro amigável com suporte a reabilitação */}
      {!isLoading && error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/95 p-8 text-center z-30">
          <div className="w-16 h-16 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-400 flex items-center justify-center mb-4 shadow-lg shadow-red-500/5">
            {error.type === 'PERMISSION_DENIED' ? (
              <ShieldAlert className="w-8 h-8" />
            ) : (
              <AlertTriangle className="w-8 h-8" />
            )}
          </div>
          <h4 className="text-xl font-bold text-white mb-2">{error.message}</h4>
          <p className="text-sm text-slate-300 max-w-md mb-6 leading-relaxed bg-slate-800/60 p-4 rounded-xl border border-slate-700/60">
            {error.userHelp}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={retry}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm bg-blue-600 hover:bg-blue-500 text-white transition-all transform hover:scale-105 active:scale-95 shadow-lg shadow-blue-600/30"
            >
              <RefreshCw className="w-4 h-4" />
              Tentar Novamente
            </button>
            {error.type === 'PERMISSION_DENIED' && (
              <span className="text-xs text-slate-400">
                Dica: Recarregue a página após alterar a permissão.
              </span>
            )}
          </div>
        </div>
      )}

      {/* Estado: Câmera Desconectada / Desligada */}
      {!isLoading && !error && !isStreaming && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900 p-6 text-center z-20">
          {fallback ? (
            fallback
          ) : (
            <>
              <div className="w-20 h-20 rounded-3xl bg-slate-800 border border-slate-700 text-slate-400 flex items-center justify-center mb-5">
                <Video className="w-10 h-10 text-slate-500" />
              </div>
              <h4 className="text-xl font-bold text-white mb-2">Câmera Desconectada</h4>
              <p className="text-sm text-slate-400 max-w-xs mb-6">
                Clique abaixo para ativar o rastreamento visual para a sua sessão motora.
              </p>
              <button
                onClick={() => startStream()}
                className="inline-flex items-center gap-2.5 px-6 py-3 rounded-2xl font-bold text-sm bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white transition-all transform hover:scale-105 active:scale-95 shadow-xl shadow-blue-500/20"
              >
                <Camera className="w-5 h-5" />
                Iniciar Câmera
              </button>
            </>
          )}
        </div>
      )}

      {/* Badge de Status no Canto Superior Esquerdo */}
      {showStatusBadge && isStreaming && (
        <div className="absolute top-4 left-4 z-40 flex items-center gap-2 bg-slate-900/80 backdrop-blur-md px-3 py-1.5 rounded-full border border-slate-700/60 shadow-lg text-xs font-medium text-slate-200">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
          </span>
          <span>Ao Vivo</span>
          {videoDimensions && (
            <span className="text-slate-400 border-l border-slate-700 pl-2">
              {videoDimensions.width}x{videoDimensions.height}
            </span>
          )}
        </div>
      )}

      {/* Barra de Controles na Parte Inferior */}
      {showControls && isStreaming && (
        <div className="absolute bottom-4 left-4 right-4 z-40 flex items-center justify-between pointer-events-none">
          {/* Seletor de Câmera se houver múltiplas */}
          <div className="pointer-events-auto">
            {hasMultipleCameras && (
              <select
                value={selectedDeviceId || ''}
                onChange={(e) => switchCamera(e.target.value)}
                className="bg-slate-900/85 hover:bg-slate-800 text-slate-200 text-xs font-semibold py-2 px-3 rounded-xl border border-slate-700/80 backdrop-blur-md transition-colors cursor-pointer outline-none focus:ring-2 focus:ring-blue-500"
              >
                {devices.map((device, index) => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label || `Câmera ${index + 1}`}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Botões de Ação */}
          <div className="flex items-center gap-2 pointer-events-auto bg-slate-900/85 backdrop-blur-md p-1.5 rounded-2xl border border-slate-700/80 shadow-lg">
            {/* Espelhar Imagem */}
            <button
              onClick={toggleMirror}
              title={isMirrored ? 'Desativar modo espelho' : 'Ativar modo espelho'}
              className={`p-2 rounded-xl transition-colors ${
                isMirrored
                  ? 'bg-blue-600/30 text-blue-400 hover:bg-blue-600/40'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              <FlipHorizontal className="w-4 h-4" />
            </button>

            {/* Alternar Câmera (se houver múltiplas) */}
            {hasMultipleCameras && (
              <button
                onClick={() => {
                  const currentIndex = devices.findIndex((d) => d.deviceId === selectedDeviceId);
                  const nextIndex = (currentIndex + 1) % devices.length;
                  switchCamera(devices[nextIndex].deviceId);
                }}
                title="Trocar de Câmera"
                className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            )}

            {/* Desligar Câmera */}
            <button
              onClick={stopStream}
              title="Desligar Câmera"
              className="p-2 text-red-400 hover:text-red-300 hover:bg-red-500/20 rounded-xl transition-colors"
            >
              <CameraOff className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
