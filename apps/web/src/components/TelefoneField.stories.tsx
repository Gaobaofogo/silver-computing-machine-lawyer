import type { Meta, StoryObj } from '@storybook/react';
import { TelefoneField } from './TelefoneField';

const meta: Meta<typeof TelefoneField> = {
  title: 'Components/Fields/TelefoneField',
  component: TelefoneField,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof TelefoneField>;

export const Default: Story = {
  args: {
    name: 'telefone',
    label: 'Telefone',
    required: true,
  },
};

export const Optional: Story = {
  args: {
    name: 'telefone',
    label: 'Telefone',
    required: false,
  },
};