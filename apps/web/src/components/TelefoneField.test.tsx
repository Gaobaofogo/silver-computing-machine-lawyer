import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { useForm, type Control } from 'react-hook-form';
import { TelefoneField } from './TelefoneField';

const FormWrapper = ({ children }: { children: (control: Control) => React.ReactElement }) => {
  const { control } = useForm();
  return children(control);
};

describe('TelefoneField', () => {
  test('renderiza input com label Telefone', () => {
    render(
      <FormWrapper>
        {(control) => <TelefoneField name="telefone" label="Telefone" control={control} />}
      </FormWrapper>
    );
    expect(screen.getByText(/Telefone/i)).toBeInTheDocument();
  });

  test('aplica máscara (XX) XXXX-XXXX para 10 dígitos', () => {
    render(
      <FormWrapper>
        {(control) => <TelefoneField name="telefone" label="Telefone" control={control} />}
      </FormWrapper>
    );
    const input = screen.getByLabelText(/Telefone/i);
    fireEvent.change(input, { target: { value: '1234567890' } });
    expect(input).toHaveValue('(12) 3456-7890');
  });

  test('aplica máscara (XX) XXXXX-XXXX para 11 dígitos', () => {
    render(
      <FormWrapper>
        {(control) => <TelefoneField name="telefone" label="Telefone" control={control} />}
      </FormWrapper>
    );
    const input = screen.getByLabelText(/Telefone/i);
    fireEvent.change(input, { target: { value: '12345678901' } });
    expect(input).toHaveValue('(12) 34567-8901');
  });

  test('exibe erro quando passado', () => {
    render(
      <FormWrapper>
        {(control) => <TelefoneField name="telefone" label="Telefone" error="Telefone inválido" control={control} />}
      </FormWrapper>
    );
    expect(screen.getByText(/Telefone inválido/i)).toBeInTheDocument();
  });

  test('marca como obrigatório visualmente', () => {
    render(
      <FormWrapper>
        {(control) => <TelefoneField name="telefone" label="Telefone" required={true} control={control} />}
      </FormWrapper>
    );
    expect(screen.getByText('*')).toBeInTheDocument();
  });
});