import { useContext } from 'react';
import { WebcamContext } from './WebcamProvider';
import type { WebcamContextType } from './types';

export interface UseWebcamReturn extends WebcamContextType {
  hasPermission: boolean;
  isPermissionDenied: boolean;
  hasDevices: boolean;
  hasMultipleCameras: boolean;
  activeDeviceName: string;
}

export function useWebcam(): UseWebcamReturn {
  const context = useContext(WebcamContext);

  if (!context) {
    throw new Error(
      'useWebcam deve ser utilizado dentro de um <WebcamProvider>. Certifique-se de envolver a árvore de componentes com o provedor.'
    );
  }

  const hasPermission = context.permissionStatus === 'granted';
  const isPermissionDenied = context.permissionStatus === 'denied' || context.error?.type === 'PERMISSION_DENIED';
  const hasDevices = context.devices.length > 0;
  const hasMultipleCameras = context.devices.length > 1;

  const activeDevice = context.devices.find((d) => d.deviceId === context.selectedDeviceId);
  const activeDeviceName = activeDevice?.label || (context.selectedDeviceId ? 'Câmera Selecionada' : 'Câmera Padrão');

  return {
    ...context,
    hasPermission,
    isPermissionDenied,
    hasDevices,
    hasMultipleCameras,
    activeDeviceName,
  };
}
