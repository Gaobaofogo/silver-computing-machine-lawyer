/**
 * SenhaPolicyChecklist — regras da política de senha (ADR-0006 §5) sob o campo Senha,
 * atualizadas a cada tecla (spec docs/specs/usuarios-cadastro-modal.md).
 */
import React from 'react';
import { useFormContext, useFormState, useWatch } from 'react-hook-form';
import { SENHA_REGRAS, regrasSenhaAtendidas } from '../../lib/validators';

type EstadoRegra = 'atendida' | 'falhou' | 'pendente';

const VISUAL: Record<EstadoRegra, { cor: string; icone: string; leitor: string }> = {
  atendida: { cor: 'text-success', icone: '✓', leitor: 'atendido' },
  falhou: { cor: 'text-error', icone: '✕', leitor: 'não atendido' },
  pendente: { cor: 'text-muted', icone: '○', leitor: 'não atendido' },
};

/** Lê o campo `password` do formulário do contexto. */
export const SenhaPolicyChecklist: React.FC = () => {
  const { control } = useFormContext();
  const senha = String(useWatch({ control, name: 'password' }) ?? '');
  const { isSubmitted } = useFormState({ control });
  const atendidas = regrasSenhaAtendidas(senha);

  // Sem aria-live de propósito: anunciar a lista a cada tecla seria barulhento.
  // O estado de cada regra fica no texto sr-only, lido quando o usuário navega até a lista.
  return (
    <ul aria-label="Política de senha" className="mt-1 space-y-0.5">
      {SENHA_REGRAS.map((regra) => {
        const estado: EstadoRegra = atendidas.has(regra.id) ? 'atendida' : isSubmitted ? 'falhou' : 'pendente';
        const { cor, icone, leitor } = VISUAL[estado];
        return (
          <li key={regra.id} className={`flex items-center gap-1.5 ${cor}`}>
            <span aria-hidden="true">{icone}</span>
            <span>{regra.label}</span>
            <span className="sr-only">{leitor}</span>
          </li>
        );
      })}
    </ul>
  );
};
