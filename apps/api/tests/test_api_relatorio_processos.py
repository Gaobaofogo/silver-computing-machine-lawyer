"""Relatório de Processos filtrado (spec relatorios-processos-por-parte, ticket 03).

Seam: o endpoint HTTP `GET /reports/processos`, com os mesmos filtros opcionais
de `GET /processos`. Semeadura e leitura do PDF reaproveitam os helpers do
Processos por Reclamado.
"""
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, select

from apps.api.src.infra import database
from apps.api.src.main import app
from apps.api.src.models.audit import LogsAcesso
from apps.api.src.models.auth import Role
from apps.api.tests.test_api_processos_por_reclamado import (
    ADVOGADO_A,
    ENDERECO_DINIZ,
    ESCRITORIO_A,
    ESCRITORIO_B,
    USUARIO_A2,
    _criar_cliente,
    _login_como,
    _paginas,
    _seed_escritorio,
    _seed_processo,
    _seed_reclamado,
    _seed_usuario,
    _posicao,
    _separadores,
    _texto,
    _trechos,
    _ys,
)


@pytest.fixture
def client():
    _seed_escritorio(ESCRITORIO_A, "Diniz Macedo Advogados", endereco=ENDERECO_DINIZ)
    _seed_usuario(ADVOGADO_A, ESCRITORIO_A, "Joel Martins de Macedo Filho")
    _login_como(ADVOGADO_A, ESCRITORIO_A)
    return TestClient(app)


def _relatorio(client, **params):
    return client.get("/reports/processos", params=params)


# --- Reclamado só ---------------------------------------------------------------


def test_so_reclamado_titulo_processo_por_reclamado_e_so_os_dele(client):
    cid = _criar_cliente(client)
    zortea = _seed_reclamado(razao="ZORTEA CONSTRUÇÕES LTDA")
    outro = _seed_reclamado(razao="OUTRA EMPRESA SA", cnpj="33000167000101")
    _seed_processo(cid, zortea, numero="Z-1")
    _seed_processo(cid, outro, numero="O-1")

    r = _relatorio(client, id_reclamado=zortea)

    assert r.status_code == 200, r.text
    assert r.headers["Content-Type"] == "application/pdf"
    assert r.headers["Content-Disposition"] == (
        f"attachment; filename=processos_por_reclamado_{zortea}.pdf"
    )
    texto = _texto(r.content)
    assert "Processo por Reclamado" in texto
    assert "Z-1" in texto
    assert "O-1" not in texto
    assert "83.693.366/0012-73" in texto


# --- Cliente + Reclamado --------------------------------------------------------


def test_cliente_e_reclamado_titulo_processo_por_cliente_e_so_os_dois(client):
    joao = _criar_cliente(client, nome="JOÃO DA SILVA JÚNIOR", cpf="529.982.247-25")
    maria = _criar_cliente(client, nome="Maria Aparecida", cpf="111.444.777-35")
    zortea = _seed_reclamado()
    outro = _seed_reclamado(razao="OUTRA EMPRESA SA", cnpj="33000167000101")
    _seed_processo(joao, zortea, numero="JZ-1")
    _seed_processo(maria, zortea, numero="MZ-1")
    _seed_processo(joao, outro, numero="JO-1")

    r = _relatorio(client, id_cliente=joao, id_reclamado=zortea)

    assert r.status_code == 200, r.text
    assert r.headers["Content-Disposition"] == (
        f"attachment; filename=processos_por_cliente_{joao}_{zortea}.pdf"
    )
    texto = _texto(r.content)
    assert "Processo por Cliente" in texto
    assert "JZ-1" in texto
    assert "MZ-1" not in texto and "JO-1" not in texto
    assert "529.982.247-25" in texto


# --- Sem parte ------------------------------------------------------------------


