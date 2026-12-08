import React from 'react';
import { render, screen } from '@testing-library/react';
import { useForm, FormProvider } from 'react-hook-form';
import { EmailField } from './EmailField';

const FormWrapper = ({ children, error, required }: { children: React.ReactNode; error?: string; required?: boolean }) => {
  const { control } = useForm();
  return (
    <FormProvider {...{ control, handleSubmit: () => {} }}>
      {React.cloneElement(children, { control, error, required })}
    </FormProvider>
  );
};

describe('EmailField', () => {
  test('renderiza input com label E-mail', () => {
    render(
      <FormWrapper>
        <EmailField name="email" label="E-mail" />
      </FormWrapper>
    );
    expect(screen.getByText(/E-mail/i)).toBeInTheDocument();
  });

  test('exibe erro quando passado', () => {
    render(
      <FormWrapper error="Email inválido">
        <EmailField name="email" label="E-mail" error="Email inválido" />
      </FormWrapper>
    );
    expect(screen.getByText(/Email inválido/i)).toBeInTheDocument();
  });

  test('marca como obrigatório visualmente', () => {
    render(
      <FormWrapper required>
        <EmailField name="email" label="E-mail" required={true} />
      </FormWrapper>
    );
    expect(screen.getByText('*')).toBeInTheDocument();
  });

  test('renderiza input com label', () => {
    render(
      <FormWrapper>
        <EmailField name="email" label="E-mail" />
      </FormWrapper>
    );
    expect(screen.getByLabelText(/E-mail/i)).toBeInTheDocument();
  });
});