import type { Meta, StoryObj } from '@storybook/react';
import { CpfField } from './CpfField';

const meta: Meta<typeof CpfField> = {
  title: 'Components/Fields/CpfField',
  component: CpfField,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof CpfField>;

export const Default: Story = {
  args: {
    name: 'cpf',
    label: 'CPF',
    required: true,
  },
};

export const Required: Story = {
  args: {
    name: 'cpf',
    label: 'CPF',
    required: true,
  },
};
