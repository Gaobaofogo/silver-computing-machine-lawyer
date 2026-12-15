import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiFetch, apiErrorMessage } from '../../lib/api';
import { useToast } from '../../ui/Toast';
import { useConfirm } from '../../ui/useConfirm';
import { Button, buttonClassName } from '../../ui/Button';
import { escritorioLogoSrc } from '../../lib/escritorioLogo';
import { useCurrentOffice } from '../../contexts/OfficeContext';

interface EscritorioLogoProps {
  /** Sem id (criação) o bloco só explica que o logo vem depois de salvar. */
  escritorioId?: string;
  /** `logo_url` do Escritório: caminho da API, nunca uma URL do storage (ADR-0013). */
  logoUrl?: string | null;
  /** `updated_at` do Escritório: muda a cada envio/remoção e força o navegador a recarregar a imagem. */
  updatedAt?: string | null;
}

/**
 * Bloco "Logo" do formulário do Escritório: preview, envio (PNG/JPEG) e remoção.
 * Envio e remoção chamam os endpoints do logo na hora, fora do submit do formulário.
 */
export const EscritorioLogo: React.FC<EscritorioLogoProps> = ({ escritorioId, logoUrl, updatedAt }) => {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  // O contexto do Escritório não é React Query: a sidebar só vê o logo novo com refresh().
  const { refresh: refreshOffices } = useCurrentOffice();
  const [ocupado, setOcupado] = useState(false);

  if (!escritorioId) {
    return (
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-text">Logo</legend>
        <p className="text-sm text-muted">O logo pode ser enviado depois de salvar o Escritório.</p>
      </fieldset>
    );
  }

  const endpoint = `/escritorios/${encodeURIComponent(escritorioId)}/logo`;

  const executar = async (init: RequestInit, sucesso: string, falha: string) => {
    setOcupado(true);
    try {
      await apiFetch(endpoint, init);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['escritorio', escritorioId] }),
        qc.invalidateQueries({ queryKey: ['escritorios'] }),
        refreshOffices(),
      ]);
      toast.success(sucesso);
    } catch (e) {
      toast.error(apiErrorMessage(e, falha));
    } finally {
      setOcupado(false);
    }
  };

  const onArquivo = (event: React.ChangeEvent<HTMLInputElement>) => {
    const arquivo = event.target.files?.[0];
    // Limpa a seleção para que o mesmo arquivo possa ser escolhido de novo.
    event.target.value = '';
    if (!arquivo) return;
    const body = new FormData();
    body.append('arquivo', arquivo);
    void executar({ method: 'PUT', body }, 'Logo atualizado.', 'Erro ao enviar o logo.');
  };

  const onRemover = async () => {
    const ok = await confirm({
      title: 'Remover logo',
      description: 'Os relatórios deste Escritório passam a sair sem logo no timbre.',
      confirmLabel: 'Remover',
      destructive: true,
    });
    if (ok) await executar({ method: 'DELETE' }, 'Logo removido.', 'Erro ao remover o logo.');
  };

  const src = escritorioLogoSrc({ logo_url: logoUrl, updated_at: updatedAt });

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-text">Logo</legend>
      {src ? (
        <img src={src} alt="Logo do Escritório" className="max-h-24 max-w-xs rounded border border-border bg-card p-1" />
      ) : (
        <p className="text-sm text-muted">Nenhum logo enviado.</p>
      )}
      <div className="flex items-center gap-2">
        {/* O input (sr-only) recebe o foco do teclado; o label mostra o anel e a cara de botão. */}
        <label
          className={buttonClassName(
            'outline',
            `focus-within:ring-2 focus-within:ring-primary ${ocupado ? 'opacity-50' : 'cursor-pointer'}`,
          )}
        >
          Enviar logo
          <input
            type="file"
            accept="image/png,image/jpeg"
            className="sr-only"
            disabled={ocupado}
            onChange={onArquivo}
          />
        </label>
        {logoUrl && (
          <Button type="button" variant="ghost" disabled={ocupado} onClick={onRemover}>
            Remover logo
          </Button>
        )}
      </div>
      <p className="text-xs text-muted">PNG ou JPEG, até 2 MB. Impresso no timbre dos relatórios.</p>
    </fieldset>
  );
};
