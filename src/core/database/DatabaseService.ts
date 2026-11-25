import type {
  DatabaseExportData,
  ExerciseEntity,
  MetricEntity,
  ScoreEntity,
  SessionEntity,
  StoreName,
} from './types';

const DB_NAME = 'RehabPlatformDB';
const DB_VERSION = 1;

export class DatabaseService {
  private static instance: DatabaseService | null = null;
  private db: IDBDatabase | null = null;
  private dbPromise: Promise<IDBDatabase | null> | null = null;

  // Fallback em memória para ambientes sem IndexedDB (ex: Vitest/Node)
  private inMemoryStores: Record<StoreName, Map<string, unknown>> = {
    exercises: new Map(),
    sessions: new Map(),
    metrics: new Map(),
    scores: new Map(),
  };

  private constructor() {
    this.initDatabase();
  }

  public static getInstance(): DatabaseService {
    if (!DatabaseService.instance) {
      DatabaseService.instance = new DatabaseService();
    }
    return DatabaseService.instance;
  }

  /**
   * Inicializa o banco de dados IndexedDB com transações e índices
   */
  private async initDatabase(): Promise<IDBDatabase | null> {
    if (this.dbPromise) {
      return this.dbPromise;
    }

    if (typeof window === 'undefined' || !window.indexedDB) {
      // Modo fallback em memória
      return null;
    }

    this.dbPromise = new Promise((resolve) => {
      try {
        const request = window.indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = (event) => {
          const db = (event.target as IDBOpenDBRequest).result;

          // 1. Store: exercises
          if (!db.objectStoreNames.contains('exercises')) {
            const exerciseStore = db.createObjectStore('exercises', { keyPath: 'id' });
            exerciseStore.createIndex('category', 'category', { unique: false });
            exerciseStore.createIndex('name', 'name', { unique: false });
          }

          // 2. Store: sessions
          if (!db.objectStoreNames.contains('sessions')) {
            const sessionStore = db.createObjectStore('sessions', { keyPath: 'id' });
            sessionStore.createIndex('completedAt', 'completedAt', { unique: false });
            sessionStore.createIndex('exerciseId', 'exerciseId', { unique: false });
          }

          // 3. Store: metrics
          if (!db.objectStoreNames.contains('metrics')) {
            const metricStore = db.createObjectStore('metrics', { keyPath: 'id' });
            metricStore.createIndex('sessionId', 'sessionId', { unique: false });
            metricStore.createIndex('exerciseId', 'exerciseId', { unique: false });
            metricStore.createIndex('timestamp', 'timestamp', { unique: false });
          }

          // 4. Store: scores
          if (!db.objectStoreNames.contains('scores')) {
            const scoreStore = db.createObjectStore('scores', { keyPath: 'id' });
            scoreStore.createIndex('gameType', 'gameType', { unique: false });
            scoreStore.createIndex('timestamp', 'timestamp', { unique: false });
            scoreStore.createIndex('score', 'score', { unique: false });
          }
        };

        request.onsuccess = (event) => {
          this.db = (event.target as IDBOpenDBRequest).result;
          resolve(this.db);
        };

        request.onerror = () => {
          console.warn('[DatabaseService] Falha ao abrir IndexedDB. Operando com armazenamento em memória.');
          resolve(null);
        };
      } catch {
        resolve(null);
      }
    });

    return this.dbPromise;
  }

  // ==========================================
  // OPERAÇÕES GENÉRICAS DO INDEXEDDB
  // ==========================================

