import type { Meta, StoryObj } from '@storybook/react';
import { RgField } from './RgField';

const meta: Meta<typeof RgField> = {
  title: 'Components/Fields/RgField',
  component: RgField,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof RgField>;

export const Default: Story = {
  args: {
    name: 'rg',
    label: 'RG',
    required: false,
  },
};

export const Required: Story = {
  args: {
    name: 'rg',
    label: 'RG',
    required: true,
  },
};