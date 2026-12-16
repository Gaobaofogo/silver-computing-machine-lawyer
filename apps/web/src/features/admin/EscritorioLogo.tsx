import React, { useEffect, useState } from 'react';
import { apiFetch, apiErrorMessage } from '../../lib/api';
import { useToast } from '../../ui/Toast';
import { useConfirm } from '../../ui/useConfirm';
import { Button, buttonClassName } from '../../ui/Button';
import { escritorioLogoSrc } from '../../lib/escritorioLogo';
import { enviarLogoDoEscritorio, useEscritorioAlterado } from './escritorioAlterado';

interface LogoNaEdicaoProps {
  escritorioId: string;
  /** `logo_url` do Escritório: caminho da API, nunca uma URL do storage (ADR-0013). */
  logoUrl?: string | null;
  /** `updated_at` do Escritório: muda a cada envio/remoção e força o navegador a recarregar a imagem. */
  updatedAt?: string | null;
}

interface LogoNaCriacaoProps {
  /** Arquivo escolhido e ainda não enviado: o formulário é o dono e o envia depois de criar o Escritório. */
  arquivo: File | null;
  onArquivoChange: (arquivo: File | null) => void;
  /** O formulário está salvando: não deixa trocar nem remover o arquivo no meio do cadastro. */
  ocupado?: boolean;
}

const DICA = 'PNG ou JPEG, até 2 MB. Impresso no timbre dos relatórios.';

/** Label com cara de botão que envolve o input de arquivo (sr-only, recebe o foco do teclado). */
const SeletorDeArquivo: React.FC<{ ocupado?: boolean; onArquivo: (arquivo: File) => void }> = ({
  ocupado = false,
  onArquivo,
}) => (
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
      onChange={(event) => {
        const arquivo = event.target.files?.[0];
        // Limpa a seleção para que o mesmo arquivo possa ser escolhido de novo.
        event.target.value = '';
        if (arquivo) onArquivo(arquivo);
      }}
    />
  </label>
);

/**
 * Bloco "Logo" do formulário do Escritório na criação: só escolhe o arquivo (com preview local);
 * o formulário o envia depois de criar o Escritório.
 */
export const EscritorioLogoNaCriacao: React.FC<LogoNaCriacaoProps> = ({ arquivo, onArquivoChange, ocupado = false }) => {
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!arquivo) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(arquivo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [arquivo]);

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-text">Logo</legend>
      {preview ? (
        <img src={preview} alt="Logo do Escritório" className="max-h-24 max-w-xs rounded border border-border bg-card p-1" />
      ) : (
        <p className="text-sm text-muted">Nenhum logo escolhido.</p>
      )}
      <div className="flex items-center gap-2">
        <SeletorDeArquivo ocupado={ocupado} onArquivo={onArquivoChange} />
        {arquivo && (
          <Button type="button" variant="ghost" disabled={ocupado} onClick={() => onArquivoChange(null)}>
            Remover logo
          </Button>
        )}
      </div>
      <p className="text-xs text-muted">{DICA}</p>
    </fieldset>
  );
};

/**
 * Bloco "Logo" do formulário do Escritório na edição: envio e remoção chamam os endpoints do logo
 * na hora, fora do submit do formulário.
 */
export const EscritorioLogoNaEdicao: React.FC<LogoNaEdicaoProps> = ({ escritorioId, logoUrl, updatedAt }) => {
  const toast = useToast();
  const confirm = useConfirm();
  const escritorioAlterado = useEscritorioAlterado();
  const [ocupado, setOcupado] = useState(false);

  const executar = async (operacao: () => Promise<unknown>, sucesso: string, falha: string) => {
    setOcupado(true);
    try {
      await operacao();
      await escritorioAlterado(escritorioId);
      toast.success(sucesso);
    } catch (e) {
      toast.error(apiErrorMessage(e, falha));
    } finally {
      setOcupado(false);
    }
  };

  const onArquivo = (arquivo: File) => {
    void executar(() => enviarLogoDoEscritorio(escritorioId, arquivo), 'Logo atualizado.', 'Erro ao enviar o logo.');
  };

  const onRemover = async () => {
    const ok = await confirm({
      title: 'Remover logo',
      description: 'Os relatórios deste Escritório passam a sair sem logo no timbre.',
      confirmLabel: 'Remover',
      destructive: true,
    });
    if (ok) {
      await executar(
        () => apiFetch(`/escritorios/${encodeURIComponent(escritorioId)}/logo`, { method: 'DELETE' }),
        'Logo removido.',
        'Erro ao remover o logo.',
      );
    }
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
        <SeletorDeArquivo ocupado={ocupado} onArquivo={onArquivo} />
        {logoUrl && (
          <Button type="button" variant="ghost" disabled={ocupado} onClick={onRemover}>
            Remover logo
          </Button>
        )}
      </div>
      <p className="text-xs text-muted">{DICA}</p>
    </fieldset>
  );
};
