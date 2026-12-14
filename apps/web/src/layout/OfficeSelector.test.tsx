import { render, screen, fireEvent } from '@testing-library/react';
import { OfficeSelector } from './OfficeSelector';
import { useCurrentOffice } from '../contexts/OfficeContext';

vi.mock('../contexts/OfficeContext');

const mockSetCurrentOffice = vi.fn();

const baseContext = {
  currentOffice: null,
  setCurrentOffice: mockSetCurrentOffice,
} as any;

const withCurrentOffice = (office: { escritorio_id: string; nome_fantasia: string }) => ({
  ...baseContext,
  currentOffice: office,
});

describe('OfficeSelector', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSetCurrentOffice.mockClear();
  });

  const renderSelector = (offices: { escritorio_id: string; nome_fantasia: string }[]) => {
    vi.mocked(useCurrentOffice).mockReturnValue(baseContext);
    return render(<OfficeSelector offices={offices} />);
  };

  test('renders selector when user has multiple offices', () => {
    const offices = [
      { escritorio_id: '1', nome_fantasia: 'Office A' },
      { escritorio_id: '2', nome_fantasia: 'Office B' },
    ];
    renderSelector(offices);
    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });

  test('renders selector even when user has only one office (always visible)', () => {
    const singleOffice = [{ escritorio_id: '1', nome_fantasia: 'Office A' }];
    renderSelector(singleOffice);
    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });

  test('shows current office as selected option', () => {
    const offices = [
      { escritorio_id: '1', nome_fantasia: 'Office A' },
      { escritorio_id: '2', nome_fantasia: 'Office B' },
    ];
    vi.mocked(useCurrentOffice).mockReturnValue(withCurrentOffice(offices[0]));
    render(<OfficeSelector offices={offices} />);
    const select = screen.getByRole('combobox');
    expect(select).toHaveValue('1');
  });

  test('updates current office when selecting an existing office', () => {
    const offices = [
      { escritorio_id: '1', nome_fantasia: 'Office A' },
      { escritorio_id: '2', nome_fantasia: 'Office B' },
    ];
    renderSelector(offices);
    const selector = screen.getByRole('combobox');
    fireEvent.change(selector, { target: { value: '2' } });
    expect(mockSetCurrentOffice).toHaveBeenCalledWith('2');
  });

  test('selecting an unknown value does not call setCurrentOffice', () => {
    const offices = [
      { escritorio_id: '1', nome_fantasia: 'Office A' },
      { escritorio_id: '2', nome_fantasia: 'Office B' },
    ];
    renderSelector(offices);
    const selector = screen.getByRole('combobox');
    fireEvent.change(selector, { target: { value: 'does-not-exist' } });
    expect(mockSetCurrentOffice).not.toHaveBeenCalled();
  });
});