import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { CadastroReclamado } from '../src/components/CadastroReclamado';
import { ToastProvider } from '../src/components/ui/Toast';

describe('CadastroReclamado — ADR-0001 (PF/PJ)', () => {
  it('PJ não exibe CPF e exibe CNPJ', () => {
    render(<CadastroReclamado />, { wrapper: ToastProvider });
    fireEvent.change(screen.getByLabelText(/tipo/i), { target: { value: 'pj' } });
    expect(screen.queryByLabelText(/CPF/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/CNPJ/i)).toBeInTheDocument();
  });

  it('PF não exibe CNPJ e exibe CPF', () => {
    render(<CadastroReclamado />, { wrapper: ToastProvider });
    fireEvent.change(screen.getByLabelText(/tipo/i), { target: { value: 'pf' } });
    expect(screen.queryByLabelText(/CNPJ/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/CPF/i)).toBeInTheDocument();
  });

  it('PJ exibe Razão Social', () => {
    render(<CadastroReclamado />, { wrapper: ToastProvider });
    fireEvent.change(screen.getByLabelText(/tipo/i), { target: { value: 'pj' } });
    expect(screen.getByLabelText(/Razão Social/i)).toBeInTheDocument();
  });

  it('PF não exibe Razão Social', () => {
    render(<CadastroReclamado />, { wrapper: ToastProvider });
    fireEvent.change(screen.getByLabelText(/tipo/i), { target: { value: 'pf' } });
    expect(screen.queryByLabelText(/Razão Social/i)).not.toBeInTheDocument();
  });

  it('PJ chama fetch /api/reclamados com payload completo', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ status: 'criado', reclamado: { tipo: 'pj', cnpj: '11.222.333/0001-81', razao: 'Empresa X Ltda', endereco: { logradouro: 'Rua', numero: '1', bairro: 'Centro', cidade: 'Fortaleza', uf: 'CE', cep: '60115-001' } } })
    });
    vi.stubGlobal('fetch', fetchMock);
    
    render(<CadastroReclamado />, { wrapper: ToastProvider });
    fireEvent.change(screen.getByLabelText(/tipo/i), { target: { value: 'pj' } });
    fireEvent.change(screen.getByLabelText(/CNPJ/i), { target: { value: '11.222.333/0001-81' } });
    fireEvent.change(screen.getByLabelText(/Razão Social/i), { target: { value: 'Empresa X Ltda' } });
    fireEvent.change(screen.getByLabelText(/logradouro/i), { target: { value: 'Rua das Flores' } });
    fireEvent.change(screen.getByLabelText(/número|numero/i), { target: { value: '123' } });
    fireEvent.change(screen.getByLabelText(/bairro/i), { target: { value: 'Centro' } });
    fireEvent.change(screen.getByLabelText(/cidade/i), { target: { value: 'Fortaleza' } });
    fireEvent.change(screen.getByLabelText(/^uf/i), { target: { value: 'CE' } });
    fireEvent.change(screen.getByLabelText(/cep/i), { target: { value: '60115-001' } });
    fireEvent.submit(screen.getByRole('form'));
    
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/reclamados$/);
    const body = JSON.parse(String(init.body));
    expect(body.tipo).toBe('pj');
    expect(body.cnpj).toBe('11.222.333/0001-81');
    expect(body.razao).toBe('Empresa X Ltda');
  });

  it('PJ chama fetch /api/reclamados com payload completo', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ status: 'criado', reclamado: { tipo: 'pj', cnpj: '11.222.333/0001-81', razao: 'Empresa X Ltda', endereco: { logradouro: 'Rua', numero: '1', bairro: 'Centro', cidade: 'Fortaleza', uf: 'CE', cep: '60115-001' } } })
    });
    vi.stubGlobal('fetch', fetchMock);
    
    render(<CadastroReclamado />, { wrapper: ToastProvider });
    fireEvent.change(screen.getByLabelText(/tipo/i), { target: { value: 'pj' } });
    fireEvent.change(screen.getByLabelText(/CNPJ/i), { target: { value: '11.222.333/0001-81' } });
    fireEvent.change(screen.getByLabelText(/Razão Social/i), { target: { value: 'Empresa X Ltda' } });
    fireEvent.change(screen.getByLabelText(/logradouro/i), { target: { value: 'Rua das Flores' } });
    fireEvent.change(screen.getByLabelText(/número|numero/i), { target: { value: '123' } });
    fireEvent.change(screen.getByLabelText(/bairro/i), { target: { value: 'Centro' } });
    fireEvent.change(screen.getByLabelText(/cidade/i), { target: { value: 'Fortaleza' } });
    fireEvent.change(screen.getByLabelText(/^uf/i), { target: { value: 'CE' } });
    fireEvent.change(screen.getByLabelText(/cep/i), { target: { value: '60115-001' } });
    fireEvent.submit(screen.getByRole('form'));
    
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/reclamados$/);
    const body = JSON.parse(String(init.body));
    expect(body.tipo).toBe('pj');
    expect(body.cnpj).toBe('11.222.333/0001-81');
    expect(body.razao).toBe('Empresa X Ltda');
  });

  it('PF chama fetch /api/reclamados com payload completo', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ status: 'criado', reclamado: { tipo: 'pf', cpf: '411.133.456-32', endereco: { logradouro: 'Rua', numero: '1', bairro: 'Centro', cidade: 'Fortaleza', uf: 'CE', cep: '60010-000' } } })
    });
    vi.stubGlobal('fetch', fetchMock);
    
    render(<CadastroReclamado />, { wrapper: ToastProvider });
    fireEvent.change(screen.getByLabelText(/tipo/i), { target: { value: 'pf' } });
    fireEvent.change(screen.getByLabelText(/CPF/i), { target: { value: '411.133.456-32' } });
    fireEvent.change(screen.getByLabelText(/telefone/i), { target: { value: '(85) 98765-4321' } });
    fireEvent.change(screen.getByLabelText(/logradouro/i), { target: { value: 'Rua das Flores' } });
    fireEvent.change(screen.getByLabelText(/número|numero/i), { target: { value: '123' } });
    fireEvent.change(screen.getByLabelText(/bairro/i), { target: { value: 'Centro' } });
    fireEvent.change(screen.getByLabelText(/cidade/i), { target: { value: 'Fortaleza' } });
    fireEvent.change(screen.getByLabelText(/^uf/i), { target: { value: 'CE' } });
    fireEvent.change(screen.getByLabelText(/cep/i), { target: { value: '60010-000' } });
    fireEvent.submit(screen.getByRole('form'));
    
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/reclamados$/);
    const body = JSON.parse(String(init.body));
    expect(body.tipo).toBe('pf');
    expect(body.cpf).toBe('411.133.456-32');
    expect(body.endereco).toEqual({
      logradouro: 'Rua das Flores',
      numero: '123',
      bairro: 'Centro',
      cidade: 'Fortaleza',
      uf: 'CE',
      cep: '60010-000',
    });
  });

  it('não envia pis_pasep no corpo da requisição (não causa 422)', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ status: 'criado', reclamado: { tipo: 'pf', cpf: '411.133.456-32', endereco: { logradouro: 'Rua', numero: '1', bairro: 'Centro', cidade: 'Fortaleza', uf: 'CE', cep: '60010-000' } } })
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<CadastroReclamado />, { wrapper: ToastProvider });

    // PisPasepField deve estar ausente do formulário de Reclamado
    expect(screen.queryByLabelText(/PIS/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/tipo/i), { target: { value: 'pf' } });
    fireEvent.change(screen.getByLabelText(/CPF/i), { target: { value: '411.133.456-32' } });
    fireEvent.change(screen.getByLabelText(/logradouro/i), { target: { value: 'Rua das Flores' } });
    fireEvent.change(screen.getByLabelText(/número|numero/i), { target: { value: '123' } });
    fireEvent.change(screen.getByLabelText(/bairro/i), { target: { value: 'Centro' } });
    fireEvent.change(screen.getByLabelText(/cidade/i), { target: { value: 'Fortaleza' } });
    fireEvent.change(screen.getByLabelText(/^uf/i), { target: { value: 'CE' } });
    fireEvent.change(screen.getByLabelText(/cep/i), { target: { value: '60010-000' } });
    fireEvent.submit(screen.getByRole('form'));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/reclamados$/);
    const body = JSON.parse(String(init.body));
    expect(body.pis_pasep).toBeUndefined();
  });

  it('erro da API ao cadastrar aparece como aviso de erro', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ detail: 'conflito' }), { status: 409, headers: { 'Content-Type': 'application/json' } }),
    ));
    render(<CadastroReclamado />, { wrapper: ToastProvider });
    fireEvent.change(screen.getByLabelText(/tipo/i), { target: { value: 'pj' } });
    fireEvent.change(screen.getByLabelText(/CNPJ/i), { target: { value: '11.222.333/0001-81' } });
    fireEvent.change(screen.getByLabelText(/Razão Social/i), { target: { value: 'Empresa X Ltda' } });
    fireEvent.change(screen.getByLabelText(/logradouro/i), { target: { value: 'Rua das Flores' } });
    fireEvent.change(screen.getByLabelText(/número|numero/i), { target: { value: '123' } });
    fireEvent.change(screen.getByLabelText(/bairro/i), { target: { value: 'Centro' } });
    fireEvent.change(screen.getByLabelText(/cidade/i), { target: { value: 'Fortaleza' } });
    fireEvent.change(screen.getByLabelText(/^uf/i), { target: { value: 'CE' } });
    fireEvent.change(screen.getByLabelText(/cep/i), { target: { value: '60115-001' } });
    fireEvent.submit(screen.getByRole('form'));
    const notifications = screen.getByRole('region', { name: /Notificações/ });
    expect(await within(notifications).findByText('Erro na API (409).')).toBeInTheDocument();
  });
});

