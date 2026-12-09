import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useForm, FormProvider } from 'react-hook-form';
import { vi } from 'vitest';
import { RadioGroupField, SelectField, TextareaField } from '.';

type Values = Record<string, string>;

function TestForm({ children, onSubmit }: { children: React.ReactNode; onSubmit: (values: Values) => void }) {
  const methods = useForm<Values>({ defaultValues: { estado_civil: '', observacao: '' } });
  return (
    <FormProvider {...methods}>
      <form onSubmit={methods.handleSubmit(onSubmit)}>
        {children}
        <button type="submit">Enviar</button>
      </form>
    </FormProvider>
  );
}

const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
const OPCOES = [
  { value: 'Solteiro', label: 'Solteiro(a)' },
  { value: 'Casado', label: 'Casado(a)' },
];

describe('SelectField', () => {
  test('nome acessível vem do label e lista a opção vazia e as opções', () => {
    render(
      <TestForm onSubmit={vi.fn()}>
        <SelectField name="estado_civil" label="Estado Civil" options={OPCOES} placeholder="Selecione" required />
      </TestForm>,
    );
    const select = screen.getByRole('combobox', { name: 'Estado Civil' });
    expect(select).toHaveAttribute('aria-required', 'true');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Selecione', 'Solteiro(a)', 'Casado(a)']);
  });

  test('obrigatório sem seleção bloqueia o envio e mostra a mensagem', async () => {
    const onSubmit = vi.fn();
    render(
      <TestForm onSubmit={onSubmit}>
        <SelectField name="estado_civil" label="Estado Civil" options={OPCOES} placeholder="Selecione" required />
      </TestForm>,
    );
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Estado Civil: campo obrigatório.');
    const select = screen.getByRole('combobox', { name: 'Estado Civil' });
    expect(select).toHaveAttribute('aria-invalid', 'true');
    expect(select).toHaveAccessibleDescription('Estado Civil: campo obrigatório.');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  test('envia o value da opção escolhida', async () => {
    const onSubmit = vi.fn();
    render(
      <TestForm onSubmit={onSubmit}>
        <SelectField name="estado_civil" label="Estado Civil" options={OPCOES} placeholder="Selecione" required />
      </TestForm>,
    );
    fireEvent.change(screen.getByRole('combobox', { name: 'Estado Civil' }), { target: { value: 'Casado' } });
    submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ estado_civil: 'Casado' });
  });
});

describe('TextareaField', () => {
  test('nome acessível vem do label; repassa maxLength', () => {
    render(
      <TestForm onSubmit={vi.fn()}>
        <TextareaField name="observacao" label="Observações" maxLength={2000} />
      </TestForm>,
    );
    const textarea = screen.getByRole('textbox', { name: 'Observações' });
    expect(textarea.tagName).toBe('TEXTAREA');
    expect(textarea).toHaveAttribute('maxlength', '2000');
  });

  test('hint aparece sob o controle e entra na descrição acessível, junto com o erro', async () => {
    render(
      <TestForm onSubmit={vi.fn()}>
        <TextareaField name="observacao" label="Observações" required hint="0/2000" />
      </TestForm>,
    );
    const textarea = screen.getByRole('textbox', { name: 'Observações' });
    expect(textarea).toHaveAccessibleDescription('0/2000');
    submit();
    await screen.findByRole('alert');
    expect(textarea).toHaveAccessibleDescription('0/2000 Observações: campo obrigatório.');
  });

  test('obrigatório vazio bloqueia o envio; preenchido envia o texto', async () => {
    const onSubmit = vi.fn();
    render(
      <TestForm onSubmit={onSubmit}>
        <TextareaField name="observacao" label="Observações" required />
      </TestForm>,
    );
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Observações: campo obrigatório.');
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole('textbox', { name: 'Observações' }), { target: { value: 'Cliente novo' } });
    submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ observacao: 'Cliente novo' });
  });

  test('regra extra mostra a própria mensagem', async () => {
    const onSubmit = vi.fn();
    render(
      <TestForm onSubmit={onSubmit}>
        <TextareaField name="observacao" label="Observações" rules={{ minLength: { value: 5, message: 'Mínimo de 5 caracteres.' } }} />
      </TestForm>,
    );
    fireEvent.change(screen.getByRole('textbox', { name: 'Observações' }), { target: { value: 'abc' } });
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Mínimo de 5 caracteres.');
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('RadioGroupField', () => {
  test('o grupo leva o nome do label; cada opção é um radio com o próprio rótulo', () => {
    render(
      <TestForm onSubmit={vi.fn()}>
        <RadioGroupField name="estado_civil" label="Estado Civil" options={OPCOES} required />
      </TestForm>,
    );
    const group = screen.getByRole('radiogroup', { name: 'Estado Civil' });
    expect(group).toHaveAttribute('aria-required', 'true');
    expect(screen.getByRole('radio', { name: 'Solteiro(a)' })).toHaveAttribute('value', 'Solteiro');
    expect(screen.getByRole('radio', { name: 'Casado(a)' })).not.toBeChecked();
  });

  test('obrigatório sem escolha bloqueia o envio; escolhido envia o valor', async () => {
    const onSubmit = vi.fn();
    render(
      <TestForm onSubmit={onSubmit}>
        <RadioGroupField name="estado_civil" label="Estado Civil" options={OPCOES} required />
      </TestForm>,
    );
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Estado Civil: campo obrigatório.');
    const group = screen.getByRole('radiogroup', { name: 'Estado Civil' });
    expect(group).toHaveAttribute('aria-invalid', 'true');
    expect(group).toHaveAccessibleDescription('Estado Civil: campo obrigatório.');
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('radio', { name: 'Casado(a)' }));
    submit();
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ estado_civil: 'Casado' });
  });
});