  private async putItem<T extends { id: string }>(storeName: StoreName, item: T): Promise<T> {
    const db = await this.initDatabase();

    if (!db) {
      this.inMemoryStores[storeName].set(item.id, item);
      return item;
    }

    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        const req = store.put(item);

        req.onsuccess = () => resolve(item);
        req.onerror = () => reject(req.error);
      } catch (err) {
        this.inMemoryStores[storeName].set(item.id, item);
        resolve(item);
      }
    });
  }

  private async getItemById<T>(storeName: StoreName, id: string): Promise<T | null> {
    const db = await this.initDatabase();

    if (!db) {
      const item = this.inMemoryStores[storeName].get(id);
      return (item as T) ?? null;
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.get(id);

        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => resolve(null);
      } catch {
        const item = this.inMemoryStores[storeName].get(id);
        resolve((item as T) ?? null);
      }
    });
  }

  private async getAllItems<T>(storeName: StoreName): Promise<T[]> {
    const db = await this.initDatabase();

    if (!db) {
      return Array.from(this.inMemoryStores[storeName].values()) as T[];
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.getAll();

        req.onsuccess = () => resolve(req.result ?? []);
        req.onerror = () => resolve([]);
      } catch {
        resolve(Array.from(this.inMemoryStores[storeName].values()) as T[]);
      }
    });
  }

  private async deleteItem(storeName: StoreName, id: string): Promise<boolean> {
    const db = await this.initDatabase();

    if (!db) {
      return this.inMemoryStores[storeName].delete(id);
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        const req = store.delete(id);

        req.onsuccess = () => resolve(true);
        req.onerror = () => resolve(false);
      } catch {
        resolve(this.inMemoryStores[storeName].delete(id));
      }
    });
  }

  // ==========================================
  // 1. EXERCÍCIOS
  // ==========================================

  public async saveExercise(exercise: ExerciseEntity): Promise<ExerciseEntity> {
    return this.putItem<ExerciseEntity>('exercises', exercise);
  }

  public async getExerciseById(id: string): Promise<ExerciseEntity | null> {
    return this.getItemById<ExerciseEntity>('exercises', id);
  }

  public async getAllExercises(): Promise<ExerciseEntity[]> {
    return this.getAllItems<ExerciseEntity>('exercises');
  }

  public async deleteExercise(id: string): Promise<boolean> {
    return this.deleteItem('exercises', id);
  }

  // ==========================================
  // 2. SESSÕES
  // ==========================================

  public async saveSession(session: SessionEntity): Promise<SessionEntity> {
    return this.putItem<SessionEntity>('sessions', session);
  }

  public async getSessionById(id: string): Promise<SessionEntity | null> {
    return this.getItemById<SessionEntity>('sessions', id);
  }

  public async getAllSessions(): Promise<SessionEntity[]> {
    const sessions = await this.getAllItems<SessionEntity>('sessions');
    // Ordena da mais recente para a mais antiga
    return sessions.sort((a, b) => b.completedAt - a.completedAt);
  }

  public async deleteSession(id: string): Promise<boolean> {
    return this.deleteItem('sessions', id);
  }

  // ==========================================
  // 3. MÉTRICAS
  // ==========================================

  public async saveMetric(metric: MetricEntity): Promise<MetricEntity> {
    return this.putItem<MetricEntity>('metrics', metric);
  }

  public async saveMetricsBatch(metrics: MetricEntity[]): Promise<MetricEntity[]> {
    for (const metric of metrics) {
      await this.saveMetric(metric);
    }
    return metrics;
  }

  public async getMetricsBySessionId(sessionId: string): Promise<MetricEntity[]> {
    const all = await this.getAllItems<MetricEntity>('metrics');
    return all.filter((m) => m.sessionId === sessionId);
  }

  public async getAllMetrics(): Promise<MetricEntity[]> {
    return this.getAllItems<MetricEntity>('metrics');
  }

  // ==========================================
  // 4. PONTUAÇÕES
  // ==========================================

  public async saveScore(score: ScoreEntity): Promise<ScoreEntity> {
    return this.putItem<ScoreEntity>('scores', score);
  }

  public async getScoresByGameType(gameType: string): Promise<ScoreEntity[]> {
    const all = await this.getAllItems<ScoreEntity>('scores');
    return all.filter((s) => s.gameType === gameType);
  }

  public async getAllScores(): Promise<ScoreEntity[]> {
    const scores = await this.getAllItems<ScoreEntity>('scores');
    return scores.sort((a, b) => b.timestamp - a.timestamp);
  }

  public async getHighScore(gameType?: string): Promise<number> {
    const scores = gameType ? await this.getScoresByGameType(gameType) : await this.getAllScores();
    if (scores.length === 0) return 0;
    return Math.max(...scores.map((s) => s.score));
  }

  // ==========================================
  // UTILIDADES, LIMPEZA E EXPORTAÇÃO
  // ==========================================

  public async clearAll(): Promise<void> {
    const db = await this.initDatabase();

    const stores: StoreName[] = ['exercises', 'sessions', 'metrics', 'scores'];
    for (const s of stores) {
      this.inMemoryStores[s].clear();
    }

    if (db) {
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(stores, 'readwrite');
          stores.forEach((storeName) => tx.objectStore(storeName).clear());
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
  }

  public async exportAll(): Promise<DatabaseExportData> {
    const [exercises, sessions, metrics, scores] = await Promise.all([
      this.getAllExercises(),
      this.getAllSessions(),
      this.getAllMetrics(),
      this.getAllScores(),
    ]);

    return {
      version: DB_VERSION,
      exportedAt: new Date().toISOString(),
      exercises,
      sessions,
      metrics,
      scores,
    };
  }

  /**
   * Inicializa catálogo padrão de exercícios caso esteja vazio
   */
  public async initDefaultExercises(): Promise<void> {
    const existing = await this.getAllExercises();
    if (existing.length > 0) return;

    const defaults: ExerciseEntity[] = [
      {
        id: 'reach_stars',
        name: 'Reach Stars (Alcance de Estrelas)',
        description: 'Minijogo de alcance motor com detecção manual e feedback sonoro',
        category: 'GAMIFIED',
        targetJoint: 'Mãos / Punhos',
        active: true,
        createdAt: Date.now(),
      },
      {
        id: 'right_arm_raise',
        name: 'Elevação de Braço Direito',
        description: 'Elevação do membro superior direito acima da linha do ombro',
        category: 'UPPER_LIMB',
        targetJoint: 'Ombro Direito',
        minRomThreshold: 80,
        active: true,
        createdAt: Date.now(),
      },
      {
        id: 'left_arm_raise',
        name: 'Elevação de Braço Esquerdo',
        description: 'Elevação do membro superior esquerdo acima da linha do ombro',
        category: 'UPPER_LIMB',
        targetJoint: 'Ombro Esquerdo',
        minRomThreshold: 80,
        active: true,
        createdAt: Date.now(),
      },
      {
        id: 'both_arms_raise',
        name: 'Elevação Bilateral dos Braços',
        description: 'Elevação simultânea de ambos os membros superiores',
        category: 'FULL_BODY',
        targetJoint: 'Ombros Bilaterais',
        minRomThreshold: 75,
        active: true,
        createdAt: Date.now(),
      },
      {
        id: 'open_arms',
        name: 'Abdução Horizontal (Abrir Braços)',
        description: 'Abertura lateral dos braços promovendo expansão torácica e escápulo-umeral',
        category: 'POSTURE',
        targetJoint: 'Escápulas / Peitoral',
        active: true,
        createdAt: Date.now(),
      },
    ];

    for (const ex of defaults) {
      await this.saveExercise(ex);
    }
  }
}
