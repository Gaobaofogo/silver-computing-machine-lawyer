import { useCallback, useRef, useState } from 'react';
import { apiDownload, apiErrorMessage } from '../lib/api';

export interface ReportDownload<K> {
  /** Chave da linha (ou linha + relatório) sendo gerada agora; `null` se nenhuma. Um por vez. */
  downloading: K | null;
  /** Mensagem do último download que falhou; limpa a cada novo download. */
  error: string | null;
  /** Baixa o PDF de `path`; em erro guarda a mensagem da API ou `errorFallback`. */
  download: (key: K, path: string, fallbackName: string, errorFallback: string) => Promise<void>;
}

export interface ReportDownloadOptions {
  /** Chamado com a mensagem de cada download que falha (ex.: para mostrar um aviso). */
  onError?: (message: string) => void;
}

/** Estado do "gerar relatório" por linha das listas: gerando, erro e o download em si. */
export function useReportDownload<K = string>({ onError }: ReportDownloadOptions = {}): ReportDownload<K> {
  const [downloading, setDownloading] = useState<K | null>(null);
  const [error, setError] = useState<string | null>(null);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const download = useCallback(
    async (key: K, path: string, fallbackName: string, errorFallback: string) => {
      setError(null);
      setDownloading(key);
      try {
        await apiDownload(path, fallbackName);
      } catch (err) {
        const message = apiErrorMessage(err, errorFallback);
        setError(message);
        onErrorRef.current?.(message);
      } finally {
        setDownloading(null);
      }
    },
    [],
  );

  return { downloading, error, download };
}
