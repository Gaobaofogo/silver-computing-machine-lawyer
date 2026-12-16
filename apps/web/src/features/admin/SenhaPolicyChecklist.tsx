/**
 * SenhaPolicyChecklist — regras da política de senha (ADR-0006 §5) sob o campo Senha,
 * atualizadas a cada tecla (spec docs/specs/usuarios-cadastro-modal.md).
 */
import React from 'react';
import { useFormContext, useFormState, useWatch } from 'react-hook-form';
import { SENHA_REGRAS, regrasSenhaAtendidas } from '../../lib/validators';

export interface SenhaPolicyChecklistProps {
  /** Campo do formulário do contexto que guarda a senha. */
  name: string;
}

export const SenhaPolicyChecklist: React.FC<SenhaPolicyChecklistProps> = ({ name }) => {
  const { control } = useFormContext();
  const senha = String(useWatch({ control, name }) ?? '');
  const { isSubmitted } = useFormState({ control });
  const atendidas = regrasSenhaAtendidas(senha);

  return (
    <ul aria-label="Política de senha" className="mt-1 space-y-0.5">
      {SENHA_REGRAS.map((regra) => {
        const ok = atendidas.has(regra.id);
        const cor = ok ? 'text-success' : isSubmitted ? 'text-error' : 'text-muted';
        return (
          <li key={regra.id} className={`flex items-center gap-1.5 ${cor}`}>
            <span aria-hidden="true">{ok ? '✓' : isSubmitted ? '✕' : '○'}</span>
            <span>{regra.label}</span>
            <span className="sr-only">{ok ? 'atendido' : 'não atendido'}</span>
          </li>
        );
      })}
    </ul>
  );
};