def test_sem_parte_titulo_relatorio_de_processos_com_cada_reclamado_no_seu_bloco(client):
    cid = _criar_cliente(client)
    zortea = _seed_reclamado()
    jose = _seed_reclamado(tipo="pf", nome="José da Silva", cpf="98765432100")
    t0 = datetime(2024, 1, 1, tzinfo=timezone.utc)
    _seed_processo(cid, zortea, numero="ANTIGO", data_autua=date(2024, 5, 1), created_at=t0)
    _seed_processo(cid, jose, numero="RECENTE", data_autua=date(2025, 5, 1),
                   created_at=t0 + timedelta(days=1))
    _seed_processo(cid, jose, numero="SEM-DATA", created_at=t0 - timedelta(days=1))

    r = _relatorio(client)

    assert r.status_code == 200, r.text
    assert r.headers["Content-Disposition"] == "attachment; filename=relatorio_processos.pdf"
    texto = _texto(r.content)
    assert "Relatório de Processos" in texto
    assert "Processo por Reclamado" not in texto
    assert "83.693.366/0012-73" in texto and "987.654.321-00" in texto
    trechos = _trechos(r.content)
    # Mesma ordem dos outros relatórios: autuação decrescente, sem data por último.
    assert _posicao(trechos, "RECENTE") < _posicao(trechos, "ANTIGO") < _posicao(trechos, "SEM-DATA")
    # Cada ficha traz o próprio Reclamado.
    assert _posicao(trechos, "RECENTE") < _posicao(trechos, "José da Silva") \
        < _posicao(trechos, "ANTIGO") < _posicao(trechos, "ZORTEA CONSTRUÇÕES LTDA")


def test_sem_parte_so_processos_do_escritorio(client):
    cid = _criar_cliente(client)
    _seed_processo(cid, _seed_reclamado(), numero="MEU")
    _seed_processo(cid, _seed_reclamado(ESCRITORIO_B), ESCRITORIO_B, numero="ALHEIO")

    texto = _texto(_relatorio(client).content)

    assert "MEU" in texto
    assert "ALHEIO" not in texto


def test_so_cliente_agrupa_por_reclamado_em_ordem_alfabetica(client):
    joao = _criar_cliente(client, nome="JOÃO DA SILVA JÚNIOR", cpf="529.982.247-25")
    maria = _criar_cliente(client, nome="Maria Aparecida", cpf="111.444.777-35")
    zortea = _seed_reclamado(razao="ZORTEA CONSTRUÇÕES LTDA")
    alfa = _seed_reclamado(razao="alfa comércio sa", cnpj="33000167000101")
    jose = _seed_reclamado(tipo="pf", nome="José da Silva", cpf="98765432100")
    sem_processo_do_joao = _seed_reclamado(razao="BETA LTDA", cnpj="11222333000181")
    t0 = datetime(2024, 1, 1, tzinfo=timezone.utc)
    _seed_processo(joao, zortea, numero="Z-ANTIGO", data_autua=date(2024, 5, 1), created_at=t0)
    _seed_processo(joao, alfa, numero="A-1", data_autua=date(2023, 1, 1))
    _seed_processo(joao, zortea, numero="Z-RECENTE", data_autua=date(2025, 5, 1),
                   created_at=t0 + timedelta(days=1))
    _seed_processo(joao, jose, numero="J-1", data_autua=date(2025, 1, 1))
    _seed_processo(maria, sem_processo_do_joao, numero="B-MARIA")

    r = _relatorio(client, id_cliente=joao)

    assert r.status_code == 200, r.text
    texto = _texto(r.content)
    assert "Processos por Cliente" in texto
    assert "Relatório de Processos" not in texto
    assert "BETA LTDA" not in texto and "B-MARIA" not in texto
    trechos = _trechos(r.content)
    # Um subtítulo por Reclamado (nome e documento mascarado), em ordem alfabética,
    # seguido só dos Processos dele, na ordem usual dos relatórios.
    alfa_h = _posicao(trechos, "alfa comércio sa — 33.000.167/0001-01")
    jose_h = _posicao(trechos, "José da Silva — 987.654.321-00")
    zortea_h = _posicao(trechos, "ZORTEA CONSTRUÇÕES LTDA — 83.693.366/0012-73")
    assert alfa_h < _posicao(trechos, "A-1") < jose_h < _posicao(trechos, "J-1") < zortea_h \
        < _posicao(trechos, "Z-RECENTE") < _posicao(trechos, "Z-ANTIGO")


