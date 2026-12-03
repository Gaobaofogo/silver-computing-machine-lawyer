import React from 'react';
import { render, screen } from '@testing-library/react';
import { useForm, FormProvider } from 'react-hook-form';
import { RgField } from './RgField';

const FormWrapper = ({ children, error, required }: { children: React.ReactNode; error?: string; required?: boolean }) => {
  const { control } = useForm();
  return (
    <FormProvider {...{ control, handleSubmit: () => {} }}>
      {React.cloneElement(children, { control, error, required })}
    </FormProvider>
  );
};

describe('RgField', () => {
  test('renderiza input com label RG', () => {
    render(
      <FormWrapper>
        <RgField name="rg" label="RG" />
      </FormWrapper>
    );
    expect(screen.getByText(/RG/i)).toBeInTheDocument();
  });

  test('exibe erro quando passado', () => {
    render(
      <FormWrapper error="RG inválido">
        <RgField name="rg" label="RG" error="RG inválido" />
      </FormWrapper>
    );
    expect(screen.getByText(/RG inválido/i)).toBeInTheDocument();
  });

  test('marca como obrigatório visualmente', () => {
    render(
      <FormWrapper required>
        <RgField name="rg" label="RG" required={true} />
      </FormWrapper>
    );
    expect(screen.getByText('*')).toBeInTheDocument();
  });

  test('renderiza input com label', () => {
    render(
      <FormWrapper>
        <RgField name="rg" label="RG" />
      </FormWrapper>
    );
    expect(screen.getByLabelText(/RG/i)).toBeInTheDocument();
  });
});