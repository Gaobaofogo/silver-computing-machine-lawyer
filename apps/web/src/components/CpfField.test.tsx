import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { useForm, type Control } from 'react-hook-form';
import { CpfField } from './CpfField';

const FormWrapper = ({ children }: { children: (control: Control) => React.ReactElement }) => {
  const { control } = useForm();
  return children(control);
};

describe('CpfField', () => {
  test('renderiza input com label CPF', () => {
    render(
      <FormWrapper>
        {(control) => <CpfField name="cpf" label="CPF" control={control} />}
      </FormWrapper>
    );
    expect(screen.getByText(/CPF/i)).toBeInTheDocument();
  });

  test('aplica máscara durante digitação', () => {
    render(
      <FormWrapper>
        {(control) => <CpfField name="cpf" label="CPF" control={control} />}
      </FormWrapper>
    );
    const input = screen.getByLabelText(/CPF/i);
    fireEvent.change(input, { target: { value: '12345678901' } });
    expect(input).toHaveValue('123.456.789-01');
  });

  test('exibe erro quando passado', () => {
    render(
      <FormWrapper>
        {(control) => <CpfField name="cpf" label="CPF" error="CPF inválido" control={control} />}
      </FormWrapper>
    );
    expect(screen.getByText(/CPF inválido/i)).toBeInTheDocument();
  });

  test('marca como obrigatório visualmente', () => {
    render(
      <FormWrapper>
        {(control) => <CpfField name="cpf" label="CPF" required={true} control={control} />}
      </FormWrapper>
    );
    expect(screen.getByText('*')).toBeInTheDocument();
  });
});