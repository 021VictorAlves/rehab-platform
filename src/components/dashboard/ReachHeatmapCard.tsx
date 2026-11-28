import React from 'react';
import { Grid3x3 } from 'lucide-react';
import type { ReachHeatmapGrid } from '../../core/tracking';

export interface ReachHeatmapCardProps {
  heatmap?: ReachHeatmapGrid;
}

function getHeatColorClass(intensity: number, attempts: number): string {
  if (attempts === 0) {
    return 'bg-slate-950/70 border-slate-800/80 text-slate-500';
  }
  if (intensity >= 0.75) {
    return 'bg-emerald-500/30 border-emerald-400/60 text-emerald-100';
  }
  if (intensity >= 0.45) {
    return 'bg-cyan-500/25 border-cyan-400/50 text-cyan-100';
  }
  if (intensity >= 0.2) {
    return 'bg-sky-500/20 border-sky-400/40 text-sky-100';
  }
  return 'bg-amber-500/20 border-amber-400/40 text-amber-100';
}

export const ReachHeatmapCard: React.FC<ReachHeatmapCardProps> = ({ heatmap }) => {
  const hasHits = Boolean(heatmap && heatmap.cells.some((c) => c.attempts > 0 || c.hits > 0));
  const maxHits = hasHits
    ? Math.max(1, ...heatmap!.cells.map((c) => c.hits))
    : 1;

  return (
    <div className="bg-slate-900/90 backdrop-blur-xl p-6 rounded-3xl border border-slate-800 shadow-2xl flex flex-col justify-between space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Grid3x3 className="w-4 h-4 text-cyan-400" />
            Mapa de Calor Espacial de Alcance (4×4)
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Cobertura anatômica nos quadrantes do espaço de trabalho (acertos, precisão e reação média)
          </p>
        </div>
        {hasHits && (
          <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-xl bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 shrink-0">
            {heatmap!.totalHits} alcances
          </span>
        )}
      </div>

      {hasHits ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
            <span className="text-cyan-300">← Hemicorpo Esquerdo</span>
            <span>Zona Superior</span>
            <span className="text-orange-300">Hemicorpo Direito →</span>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {heatmap!.cells.map((cell) => {
              const intensity = cell.hits / maxHits;
              const accuracy =
                cell.attempts > 0 ? Math.round((cell.hits / cell.attempts) * 100) : 0;
              const avgRt =
                cell.hits > 0 ? Math.round(cell.totalReactionTimeMs / cell.hits) : 0;

              return (
                <div
                  key={`${cell.row}_${cell.col}`}
                  className={`rounded-2xl border p-2.5 flex flex-col items-center justify-center text-center min-h-[68px] transition-colors ${getHeatColorClass(
                    intensity,
                    cell.attempts
                  )}`}
                  title={`Linha ${cell.row + 1}, Coluna ${cell.col + 1}: ${cell.hits} acertos / ${cell.attempts} tentativas`}
                >
                  <span className="text-base font-black font-mono leading-none">
                    {cell.hits}
                  </span>
                  {cell.attempts > 0 ? (
                    <>
                      <span className="text-[10px] font-semibold opacity-90 mt-1">
                        {accuracy}% acc
                      </span>
                      <span className="text-[9px] font-mono opacity-75">
                        {avgRt > 0 ? `${avgRt}ms` : '--'}
                      </span>
                    </>
                  ) : (
                    <span className="text-[10px] opacity-60 mt-1">--</span>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 px-1">
            <span>Zona Inferior</span>
            <span>Células claras = maior alcance funcional</span>
          </div>
        </div>
      ) : (
        <div className="py-10 px-4 text-center rounded-2xl bg-slate-950/60 border border-slate-800/80 text-xs text-slate-400">
          Conclua sessões de alcance dinâmico ou jogos do catálogo para mapear os quadrantes anatômicos do paciente.
        </div>
      )}
    </div>
  );
};
