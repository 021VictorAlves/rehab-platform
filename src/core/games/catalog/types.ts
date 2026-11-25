import type { GameSpecification } from '../engine/types';

export type ClinicalCategory =
  | 'ALL'
  | 'AVC_UPPER'
  | 'PARKINSON'
  | 'SOCCER_PROJECTOR'
  | 'FINE_MOTOR'
  | 'RELAXATION';

export interface CatalogGameItem {
  id: string;
  title: string;
  subtitle: string;
  clinicalIndication: string;
  category: ClinicalCategory;
  categoryLabel: string;
  tag: 'AVC' | 'Parkinson' | 'Projetor' | 'Neuroplasticidade' | 'Equilíbrio' | 'Coordenação';
  spec: GameSpecification;
}