def test_so_cliente_subtitulo_nunca_fica_sozinho_no_fim_da_pagina(client):
    cid = _criar_cliente(client)
    primeiro = _seed_reclamado(razao="AAA PRIMEIRO LTDA")
    segundo = _seed_reclamado(razao="BBB SEGUNDO LTDA", cnpj="33000167000101")
    # Fichas suficientes do 1º grupo para empurrar o 2º subtítulo ao pé da página 1.
    for n in range(3):
        _seed_processo(cid, primeiro, numero=f"P-{n}", data_autua=date(2025, 1, 1 + n))
    _seed_processo(cid, segundo, numero="S-0")

    r = _relatorio(client, id_cliente=cid)

    assert r.status_code == 200, r.text
    trechos = _trechos(r.content)
    subtitulo = _posicao(trechos, "BBB SEGUNDO LTDA — 33.000.167/0001-01")
    ficha = _posicao(trechos, "S-0")
    assert subtitulo[0] == ficha[0] == 2, (subtitulo, ficha)
    paginas = _paginas(r.content)
    assert len(paginas) == 2
    assert "Página 1 de 2" in paginas[0] and "Página 2 de 2" in paginas[1]


# --- Separador entre fichas -----------------------------------------------------


def test_regua_entre_cada_duas_fichas_da_mesma_pagina(client):
    cid = _criar_cliente(client)
    rid = _seed_reclamado()
    for n in range(3):
        _seed_processo(cid, rid, numero=f"P-{n}", data_autua=date(2025, 1, 1 + n))

    r = _relatorio(client, id_reclamado=rid)

    assert r.status_code == 200, r.text
    assert len(_paginas(r.content)) == 1
    separadores = _separadores(r.content, "Processo por Reclamado")
    assert len(separadores) == 2, separadores
    trechos = _trechos(r.content)
    observacoes = _ys(trechos, "Observações")
    identificacoes = _ys(trechos, "Identificação do Processo")
    for i, (_, y) in enumerate(sorted(separadores)):
        assert observacoes[i] < y < identificacoes[i + 1], (i, y)


def test_um_unico_processo_nao_tem_regua(client):
    cid = _criar_cliente(client)
    rid = _seed_reclamado()
    _seed_processo(cid, rid, numero="P-0")

    r = _relatorio(client, id_reclamado=rid)

    assert r.status_code == 200, r.text
    assert _separadores(r.content, "Processo por Reclamado") == []


def test_ficha_que_abre_pagina_de_continuacao_nao_tem_regua_acima(client):
    cid = _criar_cliente(client)
    for n in range(5):
        rid = _seed_reclamado(razao=f"RECLAMADO {n} LTDA")
        _seed_processo(cid, rid, numero=f"P-{n}", data_autua=date(2025, 1, 1 + n))

    r = _relatorio(client)

    assert r.status_code == 200, r.text
    paginas = _paginas(r.content)
    assert len(paginas) == 2
    separadores = _separadores(r.content, "Relatório de Processos")
    assert len(separadores) == 5 - 2, separadores
    trechos = _trechos(r.content)
    primeiro_rotulo_p2 = _ys(trechos, "Identificação do Processo", pagina=2)[0]
    assert all(y > primeiro_rotulo_p2 for n, y in separadores if n == 2), separadores


def test_so_cliente_regua_entre_fichas_do_grupo_e_acima_do_subtitulo_seguinte(client):
    cid = _criar_cliente(client)
    primeiro = _seed_reclamado(razao="AAA PRIMEIRO LTDA")
    segundo = _seed_reclamado(razao="BBB SEGUNDO LTDA", cnpj="33000167000101")
    _seed_processo(cid, primeiro, numero="P-0", data_autua=date(2025, 1, 2))
    _seed_processo(cid, primeiro, numero="P-1", data_autua=date(2025, 1, 1))
    _seed_processo(cid, segundo, numero="S-0")

    r = _relatorio(client, id_cliente=cid)

    assert r.status_code == 200, r.text
    assert len(_paginas(r.content)) == 1
    trechos = _trechos(r.content)
    _, sub_1 = _posicao(trechos, "AAA PRIMEIRO LTDA — 83.693.366/0012-73")
    _, sub_2 = _posicao(trechos, "BBB SEGUNDO LTDA — 33.000.167/0001-01")
    _, p1 = _posicao(trechos, "P-1")
    observacoes = _ys(trechos, "Observações")
    identificacoes = _ys(trechos, "Identificação do Processo")
    separadores = sorted(y for _, y in _separadores(r.content, "Processos por Cliente"))
    assert len(separadores) == 2, separadores
    # Nenhuma acima do 1º subtítulo; uma entre P-0 e P-1; uma acima do 2º subtítulo.
    assert sub_1 < observacoes[0] < separadores[0] < identificacoes[1] < p1
    assert observacoes[1] < separadores[1] < sub_2


