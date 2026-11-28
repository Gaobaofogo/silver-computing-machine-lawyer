export interface MaskedFieldProps {
  name: string;
  control: any;
  label: string;
  error?: string;
  required?: boolean;
  type?: 'cpf' | 'cnpj' | 'telefone' | 'email' | 'rg' | 'pis_pasep' | 'cep';
  placeholder?: string;
}

export interface MaskedFieldReturn {
  formattedValue: string;
  valueToSubmit: string;
}