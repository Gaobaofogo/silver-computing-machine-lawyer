import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { useForm, type Control } from 'react-hook-form';
import { CepField } from './CepField';

const FormWrapper = ({ children }: { children: (control: Control) => React.ReactElement }) => {
  const { control } = useForm();
  return children(control);
};

describe('CepField', () => {
  test('renderiza input com label CEP', () => {
    render(
      <FormWrapper>
        {(control) => <CepField name="cep" label="CEP" control={control} />}
      </FormWrapper>
    );
    expect(screen.getByText(/CEP/i)).toBeInTheDocument();
  });

  test('aplica máscara 00000-000', () => {
    render(
      <FormWrapper>
        {(control) => <CepField name="cep" label="CEP" control={control} />}
      </FormWrapper>
    );
    const input = screen.getByLabelText(/CEP/i);
    fireEvent.change(input, { target: { value: '12345678' } });
    expect(input).toHaveValue('12345-678');
  });

  test('permitir apagar livremente sem forçar hífen abaixo de 6 dígitos', () => {
    render(
      <FormWrapper>
        {(control) => <CepField name="cep" label="CEP" control={control} />}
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
      <FormWrapper>
        {(control) => <CepField name="cep" label="CEP" error="CEP inválido" control={control} />}
      </FormWrapper>
    );
    expect(screen.getByText(/CEP inválido/i)).toBeInTheDocument();
  });

  test('marca como obrigatório visualmente', () => {
    render(
      <FormWrapper>
        {(control) => <CepField name="cep" label="CEP" required={true} control={control} />}
      </FormWrapper>
    );
    expect(screen.getByText('*')).toBeInTheDocument();
  });
});