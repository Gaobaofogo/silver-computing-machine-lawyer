import type { Meta, StoryObj } from '@storybook/react';
import { CnpjField } from './CnpjField';

const meta: Meta<typeof CnpjField> = {
  title: 'Components/Fields/CnpjField',
  component: CnpjField,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof CnpjField>;

export const Default: Story = {
  args: {
    name: 'cnpj',
    label: 'CNPJ',
    required: false,
  },
};

export const Required: Story = {
  args: {
    name: 'cnpj',
    label: 'CNPJ',
    required: true,
  },
};
