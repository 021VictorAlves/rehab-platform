import type { Landmark, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { LateralidadeService } from './LateralidadeService';
import { CalculateJointAngleUseCase, type Point3DLike } from '../use-cases/CalculateJointAngleUseCase';

export interface RomEnvelopeSide {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  maxShoulderDeg: number;
  samplesCount: number;
}

export interface RomCalibrationProfile {
  patientId: string | null;
  calibratedAt: string;
  durationSec: number;
  right: RomEnvelopeSide | null;
  left: RomEnvelopeSide | null;
}

export interface NormalizedBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface RomCalibrationSession {
  sampleFrame(landmarks: NormalizedLandmark[], worldLandmarks?: Landmark[]): void;
  getLiveProgress(): {
    right: RomEnvelopeSide | null;
    left: RomEnvelopeSide | null;
  };
  finalize(durationSec: number): RomCalibrationProfile | null;
}

const ROM_CALIBRATION_STORAGE_KEY = 'rehab_rom_envelope_v1';
const SAFE_MIN_X = 0.12;
const SAFE_MAX_X = 0.88;
const SAFE_MIN_Y = 0.14;
const SAFE_MAX_Y = 0.84;
const MIN_SPAN = 0.14;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function isUsable(lm: NormalizedLandmark | undefined, minConf = 0.45): lm is NormalizedLandmark {
  if (!lm) return false;
  return (lm.visibility ?? 1.0) >= minConf && lm.x >= 0 && lm.x <= 1 && lm.y >= 0 && lm.y <= 1;
}

function normalizeSpan(
  minVal: number,
  maxVal: number,
  limitMin: number,
  limitMax: number,
  minSpan: number
): [number, number] {
  let lo = clamp(Math.min(minVal, maxVal), limitMin, limitMax);
  let hi = clamp(Math.max(minVal, maxVal), limitMin, limitMax);

  if (hi - lo < minSpan) {
    const center = (lo + hi) / 2;
    lo = clamp(center - minSpan / 2, limitMin, limitMax - minSpan);
    hi = clamp(lo + minSpan, limitMin + minSpan, limitMax);
  }

  return [lo, hi];
}

function mergeEnvelopes(a: RomEnvelopeSide | null, b: RomEnvelopeSide | null): RomEnvelopeSide | null {
  if (a && !b) return a;
  if (b && !a) return b;
  if (!a || !b) return null;
  return {
    minX: Math.min(a.minX, b.minX),
    maxX: Math.max(a.maxX, b.maxX),
    minY: Math.min(a.minY, b.minY),
    maxY: Math.max(a.maxY, b.maxY),
    maxShoulderDeg: Math.max(a.maxShoulderDeg, b.maxShoulderDeg),
    samplesCount: a.samplesCount + b.samplesCount,
  };
}

/**
 * Serviço de Calibração Ativa da Amplitude de Movimento (ADM / ROM) Funcional.
 * Mapeia o envelope confortável indolor de alcance de cada paciente durante 15s
 * e garante que alvos terapêuticos sejam gerados dentro da sua capacidade real.
 */
export class RomCalibrationService {
  private static instance: RomCalibrationService | null = null;
  private cache: Record<string, RomCalibrationProfile> | null = null;
  private angleUseCase = new CalculateJointAngleUseCase();

  public static getInstance(): RomCalibrationService {
    if (!RomCalibrationService.instance) {
      RomCalibrationService.instance = new RomCalibrationService();
    }
    return RomCalibrationService.instance;
  }

  private getKey(patientId?: string | null): string {
    return patientId && patientId.trim().length > 0 ? patientId.trim() : 'DEFAULT';
  }

  private loadAll(): Record<string, RomCalibrationProfile> {
    if (this.cache !== null) {
      return this.cache;
    }

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(ROM_CALIBRATION_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            this.cache = parsed as Record<string, RomCalibrationProfile>;
            return this.cache;
          }
        }
      }
    } catch {
      // ignora erro de storage
    }

    this.cache = {};
    return this.cache;
  }

  private persistAll(store: Record<string, RomCalibrationProfile>): void {
    this.cache = store;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(ROM_CALIBRATION_STORAGE_KEY, JSON.stringify(store));
      }
    } catch {
      // ignora erro de storage
    }
  }

  public getProfile(patientId?: string | null): RomCalibrationProfile | null {
    const store = this.loadAll();
    const key = this.getKey(patientId);
    return store[key] ? { ...store[key] } : null;
  }

  public saveProfile(profile: RomCalibrationProfile): void {
    const store = { ...this.loadAll() };
    store[this.getKey(profile.patientId)] = profile;
    this.persistAll(store);
  }

  public clearProfile(patientId?: string | null): void {
    const store = { ...this.loadAll() };
    delete store[this.getKey(patientId)];
    this.persistAll(store);
  }

  public clearAll(): void {
    this.persistAll({});
  }

  private computeShoulderAngle(
    hipIdx: number,
    shoulderIdx: number,
    elbowIdx: number,
    landmarks: NormalizedLandmark[],
    worldLandmarks?: Landmark[]
  ): number {
    const shoulderNorm = landmarks[shoulderIdx];
    const elbowNorm = landmarks[elbowIdx];
    if (!isUsable(shoulderNorm, 0.45) || !isUsable(elbowNorm, 0.45)) return 0;

    const useWorld =
      worldLandmarks &&
      worldLandmarks.length > Math.max(shoulderIdx, elbowIdx) &&
      typeof worldLandmarks[shoulderIdx]?.z === 'number' &&
      typeof worldLandmarks[elbowIdx]?.z === 'number';

    const shoulderPt: Point3DLike = useWorld
      ? {
          x: worldLandmarks[shoulderIdx].x,
          y: worldLandmarks[shoulderIdx].y,
          z: worldLandmarks[shoulderIdx].z,
        }
      : { x: shoulderNorm.x, y: shoulderNorm.y };

    const elbowPt: Point3DLike = useWorld
      ? {
          x: worldLandmarks[elbowIdx].x,
          y: worldLandmarks[elbowIdx].y,
          z: worldLandmarks[elbowIdx].z,
        }
      : { x: elbowNorm.x, y: elbowNorm.y };

    const hipNorm = landmarks[hipIdx];
    const hipPt: Point3DLike = isUsable(hipNorm, 0.45)
      ? useWorld && worldLandmarks?.[hipIdx]
        ? {
            x: worldLandmarks[hipIdx].x,
            y: worldLandmarks[hipIdx].y,
            z: worldLandmarks[hipIdx].z,
          }
        : { x: hipNorm.x, y: hipNorm.y }
      : {
          x: shoulderPt.x,
          y: shoulderPt.y + 0.3,
          ...(typeof shoulderPt.z === 'number' ? { z: shoulderPt.z } : {}),
        };

    return clamp(Math.round(this.angleUseCase.execute(hipPt, shoulderPt, elbowPt)), 0, 180);
  }

  /**
   * Inicia uma sessão de coleta ativa da ADM (envelope de 15 segundos).
   */
  public createCalibrationSession(patientId?: string | null): RomCalibrationSession {
    const normalizedPatientId = patientId && patientId.trim().length > 0 ? patientId.trim() : null;
    const lateralidade = LateralidadeService.getInstance();

    let right: RomEnvelopeSide | null = null;
    let left: RomEnvelopeSide | null = null;

    const recordSide = (
      current: RomEnvelopeSide | null,
      x: number,
      y: number,
      shoulderDeg: number
    ): RomEnvelopeSide => {
      if (!current) {
        return {
          minX: x,
          maxX: x,
          minY: y,
          maxY: y,
          maxShoulderDeg: shoulderDeg,
          samplesCount: 1,
        };
      }
      return {
        minX: Math.min(current.minX, x),
        maxX: Math.max(current.maxX, x),
        minY: Math.min(current.minY, y),
        maxY: Math.max(current.maxY, y),
        maxShoulderDeg: Math.max(current.maxShoulderDeg, shoulderDeg),
        samplesCount: current.samplesCount + 1,
      };
    };

    const isEnvelopeValid = (env: RomEnvelopeSide | null): env is RomEnvelopeSide => {
      if (!env || env.samplesCount < 10) return false;
      const spanX = env.maxX - env.minX;
      const spanY = env.maxY - env.minY;
      return spanX >= 0.08 || spanY >= 0.08;
    };

    return {
      sampleFrame: (landmarks: NormalizedLandmark[], worldLandmarks?: Landmark[]) => {
        if (!landmarks || landmarks.length < 21) return;
        const idx = lateralidade.getEffectiveIndices();

        const rHand = lateralidade.getHandPoint(landmarks, 'right', 0.45);
        if (rHand) {
          const deg = this.computeShoulderAngle(
            idx.rightHip,
            idx.rightShoulder,
            idx.rightElbow,
            landmarks,
            worldLandmarks
          );
          right = recordSide(right, rHand.x, rHand.y, deg);
        }

        const lHand = lateralidade.getHandPoint(landmarks, 'left', 0.45);
        if (lHand) {
          const deg = this.computeShoulderAngle(
            idx.leftHip,
            idx.leftShoulder,
            idx.leftElbow,
            landmarks,
            worldLandmarks
          );
          left = recordSide(left, lHand.x, lHand.y, deg);
        }
      },

      getLiveProgress: () => ({
        right: right ? { ...right } : null,
        left: left ? { ...left } : null,
      }),

      finalize: (durationSec: number): RomCalibrationProfile | null => {
        const validRight = isEnvelopeValid(right) ? right : null;
        const validLeft = isEnvelopeValid(left) ? left : null;
        if (!validRight && !validLeft) {
          return null;
        }

        const profile: RomCalibrationProfile = {
          patientId: normalizedPatientId,
          calibratedAt: new Date().toISOString(),
          durationSec: Math.max(1, Math.round(durationSec)),
          right: validRight,
          left: validLeft,
        };
        this.saveProfile(profile);
        return profile;
      },
    };
  }

  /**
   * Aplica o envelope calibrado do paciente e expansão/contração DDA aos limites do alvo.
   * Sem perfil calibrado e sem expansão DDA, preserva `baseBounds` inalterado.
   */
  public applyToBounds(
    baseBounds: NormalizedBounds,
    side: 'right' | 'left' | 'both',
    patientId?: string | null,
    ddaExpansion = 0
  ): NormalizedBounds {
    const profile = this.getProfile(patientId);
    const activeEnvelope =
      side === 'right'
        ? profile?.right ?? null
        : side === 'left'
          ? profile?.left ?? null
          : mergeEnvelopes(profile?.right ?? null, profile?.left ?? null);

    if (!activeEnvelope) {
      if (ddaExpansion === 0) return baseBounds;

      const [minX, maxX] = normalizeSpan(
        baseBounds.minX - ddaExpansion,
        baseBounds.maxX + ddaExpansion,
        SAFE_MIN_X,
        SAFE_MAX_X,
        MIN_SPAN
      );
      const [minY, maxY] = normalizeSpan(
        baseBounds.minY - ddaExpansion * 0.7,
        baseBounds.maxY + ddaExpansion * 0.7,
        SAFE_MIN_Y,
        SAFE_MAX_Y,
        MIN_SPAN
      );
      return { minX, maxX, minY, maxY };
    }

    const comfortPad = 0.03 + ddaExpansion;
    const [minX, maxX] = normalizeSpan(
      activeEnvelope.minX - comfortPad,
      activeEnvelope.maxX + comfortPad,
      SAFE_MIN_X,
      SAFE_MAX_X,
      MIN_SPAN
    );
    const [minY, maxY] = normalizeSpan(
      activeEnvelope.minY - comfortPad,
      activeEnvelope.maxY + comfortPad,
      SAFE_MIN_Y,
      SAFE_MAX_Y,
      MIN_SPAN
    );

    return { minX, maxX, minY, maxY };
  }
}
