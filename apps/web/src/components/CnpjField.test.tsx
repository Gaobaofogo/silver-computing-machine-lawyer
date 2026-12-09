import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { useForm, type Control } from 'react-hook-form';
import { CnpjField } from './CnpjField';

const FormWrapper = ({ children }: { children: (control: Control) => React.ReactElement }) => {
  const { control } = useForm();
  return children(control);
};

describe('CnpjField', () => {
  test('renderiza input com label CNPJ', () => {
    render(
      <FormWrapper>
        {(control) => <CnpjField name="cnpj" label="CNPJ" control={control} />}
      </FormWrapper>
    );
    expect(screen.getByText(/CNPJ/i)).toBeInTheDocument();
  });

  test('aplica máscara durante digitação', () => {
    render(
      <FormWrapper>
        {(control) => <CnpjField name="cnpj" label="CNPJ" control={control} />}
      </FormWrapper>
    );
    const input = screen.getByLabelText(/CNPJ/i);
    fireEvent.change(input, { target: { value: '00000000000000' } });
    expect(input).toHaveValue('00.000.000/0000-00');
  });

  test('exibe erro quando passado', () => {
    render(
      <FormWrapper>
        {(control) => <CnpjField name="cnpj" label="CNPJ" error="CNPJ inválido" control={control} />}
      </FormWrapper>
    );
    expect(screen.getByText(/CNPJ inválido/i)).toBeInTheDocument();
  });

  test('marca como obrigatório visualmente', () => {
    render(
      <FormWrapper>
        {(control) => <CnpjField name="cnpj" label="CNPJ" required={true} control={control} />}
      </FormWrapper>
    );
    expect(screen.getByText('*')).toBeInTheDocument();
  });
});