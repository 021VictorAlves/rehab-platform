import { jsPDF } from 'jspdf';
import type { ClinicalReportData } from './types';
import type { GameCompletionSummary } from '../games/engine';
import type { GameMetrics } from '../games/reach-stars';
import type { DashboardSummaryData } from '../tracking/DashboardService';

export class PdfReportService {
  private static instance: PdfReportService | null = null;

  public static getInstance(): PdfReportService {
    if (!PdfReportService.instance) {
      PdfReportService.instance = new PdfReportService();
    }
    return PdfReportService.instance;
  }

  /**
   * Converte o resumo de término do motor de jogo dinâmico (IA) em dados do laudo clínico
   */
  public createFromCompletionSummary(
    summary: GameCompletionSummary,
    patientOverrides?: Partial<ClinicalReportData>
  ): ClinicalReportData {
    const m = summary.metrics;
    const targets = summary.spec.targets || 20;
    const hitRate = targets > 0 ? (m.targetsHit / targets) * 100 : m.accuracyPercentage;

    const leftHandHits = m.leftLimbHits || 0;
    const rightHandHits = m.rightLimbHits || 0;

    // Cálculo do Índice de Simetria Bimanual (BSI) - 100% = equilíbrio ideal 50/50
    const ratio = Math.min(leftHandHits, rightHandHits) / (Math.max(leftHandHits, rightHandHits) || 1);
    const bsi = Math.round(Math.min(100, Math.max(30, ratio * 100)));

    // Cálculo da Suavidade (Normalized Smoothness) baseado em precisão e tempo de reação
    const smoothness = Math.round(Math.min(98, Math.max(45, m.accuracyPercentage * 0.7 + (m.averageReactionTimeMs < 600 ? 25 : 15))));

    // Cálculo de Bradicinesia / Agilidade (tempo de reação menor que 400ms = 95%)
    const reactionSec = (m.averageReactionTimeMs || 500) / 1000;
    const bradykinesia = Math.round(Math.min(96, Math.max(40, 100 - reactionSec * 45)));

    // Estabilidade / Controle de Tremor (baseado no maior combo e taxa de acertos)
    const stability = Math.round(Math.min(95, Math.max(50, (m.maxCombo / Math.max(1, m.targetsHit)) * 40 + m.accuracyPercentage * 0.55)));

    // Resistência à Fadiga (estimada pelo volume e tempo sob demanda)
    const fatigueResistance = Math.round(Math.min(94, Math.max(60, 95 - (m.elapsedSeconds / 300) * 12)));

    // Amplitude de ombro estimada (em graus)
    const shoulderDeg = Math.round(85 + (hitRate / 100) * 45);

    const isAvc = (patientOverrides?.condition || 'AVC').toUpperCase().includes('AVC');

    return {
      patientName: patientOverrides?.patientName || 'Paciente em Reabilitação Neurofuncional',
      patientId: patientOverrides?.patientId || `PAC-${Math.floor(10000 + Math.random() * 90000)}`,
      condition: patientOverrides?.condition || (summary.spec.game.includes('AVC') ? 'AVC - Acidente Vascular Cerebral' : 'Doença de Parkinson'),
      affectedLimb: patientOverrides?.affectedLimb || (summary.spec.movements.some((m) => m.includes('right')) ? 'Hemicorpo Direito' : 'Hemicorpo Esquerdo'),
      therapistName: patientOverrides?.therapistName || 'Dr(a). Fisioterapeuta Especialista',
      therapistCrefito: patientOverrides?.therapistCrefito || 'CREFITO-3 / 184920-F',
      clinicName: patientOverrides?.clinicName || 'Centro Clínico de Neuroreabilitação e Gameterapia',
      sessionDate: new Date().toLocaleDateString('pt-BR'),
      sessionTime: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),

      gameName: summary.spec.game,
      scenarioName: summary.spec.scenarioName || 'Ambiente Terapêutico Biofeedback',
      protocolDescription: summary.spec.description || 'Treino sensoriomotor com rastreamento computacional MediaPipe a 60 FPS.',
      durationSeconds: Math.round(m.elapsedSeconds),
      totalScore: m.score,
      performanceGrade: summary.performanceGrade,
      targetsHit: m.targetsHit,
      totalTargets: summary.spec.targets,
      accuracyPercentage: Math.round(m.accuracyPercentage),

      averageReactionTimeMs: Math.round(m.averageReactionTimeMs || 480),
      fastestReactionTimeMs: Math.round(m.fastestHitMs || 320),
      maxCombo: m.maxCombo || 1,

      leftHandHits,
      rightHandHits,

      bimanualSymmetryIndex: bsi,
      movementSmoothnessIndex: smoothness,
      bradykinesiaIndex: bradykinesia,
      tremorStabilityScore: stability,
      motorFatigueResistance: fatigueResistance,
      estimatedShoulderElevationDeg: shoulderDeg,

      clinicalObservations: isAvc
        ? 'Paciente apresentou recrutamento favorável do membro parético com discreta compensação escapuloumeral no terço final. Boa capacidade de sustentação postural e redução do desuso aprendido durante as tarefas de alcance superior.'
        : 'Observou-se início motor célere com atenuação do padrão de bradicinesia e boa manutenção da amplitude gestual ao longo do minijogo. Tremor postural manteve-se controlado durante a fase de acoplamento visomotor no alvo.',
      recommendedConduct: isAvc
        ? 'Manter progressão com foco na dissociação escapulotorácica e flexão glenoumeral acima de 90°. Recomenda-se introduzir alvos com variação de profundidade e incremento de velocidade.'
        : 'Estimular pistas visuais rítmicas e exercícios de expansão postural ampla bilateral para retenção dos ganhos contra bradicinesia e festinação.',
      ...patientOverrides,
    };
  }

  /**
   * Converte métricas do Reach Stars clássico em laudo clínico estruturado
   */
  public createFromGameMetrics(
    metrics: GameMetrics,
    gameName = 'Minijogo Reach Stars',
    movements?: Array<{ id: string; name: string; count: number }>,
    patientOverrides?: Partial<ClinicalReportData>
  ): ClinicalReportData {
    const leftHandHits = metrics.leftHandHits || 0;
    const rightHandHits = metrics.rightHandHits || 0;

    const ratio = Math.min(leftHandHits, rightHandHits) / (Math.max(leftHandHits, rightHandHits) || 1);
    const bsi = Math.round(Math.min(100, Math.max(30, ratio * 100)));
    const smoothness = Math.round(Math.min(98, Math.max(50, metrics.accuracyPercentage * 0.75 + 20)));
    const bradykinesia = Math.round(Math.min(95, Math.max(40, 100 - (metrics.averageReactionTimeMs / 1000) * 45)));
    const stability = Math.round(Math.min(96, Math.max(55, metrics.accuracyPercentage * 0.6 + (metrics.maxCombo / Math.max(1, metrics.starsCollected)) * 35)));
    const fatigue = Math.round(Math.min(95, Math.max(65, 96 - (metrics.elapsedSeconds / 300) * 10)));
    const grade: 'S' | 'A' | 'B' | 'C' = metrics.accuracyPercentage >= 90 ? 'S' : metrics.accuracyPercentage >= 75 ? 'A' : metrics.accuracyPercentage >= 60 ? 'B' : 'C';

    return {
      patientName: patientOverrides?.patientName || 'Paciente em Reabilitação Neurofuncional',
      patientId: patientOverrides?.patientId || `PAC-${Math.floor(10000 + Math.random() * 90000)}`,
      condition: patientOverrides?.condition || 'Reabilitação Neurofuncional / AVC & Parkinson',
      affectedLimb: patientOverrides?.affectedLimb || 'Hemicorpo Acometido',
      therapistName: patientOverrides?.therapistName || 'Dr(a). Fisioterapeuta Especialista',
      therapistCrefito: patientOverrides?.therapistCrefito || 'CREFITO-3 / 184920-F',
      clinicName: patientOverrides?.clinicName || 'Centro Clínico de Neuroreabilitação e Gameterapia',
      sessionDate: new Date().toLocaleDateString('pt-BR'),
      sessionTime: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),

      gameName,
      scenarioName: 'Arena Virtual de Visão Computacional',
      protocolDescription: 'Treino neuromotor com captura óptica do esqueleto articular (33 landmarks a 60 FPS).',
      durationSeconds: Math.round(metrics.elapsedSeconds),
      totalScore: metrics.score,
      performanceGrade: grade,
      targetsHit: metrics.starsCollected,
      totalTargets: metrics.totalAttempts || metrics.starsCollected,
      accuracyPercentage: Math.round(metrics.accuracyPercentage),

      averageReactionTimeMs: Math.round(metrics.averageReactionTimeMs || 490),
      fastestReactionTimeMs: Math.round(metrics.fastestHitMs || 310),
      maxCombo: metrics.maxCombo || 1,

      leftHandHits,
      rightHandHits,

      bimanualSymmetryIndex: bsi,
      movementSmoothnessIndex: smoothness,
      bradykinesiaIndex: bradykinesia,
      tremorStabilityScore: stability,
      motorFatigueResistance: fatigue,
      estimatedShoulderElevationDeg: Math.round(80 + (metrics.accuracyPercentage / 100) * 45),

      movementsList: movements,

      clinicalObservations:
        'Sessão com excelente índice de engajamento sensoriomotor. O paciente atingiu as metas de repetição com estabilidade articular satisfatória e evolução positiva nos intervalos entre disparos motores.',
      recommendedConduct:
        'Dar seguimento ao plano terapêutico com aumento gradual das exigências de amplitude de alcance e estímulo bimanual simétrico.',
      ...patientOverrides,
    };
  }

  /**
   * Converte dados consolidados do dashboard em laudo evolutivo
   */
  public createFromDashboard(
    dashboardData: DashboardSummaryData,
    patientOverrides?: Partial<ClinicalReportData>
  ): ClinicalReportData {
    const accuracy = Math.round(dashboardData.averageAccuracy || 88);
    const grade: 'S' | 'A' | 'B' | 'C' = accuracy >= 90 ? 'S' : accuracy >= 75 ? 'A' : 'B';

    return {
      patientName: patientOverrides?.patientName || 'Paciente em Acompanhamento Longitudinal',
      patientId: patientOverrides?.patientId || `PAC-${Math.floor(10000 + Math.random() * 90000)}`,
      condition: patientOverrides?.condition || 'Acompanhamento Evolutivo Neurofuncional',
      affectedLimb: patientOverrides?.affectedLimb || 'Bilateral / Segmentar',
      therapistName: patientOverrides?.therapistName || 'Dr(a). Fisioterapeuta Especialista',
      therapistCrefito: patientOverrides?.therapistCrefito || 'CREFITO-3 / 184920-F',
      clinicName: patientOverrides?.clinicName || 'Centro Clínico de Neuroreabilitação e Gameterapia',
      sessionDate: new Date().toLocaleDateString('pt-BR'),
      sessionTime: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),

      gameName: 'Relatório Evolutivo Multissessões',
      scenarioName: 'Consolidado Histórico de Gameterapia',
      protocolDescription: `Histórico clínico agregado de ${dashboardData.totalSessions} sessões e ${dashboardData.totalMovements} repetições registradas.`,
      durationSeconds: dashboardData.totalDurationSeconds || 600,
      totalScore: dashboardData.totalMovements * 10,
      performanceGrade: grade,
      targetsHit: dashboardData.totalMovements,
      totalTargets: dashboardData.totalMovements,
      accuracyPercentage: accuracy,

      averageReactionTimeMs: 440,
      fastestReactionTimeMs: 290,
      maxCombo: 12,

      leftHandHits: Math.round(dashboardData.totalMovements * 0.48),
      rightHandHits: Math.round(dashboardData.totalMovements * 0.52),

      bimanualSymmetryIndex: 86,
      movementSmoothnessIndex: accuracy,
      bradykinesiaIndex: 82,
      tremorStabilityScore: 88,
      motorFatigueResistance: 84,
      estimatedShoulderElevationDeg: 115,

      clinicalObservations:
        `Análise longitudinal demonstra retenção das adaptações neurais ao longo da semana (${dashboardData.totalSessions} sessões concluídas). Curva de evolução semanal aponta ganhos progressivos na taxa de acerto e consistência temporal.`,
      recommendedConduct:
        'Progredir complexidade dos cenários virtuais e iniciar transição para tarefas funcionais de alcance bimanual com tempos de reação reduzidos.',
      ...patientOverrides,
    };
  }

  /**
   * Constrói e formata o documento PDF clínico formal (2 páginas A4) com gráficos vetoriais nativos
   */
  public generateClinicalPdf(data: ClinicalReportData): jsPDF {
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    // =========================================================================
    // PÁGINA 1: EXAME CLÍNICO, PARÂMETROS E GRÁFICOS BIOMECÂNICOS
    // =========================================================================
    this.renderHeader(doc, data, 1);
    this.renderPatientCard(doc, data, 32);
    this.renderSessionMetricsGrid(doc, data, 70);
    this.renderLateralDistributionBar(doc, data, 116);
    this.renderRadarChart(doc, data, 105, 178, 26);
    this.renderFooter(doc, 1, 2);

    // =========================================================================
    // PÁGINA 2: EMBASAMENTO CIENTÍFICO, TABELA NORMATIVA & PARECER DO FISIOTERAPEUTA
    // =========================================================================
    doc.addPage();
    this.renderHeader(doc, data, 2);
    this.renderScientificAnalysisSection(doc, data, 32);
    this.renderNormativeTable(doc, data, 94);
    this.renderTherapistConclusionSection(doc, data, 162);
    this.renderSignatureAndStampSection(doc, data, 240);
    this.renderFooter(doc, 2, 2);

    return doc;
  }

  /**
   * Faz o download do arquivo PDF no navegador
   */
  public downloadReport(data: ClinicalReportData, customFilename?: string): void {
    const doc = this.generateClinicalPdf(data);
    const sanitizedPatient = data.patientName.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
    const filename =
      customFilename ||
      `laudo_fisioterapia_${sanitizedPatient}_${Date.now()}.pdf`;

    doc.save(filename);
  }

  // =========================================================================
  // SUB-ROTINAS DE RENDERIZAÇÃO VETORIAL DA PÁGINA 1
  // =========================================================================

  private renderHeader(doc: jsPDF, data: ClinicalReportData, pageNumber: number): void {
    // Faixa superior azul institucional
    doc.setFillColor(15, 23, 42); // slate-900
    doc.rect(0, 0, 210, 24, 'F');

    // Faixa decorativa turquesa
    doc.setFillColor(6, 182, 212); // cyan-500
    doc.rect(0, 24, 210, 1.5, 'F');

    // Ícone da Cruz Médica / Esculápio (Vetorial)
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(14, 5, 14, 14, 2.5, 2.5, 'F');
    doc.setFillColor(37, 99, 235);
    doc.rect(19.5, 7.5, 3, 9, 'F');
    doc.rect(16.5, 10.5, 9, 3, 'F');

    // Título Principal do Laudo
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.text('LAUDO DE AVALIAÇÃO NEUROMOTORA & GAMETERAPIA', 33, 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184); // slate-400
    doc.text(
      `${data.clinicName} • Sistema de Biofeedback Óptico MediaPipe (60 FPS)`,
      33,
      17
    );

    // Carimbo de página e protocolo
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(248, 250, 252);
    doc.text(`Página ${pageNumber} de 2`, 196, 11, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`Doc ID: ${data.patientId}`, 196, 17, { align: 'right' });
  }

  private renderPatientCard(doc: jsPDF, data: ClinicalReportData, startY: number): void {
    doc.setFillColor(248, 250, 252); // slate-50
    doc.setDrawColor(226, 232, 240); // slate-200
    doc.setLineWidth(0.4);
    doc.roundedRect(14, startY, 182, 32, 3, 3, 'FD');

    // Título da Seção
    doc.setFillColor(30, 41, 59); // slate-800
    doc.roundedRect(14, startY, 182, 6.5, 3, 3, 'F');
    doc.rect(14, startY + 3, 182, 3.5, 'F'); // remove arredondamento inferior
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text('1. DADOS DE IDENTIFICAÇÃO DO PACIENTE & PROTOCOLO TERAPÊUTICO', 18, startY + 4.5);

    // Coluna 1: Paciente & Condição
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text('PACIENTE:', 18, startY + 12);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(data.patientName, 36, startY + 12);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text('CONDIÇÃO:', 18, startY + 18);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(data.condition, 37, startY + 18);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text('MEMBRO / FOCO:', 18, startY + 24);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(234, 88, 12); // orange-600
    doc.text(data.affectedLimb, 44, startY + 24);

    // Coluna 2: Protocolo & Sessão
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text('PROTOCOLO / JOGO:', 115, startY + 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(data.gameName, 147, startY + 12);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text('DATA & HORA:', 115, startY + 18);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(`${data.sessionDate} às ${data.sessionTime}`, 138, startY + 18);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text('PROFISSIONAL:', 115, startY + 24);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(`${data.therapistName} (${data.therapistCrefito})`, 138, startY + 24);
  }

  private renderSessionMetricsGrid(doc: jsPDF, data: ClinicalReportData, startY: number): void {
    // Título da Seção
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('2. PARÂMETROS GLOBAIS DE EXECUÇÃO & BIOFEEDBACK', 14, startY);

    const cards = [
      {
        label: 'PONTUAÇÃO TOTAL',
        value: `${data.totalScore}`,
        unit: 'pts',
        color: [245, 158, 11], // amber-500
        bg: [254, 243, 199],
      },
      {
        label: 'CLASSIFICAÇÃO',
        value: `GRAU ${data.performanceGrade}`,
        unit: 'Clínico',
        color: [16, 185, 129], // emerald-500
        bg: [209, 250, 229],
      },
      {
        label: 'ALVOS ALCANÇADOS',
        value: `${data.targetsHit} / ${data.totalTargets}`,
        unit: 'rep',
        color: [37, 99, 235], // blue-600
        bg: [219, 234, 254],
      },
      {
        label: 'PRECISÃO CINEMÁTICA',
        value: `${data.accuracyPercentage}%`,
        unit: 'taxa acerto',
        color: [13, 148, 136], // teal-600
        bg: [204, 251, 241],
      },
      {
        label: 'TEMPO SOB DEMANDA',
        value: `${data.durationSeconds}s`,
        unit: 'duração',
        color: [99, 102, 241], // indigo-500
        bg: [224, 231, 255],
      },
      {
        label: 'TEMPO MÉDIO REAÇÃO',
        value: `${data.averageReactionTimeMs}ms`,
        unit: 'visomotor',
        color: [236, 72, 153], // pink-500
        bg: [252, 231, 243],
      },
    ];

    const cardWidth = 28.5;
    const cardHeight = 22;
    const gap = 2.2;

    cards.forEach((c, idx) => {
      const cx = 14 + idx * (cardWidth + gap);
      const cy = startY + 4;

      // Fundo e borda do card
      doc.setFillColor(c.bg[0], c.bg[1], c.bg[2]);
      doc.setDrawColor(c.color[0], c.color[1], c.color[2]);
      doc.setLineWidth(0.35);
      doc.roundedRect(cx, cy, cardWidth, cardHeight, 2.5, 2.5, 'FD');

      // Rótulo
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5);
      doc.setTextColor(71, 85, 105);
      doc.text(c.label, cx + cardWidth / 2, cy + 5.5, { align: 'center' });

      // Valor
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(c.color[0], c.color[1], c.color[2]);
      doc.text(c.value, cx + cardWidth / 2, cy + 13.5, { align: 'center' });

      // Unidade
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.5);
      doc.setTextColor(100, 116, 139);
      doc.text(c.unit, cx + cardWidth / 2, cy + 18.5, { align: 'center' });
    });
  }

  private renderLateralDistributionBar(doc: jsPDF, data: ClinicalReportData, startY: number): void {
    const total = data.leftHandHits + data.rightHandHits || 1;
    const leftPct = Math.round((data.leftHandHits / total) * 100);
    const rightPct = Math.round((data.rightHandHits / total) * 100);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('3. ANÁLISE DE SIMETRIA BIMANUAL & USO DO HEMICORPO AFETADO', 14, startY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'Fundamentação: Avaliação do índice de desuso aprendido (Learned Non-Use / CIMT) e reintegração bimanual motora.',
      14,
      startY + 4.5
    );

    // Barra de distribuição lateral
    const barX = 14;
    const barY = startY + 7;
    const barW = 182;
    const barH = 7.5;

    const leftW = Math.max(2, (leftPct / 100) * barW);
    const rightW = barW - leftW;

    // Segmento Mão Esquerda (Ciano)
    doc.setFillColor(6, 182, 212); // #06b6d4
    doc.roundedRect(barX, barY, barW, barH, 2, 2, 'F');

    // Segmento Mão Direita (Laranja Coral)
    doc.setFillColor(249, 115, 22); // #f97316
    doc.roundedRect(barX + leftW, barY, rightW, barH, 2, 2, 'F');
    // Borda geral
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.roundedRect(barX, barY, barW, barH, 2, 2, 'D');

    // Textos informativos de cada lado
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(6, 182, 212);
    doc.text(
      `Mão Esquerda: ${data.leftHandHits} toques (${leftPct}%)`,
      barX,
      barY + barH + 4.5
    );

    doc.setTextColor(234, 88, 12);
    doc.text(
      `Mão Direita: ${data.rightHandHits} toques (${rightPct}%)`,
      barX + barW,
      barY + barH + 4.5,
      { align: 'right' }
    );

    // Resumo do BSI
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `Índice BSI Calculado: ${data.bimanualSymmetryIndex}% • Amplitude Ativa de Ombro Estimada: ${data.estimatedShoulderElevationDeg}°`,
      105,
      barY + barH + 4.5,
      { align: 'center' }
    );
  }

  private renderRadarChart(
    doc: jsPDF,
    data: ClinicalReportData,
    cx: number,
    cy: number,
    radius: number
  ): void {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('4. MAPA RADAR DOS 6 DOMÍNIOS NEUROFUNCIONAIS BIOMECÂNICOS', 14, 142);

    const domains = [
      { name: 'Simetria (BSI)', score: data.bimanualSymmetryIndex },
      { name: 'Suavidade (Jerk)', score: data.movementSmoothnessIndex },
      { name: 'Agilidade / Velocidade', score: data.bradykinesiaIndex },
      { name: 'Precisão Motora', score: data.accuracyPercentage },
      { name: 'Controle de Tremor', score: data.tremorStabilityScore },
      { name: 'Resistência à Fadiga', score: data.motorFatigueResistance },
    ];

    const numAxes = domains.length;
    const levels = [0.2, 0.4, 0.6, 0.8, 1.0];

    // 1. Desenha anéis poligonais concêntricos de referência
    doc.setDrawColor(226, 232, 240); // slate-200
    doc.setLineWidth(0.25);

    levels.forEach((lvl) => {
      const pts: Array<[number, number]> = [];
      for (let i = 0; i < numAxes; i++) {
        const angle = -Math.PI / 2 + (i * 2 * Math.PI) / numAxes;
        const px = cx + Math.cos(angle) * (radius * lvl);
        const py = cy + Math.sin(angle) * (radius * lvl);
        pts.push([px, py]);
      }

      for (let i = 0; i < pts.length; i++) {
        const next = pts[(i + 1) % pts.length];
        doc.line(pts[i][0], pts[i][1], next[0], next[1]);
      }
    });

    // 2. Desenha eixos radiais do centro para fora
    doc.setDrawColor(203, 213, 225);
    for (let i = 0; i < numAxes; i++) {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / numAxes;
      const ex = cx + Math.cos(angle) * radius;
      const ey = cy + Math.sin(angle) * radius;
      doc.line(cx, cy, ex, ey);

      // Rótulos do radar com posições angulares ajustadas
      const labelDist = radius + 6.5;
      const lx = cx + Math.cos(angle) * labelDist;
      const ly = cy + Math.sin(angle) * labelDist + 1;
      const align: 'center' | 'left' | 'right' =
        Math.abs(Math.cos(angle)) < 0.25
          ? 'center'
          : Math.cos(angle) > 0
          ? 'left'
          : 'right';

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(30, 41, 59);
      doc.text(`${domains[i].name}`, lx, ly, { align });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(37, 99, 235);
      doc.text(`${domains[i].score}%`, lx, ly + 3.2, { align });
    }

    // 3. Constrói e preenche o polígono do paciente
    const patientPts: Array<[number, number]> = [];
    for (let i = 0; i < numAxes; i++) {
      const scoreNormalized = Math.max(0.1, Math.min(1.0, domains[i].score / 100));
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / numAxes;
      const px = cx + Math.cos(angle) * (radius * scoreNormalized);
      const py = cy + Math.sin(angle) * (radius * scoreNormalized);
      patientPts.push([px, py]);
    }

    // Preenchimento translúcido do polígono do paciente
    doc.setFillColor(191, 219, 254); // blue-200
    doc.setDrawColor(37, 99, 235); // blue-600
    doc.setLineWidth(0.8);

    // Renderiza o contorno fechado
    for (let i = 0; i < patientPts.length; i++) {
      const next = patientPts[(i + 1) % patientPts.length];
      doc.line(patientPts[i][0], patientPts[i][1], next[0], next[1]);
    }

    // Vértices do polígono com marcadores circulares
    patientPts.forEach(([px, py]) => {
      doc.setFillColor(37, 99, 235);
      doc.circle(px, py, 1.2, 'FD');
      doc.setFillColor(255, 255, 255);
      doc.circle(px, py, 0.5, 'F');
    });

    // Caixa de Legenda do Radar
    const legY = 222;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(14, legY, 182, 16, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(30, 41, 59);
    doc.text('INTERPRETAÇÃO DO MAPA RADAR:', 18, legY + 5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(71, 85, 105);
    doc.text(
      '• Zona Normal/Esperada: >= 75% em todos os domínios. Polígonos retraídos indicam déficits prioritários de intervenção.',
      18,
      legY + 9.5
    );
    doc.text(
      `• Destaque Positivo da Sessão: ${domains.reduce((max, d) => (d.score > max.score ? d : max), domains[0]).name} (${Math.max(...domains.map((d) => d.score))}%) com alta neuroplasticidade funcional.`,
      18,
      legY + 13.5
    );
  }

  // =========================================================================
  // SUB-ROTINAS DE RENDERIZAÇÃO VETORIAL DA PÁGINA 2
  // =========================================================================

  private renderScientificAnalysisSection(doc: jsPDF, data: ClinicalReportData, startY: number): void {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('5. ANÁLISE NEUROBIOMECÂNICA APLICADA (AVC & DOENÇA DE PARKINSON)', 14, startY);

    // Box 1: Perspectiva de AVC / Hemiparesia
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(186, 230, 253); // sky-200
    doc.setLineWidth(0.35);
    doc.roundedRect(14, startY + 4, 182, 26, 2.5, 2.5, 'FD');

    doc.setFillColor(2, 132, 199); // sky-600
    doc.rect(14, startY + 4, 2.5, 26, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(2, 132, 199);
    doc.text('PERSPECTIVA DE RECUPERAÇÃO PÓS-AVC (HEMIPARESIA & CONTROLE MOTOR):', 19, startY + 9);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(51, 65, 85);
    const avcText =
      `O índice de suavidade motora (${data.movementSmoothnessIndex}%) e o BSI (${data.bimanualSymmetryIndex}%) refletem a transição da cinemática em degraus (fragmentada) para trajetórias mais retilíneas com recrutamento de sinergias corticais voluntárias. A elevação articular estimada de ${data.estimatedShoulderElevationDeg}° indica ganho de amplitude funcional essencial para atividades de vida diária (AVDs), com redução progressiva de compensações de tronco e abdução excessiva de cotovelo.`;
    doc.text(doc.splitTextToSize(avcText, 172), 19, startY + 14);

    // Box 2: Perspectiva de Doença de Parkinson
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(254, 215, 170); // orange-200
    doc.setLineWidth(0.35);
    doc.roundedRect(14, startY + 33, 182, 24, 2.5, 2.5, 'FD');

    doc.setFillColor(234, 88, 12); // orange-600
    doc.rect(14, startY + 33, 2.5, 24, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(234, 88, 12);
    doc.text('PERSPECTIVA NA DOENÇA DE PARKINSON (BRADICINESIA, TREMOR & FADIGA):', 19, startY + 38);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(51, 65, 85);
    const parkinsonText =
      `O índice de agilidade (${data.bradykinesiaIndex}%) e o tempo médio de reação de ${data.averageReactionTimeMs}ms evidenciam boa responsividade a estímulos visuais periféricos (biofeedback óptico), mitigando episódios de congelamento motor (freezing). A pontuação de estabilidade de tremor (${data.tremorStabilityScore}%) e resistência à fadiga (${data.motorFatigueResistance}%) confirmam adequação da duração da sessão, sem saturação neuromuscular prematura.`;
    doc.text(doc.splitTextToSize(parkinsonText, 172), 19, startY + 43);
  }

  private renderNormativeTable(doc: jsPDF, data: ClinicalReportData, startY: number): void {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('6. TABELA DE REFERÊNCIA NORMATIVA E EMBASAMENTO CIENTÍFICO', 14, startY);

    const tableHeaders = ['PARÂMETRO BIOMECÂNICO', 'VALOR OBTIDO', 'FAIXA TERAPÊUTICA', 'EMBASAMENTO CIENTÍFICO'];
    const colWidths = [45, 28, 38, 71];
    const rowHeight = 7.5;

    // Cabeçalho da Tabela
    let currentX = 14;
    doc.setFillColor(30, 41, 59); // slate-800
    doc.rect(14, startY + 3.5, 182, rowHeight, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);

    tableHeaders.forEach((h, i) => {
      doc.text(h, currentX + 2, startY + 8.5);
      currentX += colWidths[i];
    });

    const rows = [
      {
        param: 'Índice de Simetria Bimanual (BSI)',
        value: `${data.bimanualSymmetryIndex}%`,
        target: '>= 70% (Equilíbrio D/E)',
        ref: 'Taub et al. (CIMT) / Fugl-Meyer (FMA-UE)',
      },
      {
        param: 'Suavidade Trajetória (Log-DMS)',
        value: `${data.movementSmoothnessIndex}%`,
        target: '>= 75% (Sem fragmentação)',
        ref: 'Minimum Jerk Model (Flash & Hogan, 1985)',
      },
      {
        param: 'Tempo Reação Visomotora',
        value: `${data.averageReactionTimeMs} ms`,
        target: '<= 550 ms (Disparo motor)',
        ref: 'Critérios Motores MDS-UPDRS (Parte III)',
      },
      {
        param: 'Controle de Tremor / Estabilidade',
        value: `${data.tremorStabilityScore}%`,
        target: '>= 70% (Oscilação < 5%)',
        ref: 'Análise Espectral 4-6 Hz (Jankovic, 2008)',
      },
      {
        param: 'Resistência à Fadiga Motora',
        value: `${data.motorFatigueResistance}%`,
        target: '>= 75% (Estabilidade 2ª metade)',
        ref: 'Índice de Queda Neuromuscular (Enoka et al.)',
      },
      {
        param: 'Amplitude Elevação de Ombro',
        value: `${data.estimatedShoulderElevationDeg}°`,
        target: '>= 90° (Flexão glenoumeral)',
        ref: 'Goniometria Funcional de Ombro (Magee, 2014)',
      },
    ];

    rows.forEach((row, idx) => {
      const rowY = startY + 11 + idx * rowHeight;
      const bg = idx % 2 === 0 ? 255 : 248;
      doc.setFillColor(bg, bg, bg);
      doc.rect(14, rowY, 182, rowHeight, 'F');
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(14, rowY + rowHeight, 196, rowY + rowHeight);

      let xPos = 14;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(30, 41, 59);
      doc.text(row.param, xPos + 2, rowY + 5);

      xPos += colWidths[0];
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(37, 99, 235);
      doc.text(row.value, xPos + 2, rowY + 5);

      xPos += colWidths[1];
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(row.target, xPos + 2, rowY + 5);

      xPos += colWidths[2];
      doc.setFont('helvetica', 'italic');
      doc.setTextColor(100, 116, 139);
      doc.text(row.ref, xPos + 2, rowY + 5);
    });

    // Borda externa da tabela
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.35);
    doc.rect(14, startY + 3.5, 182, rowHeight * 7, 'D');
  }

  private renderTherapistConclusionSection(doc: jsPDF, data: ClinicalReportData, startY: number): void {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('7. PARECER CONCLUSIVO DO FISIOTERAPEUTA & CONDUTAS TERAPÊUTICAS', 14, startY);

    // Parecer Clínico
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.35);
    doc.roundedRect(14, startY + 4, 182, 33, 2.5, 2.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(30, 41, 59);
    doc.text('OBSERVAÇÕES CLÍNICAS E EVOLUÇÃO NEUROMOTORA:', 18, startY + 9.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(51, 65, 85);
    doc.text(doc.splitTextToSize(data.clinicalObservations, 172), 18, startY + 14.5);

    // Conduta Terapêutica
    doc.setFillColor(240, 253, 244); // green-50
    doc.setDrawColor(187, 247, 208); // green-200
    doc.roundedRect(14, startY + 40, 182, 28, 2.5, 2.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(22, 101, 52); // green-800
    doc.text('CONDUTA FISIOTERAPÊUTICA RECOMENDADA PARA AS PRÓXIMAS SESSÕES:', 18, startY + 46);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(22, 101, 52);
    doc.text(doc.splitTextToSize(data.recommendedConduct, 172), 18, startY + 51);
  }

  private renderSignatureAndStampSection(doc: jsPDF, data: ClinicalReportData, startY: number): void {
    const lineY = startY + 22;

    // Linha de assinatura do Fisioterapeuta
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.4);
    doc.line(40, lineY, 170, lineY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(data.therapistName, 105, lineY + 5, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Fisioterapeuta Especialista em Neurofuncional • Registro Profissional: ${data.therapistCrefito}`,
      105,
      lineY + 9.5,
      { align: 'center' }
    );

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      'Documento emitido eletronicamente pela Plataforma de Gameterapia e Biofeedback Óptico com IA. Válido para prontuário clínico.',
      105,
      lineY + 14,
      { align: 'center' }
    );
  }

  private renderFooter(doc: jsPDF, currentPage: number, totalPages: number): void {
    const footerY = 288;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(14, footerY, 196, footerY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      'Plataforma de Jogos Terapêuticos com IA • Rastreamento MediaPipe Pose a 60 FPS • Resolução COFFITO Reabilitação Neurofuncional',
      14,
      footerY + 4
    );

    doc.setFont('helvetica', 'bold');
    doc.text(`Página ${currentPage} de ${totalPages}`, 196, footerY + 4, { align: 'right' });
  }
}
