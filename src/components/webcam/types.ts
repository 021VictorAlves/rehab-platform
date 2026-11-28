import type { ReactNode } from 'react';

export type WebcamErrorType =
  | 'PERMISSION_DENIED'
  | 'NOT_FOUND'
  | 'NOT_READABLE'
  | 'OVERCONSTRAINED'
  | 'SECURITY'
  | 'BROWSER_UNSUPPORTED'
  | 'UNKNOWN';

export type WebcamQualityPreset = 'low' | 'balanced' | 'hd';

export type WebcamLightingStatus = 'dark' | 'good' | 'overexposed' | 'unknown';

export interface WebcamDiagnostics {
  actualWidth: number;
  actualHeight: number;
  actualFrameRate: number;
  brightness: number; // 0 a 255
  lightingStatus: WebcamLightingStatus;
  facingMode: 'user' | 'environment' | 'unknown';
}

export interface WebcamError {
  type: WebcamErrorType;
  message: string;
  userHelp: string;
  originalError?: unknown;
}

export interface WebcamContextType {
  stream: MediaStream | null;
  videoElement: HTMLVideoElement | null;
  isLoading: boolean;
  isStreaming: boolean;
  error: WebcamError | null;
  devices: MediaDeviceInfo[];
  selectedDeviceId: string | null;
  permissionStatus: 'prompt' | 'granted' | 'denied' | 'unknown';
  isMirrored: boolean;
  setMirrored: (mirrored: boolean) => void;
  toggleMirrored: () => void;
  qualityPreset: WebcamQualityPreset;
  setQualityPreset: (preset: WebcamQualityPreset) => Promise<void>;
  facingMode: 'user' | 'environment';
  toggleFacingMode: () => Promise<void>;
  diagnostics: WebcamDiagnostics;
  startStream: (deviceId?: string, constraints?: MediaTrackConstraints) => Promise<MediaStream | null>;
  stopStream: () => void;
  switchCamera: (deviceId: string) => Promise<void>;
  retry: () => Promise<void>;
  setVideoElement: (el: HTMLVideoElement | null) => void;
}

export interface WebcamProviderProps {
  children: ReactNode;
  autoStart?: boolean;
  defaultDeviceId?: string;
  defaultQualityPreset?: WebcamQualityPreset;
  idealWidth?: number;
  idealHeight?: number;
}

export interface WebcamProps {
  onVideoReady?: (video: HTMLVideoElement) => void;
  onFrame?: (video: HTMLVideoElement) => void;
  mirrored?: boolean;
  showControls?: boolean;
  compactControls?: boolean;
  showStatusBadge?: boolean;
  aspectRatio?: 'video' | 'square' | 'auto';
  className?: string;
  videoClassName?: string;
  style?: React.CSSProperties;
  videoStyle?: React.CSSProperties;
  overlay?: ReactNode;
  fallback?: ReactNode;
}
