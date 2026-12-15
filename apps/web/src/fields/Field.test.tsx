import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useForm, FormProvider } from 'react-hook-form';
import { vi } from 'vitest';
import { Field, masks, minLength, type Mask } from '.';

type Values = Record<string, string>;

function TestForm({
  children,
  onSubmit,
  defaultValues = {},
}: {
  children: React.ReactNode;
  onSubmit: (values: Values) => void;
  defaultValues?: Values;
}) {
  const methods = useForm<Values>({ defaultValues });
  return (
    <FormProvider {...methods}>
      <form aria-label="Formulário de teste" onSubmit={methods.handleSubmit(onSubmit)}>
        {children}
        <button type="submit">Enviar</button>
      </form>
    </FormProvider>
  );
}

const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));

interface MaskCase {
  key: keyof typeof masks;
  label: string;
  /** Prefixos sucessivos do que o usuário digita, com o valor exibido após cada um. */
  typing: Array<[typed: string, shown: string]>;
  invalid: { typed: string; message: string } | null;
}

const CASES: MaskCase[] = [
  {
    key: 'cpf',
    label: 'CPF',
    typing: [['411', '411'], ['4111334', '411.133.4'], ['41113345632', '411.133.456-32'], ['411133456321', '411.133.456-32']],
    invalid: { typed: '41113345671', message: 'CPF inválido.' },
  },
  {
    key: 'cnpj',
    label: 'CNPJ',
    typing: [['11222', '11.222'], ['11222333000181', '11.222.333/0001-81'], ['112223330001819', '11.222.333/0001-81']],
    invalid: { typed: '11222333000182', message: 'CNPJ inválido.' },
  },
  {
    key: 'cep',
    label: 'CEP',
    typing: [['60000', '60000'], ['600001', '60000-1'], ['60000000', '60000-000']],
    invalid: { typed: '6000', message: 'CEP inválido.' },
  },
  {
    key: 'telefone',
    label: 'Telefone',
    typing: [['8598', '8598'], ['8532345678', '(85) 3234-5678'], ['85987654321', '(85) 98765-4321']],
    invalid: { typed: '8598', message: 'Telefone inválido.' },
  },
  {
    key: 'email',
    label: 'E-mail',
    typing: [['ana@exemplo.com', 'ana@exemplo.com']],
    invalid: { typed: 'ana@exemplo', message: 'E-mail inválido.' },
  },
  {
    key: 'rg',
    label: 'RG',
    typing: [['12345678', '12345678'], ['123456789', '123.456.789'], ['1234567890', '123.456.789-0']],
    // Qualquer RG não vazio é aceito (formatos variam por estado).
    invalid: null,
  },
  {
    key: 'pisPasep',
    label: 'PIS/PASEP',
    typing: [['1234', '123.4'], ['12345678900', '123.45678.90-0']],
    invalid: { typed: '1234', message: 'PIS/PASEP inválido.' },
  },
  {
    key: 'ctps',
    label: 'CTPS',
    typing: [['1234567', '12.345.67'], ['123456789', '12.345.678-9']],
    invalid: { typed: '123', message: 'CTPS inválida.' },
  },
  {
    key: 'serie',
    label: 'Série',
    typing: [['12a34', '1234'], ['1234567890', '12345678']],
    // A máscara limita a 8 dígitos; não há valor digitável inválido.
    invalid: null,
  },
  {
    key: 'cnj',
    label: 'Número do processo',
    typing: [['00037411', '0003741-1'], ['00037411420192000000', '0003741-14.2019.2.00.0000'],
      ['000374114201920000001', '0003741-14.2019.2.00.0000']],
    invalid: { typed: '00037411520192000000', message: 'Número do processo inválido: dígito verificador não confere.' },
  },
];

