import React from 'react';
import { render, screen } from '@testing-library/react';
import { useForm, type Control } from 'react-hook-form';
import { PisPasepField } from './PisPasepField';

const FormWrapper = ({ children }: { children: (control: Control) => React.ReactElement }) => {
  const { control } = useForm();
  return children(control);
};

describe('PisPasepField', () => {
  test('renderiza input com label PIS/PASEP', () => {
    render(
      <FormWrapper>
        {(control) => <PisPasepField name="pis_pasep" label="PIS/PASEP" control={control} />}
      </FormWrapper>
    );
    expect(screen.getByText(/PIS\/PASEP/i)).toBeInTheDocument();
  });

  test('exibe erro quando passado', () => {
    render(
      <FormWrapper>
        {(control) => <PisPasepField name="pis_pasep" label="PIS/PASEP" error="PIS/PASEP inválido" control={control} />}
      </FormWrapper>
    );
    expect(screen.getByText(/PIS\/PASEP inválido/i)).toBeInTheDocument();
  });

  test('marca como obrigatório visualmente', () => {
    render(
      <FormWrapper>
        {(control) => <PisPasepField name="pis_pasep" label="PIS/PASEP" required={true} control={control} />}
      </FormWrapper>
    );
    expect(screen.getByText('*')).toBeInTheDocument();
  });

  test('renderiza input com label', () => {
    render(
      <FormWrapper>
        {(control) => <PisPasepField name="pis_pasep" label="PIS/PASEP" control={control} />}
      </FormWrapper>
    );
    expect(screen.getByLabelText(/PIS\/PASEP/i)).toBeInTheDocument();
  });
});