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
          '<a href="https://x">link</a> <code>cod</code><br>quebra ' +
          '<span style="color:#ff0000;font-size:20pt">colorido do Word</span> ' +
          '<span data-cor="#123456" data-tamanho="enorme">fora da paleta</span></p>' +
          '<ul><li>item</li></ul><blockquote>citação</blockquote><pre><code>bloco</code></pre><hr>' +
          '<p style="text-align:center">centro</p><p style="text-align:start">início</p>',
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
      if (no.type === 'paragraph') {
        const texto = no.content?.map((filho) => (filho as { text?: string }).text ?? '').join('') ?? '';
        expect(no.attrs).toEqual({ textAlign: texto === 'centro' ? 'center' : 'justify' });
      }
      no.content?.forEach(visita);
    };
    visita(corpo as never);
    expect([...tipos].sort()).toEqual(['bulletList', 'doc', 'hardBreak', 'listItem', 'paragraph', 'text']);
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

    it.each([
      ['Alinhar à esquerda', 'left'],
      ['Centralizar', 'center'],
      ['Alinhar à direita', 'right'],
    ])('o botão %s alinha o parágrafo (%s) e Justificar volta ao padrão', async (nome, alinhamento) => {
      const onSubmit = vi.fn();
      render(<Formulario inicial={comTexto} onSubmit={onSubmit} />);
      const botao = screen.getByRole('button', { name: nome });
      const justificar = screen.getByRole('button', { name: 'Justificar' });
      act(() => {
        richTextEditorOf(campo()).commands.selectAll();
      });
      await waitFor(() => expect(justificar).toHaveAttribute('aria-pressed', 'true'));
      expect(botao).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(botao);

      expect(await enviar(onSubmit)).toEqual({
        type: 'doc',
        content: [{ ...paragrafo(texto()), attrs: { textAlign: alinhamento } }],
      });
      await waitFor(() => expect(botao).toHaveAttribute('aria-pressed', 'true'));
      expect(justificar).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(justificar);

      expect(await enviar(onSubmit)).toEqual(comTexto);
    });

    const estiloDoTexto = (attrs: { fontSize?: string | null; color?: string | null }) => ({
      type: 'textStyle',
      attrs: { fontSize: null, color: null, ...attrs },
    });

    it.each([
      ['Pequeno', 'pequeno'],
      ['Grande', 'grande'],
      ['Título', 'titulo'],
    ])('o tamanho %s guarda o token %s na seleção e Normal o tira', async (opcao, token) => {
      const onSubmit = vi.fn();
      render(<Formulario inicial={comTexto} onSubmit={onSubmit} />);
      const tamanho = screen.getByRole('combobox', { name: 'Tamanho do texto' });
      act(() => {
        richTextEditorOf(campo()).commands.selectAll();
      });
      expect(tamanho).toHaveDisplayValue('Normal');

      fireEvent.change(tamanho, { target: { value: token } });

      expect(await enviar(onSubmit)).toEqual({
        type: 'doc',
        content: [paragrafo(texto([estiloDoTexto({ fontSize: token })]))],
      });
      await waitFor(() => expect(tamanho).toHaveDisplayValue(opcao));

      fireEvent.change(tamanho, { target: { value: 'normal' } });

      expect(await enviar(onSubmit)).toEqual(comTexto);
      await waitFor(() => expect(tamanho).toHaveDisplayValue('Normal'));
    });

    it.each([
      ['Preto', '#000000'],
      ['Vermelho escuro', '#8b0000'],
      ['Azul escuro', '#00008b'],
      ['Verde escuro', '#006400'],
    ])('a cor %s guarda %s na seleção e Padrão a tira', async (opcao, hex) => {
      const onSubmit = vi.fn();
      render(<Formulario inicial={comTexto} onSubmit={onSubmit} />);
      const cor = screen.getByRole('combobox', { name: 'Cor do texto' });
      act(() => {
        richTextEditorOf(campo()).commands.selectAll();
      });
      expect(cor).toHaveDisplayValue('Padrão');

      fireEvent.change(cor, { target: { value: hex } });

      expect(await enviar(onSubmit)).toEqual({
        type: 'doc',
        content: [paragrafo(texto([estiloDoTexto({ color: hex })]))],
      });
      await waitFor(() => expect(cor).toHaveDisplayValue(opcao));

      fireEvent.change(cor, { target: { value: '' } });

      expect(await enviar(onSubmit)).toEqual(comTexto);
      await waitFor(() => expect(cor).toHaveDisplayValue('Padrão'));
    });

    it('tamanho e cor convivem na mesma marca', async () => {
      const onSubmit = vi.fn();
      render(<Formulario inicial={comTexto} onSubmit={onSubmit} />);
      act(() => {
        richTextEditorOf(campo()).commands.selectAll();
      });

      fireEvent.change(screen.getByRole('combobox', { name: 'Tamanho do texto' }), { target: { value: 'grande' } });
      fireEvent.change(screen.getByRole('combobox', { name: 'Cor do texto' }), { target: { value: '#00008b' } });

      expect(await enviar(onSubmit)).toEqual({
        type: 'doc',
        content: [paragrafo(texto([estiloDoTexto({ fontSize: 'grande', color: '#00008b' })]))],
      });
    });

    it('o editor mostra tamanho e cor com as classes do tema, sem estilo inline', () => {
      const valor = {
        type: 'doc',
        content: [paragrafo(texto([estiloDoTexto({ fontSize: 'titulo', color: '#8b0000' })]))],
      };
      render(<Formulario inicial={valor} onSubmit={vi.fn()} />);

      const span = campo().querySelector('span[data-tamanho]') as HTMLElement;
      expect(span).toHaveClass('text-doc-titulo', 'text-doc-vermelho-escuro');
      expect(span).toHaveAttribute('data-cor', '#8b0000');
      expect(span).not.toHaveAttribute('style');
    });

    const itemDeLista = () => ({ type: 'listItem', content: [paragrafo(texto())] });

    it.each([
      ['Lista com marcadores', { type: 'bulletList', content: [itemDeLista()] }],
      ['Lista numerada', { type: 'orderedList', attrs: { start: 1, type: null }, content: [itemDeLista()] }],
    ])('o botão %s põe o parágrafo numa lista e tira de novo', async (nome, lista) => {
      const onSubmit = vi.fn();
      render(<Formulario inicial={comTexto} onSubmit={onSubmit} />);
      const botao = screen.getByRole('button', { name: nome });
      act(() => {
        richTextEditorOf(campo()).commands.selectAll();
      });
      expect(botao).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(botao);

      expect(await enviar(onSubmit)).toEqual({ type: 'doc', content: [lista] });
      await waitFor(() => expect(botao).toHaveAttribute('aria-pressed', 'true'));

      act(() => {
        // Cursor dentro do item, como ao clicar no texto.
        richTextEditorOf(campo()).commands.setTextSelection(4);
      });
      fireEvent.click(botao);

      expect(await enviar(onSubmit)).toEqual(comTexto);
      await waitFor(() => expect(botao).toHaveAttribute('aria-pressed', 'false'));
    });

    it('a lista numerada guarda o início vindo do valor', async () => {
      const valor = {
        type: 'doc',
        content: [{ type: 'orderedList', attrs: { start: 3, type: null }, content: [itemDeLista()] }],
      };
      const onSubmit = vi.fn();
      render(<Formulario inicial={valor} onSubmit={onSubmit} />);

      expect(campo().querySelector('ol')).toHaveAttribute('start', '3');
      expect(await enviar(onSubmit)).toEqual(valor);
    });

    it('as listas aninham até 3 níveis e não passam disso', async () => {
      const item = (rotulo: string, ...sub: object[]) => ({
        type: 'listItem',
        content: [paragrafo({ type: 'text', text: rotulo }), ...sub],
      });
      const lista = (...itens: object[]) => ({ type: 'bulletList', content: itens });
      const tresNiveis = {
        type: 'doc',
        content: [lista(item('um', lista(item('dois', lista(item('três'), item('quatro'))))))],
      };
      const onSubmit = vi.fn();
      render(<Formulario inicial={tresNiveis} onSubmit={onSubmit} />);
      const editor = richTextEditorOf(campo());
      let posDoQuatro = 0;
      editor.state.doc.descendants((no, pos) => {
        if (no.isText && no.text === 'quatro') posDoQuatro = pos;
      });

      act(() => {
        editor.chain().setTextSelection(posDoQuatro).sinkListItem('listItem').run();
      });

      expect(await enviar(onSubmit)).toEqual(tresNiveis);
    });

    it('fica num grupo de ferramentas com o nome do campo', () => {
      render(<Formulario onSubmit={vi.fn()} />);
      expect(screen.getByRole('toolbar', { name: 'Formatação de Corpo' })).toBeInTheDocument();
    });
  });
});
