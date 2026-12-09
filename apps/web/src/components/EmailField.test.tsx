import React from 'react';
import { render, screen } from '@testing-library/react';
import { useForm, type Control } from 'react-hook-form';
import { EmailField } from './EmailField';

const FormWrapper = ({ children }: { children: (control: Control) => React.ReactElement }) => {
  const { control } = useForm();
  return children(control);
};

describe('EmailField', () => {
  test('renderiza input com label E-mail', () => {
    render(
      <FormWrapper>
        {(control) => <EmailField name="email" label="E-mail" control={control} />}
      </FormWrapper>
    );
    expect(screen.getByText(/E-mail/i)).toBeInTheDocument();
  });

  test('exibe erro quando passado', () => {
    render(
      <FormWrapper>
        {(control) => <EmailField name="email" label="E-mail" error="Email inválido" control={control} />}
      </FormWrapper>
    );
    expect(screen.getByText(/Email inválido/i)).toBeInTheDocument();
  });

  test('marca como obrigatório visualmente', () => {
    render(
      <FormWrapper>
        {(control) => <EmailField name="email" label="E-mail" required={true} control={control} />}
      </FormWrapper>
    );
    expect(screen.getByText('*')).toBeInTheDocument();
  });

  test('renderiza input com label', () => {
    render(
      <FormWrapper>
        {(control) => <EmailField name="email" label="E-mail" control={control} />}
      </FormWrapper>
    );
    expect(screen.getByLabelText(/E-mail/i)).toBeInTheDocument();
  });
});