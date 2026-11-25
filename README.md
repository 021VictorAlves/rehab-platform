# 🧠 RehabPlatform - Plataforma de Gameterapia e Reabilitação Motora

> **Plataforma 100% de Código Aberto (Open Source) para Gameterapia e Neuroreabilitação Motora voltada a pacientes pós-AVC, com Doença de Parkinson e patologias neurodegenerativas.**

---

## 📋 Visão Geral

O **RehabPlatform** é uma aplicação web desenvolvida para democratizar o acesso à gameterapia na fisioterapia e terapia ocupacional. Inspirado em sistemas que utilizam sensores dedicados (como Leap Motion ou projetores interativos), o projeto elimina a necessidade de hardwares caros ou proprietários, utilizando apenas uma **webcam convencional** ou a **câmera de um smartphone**.

A plataforma é projetada com foco em **baixo consumo de recursos computacionais**, permitindo sua execução fluida em computadores modestos e dispositivos móveis, sem qualquer dependência de serviços pagos ou licenças comerciais.

---

## ✨ Principais Funcionalidades

### 🎮 1. Catálogo com mais de 10 Jogos Terapêuticos
- **Membros Superiores (Sentado ou em Pé):**
  - *Alcance Estelar*: Foco em amplitude articular (ROM) e controle de velocidade.
  - *Coleta de Frutas*: Treino de coordenação visomotora e precisão distal.
  - *Cata-Bolas*: Agilidade e reflexo contra o relógio.
  - *Cruzamento de Linhas*: Estimulação da travessia de linha média corporal.
  - *Equilíbrio Zen*: Sustentação postural isométrica para controle de tremores.
  - *Pop Bolhas*: Estímulo à motricidade fina e rapidez de movimento.
  - *Alvo em Movimento*: Rastreamento visual e antecipação motora.
  - *Tiro ao Alvo*: Foco atencional e fixação de membros.
- **Membros Inferiores (Em Pé com Rastreamento Corporal Completo):**
  - *Chute ao Gol*: Interação com os pés para chutar a bola na direção dos cantos da trave, treinando suporte unipodal, força e equilíbrio dinâmico.
  - *Desvio de Obstáculos*: Treino de marcha estacionária e deslocamento lateral de centro de gravidade.

### 📐 2. Validação e Calibração de Lateralidade
- Módulo de validação pré-jogo para detecção precisa e calibração de membro comprometido vs. membro sadio (mão direita vs. esquerda, pé direito vs. esquerdo).
- Redução de falsos positivos com compensação de espelhamento de câmera.

### 🎨 3. Cenários e Backgrounds Personalizáveis
- Capacidade de criar e carregar novos cenários em SVG ou imagens de domínio público na pasta `public/backgrounds/`.
- Permite ao profissional de saúde adaptar a temática visual à faixa etária e interesse do paciente.

### 📄 4. Laudo Clínico em PDF com Fundamentação Científica
- Substituição de arquivos brutos por relatórios médicos formatados como exames tradicionais.
- Métricas quantitativas de reabilitação:
  - Tempo de reação motora e cadência de repetições.
  - Amplitude de Movimento (ROM) em graus.
  - Índice de Assimetria Bilateral (comparação membro parético vs. preservado).
  - Índice de Tremor e Estabilidade Motora (vital para Doença de Parkinson).
- Gráficos integrados de evolução temporal e distribuição espacial de acertos.
- Fundamentação baseada em literatura científica (Neuroplasticidade, Aprendizado Motor e Escala Fugl-Meyer).

### ⚡ 5. Eficiência e Acessibilidade (100% Local e Open Source)
- **Zero Custos de Licença**: Construído integralmente com tecnologias de licenças permissivas (MIT, Apache-2.0).
- **Sem Backend Obrigatório**: Inferência de visão computacional via WebAssembly (WASM) direto no navegador do usuário, garantindo privacidade e custo zero de infraestrutura.

---

## 🛠️ Tecnologias Utilizadas

- **Interface & Lógica:** [React 19](https://react.dev/), [TypeScript](https://www.typescriptlang.org/)
- **Build & Dev Server:** [Vite](https://vite.dev/)
- **Estilização:** [Tailwind CSS](https://tailwindcss.com/)
- **Ícones:** [Lucide React](https://lucide.dev/)
- **Visão Computacional & Tracking:** [Google MediaPipe Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) (Pose Landmarker Lite local via WASM)
- **Persistência Local:** [Dexie.js](https://dexie.com/) (IndexedDB no navegador)
- **Geração de Laudos Clínicos:** [jsPDF](https://github.com/parallax/jsPDF) e [html2canvas](https://html2canvas.hertzen.com/)
- **Testes Automatizados:** [Vitest](https://vitest.dev/)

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
Acesse a aplicação pelo navegador em:
- **Computador:** `http://localhost:5173/`
- **Rede Local / Celular:** `http://<seu-ip-local>:5173/`

### 4. Executar os Testes Automatizados
```bash
npx vitest run
```

### 5. Gerar a Build de Produção
```bash
npm run build
```

---

## 📱 Dica de Acesso via Smartphone na Rede Local

Navegadores bloqueiam o uso da câmera via WebRTC em conexões HTTP normais por IP externo. Para usar a câmera do celular conectado ao mesmo Wi-Fi sem precisar de certificados HTTPS:
1. No navegador Google Chrome do celular, acesse: `chrome://flags/#unsafely-treat-insecure-origin-as-secure`
2. Ative a opção (*Enabled*) e insira o endereço IP da sua máquina com a porta (exemplo: `http://192.168.0.2:5173`).
3. Toque em **Relaunch**. A câmera funcionará nativamente no navegador do celular.

---

## 📂 Estrutura de Pastas

```
rehab-platform/
├── public/                 # Modelos WASM do MediaPipe e backgrounds SVG
│   ├── backgrounds/        # Cenários dos jogos
│   ├── models/             # Modelos de pose e visão
│   └── wasm/               # Binários WebAssembly offline
├── src/
│   ├── components/         # Componentes React reutilizáveis
│   │   ├── ai/             # Modais de prescrição e geração de jogos
│   │   ├── pose/           # Serviço de rastreamento de pose corporal
│   │   ├── reports/        # Componentes visuais do laudo clínico
│   │   └── webcam/         # Captura e gerenciamento de vídeo
│   ├── core/               # Lógica de negócio, jogos e relatórios
│   │   ├── ai/             # Gerador de jogos terapêuticos
│   │   ├── database/       # Banco de dados Dexie/IndexedDB
│   │   ├── games/          # Catálogo e engine dos 10+ jogos
│   │   ├── motion/         # Detecção de movimento e calibração de lateralidade
│   │   ├── reports/        # Serviço de geração de PDF clínico
│   │   └── tracking/       # Métricas de evolução e dashboard
│   ├── pages/              # Telas principais (Dashboard, Jogos, Relatórios, etc.)
│   └── types/              # Definições de tipos TypeScript
└── vite.config.ts          # Configuração do Vite
```

---

## 📄 Licença

Este projeto é disponibilizado sob a licença **MIT** - permitindo uso livre, modificação e distribuição gratuita tanto para clínicas quanto para pesquisadores e desenvolvedores independentes.