describe.each(CASES)('Field com máscara $key', ({ key, label, typing, invalid }) => {
  const mask: Mask = masks[key];

  test('nome acessível vem do label visível; placeholder e inputMode vêm da máscara', () => {
    render(
      <TestForm onSubmit={vi.fn()}>
        <Field name="doc" label={label} mask={mask} required />
      </TestForm>,
    );
    const input = screen.getByRole('textbox', { name: label });
    expect(input).toHaveAttribute('placeholder', mask.placeholder);
    expect(input).toHaveAttribute('inputmode', mask.inputMode);
    expect(input).toHaveAttribute('aria-required', 'true');
  });

  test('formata enquanto o usuário digita', () => {
    render(
      <TestForm onSubmit={vi.fn()}>
        <Field name="doc" label={label} mask={mask} />
      </TestForm>,
    );
    const input = screen.getByRole('textbox', { name: label }) as HTMLInputElement;
    for (const [typed, shown] of typing) {
      fireEvent.change(input, { target: { value: typed } });
      expect(input.value).toBe(shown);
    }
  });

  test('valor válido é enviado formatado', async () => {
    const onSubmit = vi.fn();
    render(
      <TestForm onSubmit={onSubmit}>
        <Field name="doc" label={label} mask={mask} required />
      </TestForm>,
    );
    const [typed, shown] = typing[typing.length - 1];
    fireEvent.change(screen.getByRole('textbox', { name: label }), { target: { value: typed } });
    submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toEqual({ doc: shown });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  if (invalid) {
    test('valor inválido bloqueia o envio e mostra a mensagem', async () => {
      const onSubmit = vi.fn();
      render(
        <TestForm onSubmit={onSubmit}>
          <Field name="doc" label={label} mask={mask} />
        </TestForm>,
      );
      const input = screen.getByRole('textbox', { name: label });
      fireEvent.change(input, { target: { value: invalid.typed } });
      submit();
      expect(await screen.findByRole('alert')).toHaveTextContent(invalid.message);
      expect(onSubmit).not.toHaveBeenCalled();
      expect(input).toHaveAttribute('aria-invalid', 'true');
      expect(input).toHaveAccessibleDescription(invalid.message);
      expect(input).toHaveFocus();
    });
  }

  test('obrigatório vazio bloqueia o envio; opcional vazio é aceito', async () => {
    const onSubmit = vi.fn();
    const { unmount } = render(
      <TestForm onSubmit={onSubmit}>
        <Field name="doc" label={label} mask={mask} required />
      </TestForm>,
    );
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(`${label}: campo obrigatório.`);
    expect(onSubmit).not.toHaveBeenCalled();
    unmount();

    render(
      <TestForm onSubmit={onSubmit}>
        <Field name="doc" label={label} mask={mask} />
      </TestForm>,
    );
    submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
  });
});

describe('Field sem máscara', () => {
  test('required recusa valor só com espaços', async () => {
    const onSubmit = vi.fn();
    render(
      <TestForm onSubmit={onSubmit}>
        <Field name="numero" label="Número" required />
      </TestForm>,
    );
    fireEvent.change(screen.getByRole('textbox', { name: 'Número' }), { target: { value: '   ' } });
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Número: campo obrigatório.');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  test('aplica regras extras além de required', async () => {
    const onSubmit = vi.fn();
    render(
      <TestForm onSubmit={onSubmit}>
        <Field
          name="numero"
          label="Número"
          required
          rules={{ validate: (v: string) => /^\d+$/.test(v) || 'Use apenas dígitos.' }}
        />
      </TestForm>,
    );
    fireEvent.change(screen.getByRole('textbox', { name: 'Número' }), { target: { value: '12a' } });
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Use apenas dígitos.');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  test('a regra extra também roda junto com a validação da máscara', async () => {
    const onSubmit = vi.fn();
    render(
      <TestForm onSubmit={onSubmit}>
        <Field
          name="cpf"
          label="CPF"
          mask={masks.cpf}
          rules={{ validate: (v: string) => v !== '411.133.456-32' || 'CPF já cadastrado.' }}
        />
      </TestForm>,
    );
    const input = screen.getByRole('textbox', { name: 'CPF' });
    fireEvent.change(input, { target: { value: '41113345671' } });
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('CPF inválido.');
    fireEvent.change(input, { target: { value: '41113345632' } });
    submit();
    expect(await screen.findByText('CPF já cadastrado.')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  test('repassa atributos padrão do input (type, autoComplete)', () => {
    render(
      <TestForm onSubmit={vi.fn()}>
        <Field name="nascimento" label="Data de nascimento" type="date" autoComplete="bday" />
      </TestForm>,
    );
    const input = screen.getByLabelText('Data de nascimento');
    expect(input).toHaveAttribute('type', 'date');
    expect(input).toHaveAttribute('autocomplete', 'bday');
    expect(input).toHaveAttribute('id', 'nascimento');
  });

  test('minLength(label, n) bloqueia texto curto com mensagem que cita o rótulo', async () => {
    const onSubmit = vi.fn();
    render(
      <TestForm onSubmit={onSubmit}>
        <Field name="bairro" label="Bairro" rules={{ minLength: minLength('Bairro', 2) }} />
      </TestForm>,
    );
    fireEvent.change(screen.getByRole('textbox', { name: 'Bairro' }), { target: { value: 'a' } });
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Bairro deve ter ao menos 2 caracteres.');
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole('textbox', { name: 'Bairro' }), { target: { value: 'ab' } });
    submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
  });
});

describe('Field com máscara: posição do cursor', () => {
  /** Simula a edição do navegador: novo texto com o cursor em `caret`, depois o evento input. */
  function edit(input: HTMLInputElement, value: string, caret: number, inputType: string) {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    setValue.call(input, value);
    input.setSelectionRange(caret, caret);
    fireEvent.input(input, { inputType });
  }

  test('apagar no meio não joga o cursor para o fim e permite digitar ali', () => {
    render(
      <TestForm onSubmit={vi.fn()}>
        <Field name="doc" label="Número do processo" mask={masks.cnj} />
      </TestForm>,
    );
    const input = screen.getByRole('textbox', { name: 'Número do processo' }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '00037411420192000000' } });
    input.focus();

    // '0003|741-14…' → Backspace apaga o 3
    edit(input, '000741-14.2019.2.00.0000', 3, 'deleteContentBackward');
    expect(input.value).toBe('0007411-42.0192.0.00.000');
    expect(input.selectionStart).toBe(3);

    // digita '3' de volta no mesmo lugar
    edit(input, '00037411-42.0192.0.00.000', 4, 'insertText');
    expect(input.value).toBe('0003741-14.2019.2.00.0000');
    expect(input.selectionStart).toBe(4);
  });
});
