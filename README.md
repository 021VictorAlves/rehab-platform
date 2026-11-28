# 🧠 RehabPlatform - Plataforma de Gameterapia e Reabilitação Motora

> **Plataforma 100% de Código Aberto (Open Source) para Gameterapia e Neuroreabilitação Motora voltada a pacientes pós-AVC, com Doença de Parkinson e patologias neurodegenerativas.**

---

## 📋 Visão Geral

O **RehabPlatform** é uma aplicação web desenvolvida para democratizar o acesso à gameterapia na fisioterapia e terapia ocupacional. Inspirado em sistemas de referência com sensores dedicados (como Leap Motion, MindMotion GO e projetores interativos), o projeto elimina a necessidade de hardwares proprietários caros, utilizando apenas uma **webcam convencional** ou a **câmera de um smartphone**.

A plataforma funciona **100% offline-first no navegador** (via WebAssembly local e IndexedDB), garantindo zero custo de licença, privacidade LGPD e execução fluida em computadores modestos ou celulares.

---

## ✨ Principais Funcionalidades

### 🎮 1. Catálogo Clínico com 14 Jogos Terapêuticos & Estúdio Criador
Cada protocolo do catálogo possui um **Fundo Virtual exclusivo estilo Teams** (`public/backgrounds/*.svg` com segmentação corporal em tempo real, desfoque ou modo mesclado) e suporte ao **Estúdio de Gameterapia** e geração por JSON:
- **Futebol & Projetor**:
  - *Futebol Terapêutico: Defesa do Goleiro* e *Torneio de Pênaltis*, com seletor de **Bola Parada** ou **Bola em Movimento** (trajetória parabólica, luvas/chute ao gol e animações visuais).
  - *Futebol Terapêutico: Chute a Gol* (membros inferiores, flexão de quadril/joelho e equilíbrio unipodal).
- **Membros Superiores, AVC & Coordenação**:
  - Alcance unilateral/alternado (*Pomar da Natureza D/E*, *Estação Orbital Cósmica*, *Caverna dos Cristais*, *Fundo do Mar*, *Jardim das Borboletas*, *Treino Neuro-Rápido 60s*, *Pôr do Sol Zen*).
  - **Isometria Zen (`hold`)**: sustentação isométrica de ~2s dentro do alvo para estabilização glenoumeral.
  - **Constelação em Trajeto (`trace`)**: ligação sequencial guiada por 3 marcos espaciais (*Path Tracing*).
- **Cognitivo-Motor & Parkinson (`go_nogo`)**:
  - **Semáforo Cognitivo**: dupla tarefa Go / No-Go com alvos inibitórios vermelhos para controle de impulso.

### 🖐️ 2. Módulo Fino de Mãos e Dedos (`/hand-rehab` — 21 Landmarks)
- Rastreamento estilo **Leap Motion** via `MediaPipe HandLandmarker` offline-first (`public/models/hand_landmarker.task`):
  - **Pinça de Precisão** (polegar-indicador invariante à escala).
  - **Abrir e Fechar Mão** (amplitude global anti-espasticidade).
  - **Piano / Oposição de 4 Dedos** com síntese musical em Web Audio.
  - Medição em tempo real de pinça (%), abertura global (%) e ângulo de prono-supinação do punho (°).

### 📐 3. Calibração de Lateralidade, ADM (15s), Regra Anti-Burst & DDA
- **Validação & Calibração de Mãos (D/E)**: detecção automática de espelhamento, trava estrita de lateralidade (impede pontuar com a mão errada), guarda contra mão fantasma e proteção anti-burst (carência pós-spawn, trava anti-camping e confirmação multi-frame).
- **Regra de Mão Única**: exercícios unilaterais nunca exigem manter a outra mão levantada na tela.
- **Calibração Ativa da ADM (15s)**: mapeia o envelope confortável e indolor do paciente por lado (direito/esquerdo) para posicionar alvos dentro da sua amplitude segura.
- **Dificuldade Adaptativa em Tempo Real (DDA Auto/Fixo)**: ajusta tamanho, dispersão e velocidade dos alvos conforme o desempenho motor do paciente.
- **Alerta de Tronco ao Vivo & Comandos de Voz (PT-BR)**: aviso postural suave quando há inclinação lateral sustentada (> 14°), contagem regressiva 3-2-1 e modo Tela Cheia para TV/projetores.

### 📊 4. Telemetria Biomecânica 3D, Mapa de Calor 4×4, LGPD & Laudo PDF
- Cinemática real via **3D `worldLandmarks`** (elevação de ombro, flexão de joelho, velocidade angular, suavidade de trajetória, tremor pré-filtro, resistência à fadiga e compensação de tronco).
- **Mapa de Calor Espacial de Alcance (4×4)**: cobertura anatômica por quadrante com acertos, precisão e tempo médio de reação no Dashboard e no Laudo PDF.
- **Perfis Locais de Pacientes (LGPD)**: isolamento de métricas por paciente, sanitização de mídia/CSV e exclusão granular.
- **Laudo Clínico Oficial em PDF (2 páginas A4)**: mapa radar dos 6 domínios neurofuncionais, grade espacial 4×4 vetorial, tabela normativa científica e identificação configurável do fisioterapeuta.

