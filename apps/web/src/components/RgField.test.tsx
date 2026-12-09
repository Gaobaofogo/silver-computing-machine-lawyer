import React from 'react';
import { render, screen } from '@testing-library/react';
import { useForm, type Control } from 'react-hook-form';
import { RgField } from './RgField';

const FormWrapper = ({ children }: { children: (control: Control) => React.ReactElement }) => {
  const { control } = useForm();
  return children(control);
};

describe('RgField', () => {
  test('renderiza input com label RG', () => {
    render(
      <FormWrapper>
        {(control) => <RgField name="rg" label="RG" control={control} />}
      </FormWrapper>
    );
    expect(screen.getByText(/RG/i)).toBeInTheDocument();
  });

  test('exibe erro quando passado', () => {
    render(
      <FormWrapper>
        {(control) => <RgField name="rg" label="RG" error="RG inválido" control={control} />}
      </FormWrapper>
    );
    expect(screen.getByText(/RG inválido/i)).toBeInTheDocument();
  });

  test('marca como obrigatório visualmente', () => {
    render(
      <FormWrapper>
        {(control) => <RgField name="rg" label="RG" required={true} control={control} />}
      </FormWrapper>
    );
    expect(screen.getByText('*')).toBeInTheDocument();
  });

  test('renderiza input com label', () => {
    render(
      <FormWrapper>
        {(control) => <RgField name="rg" label="RG" control={control} />}
      </FormWrapper>
    );
    expect(screen.getByLabelText(/RG/i)).toBeInTheDocument();
  });
});