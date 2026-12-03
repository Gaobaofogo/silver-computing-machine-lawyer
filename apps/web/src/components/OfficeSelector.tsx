import React from 'react';
import { useCurrentOffice } from '../contexts/OfficeContext';

interface OfficeSelectorProps {
  offices: {
    id: string;
    nome_fantasia: string;
  }[];
}

export const OfficeSelector: React.FC<OfficeSelectorProps> = ({ offices }) => {
  const { currentOffice, setCurrentOffice } = useCurrentOffice();

  return (
    <select
      aria-label="Selecionar escritório"
      value={currentOffice?.id ?? ''}
      onChange={(e) => {
        const selectedOffice = offices.find((office) => office.id === e.target.value);
        if (selectedOffice) {
          void setCurrentOffice(selectedOffice.id);
        }
      }}
      className="rounded bg-slate-700 text-xs px-2 py-1"
    >
      {offices.map((office) => (
        <option key={office.id} value={office.id}>{office.nome_fantasia}</option>
      ))}
    </select>
  );
};
