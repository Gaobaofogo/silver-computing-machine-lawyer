/**
 * O Escritório ativo nas telas de Usuários. Quem decide se há um é o Vínculo ativo, não
 * os dados do Escritório: se `GET /escritorios/{id}` falhou, há Escritório, só sem nome.
 */
import React from 'react';
import { useCurrentOffice } from '../../contexts/OfficeContext';

export interface ActiveOffice {
  id: string;
  /** null quando os dados do Escritório não carregaram. */
  name: string | null;
}

export const useActiveOffice = (): ActiveOffice | null => {
  const { currentOffice, currentVinculo } = useCurrentOffice();
  return currentVinculo && { id: currentVinculo.escritorio_id, name: currentOffice?.nome_fantasia || null };
};

/** Completa "escritório …" num texto: o nome em destaque ou, sem ele, "ativo". */
export const OfficeName: React.FC<{ office: ActiveOffice }> = ({ office }) =>
  office.name ? <strong>{office.name}</strong> : <>ativo</>;
