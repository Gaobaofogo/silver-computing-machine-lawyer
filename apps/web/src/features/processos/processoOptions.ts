import { Area, AREA_LABELS, Rito, RITO_LABELS } from '../../types/api';

/** Opções de Área para `SelectField`: valor do enum, rótulo com acentos. */
export const AREA_OPTIONS = Object.values(Area).map((a) => ({ value: a, label: AREA_LABELS[a] }));

/** Opções de Rito para `SelectField`: valor do enum, rótulo com acentos. */
export const RITO_OPTIONS = Object.values(Rito).map((r) => ({ value: r, label: RITO_LABELS[r] }));
