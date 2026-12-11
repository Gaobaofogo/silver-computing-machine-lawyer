import { useCallback, useState } from 'react';
import { apiDownload, apiErrorMessage } from '../lib/api';

export interface ReportDownload<K> {
  /** Chave da linha (ou linha + relatório) sendo gerada agora; `null` se nenhuma. Um por vez. */
  downloading: K | null;
  /** Mensagem do último download que falhou; limpa a cada novo download. */
  error: string | null;
  /** Baixa o PDF de `path`; em erro guarda a mensagem da API ou `errorFallback`. */
  download: (key: K, path: string, fallbackName: string, errorFallback: string) => Promise<void>;
}

/** Estado do "gerar relatório" por linha das listas: gerando, erro e o download em si. */
export function useReportDownload<K = string>(): ReportDownload<K> {
  const [downloading, setDownloading] = useState<K | null>(null);
  const [error, setError] = useState<string | null>(null);

  const download = useCallback(
    async (key: K, path: string, fallbackName: string, errorFallback: string) => {
      setError(null);
      setDownloading(key);
      try {
        await apiDownload(path, fallbackName);
      } catch (err) {
        setError(apiErrorMessage(err, errorFallback));
      } finally {
        setDownloading(null);
      }
    },
    [],
  );

  return { downloading, error, download };
}
