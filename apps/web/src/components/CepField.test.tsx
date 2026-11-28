import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { useForm, FormProvider } from 'react-hook-form';
import { CepField } from './CepField';

const FormWrapper = ({ children, error, required }: { children: React.ReactNode; error?: string; required?: boolean }) => {
  const { control } = useForm();
  return (
    <FormProvider {...{ control, handleSubmit: () => {} }}>
      {React.cloneElement(children, { control, error, required })}
    </FormProvider>
  );
};

describe('CepField', () => {
  test('renderiza input com label CEP', () => {
    render(
      <FormWrapper>
        <CepField name="cep" label="CEP" />
      </FormWrapper>
    );
    expect(screen.getByText(/CEP/i)).toBeInTheDocument();
  });

  test('aplica máscara 00000-000', () => {
    render(
      <FormWrapper>
        <CepField name="cep" label="CEP" />
      </FormWrapper>
    );
    const input = screen.getByLabelText(/CEP/i);
    fireEvent.change(input, { target: { value: '12345678' } });
    expect(input).toHaveValue('12345-678');
  });

  test('permitir apagar livremente sem forçar hífen abaixo de 6 dígitos', () => {
    render(
      <FormWrapper>
        <CepField name="cep" label="CEP" />
      </FormWrapper>
    );
    const input = screen.getByLabelText(/CEP/i);
    fireEvent.change(input, { target: { value: '12345678' } });
    expect(input).toHaveValue('12345-678');
    fireEvent.change(input, { target: { value: '12345' } });
    expect(input).toHaveValue('12345');
    fireEvent.change(input, { target: { value: '' } });
    expect(input).toHaveValue('');
  });

  test('exibe erro quando passado', () => {
    render(
      <FormWrapper error="CEP inválido">
        <CepField name="cep" label="CEP" error="CEP inválido" />
      </FormWrapper>
    );
    expect(screen.getByText(/CEP inválido/i)).toBeInTheDocument();
  });

  test('marca como obrigatório visualmente', () => {
    render(
      <FormWrapper required>
        <CepField name="cep" label="CEP" required={true} />
      </FormWrapper>
    );
    expect(screen.getByText('*')).toBeInTheDocument();
  });
});