import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FormProvider, useForm } from 'react-hook-form';
import { vi } from 'vitest';
import { RichTextField, richTextEditorOf, type TextoFormatado } from './RichTextField';

type Valores = { corpo: TextoFormatado | null };

function Formulario({ inicial = null, onSubmit, novoValor }: {
  inicial?: TextoFormatado | null;
  onSubmit: (v: Valores) => void;
  novoValor?: TextoFormatado | null;
}) {
  const form = useForm<Valores>({ defaultValues: { corpo: inicial } });
  return (
    <FormProvider {...form}>
      <form noValidate onSubmit={form.handleSubmit(onSubmit)}>
        <RichTextField name="corpo" label="Corpo" hint="Texto do documento." />
        <button type="submit">Enviar</button>
        <button type="button" onClick={() => form.reset({ corpo: novoValor ?? null })}>Recarregar</button>
      </form>
    </FormProvider>
  );
}

const campo = () => screen.getByRole('textbox', { name: 'Corpo' });

const enviar = async (onSubmit: ReturnType<typeof vi.fn>) => {
  fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  await waitFor(() => expect(onSubmit).toHaveBeenCalled());
  return (onSubmit.mock.calls.at(-1) as [Valores])[0].corpo;
};

const paragrafo = (...content: object[]) => ({
  type: 'paragraph',
  attrs: { textAlign: 'justify' },
  ...(content.length ? { content } : {}),
});

describe('RichTextField — texto formatado ligado ao formulário', () => {
  it('é um campo de texto com nome acessível e dica', () => {
    render(<Formulario onSubmit={vi.fn()} />);
    expect(campo()).toHaveAttribute('contenteditable', 'true');
    expect(campo()).toHaveAccessibleDescription('Texto do documento.');
  });

  it('digitar produz parágrafos justificados no JSON do formulário', async () => {
    const onSubmit = vi.fn();
    render(<Formulario onSubmit={onSubmit} />);
    const editor = richTextEditorOf(campo());

    act(() => {
      editor.commands.insertContent('Primeira linha');
    });
    fireEvent.keyDown(campo(), { key: 'Enter' });
    act(() => {
      editor.commands.insertContent('Segunda linha');
    });

    expect(await enviar(onSubmit)).toEqual({
      type: 'doc',
      content: [
        paragrafo({ type: 'text', text: 'Primeira linha' }),
        paragrafo({ type: 'text', text: 'Segunda linha' }),
      ],
    });
  });

  it('o valor vai e volta pelo formulário sem mudar', async () => {
    const valor = {
      type: 'doc',
      content: [
        paragrafo({ type: 'text', text: 'Linha um' }, { type: 'hardBreak' }, { type: 'text', text: 'linha dois' }),
        paragrafo({ type: 'text', text: 'Outro parágrafo' }),
      ],
    };
    const onSubmit = vi.fn();
    render(<Formulario inicial={valor} onSubmit={onSubmit} />);

    expect(campo()).toHaveTextContent('Linha um');
    expect(campo()).toHaveTextContent('Outro parágrafo');
    expect(await enviar(onSubmit)).toEqual(valor);
  });

  it('reset do formulário troca o conteúdo do editor', async () => {
    const novo = { type: 'doc', content: [paragrafo({ type: 'text', text: 'Recarregado' })] };
    const onSubmit = vi.fn();
    render(
      <Formulario
        inicial={{ type: 'doc', content: [paragrafo({ type: 'text', text: 'Antigo' })] }}
        novoValor={novo}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Recarregar' }));

    await waitFor(() => expect(campo()).toHaveTextContent('Recarregado'));
    expect(campo()).not.toHaveTextContent('Antigo');
    expect(await enviar(onSubmit)).toEqual(novo);
  });

  it('apagar todo o texto deixa o valor null', async () => {
    const onSubmit = vi.fn();
    render(<Formulario inicial={{ type: 'doc', content: [paragrafo({ type: 'text', text: 'Some' })] }} onSubmit={onSubmit} />);

    act(() => {
      richTextEditorOf(campo()).commands.clearContent(true);
    });

    expect(await enviar(onSubmit)).toBeNull();
  });

  it('colar conteúdo rico guarda só o que a allowlist permite', async () => {
    const onSubmit = vi.fn();
    render(<Formulario onSubmit={onSubmit} />);
    const editor = richTextEditorOf(campo());

    act(() => {
      editor.view.pasteHTML(
        '<h1>Título</h1>' +
          '<p><strong>negrito</strong> <em>itálico</em> <u>sub</u> <s>riscado</s> <mark>realce</mark> ' +
          '<mark data-color="#ff0000" style="background-color:#ff0000">vermelho</mark> ' +
          '<a href="https://x">link</a> <code>cod</code><br>quebra</p>' +
          '<ul><li>item</li></ul><blockquote>citação</blockquote><pre><code>bloco</code></pre><hr>' +
          '<p style="text-align:center">centro</p>',
        // jsdom não tem ClipboardEvent.
        new Event('paste') as ClipboardEvent,
      );
    });

    const corpo = await enviar(onSubmit);
    const tipos = new Set<string>();
    const marcas = new Set<string>();
    type No = { type: string; marks?: { type: string; attrs?: unknown }[]; attrs?: Record<string, unknown>; content?: No[] };
    const visita = (no: No) => {
      tipos.add(no.type);
      no.marks?.forEach((m) => {
        marcas.add(m.type);
        expect(m.attrs).toBeUndefined();
      });
      if (no.type === 'paragraph') expect(no.attrs).toEqual({ textAlign: 'justify' });
      no.content?.forEach(visita);
    };
    visita(corpo as never);
    expect([...tipos].sort()).toEqual(['doc', 'hardBreak', 'paragraph', 'text']);
    expect([...marcas].sort()).toEqual(['bold', 'highlight', 'italic', 'strike', 'underline']);
    expect(editor.getText()).toContain('negrito');
    expect(editor.getText()).toContain('centro');
  });

  describe('barra de formatação', () => {
    const texto = (marks?: { type: string }[]) => ({ type: 'text', text: 'Cláusula', ...(marks ? { marks } : {}) });
    const comTexto = { type: 'doc', content: [paragrafo(texto())] };

    it.each([
      ['Negrito', 'bold'],
      ['Itálico', 'italic'],
      ['Sublinhado', 'underline'],
      ['Tachado', 'strike'],
      ['Realçar', 'highlight'],
    ])('o botão %s liga e desliga a marca %s na seleção', async (nome, marca) => {
      const onSubmit = vi.fn();
      render(<Formulario inicial={comTexto} onSubmit={onSubmit} />);
      const botao = screen.getByRole('button', { name: nome });
      act(() => {
        richTextEditorOf(campo()).commands.selectAll();
      });
      expect(botao).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(botao);

      expect(await enviar(onSubmit)).toEqual({ type: 'doc', content: [paragrafo(texto([{ type: marca }]))] });
      await waitFor(() => expect(botao).toHaveAttribute('aria-pressed', 'true'));

      fireEvent.click(botao);

      expect(await enviar(onSubmit)).toEqual(comTexto);
      await waitFor(() => expect(botao).toHaveAttribute('aria-pressed', 'false'));
    });

    it('fica num grupo de ferramentas com o nome do campo', () => {
      render(<Formulario onSubmit={vi.fn()} />);
      expect(screen.getByRole('toolbar', { name: 'Formatação de Corpo' })).toBeInTheDocument();
    });
  });
});
