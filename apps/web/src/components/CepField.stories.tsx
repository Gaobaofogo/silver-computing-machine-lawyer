import type { Meta, StoryObj } from '@storybook/react';
import { CepField } from './CepField';

const meta: Meta<typeof CepField> = {
  title: 'Components/Fields/CepField',
  component: CepField,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof CepField>;

export const Default: Story = {
  args: {
    name: 'cep',
    label: 'CEP',
    required: true,
  },
};

export const Optional: Story = {
  args: {
    name: 'cep',
    label: 'CEP',
    required: false,
  },
};