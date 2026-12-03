import React from 'react';
import { render, screen } from '@testing-library/react';
import { useForm, FormProvider } from 'react-hook-form';
import { PisPasepField } from './PisPasepField';

const FormWrapper = ({ children, error, required }: { children: React.ReactNode; error?: string; required?: boolean }) => {
  const { control } = useForm();
  return (
    <FormProvider {...{ control, handleSubmit: () => {} }}>
      {React.cloneElement(children, { control, error, required })}
    </FormProvider>
  );
};

describe('PisPasepField', () => {
  test('renderiza input com label PIS/PASEP', () => {
    render(
      <FormWrapper>
        <PisPasepField name="pis_pasep" label="PIS/PASEP" />
      </FormWrapper>
    );
    expect(screen.getByText(/PIS\/PASEP/i)).toBeInTheDocument();
  });

  test('exibe erro quando passado', () => {
    render(
      <FormWrapper error="PIS/PASEP inválido">
        <PisPasepField name="pis_pasep" label="PIS/PASEP" error="PIS/PASEP inválido" />
      </FormWrapper>
    );
    expect(screen.getByText(/PIS\/PASEP inválido/i)).toBeInTheDocument();
  });

  test('marca como obrigatório visualmente', () => {
    render(
      <FormWrapper required>
        <PisPasepField name="pis_pasep" label="PIS/PASEP" required={true} />
      </FormWrapper>
    );
    expect(screen.getByText('*')).toBeInTheDocument();
  });

  test('renderiza input com label', () => {
    render(
      <FormWrapper>
        <PisPasepField name="pis_pasep" label="PIS/PASEP" />
      </FormWrapper>
    );
    expect(screen.getByLabelText(/PIS\/PASEP/i)).toBeInTheDocument();
  });
});