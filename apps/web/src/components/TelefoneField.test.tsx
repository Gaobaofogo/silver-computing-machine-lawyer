import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { useForm, FormProvider } from 'react-hook-form';
import { TelefoneField } from './TelefoneField';

const FormWrapper = ({ children, error, required }: { children: React.ReactNode; error?: string; required?: boolean }) => {
  const { control } = useForm();
  return (
    <FormProvider {...{ control, handleSubmit: () => {} }}>
      {React.cloneElement(children, { control, error, required })}
    </FormProvider>
  );
};

describe('TelefoneField', () => {
  test('renderiza input com label Telefone', () => {
    render(
      <FormWrapper>
        <TelefoneField name="telefone" label="Telefone" />
      </FormWrapper>
    );
    expect(screen.getByText(/Telefone/i)).toBeInTheDocument();
  });

  test('aplica máscara (XX) XXXX-XXXX para 10 dígitos', () => {
    render(
      <FormWrapper>
        <TelefoneField name="telefone" label="Telefone" />
      </FormWrapper>
    );
    const input = screen.getByLabelText(/Telefone/i);
    fireEvent.change(input, { target: { value: '1234567890' } });
    expect(input).toHaveValue('(12) 3456-7890');
  });

  test('aplica máscara (XX) XXXXX-XXXX para 11 dígitos', () => {
    render(
      <FormWrapper>
        <TelefoneField name="telefone" label="Telefone" />
      </FormWrapper>
    );
    const input = screen.getByLabelText(/Telefone/i);
    fireEvent.change(input, { target: { value: '12345678901' } });
    expect(input).toHaveValue('(12) 34567-8901');
  });

  test('exibe erro quando passado', () => {
    render(
      <FormWrapper error="Telefone inválido">
        <TelefoneField name="telefone" label="Telefone" error="Telefone inválido" />
      </FormWrapper>
    );
    expect(screen.getByText(/Telefone inválido/i)).toBeInTheDocument();
  });

  test('marca como obrigatório visualmente', () => {
    render(
      <FormWrapper required>
        <TelefoneField name="telefone" label="Telefone" required={true} />
      </FormWrapper>
    );
    expect(screen.getByText('*')).toBeInTheDocument();
  });
});