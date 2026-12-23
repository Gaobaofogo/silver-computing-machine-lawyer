import React from 'react';
import { DocumentIcon } from '../layout/icons';

/** Gatilho comum dos menus de relatórios das Partes (linhas de lista e páginas de detalhe). */
export const GERAR_DOCUMENTO = {
  label: 'Gerar Documento',
  icon: <DocumentIcon className="h-4 w-4" />,
} as const;
