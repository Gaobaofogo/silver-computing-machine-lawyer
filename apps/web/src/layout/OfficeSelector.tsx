import React from 'react';
import { useCurrentOffice } from '../contexts/OfficeContext';

interface OfficeSelectorProps {
  offices: {
    escritorio_id: string;
    nome_fantasia: string;
  }[];
}

export const OfficeSelector: React.FC<OfficeSelectorProps> = ({ offices }) => {
  const { currentOffice, setCurrentOffice } = useCurrentOffice();

  return (
    <select
      aria-label="Selecionar escritório"
      value={currentOffice?.escritorio_id ?? ''}
      onChange={(e) => {
        const selectedOffice = offices.find((office) => office.escritorio_id === e.target.value);
        if (selectedOffice) {
          void setCurrentOffice(selectedOffice.escritorio_id);
        }
      }}
      className="rounded bg-surface text-xs px-2 py-1"
    >
      {offices.map((office) => (
        <option key={office.escritorio_id} value={office.escritorio_id}>{office.nome_fantasia}</option>
      ))}
    </select>
  );
};
