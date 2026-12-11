export type PatientSex = 'male' | 'female' | 'unspecified';

export interface PatientRecord {
  id: string;
  code: string;
  displayName: string;
  sex?: PatientSex;
  condition: string;
  affectedLimb: string;
  createdAt: number;
  notes?: string;
}

export interface CreatePatientInput {
  displayName: string;
  code?: string;
  sex?: PatientSex;
  condition: string;
  affectedLimb: string;
  notes?: string;
}

const PATIENTS_STORAGE_KEY = 'rehab_patients_v1';
const ACTIVE_PATIENT_STORAGE_KEY = 'rehab_active_patient_id_v1';
const PRIVACY_CONSENT_STORAGE_KEY = 'rehab_lgpd_consent_v1';

type PatientListener = () => void;

export class PatientProfileService {
  private static instance: PatientProfileService | null = null;
  private patientsCache: PatientRecord[] | null = null;
  private activePatientIdCache: string | null | undefined = undefined;
  private consentCache: boolean | null = null;
  private listeners: Set<PatientListener> = new Set();

  public static getInstance(): PatientProfileService {
    if (!PatientProfileService.instance) {
      PatientProfileService.instance = new PatientProfileService();
    }
    return PatientProfileService.instance;
  }

  public subscribe(listener: PatientListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyListeners(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch (err) {
        console.warn('[PatientProfileService] Erro em listener:', err);
      }
    }
  }

  public getPatients(): PatientRecord[] {
    if (this.patientsCache !== null) {
      return [...this.patientsCache];
    }

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(PATIENTS_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            this.patientsCache = parsed;
            return [...parsed];
          }
        }
      }
    } catch {
      // ignora erro de leitura
    }

    this.patientsCache = [];
    return [];
  }

  private savePatients(list: PatientRecord[]): void {
    this.patientsCache = [...list];
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(PATIENTS_STORAGE_KEY, JSON.stringify(list));
      }
    } catch {
      // ignora erro de gravação
    }
  }

  public getActivePatientId(): string | null {
    if (this.activePatientIdCache !== undefined) {
      return this.activePatientIdCache;
    }

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const stored = window.localStorage.getItem(ACTIVE_PATIENT_STORAGE_KEY);
        if (stored) {
          const exists = this.getPatients().some((p) => p.id === stored);
          this.activePatientIdCache = exists ? stored : null;
          return this.activePatientIdCache;
        }
      }
    } catch {
      // ignora erro
    }

    this.activePatientIdCache = null;
    return null;
  }

  public setActivePatientId(id: string | null): void {
    if (id !== null && !this.getPatients().some((p) => p.id === id)) {
      this.activePatientIdCache = null;
    } else {
      this.activePatientIdCache = id;
    }

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        if (this.activePatientIdCache) {
          window.localStorage.setItem(ACTIVE_PATIENT_STORAGE_KEY, this.activePatientIdCache);
        } else {
          window.localStorage.removeItem(ACTIVE_PATIENT_STORAGE_KEY);
        }
      }
    } catch {
      // ignora erro
    }

    this.notifyListeners();
  }

  public getActivePatient(): PatientRecord | null {
    const activeId = this.getActivePatientId();
    if (!activeId) return null;
    return this.getPatients().find((p) => p.id === activeId) ?? null;
  }

  public createPatient(input: CreatePatientInput): PatientRecord {
    const cleanName = input.displayName.trim();
    if (!cleanName) {
      throw new Error('O nome ou código do paciente é obrigatório.');
    }

    const existing = this.getPatients();
    const record: PatientRecord = {
      id: `pat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      code:
        input.code?.trim() ||
        `PAC-${String(Math.floor(1000 + Math.random() * 9000))}`,
      displayName: cleanName,
      sex: input.sex ?? 'unspecified',
      condition: input.condition.trim() || 'Reabilitação Neurofuncional',
      affectedLimb: input.affectedLimb.trim() || 'Bilateral',
      createdAt: Date.now(),
      ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
    };

    const next = [record, ...existing];
    this.savePatients(next);

    if (!this.getActivePatientId()) {
      this.setActivePatientId(record.id);
    } else {
      this.notifyListeners();
    }

    return record;
  }

  public updatePatient(
    id: string,
    patch: Partial<Omit<PatientRecord, 'id' | 'createdAt'>>
  ): PatientRecord | null {
    const list = this.getPatients();
    const idx = list.findIndex((p) => p.id === id);
    if (idx < 0) return null;

    const updated: PatientRecord = {
      ...list[idx],
      ...patch,
      displayName: patch.displayName?.trim() || list[idx].displayName,
      code: patch.code?.trim() || list[idx].code,
      sex: patch.sex ?? list[idx].sex ?? 'unspecified',
      condition: patch.condition?.trim() || list[idx].condition,
      affectedLimb: patch.affectedLimb?.trim() || list[idx].affectedLimb,
    };

    const next = [...list];
    next[idx] = updated;
    this.savePatients(next);
    this.notifyListeners();
    return updated;
  }

  public deletePatient(id: string): boolean {
    const list = this.getPatients();
    const filtered = list.filter((p) => p.id !== id);
    if (filtered.length === list.length) return false;

    this.savePatients(filtered);

    if (this.getActivePatientId() === id) {
      this.setActivePatientId(filtered[0]?.id ?? null);
    } else {
      this.notifyListeners();
    }

    return true;
  }

  public hasPrivacyConsent(): boolean {
    if (this.consentCache !== null) {
      return this.consentCache;
    }

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(PRIVACY_CONSENT_STORAGE_KEY);
        if (raw === 'accepted') {
          this.consentCache = true;
          return true;
        }
      }
    } catch {
      // ignora erro
    }

    this.consentCache = false;
    return false;
  }

  public acceptPrivacyConsent(): void {
    this.consentCache = true;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(PRIVACY_CONSENT_STORAGE_KEY, 'accepted');
      }
    } catch {
      // ignora erro
    }
    this.notifyListeners();
  }

  public revokePrivacyConsent(): void {
    this.consentCache = false;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(PRIVACY_CONSENT_STORAGE_KEY);
      }
    } catch {
      // ignora erro
    }
    this.notifyListeners();
  }

  public clearAll(): void {
    this.patientsCache = [];
    this.activePatientIdCache = null;
    this.consentCache = false;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(PATIENTS_STORAGE_KEY);
        window.localStorage.removeItem(ACTIVE_PATIENT_STORAGE_KEY);
        window.localStorage.removeItem(PRIVACY_CONSENT_STORAGE_KEY);
      }
    } catch {
      // ignora erro
    }
    this.notifyListeners();
  }
}
