import type { Meta, StoryObj } from '@storybook/react';
import { PisPasepField } from './PisPasepField';

const meta: Meta<typeof PisPasepField> = {
  title: 'Components/Fields/PisPasepField',
  component: PisPasepField,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof PisPasepField>;

export const Default: Story = {
  args: {
    name: 'pis_pasep',
    label: 'PIS/PASEP',
    required: false,
  },
};

export const Required: Story = {
  args: {
    name: 'pis_pasep',
    label: 'PIS/PASEP',
    required: true,
  },
};