def test_so_cliente_subtitulo_que_abre_pagina_de_continuacao_nao_tem_regua_acima(client):
    cid = _criar_cliente(client)
    primeiro = _seed_reclamado(razao="AAA PRIMEIRO LTDA")
    segundo = _seed_reclamado(razao="BBB SEGUNDO LTDA", cnpj="33000167000101")
    # Fichas suficientes do 1º grupo para empurrar o 2º subtítulo à página 2.
    for n in range(3):
        _seed_processo(cid, primeiro, numero=f"P-{n}", data_autua=date(2025, 1, 1 + n))
    for n in range(2):
        _seed_processo(cid, segundo, numero=f"S-{n}", data_autua=date(2025, 1, 1 + n))

    r = _relatorio(client, id_cliente=cid)

    assert r.status_code == 200, r.text
    paginas = _paginas(r.content)
    assert len(paginas) == 2
    trechos = _trechos(r.content)
    pagina, subtitulo = _posicao(trechos, "BBB SEGUNDO LTDA — 33.000.167/0001-01")
    assert pagina == 2
    separadores = _separadores(r.content, "Processos por Cliente")
    assert len(separadores) == 5 - 2, separadores
    # Na página 2, só a régua entre S-1 e S-0, abaixo do subtítulo.
    na_pagina_2 = [y for n, y in separadores if n == 2]
    assert len(na_pagina_2) == 1 and na_pagina_2[0] > subtitulo, separadores


def test_so_cliente_filtros_extras_estreitam_e_reclamado_sem_processo_nao_tem_subtitulo(client):
    cid = _criar_cliente(client)
    zortea = _seed_reclamado()
    outro = _seed_reclamado(razao="OUTRA EMPRESA SA", cnpj="33000167000101")
    _seed_processo(cid, zortea, numero="TRAB-1", area="Trabalhista")
    _seed_processo(cid, outro, numero="CIV-1", area="Civel")

    r = _relatorio(client, id_cliente=cid, area="Trabalhista")

    assert r.status_code == 200, r.text
    texto = _texto(r.content)
    assert "Área: Direito do Trabalho" in texto
    assert "TRAB-1" in texto and "ZORTEA CONSTRUÇÕES LTDA — 83.693.366/0012-73" in texto
    assert "CIV-1" not in texto and "OUTRA EMPRESA SA" not in texto


def test_so_cliente_nome_do_arquivo(client):
    cid = _criar_cliente(client)
    _seed_processo(cid, _seed_reclamado(), numero="C-1")
    outro = _criar_cliente(client, nome="Maria Aparecida", cpf="111.444.777-35")
    _seed_processo(outro, _seed_reclamado(), numero="M-1")

    r = _relatorio(client, id_cliente=cid)

    assert r.status_code == 200, r.text
    assert r.headers["Content-Disposition"] == (
        f"attachment; filename=processos_por_cliente_{cid}.pdf"
    )
    texto = _texto(r.content)
    assert "C-1" in texto and "M-1" not in texto


# --- Linha de filtros e filtros extras ------------------------------------------


def test_linha_de_filtros_com_area_rito_e_periodo(client):
    rid = _seed_reclamado()
    _seed_processo(_criar_cliente(client), rid, data_autua=date(2025, 3, 10))

    r = _relatorio(client, id_reclamado=rid, area="Trabalhista", rito="Ordinario",
                   data_autuacao_de="2025-01-01", data_autuacao_ate="2025-12-31")

    assert r.status_code == 200, r.text
    trechos = _trechos(r.content)
    linha = "Área: Direito do Trabalho · Rito: Ordinário · Autuação de 01/01/2025 até 31/12/2025"
    assert _posicao(trechos, "Processo por Reclamado") < _posicao(trechos, linha) \
        < _posicao(trechos, "Identificação do Processo")


