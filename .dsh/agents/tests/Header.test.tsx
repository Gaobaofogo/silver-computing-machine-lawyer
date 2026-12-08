import { render, screen } from '@testing-library/react';
import { Header } from '../src/components/Header';

test('renders header with navigation links', () => {
  render(<Header />);
  const header = screen.getByRole('banner');
  expect(header).toBeInTheDocument();
  expect(screen.getByText(/Home/i)).toBeInTheDocument();
  expect(screen.getByText(/Documents/i)).toBeInTheDocument();
});