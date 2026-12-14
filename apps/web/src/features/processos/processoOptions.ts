import { Area, AREA_LABELS, Rito, RITO_LABELS } from '../../types/api';

/** Opções de Área para `SelectField`: valor do enum, rótulo com acentos. */
export const AREA_OPTIONS = Object.values(Area).map((a) => ({ value: a, label: AREA_LABELS[a] }));

/** Opções de Rito para `SelectField`: valor do enum, rótulo com acentos. */
export const RITO_OPTIONS = Object.values(Rito).map((r) => ({ value: r, label: RITO_LABELS[r] }));

/** Rótulo com acentos de uma Área; valor desconhecido aparece como veio da API. */
export const areaLabel = (area: string) => AREA_LABELS[area as Area] ?? area;

/** Rótulo com acentos de um Rito; valor desconhecido aparece como veio da API. */
export const ritoLabel = (rito: string) => RITO_LABELS[rito as Rito] ?? rito;
