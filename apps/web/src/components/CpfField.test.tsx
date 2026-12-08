import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { useForm, FormProvider } from 'react-hook-form';
import { CpfField } from './CpfField';

const FormWrapper = ({ children, error, required }: { children: React.ReactNode; error?: string; required?: boolean }) => {
  const { control } = useForm();
  return (
    <FormProvider {...{ control, handleSubmit: () => {} }}>
      {React.cloneElement(children, {
        control,
        error,
        required,
      })}
    </FormProvider>
  );
};

describe('CpfField', () => {
  test('renderiza input com label CPF', () => {
    render(
      <FormWrapper>
        <CpfField name="cpf" label="CPF" />
      </FormWrapper>
    );
    expect(screen.getByText(/CPF/i)).toBeInTheDocument();
  });

  test('aplica máscara durante digitação', () => {
    render(
      <FormWrapper>
        <CpfField name="cpf" label="CPF" />
      </FormWrapper>
    );
    const input = screen.getByLabelText(/CPF/i);
    fireEvent.change(input, { target: { value: '12345678901' } });
    expect(input).toHaveValue('123.456.789-01');
  });

  test('exibe erro quando passado', () => {
    render(
      <FormWrapper error="CPF inválido">
        <CpfField name="cpf" label="CPF" error="CPF inválido" />
      </FormWrapper>
    );
    expect(screen.getByText(/CPF inválido/i)).toBeInTheDocument();
  });

  test('marca como obrigatório visualmente', () => {
    render(
      <FormWrapper required>
        <CpfField name="cpf" label="CPF" required={true} />
      </FormWrapper>
    );
    expect(screen.getByText('*')).toBeInTheDocument();
  });
});