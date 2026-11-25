import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Home } from './pages/Home';
import { Game } from './pages/Game';
import { Metrics } from './pages/Metrics';
import { Dashboard } from './pages/Dashboard';
import { WebcamProvider } from './components/webcam';

function App() {
  return (
    <WebcamProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/game" element={<Game />} />
          <Route path="/metrics" element={<Metrics />} />
          <Route path="/dashboard" element={<Dashboard />} />
        </Routes>
      </BrowserRouter>
    </WebcamProvider>
  );
}

export default App;