---

## 🛠️ Tecnologias Utilizadas

- **Interface & Lógica:** [React 19](https://react.dev/), [TypeScript](https://www.typescriptlang.org/)
- **Build & Dev Server:** [Vite 8](https://vite.dev/) + `@vitejs/plugin-basic-ssl` (HTTPS local)
- **Estilização & Gráficos:** [Tailwind CSS v4](https://tailwindcss.com/), [Lucide React](https://lucide.dev/), [Recharts](https://recharts.org/)
- **Visão Computacional (Offline-First):** [Google MediaPipe Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) (`PoseLandmarker` 33 pts + segmentação & `HandLandmarker` 21 pts via WASM local)
- **Persistência Local:** IndexedDB nativo (`DatabaseService`) e `localStorage` por paciente
- **Geração de Laudos Clínicos:** [jsPDF](https://github.com/parallax/jsPDF) (renderização vetorial nativa com importação dinâmica)
- **Testes Automatizados & Lint:** [Vitest](https://vitest.dev/) (19 suítes / 122 testes) e [Oxlint](https://oxc.rs/)

---

## 🚀 Como Executar o Projeto

### Pré-requisitos
- [Node.js](https://nodejs.org/) (versão 18 ou superior)
- Git instalado

### 1. Clonar o repositório
```bash
git clone https://github.com/021VictorAlves/rehab-platform.git
cd rehab-platform
```

### 2. Instalar as dependências
```bash
npm install
```

### 3. Iniciar o servidor de desenvolvimento
```bash
npm run dev
```
Acesse no computador em `http://localhost:5173/`.

### 4. Executar Testes, Lint e Build de Produção
```bash
npx vitest run
npx oxlint --quiet src
npm run build
```

---

## 📱 Acesso via Smartphone ou TV na Rede Wi-Fi (HTTPS Local)

Navegadores móveis exigem contexto seguro (HTTPS) para liberar a webcam por IP na rede Wi-Fi. Utilize o comando HTTPS já configurado no projeto:

```bash
npm run dev:https
```

Depois, abra `https://<seu-ip-local>:5173/` no navegador do celular e aceite o certificado de desenvolvimento local.

---

## 📂 Estrutura de Pastas

```text
rehab-platform/
├── public/
│   ├── backgrounds/        # 14+ cenários SVG temáticos exclusivos estilo Fundo Virtual
│   ├── models/             # Modelos locais pose_landmarker_lite.task e hand_landmarker.task
│   └── wasm/               # Binários WebAssembly offline do MediaPipe
├── src/
│   ├── components/
│   │   ├── ai/             # Modais de prescrição clínica
│   │   ├── common/         # Acessibilidade de modais (useAccessibleModal)
│   │   ├── dashboard/      # Mapa de Calor Espacial 4x4 (ReachHeatmapCard)
│   │   ├── game/           # Arena HUD, calibração de lateralidade, ADM 15s e conclusão
│   │   ├── games/          # Catálogo, Estúdio Criador e controles de Futebol
│   │   ├── hand/           # Serviço HandLandmarker (21 landmarks)
│   │   ├── patients/       # Gestão de pacientes local e consentimento LGPD
│   │   ├── pose/           # Serviço PoseLandmarker, filtro One-Euro e canvas
│   │   ├── reports/        # Prévia do Laudo Clínico PDF
│   │   └── webcam/         # Captura WebRTC + Fundo Virtual em tempo real
│   ├── core/
│   │   ├── ai/             # Gerador de protocolos terapêuticos
│   │   ├── audio/          # VoiceCoachService (comandos de voz PT-BR)
│   │   ├── database/       # Banco local IndexedDB e exportação JSON
│   │   ├── games/          # Catálogo (14 jogos), ReachStars, motor dinâmico, DDA e física da bola
│   │   ├── hand/           # Cinemática 21 pts (pinça, abertura, piano e prono-supinação)
│   │   ├── motion/         # LateralidadeService, RomCalibrationService e MotionDetector
│   │   ├── patients/       # PatientProfileService (isolamento LGPD)
│   │   ├── reports/        # PdfReportService (PDF vetorial A4 com radar e heatmap)
│   │   ├── security/       # Sanitização de URLs, upload de fundo e fórmulas CSV
│   │   └── tracking/       # BiomechanicsSessionCollector (3D/4x4), DashboardService e métricas
│   └── pages/              # Home, Game, HandRehab (/hand-rehab), Metrics e Dashboard
└── vite.config.ts          # Build otimizada por chunks + suporte --mode https
```

---

## 📄 Licença

Este projeto é disponibilizado sob a licença **MIT**, permitindo uso livre, modificação e distribuição gratuita para clínicas, pesquisadores e desenvolvedores.