const preencherEndereco = () => {
  fireEvent.change(screen.getByLabelText(/logradouro/i), { target: { value: 'Rua das Flores' } });
  fireEvent.change(screen.getByLabelText(/número|numero/i), { target: { value: '123' } });
  fireEvent.change(screen.getByLabelText(/bairro/i), { target: { value: 'Centro' } });
  fireEvent.change(screen.getByLabelText(/cidade/i), { target: { value: 'Fortaleza' } });
  fireEvent.change(screen.getByLabelText(/^uf/i), { target: { value: 'CE' } });
  fireEvent.change(screen.getByLabelText(/cep/i), { target: { value: '60115-001' } });
};

describe('CadastroReclamado — validação no field module', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('CNPJ inválido bloqueia o envio e mostra o erro no campo', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    render(<CadastroReclamado />, { wrapper: ToastProvider });
    fireEvent.change(screen.getByLabelText(/tipo/i), { target: { value: 'pj' } });
    fireEvent.change(screen.getByLabelText(/CNPJ/i), { target: { value: '11.222.333/0001-00' } });
    fireEvent.change(screen.getByLabelText(/Razão Social/i), { target: { value: 'Empresa X Ltda' } });
    preencherEndereco();
    fireEvent.submit(screen.getByRole('form'));

    expect(await screen.findByText('CNPJ inválido.')).toBeInTheDocument();
    expect(screen.getByLabelText(/CNPJ/i)).toHaveAttribute('aria-invalid', 'true');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('erros de endereço ficam visíveis ao enviar em branco', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    render(<CadastroReclamado />, { wrapper: ToastProvider });
    fireEvent.change(screen.getByLabelText(/tipo/i), { target: { value: 'pf' } });
    fireEvent.change(screen.getByLabelText(/CPF/i), { target: { value: '411.133.456-32' } });
    fireEvent.change(screen.getByLabelText(/bairro/i), { target: { value: 'C' } });
    fireEvent.submit(screen.getByRole('form'));

    expect(await screen.findByText('Logradouro: campo obrigatório.')).toBeInTheDocument();
    expect(screen.getByText('Número: campo obrigatório.')).toBeInTheDocument();
    expect(screen.getByText('Bairro deve ter ao menos 2 caracteres.')).toBeInTheDocument();
    expect(screen.getByText('Cidade: campo obrigatório.')).toBeInTheDocument();
    expect(screen.getByText('UF: campo obrigatório.')).toBeInTheDocument();
    expect(screen.getByText('CEP: campo obrigatório.')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('nomes acessíveis vêm dos rótulos visíveis', () => {
    render(<CadastroReclamado />, { wrapper: ToastProvider });
    fireEvent.change(screen.getByRole('combobox', { name: 'Tipo' }), { target: { value: 'pj' } });
    expect(screen.getByRole('textbox', { name: 'CNPJ' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Razão Social' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Nome' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Observações' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Telefone' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'E-mail' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'CEP' })).toBeInTheDocument();
  });
});