import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { WebcamProvider } from './components/webcam';

const Home = lazy(() => import('./pages/Home').then((m) => ({ default: m.Home })));
const Game = lazy(() => import('./pages/Game').then((m) => ({ default: m.Game })));
const Metrics = lazy(() => import('./pages/Metrics').then((m) => ({ default: m.Metrics })));
const Dashboard = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const HandRehab = lazy(() => import('./pages/HandRehab').then((m) => ({ default: m.HandRehab })));

function PageLoader() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 rounded-full border-2 border-blue-500 border-t-transparent animate-spin" />
        <span className="text-xs font-semibold tracking-wider uppercase text-slate-400">
          Carregando módulo clínico...
        </span>
      </div>
    </div>
  );
}

function App() {
  return (
    <WebcamProvider>
      <BrowserRouter>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/game" element={<Game />} />
            <Route path="/metrics" element={<Metrics />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/hand-rehab" element={<HandRehab />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </WebcamProvider>
  );
}

export default App;
