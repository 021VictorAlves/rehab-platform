import React, { useEffect, useState } from 'react';
import { ShieldCheck, CheckCircle2 } from 'lucide-react';
import { PatientProfileService } from '../../core/patients';

export const PrivacyConsentBanner: React.FC = () => {
  const service = PatientProfileService.getInstance();
  const [accepted, setAccepted] = useState<boolean>(() => service.hasPrivacyConsent());

  useEffect(() => {
    return service.subscribe(() => {
      setAccepted(service.hasPrivacyConsent());
    });
  }, [service]);

  if (accepted) return null;

  return (
    <div
      role="region"
      aria-label="Aviso de Privacidade e LGPD"
      className="bg-emerald-950/90 border border-emerald-500/40 text-emerald-50 rounded-2xl p-4 shadow-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-left"
    >
      <div className="flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
        <div className="text-xs leading-relaxed">
          <strong className="text-emerald-200 block text-sm">
            Privacidade e LGPD (Processamento 100% Local)
          </strong>
          O vídeo da webcam é processado exclusivamente no seu dispositivo pela IA MediaPipe e nunca é gravado ou enviado a terceiros. As métricas clínicas ficam salvas localmente neste navegador e podem ser apagadas a qualquer momento.
        </div>
      </div>

      <button
        type="button"
        onClick={() => service.acceptPrivacyConsent()}
        className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shrink-0 transition-colors"
      >
        <CheckCircle2 size={14} />
        <span>Entendi e Concordo</span>
      </button>
    </div>
  );
};