def test_linha_de_filtros_so_com_o_que_foi_aplicado(client):
    _seed_processo(_criar_cliente(client), _seed_reclamado(), data_autua=date(2025, 3, 10))

    texto = _texto(_relatorio(client, data_autuacao_de="2025-01-01").content)

    assert "Autuação a partir de 01/01/2025" in texto
    assert "Área:" not in texto and "Rito:" not in texto


def test_sem_filtros_extras_nao_ha_linha_de_filtros(client):
    rid = _seed_reclamado()
    _seed_processo(_criar_cliente(client), rid)

    texto = _texto(_relatorio(client, id_reclamado=rid).content)

    assert "Área:" not in texto and "Rito:" not in texto and "Autuação de" not in texto


@pytest.mark.parametrize("status,rotulo", [
    ("ativos", "Ativos"),
    ("Cadastrado", "Cadastrado"),
    ("Em Andamento", "Em Andamento"),
    ("Concluido", "Concluído"),
    ("Arquivado", "Arquivado"),
])
def test_linha_de_filtros_nomeia_o_status(client, status, rotulo):
    _seed_processo(_criar_cliente(client), _seed_reclamado(), status=status if status != "ativos"
                   else "Em Andamento")

    r = _relatorio(client, status=status)

    assert r.status_code == 200, r.text
    assert f"Status: {rotulo}" in _texto(r.content)


def test_linha_de_filtros_com_status_e_sem_numero_no_formato_dos_outros(client):
    _seed_processo(_criar_cliente(client), _seed_reclamado(), data_autua=date(2025, 3, 10))

    r = _relatorio(client, area="Trabalhista", status="ativos", sem_numero="true",
                   data_autuacao_de="2025-01-01")

    assert r.status_code == 200, r.text
    linha = ("Área: Direito do Trabalho · Status: Ativos · Sem número CNJ"
             " · Autuação a partir de 01/01/2025")
    assert linha in _texto(r.content)


def test_status_e_sem_numero_excluem_o_que_nao_casa(client):
    cid = _criar_cliente(client)
    rid = _seed_reclamado()
    _seed_processo(cid, rid, numero="ATIVO-COM-NUMERO", status="Em Andamento")
    _seed_processo(cid, rid, numero=None, status="Cadastrado", observacao="ATIVO-SEM-NUMERO")
    _seed_processo(cid, rid, numero=None, status="Arquivado", observacao="ARQUIVADO-SEM-NUMERO")

    texto = _texto(_relatorio(client, status="ativos", sem_numero="true").content)

    assert "ATIVO-SEM-NUMERO" in texto
    assert "ATIVO-COM-NUMERO" not in texto and "ARQUIVADO-SEM-NUMERO" not in texto


@pytest.mark.parametrize("params", [
    {"area": "Civel"},
    {"rito": "Sumario"},
    {"data_autuacao_de": "2025-01-01"},
    {"data_autuacao_ate": "2024-12-31"},
])
def test_cada_filtro_extra_exclui_o_que_nao_casa(client, params):
    cid = _criar_cliente(client)
    rid = _seed_reclamado()
    _seed_processo(cid, rid, numero="TRAB-ORD-2024", area="Trabalhista", rito="Ordinario",
                   data_autua=date(2024, 6, 1))
    _seed_processo(cid, rid, numero="CIV-SUM-2025", area="Civel", rito="Sumario",
                   data_autua=date(2025, 6, 1))

    texto = _texto(_relatorio(client, **params).content)

    esperado, excluido = (
        ("TRAB-ORD-2024", "CIV-SUM-2025") if "data_autuacao_ate" in params
        else ("CIV-SUM-2025", "TRAB-ORD-2024")
    )
    assert esperado in texto
    assert excluido not in texto


# --- Validação e erros ----------------------------------------------------------


