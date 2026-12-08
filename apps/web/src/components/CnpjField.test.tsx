import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { useForm, FormProvider } from 'react-hook-form';
import { CnpjField } from './CnpjField';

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

describe('CnpjField', () => {
  test('renderiza input com label CNPJ', () => {
    render(
      <FormWrapper>
        <CnpjField name="cnpj" label="CNPJ" />
      </FormWrapper>
    );
    expect(screen.getByText(/CNPJ/i)).toBeInTheDocument();
  });

  test('aplica máscara durante digitação', () => {
    render(
      <FormWrapper>
        <CnpjField name="cnpj" label="CNPJ" />
      </FormWrapper>
    );
    const input = screen.getByLabelText(/CNPJ/i);
    fireEvent.change(input, { target: { value: '00000000000000' } });
    expect(input).toHaveValue('00.000.000/0000-00');
  });

  test('exibe erro quando passado', () => {
    render(
      <FormWrapper error="CNPJ inválido">
        <CnpjField name="cnpj" label="CNPJ" error="CNPJ inválido" />
      </FormWrapper>
    );
    expect(screen.getByText(/CNPJ inválido/i)).toBeInTheDocument();
  });

  test('marca como obrigatório visualmente', () => {
    render(
      <FormWrapper required>
        <CnpjField name="cnpj" label="CNPJ" required={true} />
      </FormWrapper>
    );
    expect(screen.getByText('*')).toBeInTheDocument();
  });
});