import React, { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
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
      className="bg-white/85 backdrop-blur-md border border-black/[0.08] text-[#1d1d1f] rounded-2xl px-4 py-3 shadow-[0_1px_12px_rgba(0,0,0,0.04)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-left"
    >
      <div className="flex items-center gap-2.5">
        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
        <p className="text-[13px] text-[#424245] leading-snug">
          Privacidade local: o vídeo da câmera é processado apenas neste dispositivo e nunca é enviado a terceiros.
        </p>
      </div>

      <button
        type="button"
        onClick={() => service.acceptPrivacyConsent()}
        className="px-3.5 py-1.5 rounded-full bg-[#1d1d1f] hover:bg-black text-white text-xs font-medium transition-colors shrink-0"
      >
        Entendi
      </button>
    </div>
  );
};