@pytest.mark.parametrize("params,detail", [
    ({"id_cliente": "nao-e-uuid"}, "id_cliente em formato inválido"),
    ({"id_reclamado": "nao-e-uuid"}, "id_reclamado em formato inválido"),
    ({"area": "Espacial"}, "area invalida"),
    ({"rito": "Rapido"}, "rito invalida"),
    ({"status": "Ativos"}, "status invalido"),
    ({"data_autuacao_de": "10/01/2025"}, "data_autuacao_de invalida (YYYY-MM-DD)"),
    ({"data_autuacao_ate": "2025-13-01"}, "data_autuacao_ate invalida (YYYY-MM-DD)"),
    ({"data_autuacao_de": "2025-02-01", "data_autuacao_ate": "2025-01-01"},
     "data_autuacao_de nao pode ser maior que data_autuacao_ate"),
])
def test_parametros_invalidos_dao_400_como_em_get_processos(client, params, detail):
    r = _relatorio(client, **params)
    assert r.status_code == 400
    assert r.json() == {"detail": detail}
    lista = client.get("/processos", params=params)
    assert lista.status_code == 400
    assert lista.json() == {"detail": detail}


def test_cliente_de_outro_escritorio_ou_inexistente_da_404(client):
    _login_como(ADVOGADO_A, ESCRITORIO_B)
    alheio = _criar_cliente(client)
    _login_como(ADVOGADO_A, ESCRITORIO_A)

    for cid in (alheio, "00000000-0000-0000-0000-00000000ffff"):
        r = _relatorio(client, id_cliente=cid)
        assert r.status_code == 404
        assert r.json() == {"detail": "Cliente não encontrado ou não pertence ao seu escritório"}


def test_reclamado_de_outro_escritorio_ou_inexistente_da_404(client):
    alheio = _seed_reclamado(ESCRITORIO_B)
    for rid in (alheio, "00000000-0000-0000-0000-00000000ffff"):
        r = _relatorio(client, id_reclamado=rid)
        assert r.status_code == 404
        assert r.json() == {"detail": "Reclamado não encontrado ou não pertence ao seu escritório"}


def test_nenhum_processo_casando_da_404(client):
    _seed_processo(_criar_cliente(client), _seed_reclamado(), area="Trabalhista")

    for params in ({"area": "Penal"}, {"id_reclamado": _seed_reclamado(razao="SEM PROCESSOS")}):
        r = _relatorio(client, **params)
        assert r.status_code == 404
        assert r.json() == {"detail": "Nenhum processo encontrado para os filtros informados"}


def test_sem_vinculo_recebe_403(client):
    _login_como(USUARIO_A2, None)

    r = _relatorio(client)

    assert r.status_code == 403


# --- Papéis e auditoria ---------------------------------------------------------


def test_assistente_ve_o_rotulo_mas_nao_o_valor(client):
    _seed_processo(_criar_cliente(client), _seed_reclamado(), valor=Decimal("100000.00"))
    assert "100.000,00" in _texto(_relatorio(client).content)

    _seed_usuario(USUARIO_A2, ESCRITORIO_A, "Assis Tente", papel="assistente",
                  role=Role.ASSISTENTE)
    _login_como(USUARIO_A2, ESCRITORIO_A, role="assistente")
    r = _relatorio(client)

    assert r.status_code == 200, r.text
    texto = _texto(r.content)
    assert "Valor da causa" in texto
    assert "100.000,00" not in texto


def test_requisicao_gera_linha_em_logs_acesso(client):
    _seed_processo(_criar_cliente(client), _seed_reclamado())

    assert _relatorio(client).status_code == 200

    with Session(database.engine) as s:
        paths = [log.path for log in s.exec(select(LogsAcesso))]
    assert any(p.startswith("/reports/processos") for p in paths), paths


def test_so_cliente_assistente_ve_o_rotulo_mas_nao_o_valor(client):
    cid = _criar_cliente(client)
    _seed_processo(cid, _seed_reclamado(), valor=Decimal("100000.00"))
    _seed_usuario(USUARIO_A2, ESCRITORIO_A, "Assis Tente", papel="assistente",
                  role=Role.ASSISTENTE)
    _login_como(USUARIO_A2, ESCRITORIO_A, role="assistente")

    r = _relatorio(client, id_cliente=cid)

    assert r.status_code == 200, r.text
    texto = _texto(r.content)
    assert "Processos por Cliente" in texto
    assert "Valor da causa" in texto
    assert "100.000,00" not in texto
