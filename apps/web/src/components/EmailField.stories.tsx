import type { Meta, StoryObj } from '@storybook/react';
import { EmailField } from './EmailField';

const meta: Meta<typeof EmailField> = {
  title: 'Components/Fields/EmailField',
  component: EmailField,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof EmailField>;

export const Default: Story = {
  args: {
    name: 'email',
    label: 'E-mail',
    required: false,
  },
};

export const Required: Story = {
  args: {
    name: 'email',
    label: 'E-mail',
    required: true,
  },
};
