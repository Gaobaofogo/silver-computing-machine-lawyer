"""Contrato por Cliente (spec contrato-por-cliente).

Seam: os endpoints HTTP `GET /reports/contrato/{id_cliente}/processos` e
`GET /reports/contrato/{id_cliente}?id_processo=...`. O usuário logado é
simulado pelo override de `current_user` e semeado no banco (User +
VinculoEscritorio), porque a rota lê o papel do vínculo. Reclamados e
Processos são semeados direto no banco (CPF/CNPJ cifrados como em produção).
"""
import io
import re
import textwrap
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfReader
from sqlmodel import Session

from apps.api.src.auth.dependencies import current_user
from apps.api.src.infra import database
from apps.api.src.main import app
from apps.api.tests._secoes import semear_secoes
from apps.api.src.models.auth import Role, User
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.processo import Processo
from apps.api.src.models.reclamado import Reclamado
from apps.api.src.models.vinculo import VinculoEscritorio
from apps.api.src.services.crypto import encrypt

ESCRITORIO_A = "00000000-0000-0000-0000-0000000000a1"
ESCRITORIO_B = "00000000-0000-0000-0000-0000000000b2"
ADVOGADO_A = "00000000-0000-0000-0000-00000000a001"
USUARIO_A2 = "00000000-0000-0000-0000-00000000a002"
ADVOGADO_B = "00000000-0000-0000-0000-00000000b001"

MSG_GATE = "apenas advogados vinculados ao escritório podem gerar o contrato"
MSG_CLIENTE_404 = "Cliente não encontrado ou não pertence ao seu escritório"

ENDERECO = {
    "logradouro": "Rua das Acácias", "numero": "123", "bairro": "Petrópolis",
    "cidade": "Natal", "uf": "RN", "cep": "59064-365",
}


# --- Semeadura ----------------------------------------------------------------


def _seed_escritorio(escritorio_id, nome_fantasia):
    with Session(database.engine) as s:
        s.add(Escritorio(
            escritorio_id=UUID(escritorio_id),
            razao_social=f"{nome_fantasia} Ltda",
            nome_fantasia=nome_fantasia,
            cnpj="11.111.111/0001-11",
            endereco="Rua do Escritório, 1 - Mossoró - RN",
            telefone="(84) 3321-4225",
            email="contato@escritorio.test",
            responsavel_id=UUID("00000000-0000-0000-0000-000000000001"),
        ))
        s.commit()


def _seed_usuario(user_id, escritorio_id, nome, *, papel="advogado", role=Role.ADVOGADO):
    with Session(database.engine) as s:
        s.add(User(
            user_id=UUID(user_id),
            login=f"user-{user_id[-4:]}@test",
            nome=nome,
            role=role,
            senha_hash="$2b$12$" + "x" * 53,
            oab_uf="RN",
            oab_numero="1.851",
        ))
        s.add(VinculoEscritorio(user_id=UUID(user_id), escritorio_id=UUID(escritorio_id), role=papel))
        s.commit()


def _login_como(user_id, escritorio_id, role="advogado"):
    app.dependency_overrides[current_user] = lambda: {
        "user_id": user_id,
        "login": f"user-{user_id[-4:]}@test",
        "nome": "Usuário Teste",
        "role": role,
        "escritorio_id": escritorio_id,
    }


def _criar_cliente(client, nome="Carlos Drumond de Andrade", cpf="123.456.789-00"):
    r = client.post("/clientes", json={
        "nome_completo": nome, "cpf": cpf, "telefone": "84999991234",
        "endereco": ENDERECO, "estado_civil": "Casado", "profissao": "Escritor",
    })
    assert r.status_code == 201, r.text
    return r.json()["cliente"]["id"]


def _seed_reclamado(escritorio_id, *, tipo="pj", nome=None, razao=None, cpf=None, cnpj=None):
    with Session(database.engine) as s:
        row = Reclamado(
            escritorio_id=UUID(escritorio_id), tipo=tipo, nome=nome, razao=razao,
            cpf=encrypt(cpf) if cpf else None, cnpj=encrypt(cnpj) if cnpj else None,
            endereco=ENDERECO,
        )
        s.add(row)
        s.commit()
        return str(row.reclamado_id)


def _seed_processo(cliente_id, reclamado_id, escritorio_id=ESCRITORIO_A, *, numero=None,
                   data_autua=None, area="Trabalhista", rito="Ordinario",
                   created_at=None, observacao="Observação sigilosa do processo"):
    with Session(database.engine) as s:
        row = Processo(
            id_cliente=UUID(cliente_id), id_escritorio=UUID(escritorio_id),
            id_reclamado=UUID(reclamado_id), numero_processo=numero, data_autua=data_autua,
            valor_causa=Decimal("5000.00"), id_area=area, id_rito=rito, observacao=observacao,
        )
        if created_at is not None:
            row.created_at = created_at
        s.add(row)
        s.commit()
        return str(row.processo_id)


def _listar(client, cliente_id):
    return client.get(f"/reports/contrato/{cliente_id}/processos")


# --- Fixtures -------------------------------------------------------------------


@pytest.fixture
def client():
    _seed_escritorio(ESCRITORIO_A, "Diniz Macedo Advogados")
    _seed_usuario(ADVOGADO_A, ESCRITORIO_A, "Joel Martins de Macedo Filho")
    _login_como(ADVOGADO_A, ESCRITORIO_A)
    return TestClient(app)


# --- Listagem dos Processos do Cliente -------------------------------------------


def test_lista_processo_do_cliente_com_rotulos_de_exibicao(client):
    cid = _criar_cliente(client)
    rid = _seed_reclamado(ESCRITORIO_A, tipo="pj", razao="Petrobras S.A.", cnpj="33000167000101")
    pid = _seed_processo(cid, rid, numero="0000123-45.2024.5.21.0001",
                         data_autua=date(2024, 3, 15), area="Trabalhista", rito="Sumario")

    r = _listar(client, cid)

    assert r.status_code == 200, r.text
    assert r.json() == {"processos": [{
        "processo_id": pid,
        "numero_processo": "0000123-45.2024.5.21.0001",
        "data_autua": "2024-03-15",
        "area": "Direito do Trabalho",
        "rito": "Sumário",
        "reclamado_nome": "Petrobras S.A.",
    }]}


def test_reclamado_pessoa_fisica_usa_o_nome(client):
    cid = _criar_cliente(client)
    rid = _seed_reclamado(ESCRITORIO_A, tipo="pf", nome="José da Silva", cpf="98765432100")
    _seed_processo(cid, rid)

    [item] = _listar(client, cid).json()["processos"]

    assert item["reclamado_nome"] == "José da Silva"


@pytest.mark.parametrize("area, rotulo", [
    ("Trabalhista", "Direito do Trabalho"),
    ("Civel", "Direito Civil"),
    ("Previdenciario", "Direito Previdenciário"),
    ("Tributario", "Direito Tributário"),
    ("Penal", "Direito Penal"),
])
def test_rotulo_da_area(client, area, rotulo):
    cid = _criar_cliente(client)
    _seed_processo(cid, _seed_reclamado(ESCRITORIO_A, razao="Empresa"), area=area)

    [item] = _listar(client, cid).json()["processos"]

    assert item["area"] == rotulo


@pytest.mark.parametrize("rito, rotulo", [
    ("Ordinario", "Ordinário"), ("Sumario", "Sumário"), ("Especial", "Especial"),
])
def test_rotulo_do_rito(client, rito, rotulo):
    cid = _criar_cliente(client)
    _seed_processo(cid, _seed_reclamado(ESCRITORIO_A, razao="Empresa"), rito=rito)

    [item] = _listar(client, cid).json()["processos"]

    assert item["rito"] == rotulo


def test_processo_sem_numero_nem_data_vem_com_null(client):
    cid = _criar_cliente(client)
    _seed_processo(cid, _seed_reclamado(ESCRITORIO_A, razao="Empresa"))

    [item] = _listar(client, cid).json()["processos"]

    assert item["numero_processo"] is None
    assert item["data_autua"] is None


def test_lista_so_os_processos_deste_cliente_neste_escritorio(client):
    cid = _criar_cliente(client)
    outro = _criar_cliente(client, nome="Outro Cliente", cpf="111.444.777-35")
    rid = _seed_reclamado(ESCRITORIO_A, razao="Empresa")
    meu = _seed_processo(cid, rid, numero="meu")
    _seed_processo(outro, rid, numero="do outro cliente")
    _seed_processo(cid, _seed_reclamado(ESCRITORIO_B, razao="Alheia"), ESCRITORIO_B,
                   numero="de outro escritório")

    processos = _listar(client, cid).json()["processos"]

    assert [p["processo_id"] for p in processos] == [meu]


def test_ordem_data_autuacao_desc_nulas_por_ultimo_depois_criacao_desc(client):
    cid = _criar_cliente(client)
    rid = _seed_reclamado(ESCRITORIO_A, razao="Empresa")
    t0 = datetime(2024, 1, 1, tzinfo=timezone.utc)
    _seed_processo(cid, rid, numero="sem data, antigo", created_at=t0)
    _seed_processo(cid, rid, numero="2023", data_autua=date(2023, 5, 1), created_at=t0)
    _seed_processo(cid, rid, numero="sem data, recente", created_at=t0 + timedelta(days=2))
    _seed_processo(cid, rid, numero="2024, antigo", data_autua=date(2024, 5, 1), created_at=t0)
    _seed_processo(cid, rid, numero="2024, recente", data_autua=date(2024, 5, 1),
                   created_at=t0 + timedelta(days=1))

    numeros = [p["numero_processo"] for p in _listar(client, cid).json()["processos"]]

    assert numeros == [
        "2024, recente", "2024, antigo", "2023", "sem data, recente", "sem data, antigo",
    ]


def test_nunca_expoe_valor_da_causa_documentos_nem_observacoes(client):
    cid = _criar_cliente(client)
    rid = _seed_reclamado(ESCRITORIO_A, tipo="pj", razao="Empresa", cnpj="33000167000101")
    _seed_processo(cid, rid, observacao="Observação sigilosa do processo")

    r = _listar(client, cid)

    [item] = r.json()["processos"]
    assert set(item) == {
        "processo_id", "numero_processo", "data_autua", "area", "rito", "reclamado_nome",
    }
    for proibido in ("5000", "33000167000101", "33.000.167", "Observação sigilosa"):
        assert proibido not in r.text


def test_cliente_sem_processos_devolve_lista_vazia(client):
    cid = _criar_cliente(client)

    r = _listar(client, cid)

    assert r.status_code == 200
    assert r.json() == {"processos": []}


# --- Gate e erros --------------------------------------------------------------------


def test_id_cliente_malformado_e_422(client):
    assert _listar(client, "nao-e-uuid").status_code == 422


def test_cliente_inexistente_e_404(client):
    r = _listar(client, "00000000-0000-0000-0000-00000000dead")
    assert r.status_code == 404
    assert r.json() == {"detail": MSG_CLIENTE_404}


def test_cliente_de_outro_escritorio_e_404(client):
    cid = _criar_cliente(client)
    _seed_escritorio(ESCRITORIO_B, "Silva & Souza")
    _seed_usuario(ADVOGADO_B, ESCRITORIO_B, "Ana Souza")
    _login_como(ADVOGADO_B, ESCRITORIO_B)

    r = _listar(client, cid)

    assert r.status_code == 404
    assert r.json() == {"detail": MSG_CLIENTE_404}


def test_assistente_recebe_403_com_a_mensagem_do_contrato(client):
    cid = _criar_cliente(client)
    _seed_usuario(USUARIO_A2, ESCRITORIO_A, "Assis Tente", papel="assistente",
                  role=Role.ASSISTENTE)
    _login_como(USUARIO_A2, ESCRITORIO_A, role="assistente")

    r = _listar(client, cid)

    assert r.status_code == 403
    assert r.json() == {"detail": MSG_GATE}


def test_sem_vinculo_recebe_403(client):
    cid = _criar_cliente(client)
    _login_como(USUARIO_A2, None)

    r = _listar(client, cid)

    assert r.status_code == 403
    assert r.json() == {"detail": "sem vínculo com o escritório"}


def test_admin_global_auto_vinculado_como_advogado_lista(client):
    cid = _criar_cliente(client)
    _seed_usuario(USUARIO_A2, ESCRITORIO_A, "Admin Advogado", role=Role.ADMIN)
    _login_como(USUARIO_A2, ESCRITORIO_A, role="admin")

    assert _listar(client, cid).status_code == 200


# --- PDF do Contrato por Cliente ----------------------------------------------------

ENDERECO_DINIZ = (
    "Avenida Professor Antônio Campos, 400 - Costa e Silva - Mossoró - RN – CEP 59.625-620"
)

OBSERVACOES_REFERENCIA = (
    "O tipo de campo Autonumeração ID de Replicação no Microsoft Access (também "
    "conhecido como Replication ID ou GUID - Globally Unique Identifier) é uma forma "
    "especial de numeração automática criada para identificar registros de maneira."
)


def _cliente_referencia(client, **overrides):
    payload = {
        "nome_completo": "Carlos Drumond de Andrade",
        "cpf": "123.456.789-00",
        "telefone": "84999991234",
        "endereco": {**ENDERECO, "complemento": "Apartamento 1001"},
        "estado_civil": "Divorciado",
        "profissao": "Escritor",
        "observacao": "Observação do cadastro do cliente",
    }
    payload.update(overrides)
    r = client.post("/clientes", json=payload)
    assert r.status_code == 201, r.text
    return r.json()["cliente"]["id"]


def _processo_referencia(cliente_id, escritorio_id=ESCRITORIO_A, **overrides):
    rid = _seed_reclamado(escritorio_id, tipo="pj", razao="ZORTEA CONSTRUÇÕES LTDA",
                          cnpj="83693366001273")
    kwargs = {"observacao": OBSERVACOES_REFERENCIA, "numero": "0000999-11.2024.5.21.0001",
              "data_autua": date(2024, 3, 15)}
    kwargs.update(overrides)
    return _seed_processo(cliente_id, rid, escritorio_id, **kwargs)


def _contrato(client, cliente_id, processo_id):
    return client.get(f"/reports/contrato/{cliente_id}", params={"id_processo": processo_id})


CONTRATADO_TEXTO = (
    "DINIZ MACEDO ADVOGADOS, sociedade de advogados inscrita na OAB/RN sob o nº 123, "
    "com sede na Avenida Professor Antônio Campos, 400 - Mossoró - RN."
)
ATIVIDADE_TEXTO = "O escritório atuará com zelo em todas as fases do processo."
DAS_DESPESAS_TEXTO = "As custas e despesas do processo ficam a cargo do contratante."
ATOS_PROCESSUAIS_TEXTO = "Os atos processuais poderão ser substabelecidos a outro advogado."
HONORARIOS_TEXTO = (
    "Honorários de 30% sobre o proveito econômico obtido.\n"
    "\n"
    "  Pagamento em até 10 dias após o recebimento.  \n"
    "Multa de 10% em caso de desistência."
)
HONORARIOS_PARAGRAFOS = [
    "Honorários de 30% sobre o proveito econômico obtido.",
    "Pagamento em até 10 dias após o recebimento.",
    "Multa de 10% em caso de desistência.",
]
DURACAO_E_RESCISAO_TEXTO = "O contrato vale até o trânsito em julgado da ação."
FORO_TEXTO = "Fica eleito o foro da Comarca de Mossoró."

# Campo do Escritório → (título da seção, texto). Ordem = ordem no contrato.
TEXTOS_DO_CONTRATO = {
    "contratado": ("CONTRATADO", CONTRATADO_TEXTO),
    "atividade": ("3 - ATIVIDADE", ATIVIDADE_TEXTO),
    "das_despesas": ("4 - DAS DESPESAS", DAS_DESPESAS_TEXTO),
    "atos_processuais": ("5 - ATOS PROCESSUAIS", ATOS_PROCESSUAIS_TEXTO),
    "honorarios": ("6 - HONORÁRIOS", HONORARIOS_TEXTO),
    "duracao_e_rescisao": ("7 - DURAÇÃO E RESCISÃO", DURACAO_E_RESCISAO_TEXTO),
    "foro": ("8 - FORO", FORO_TEXTO),
}


_textos_semeados: dict[str, dict] = {}


@pytest.fixture(autouse=True)
def _esquece_textos_semeados():
    _textos_semeados.clear()


def _define_textos(escritorio_id, **textos):
    """Muda só os textos dados (os demais ficam) e semeia as Seções do Escritório com eles."""
    atuais = _textos_semeados.setdefault(escritorio_id, {})
    atuais.update(textos)
    semear_secoes(escritorio_id, **atuais)


@pytest.fixture
def client_diniz():
    _seed_escritorio(ESCRITORIO_A, "Diniz Macedo Advogados")
    _define_textos(ESCRITORIO_A, **{c: t for c, (_, t) in TEXTOS_DO_CONTRATO.items()})
    with Session(database.engine) as s:
        e = s.get(Escritorio, UUID(ESCRITORIO_A))
        e.endereco = ENDERECO_DINIZ
        e.email = "jmacedoadvogados@hotmail.com"
        s.add(e)
        s.commit()
    _seed_usuario(ADVOGADO_A, ESCRITORIO_A, "Joel Martins de Macedo Filho")
    _login_como(ADVOGADO_A, ESCRITORIO_A)
    return TestClient(app)


@pytest.fixture
def pdf_referencia(client_diniz):
    cid = _cliente_referencia(client_diniz)
    pid = _processo_referencia(cid)
    r = _contrato(client_diniz, cid, pid)
    assert r.status_code == 200, r.text
    r.ids = (cid, pid)
    return r


def _texto(pdf_bytes):
    return "\n".join(p.extract_text() for p in PdfReader(io.BytesIO(pdf_bytes)).pages)


def _paginas(pdf_bytes):
    return [p.extract_text() for p in PdfReader(io.BytesIO(pdf_bytes)).pages]


def _normaliza(s):
    return re.sub(r"\s+", " ", s).strip()


def _sem_espacos(s):
    return re.sub(r"\s+", "", s)


def _trechos(pdf_bytes):
    """Lista de (página, y a partir do topo, x, texto) de cada trecho desenhado."""
    reader = PdfReader(io.BytesIO(pdf_bytes))
    trechos = []
    for n, page in enumerate(reader.pages, start=1):
        altura = float(page.mediabox.height)

        def visitor(text, cm, tm, font_dict, font_size, n=n, altura=altura):
            if text.strip():
                trechos.append((n, altura - (tm[5] * cm[3] + cm[5]),
                                tm[4] * cm[0] + cm[4], text.strip()))

        page.extract_text(visitor_text=visitor)
    return trechos


def _posicao(trechos, fragmento):
    """(página, y) do primeiro trecho que contém o fragmento (espaços ignorados)."""
    alvo = _sem_espacos(fragmento)
    for n, y, _, t in trechos:
        if alvo in _sem_espacos(t):
            return (n, y)
    raise AssertionError(f"{fragmento!r} não encontrado no PDF")


def test_contrato_do_download(pdf_referencia):
    cid, pid = pdf_referencia.ids
    assert pdf_referencia.headers["Content-Type"] == "application/pdf"
    assert pdf_referencia.headers["Content-Disposition"] == (
        f"attachment; filename=contrato_por_cliente_{cid}_{pid}.pdf"
    )
    assert pdf_referencia.content.startswith(b"%PDF")


TITULO = "CONTRATO DE PRESTAÇÃO DE SERVIÇOS ADVOCATÍCIOS"
TITULOS_DE_SECAO = [
    "1- DAS PARTES", "CONTRATANTE", "CONTRATADO", "2 - O OBJETO DO CONTRATO",
    "3 - ATIVIDADE", "4 - DAS DESPESAS", "5 - ATOS PROCESSUAIS", "6 - HONORÁRIOS",
    "7 - DURAÇÃO E RESCISÃO", "8 - FORO",
]
ROTULOS_DO_OBJETO = [
    "O advogado prestará serviço para propor ação judicial de:", "A ser movida contra:",
    "CPF ou CNPJ:", "Cujo objeto consiste em:",
]
ACORDO = (
    "As partes concordam com o seguinte contrato de serviços advocatícios, na forma e "
    "condições, abaixo que, mutualmente, aceitam, ratificam, e outorgam, por si, herdeiros "
    "e sucessores:"
)
# Textos que o contrato imprimia fixos antes dos textos do Escritório.
TEXTOS_FIXOS_ANTIGOS = [
    "O advogado realizará todas as ações relacionadas a profissão, que são obrigações de meio, "
    "e não de fim, de acordo com as normas da OAB e procuração concedida pelo cliente.",
    "O (A) contratante arcará com o pagamento de todas as despesas processuais, além pagamento "
    "de eventuais ônus sucumbenciais em caso de indeferimento do pedido de gratuidade bem com, "
    "em caso de improcedência de cada pedido.",
    "O advogado será responsável pela gestão do processo e poderá repassar os poderes, aqui "
    "conferidos, a outro advogado, se necessário.",
    "Disposição das obrigações a respeito dos honorários:",
    "O contrato é valido até o cumprimento das obrigações e pode ser rescindido por ambas as "
    "partes com aviso prévio de 30 dias.",
    "Se o advogado rescindir antecipadamente, cobrará honorários proporcionais aos serviços "
    "prestados.",
    "O cliente, autoriza o advogado a tratar e armazenar seus dados digitais, conforme a lei "
    "13.709/2018, podendo ser revogada a qualquer momento.",
    "Em caso de disputa, as partes resolverão no foro da Comarca de Mossoró – Estado do Rio "
    "Grande do Norte",
    "As partes assinam este contrato em duas vias de igual teor.",
]
# Rótulos da antiga tabela de honorários.
TABELA_ESQUERDA = [
    "Valor do serviço da consultoria", "Valor do Serviço de Advocacia",
    "Valor do Serviço da advocacia no êxito", "Valor mínimo a título de prolabore",
    "Formas de Pagamento", "Morte ou incapacidade do advogado", "Em caso de desistência da ação",
    "Atraso superior à 30 (trinta) dias", "Se necessário ação judicial para cobrança de honorários",
    "Negócio jurídico processual", "Da faculdade de retenção de honorários",
    "Do Título Executivo Extrajudicial",
]


def test_referencia_em_duas_paginas_com_rodape(pdf_referencia):
    paginas = _paginas(pdf_referencia.content)
    assert len(paginas) == 2
    assert "Página 1 de 2" in paginas[0]
    assert "Página 2 de 2" in paginas[1]


def test_pagina_2_comeca_no_topo_sem_timbre_nem_titulo(pdf_referencia):
    paginas = _paginas(pdf_referencia.content)
    assert "Setor Jurídico" not in paginas[1]
    assert TITULO not in paginas[1]
    trechos = _trechos(pdf_referencia.content)
    assert min(y for n, y, _, _ in trechos if n == 2) < 50


def test_timbre_do_escritorio(pdf_referencia):
    texto = _texto(pdf_referencia.content)
    assert "Setor Jurídico - Diniz Macedo Advogados" in texto
    assert ENDERECO_DINIZ in texto
    assert "Telefone (84) 3321-4225" in texto


def test_titulo_secoes_e_rotulos_do_objeto(pdf_referencia):
    texto = _texto(pdf_referencia.content)
    assert TITULO in texto  # sem espaçamento entre letras
    for titulo in TITULOS_DE_SECAO:
        assert titulo in texto, titulo
    for rotulo in ROTULOS_DO_OBJETO:
        assert rotulo in texto, rotulo


def test_paragrafo_de_acordo_e_textos_fixos_antigos_nunca(pdf_referencia):
    texto = _normaliza(_texto(pdf_referencia.content))
    assert _sem_espacos(ACORDO) not in _sem_espacos(texto)
    for antigo in TEXTOS_FIXOS_ANTIGOS:
        assert antigo not in texto, antigo[:40]


def _sem_tabela_de_honorarios(pdf_bytes):
    texto = _normaliza(_texto(pdf_bytes))
    for rotulo in TABELA_ESQUERDA:
        assert rotulo not in texto, rotulo
    assert "R$" not in texto


def test_honorarios_do_escritorio_sem_tabela(pdf_referencia):
    _sem_tabela_de_honorarios(pdf_referencia.content)


# --- Contratante, objeto e contratado -------------------------------------------------


def test_contratante_com_dados_formatados_e_observacoes_do_processo(pdf_referencia):
    texto = _normaliza(_texto(pdf_referencia.content))
    assert "Carlos Drumond de Andrade" in texto
    assert "Divorciado(a)" in texto
    assert "Escritor" in texto
    assert ("Rua das Acácias, 123 - Petrópolis - Natal - RN - 59064365 - Apartamento 1001"
            in texto)
    assert "123.456.789-00" in texto
    assert _normaliza(OBSERVACOES_REFERENCIA) in texto
    assert "Observação do cadastro do cliente" not in texto


def test_objeto_com_reclamado_pessoa_juridica(pdf_referencia):
    texto = _normaliza(_texto(pdf_referencia.content))
    assert "Ordinário" in texto
    assert "ZORTEA CONSTRUÇÕES LTDA" in texto
    assert "83.693.366/0012-73" in texto
    assert "Direito do Trabalho" in texto
    trechos = _trechos(pdf_referencia.content)
    valores = ["Ordinário", "ZORTEA", "83.693.366", "Direito do"]
    for rotulo, valor in zip(ROTULOS_DO_OBJETO, valores):
        assert abs(_posicao(trechos, rotulo)[1] - _posicao(trechos, valor)[1]) < 2, rotulo


def test_objeto_com_reclamado_pessoa_fisica(client_diniz):
    cid = _cliente_referencia(client_diniz)
    rid = _seed_reclamado(ESCRITORIO_A, tipo="pf", nome="José da Silva", cpf="98765432100")
    pid = _seed_processo(cid, rid, area="Civel", rito="Sumario")

    r = _contrato(client_diniz, cid, pid)

    assert r.status_code == 200, r.text
    texto = _normaliza(_texto(r.content))
    assert "José da Silva" in texto
    assert "987.654.321-00" in texto
    assert "Sumário" in texto
    assert "Direito Civil" in texto


def test_contratado_vem_do_escritorio_sem_qualificacao_gerada(pdf_referencia):
    texto = _normaliza(_texto(pdf_referencia.content))
    assert texto.count(_normaliza(CONTRATADO_TEXTO)) == 1
    assert "advogado(a), inscrito(a)" not in texto
    assert "JOEL MARTINS DE MACEDO FILHO" not in texto
    trechos = _trechos(pdf_referencia.content)
    assert (_posicao(trechos, "CONTRATADO") < _posicao(trechos, "DINIZ MACEDO ADVOGADOS,")
            < _posicao(trechos, "2 - O OBJETO DO CONTRATO"))


# Título de cada seção de texto → o que vem logo depois dela no contrato.
_FIM_DA_SECAO = {
    "CONTRATADO": "2 - O OBJETO DO CONTRATO",
    "3 - ATIVIDADE": "4 - DAS DESPESAS",
    "4 - DAS DESPESAS": "5 - ATOS PROCESSUAIS",
    "5 - ATOS PROCESSUAIS": "6 - HONORÁRIOS",
    "6 - HONORÁRIOS": "7 - DURAÇÃO E RESCISÃO",
    "7 - DURAÇÃO E RESCISÃO": "8 - FORO",
    "8 - FORO": "Mossoró - RN,",
}


def _trechos_da_secao(trechos, titulo):
    """Textos desenhados entre o título da seção e o que vem depois dela (sem rodapé)."""
    inicio, fim = _posicao(trechos, titulo), _posicao(trechos, _FIM_DA_SECAO[titulo])
    return [t for n, y, _, t in trechos
            if inicio < (n, y) < fim and not t.startswith("Página")]


@pytest.mark.parametrize("campo", TEXTOS_DO_CONTRATO)
def test_cada_texto_do_escritorio_sai_so_na_sua_secao(pdf_referencia, campo):
    titulo, texto_do_campo = TEXTOS_DO_CONTRATO[campo]
    paragrafos = [_sem_espacos(p) for p in texto_do_campo.splitlines() if p.strip()]
    trechos = _trechos(pdf_referencia.content)

    secao = _sem_espacos("".join(_trechos_da_secao(trechos, titulo)))
    assert secao == "".join(paragrafos)
    texto = _sem_espacos(_texto(pdf_referencia.content))
    for paragrafo in paragrafos:
        assert texto.count(paragrafo) == 1, paragrafo[:40]


@pytest.mark.parametrize("campo", TEXTOS_DO_CONTRATO)
def test_campo_nulo_deixa_so_o_titulo_da_secao(client_diniz, campo):
    _define_textos(ESCRITORIO_A, **{campo: None})
    cid = _cliente_referencia(client_diniz)
    r = _contrato(client_diniz, cid, _processo_referencia(cid))

    assert r.status_code == 200, r.text
    titulo, texto_do_campo = TEXTOS_DO_CONTRATO[campo]
    trechos = _trechos(r.content)
    assert _trechos_da_secao(trechos, titulo) == []
    primeira_linha = texto_do_campo.splitlines()[0]
    assert _sem_espacos(primeira_linha) not in _sem_espacos(_texto(r.content))
    for outro, (_, texto_do_outro) in TEXTOS_DO_CONTRATO.items():
        if outro != campo:
            assert _sem_espacos(texto_do_outro.splitlines()[0]) in _sem_espacos(_texto(r.content))


def test_sem_honorarios_tambem_nao_ha_tabela(client_diniz):
    _define_textos(ESCRITORIO_A, honorarios=None)
    cid = _cliente_referencia(client_diniz)
    r = _contrato(client_diniz, cid, _processo_referencia(cid))

    assert r.status_code == 200, r.text
    _sem_tabela_de_honorarios(r.content)
    assert "Disposição das obrigações" not in _texto(r.content)


def test_escritorio_sem_nenhum_texto_imprime_todos_os_titulos(client_diniz):
    _define_textos(ESCRITORIO_A, **{campo: None for campo in TEXTOS_DO_CONTRATO})
    cid = _cliente_referencia(client_diniz)
    r = _contrato(client_diniz, cid, _processo_referencia(cid))

    assert r.status_code == 200, r.text
    texto = _texto(r.content)
    for titulo in TITULOS_DE_SECAO:
        assert titulo in texto, titulo
    assert "As partes concordam" not in texto
    assert "Joel Martins de Macedo Filho\nOAB/RN - 1.851" in texto


def test_assinatura_e_do_advogado_logado(pdf_referencia):
    texto = _texto(pdf_referencia.content)
    assert "Joel Martins de Macedo Filho\nOAB/RN - 1.851" in texto


def test_dois_advogados_do_mesmo_escritorio_assinam_o_mesmo_texto_do_contratado(client_diniz):
    cid = _cliente_referencia(client_diniz)
    pid = _processo_referencia(cid)
    _seed_usuario(USUARIO_A2, ESCRITORIO_A, "Lucy Diniz Macedo")
    texto_joel = _normaliza(_texto(_contrato(client_diniz, cid, pid).content))
    _login_como(USUARIO_A2, ESCRITORIO_A)

    texto_lucy = _normaliza(_texto(_contrato(client_diniz, cid, pid).content))

    assert _normaliza(CONTRATADO_TEXTO) in texto_lucy
    assert _normaliza(CONTRATADO_TEXTO) in texto_joel
    assert "Lucy Diniz Macedo" in texto_lucy
    assert "Joel Martins" not in texto_lucy
    assert "Lucy Diniz" not in texto_joel


def _seed_escritorio_b_sem_contatos():
    _seed_escritorio(ESCRITORIO_B, "Silva & Souza")
    with Session(database.engine) as s:
        e = s.get(Escritorio, UUID(ESCRITORIO_B))
        e.endereco, e.telefone, e.email = "Rua Outra, 10 - Natal - RN", None, None
        s.add(e)
        s.commit()


def test_cada_escritorio_imprime_os_seus_textos(client_diniz):
    _seed_escritorio_b_sem_contatos()
    _define_textos(ESCRITORIO_B, contratado="SILVA & SOUZA ADVOGADOS, com sede em Natal.",
                   foro="Fica eleito o foro de Natal.")
    _seed_usuario(ADVOGADO_B, ESCRITORIO_B, "Ana Souza")
    _login_como(ADVOGADO_B, ESCRITORIO_B)
    cid = _cliente_referencia(client_diniz)
    pid = _processo_referencia(cid, ESCRITORIO_B)

    r = _contrato(client_diniz, cid, pid)

    assert r.status_code == 200, r.text
    texto = _normaliza(_texto(r.content))
    assert "SILVA & SOUZA ADVOGADOS, com sede em Natal." in texto
    assert "Fica eleito o foro de Natal." in texto
    assert "Setor Jurídico - Silva & Souza" in texto
    assert "Diniz Macedo" not in texto
    assert "DINIZ MACEDO" not in texto
    assert "Ana Souza" in texto


def test_texto_e_nome_com_marcacao_saem_literais(client_diniz):
    _define_textos(ESCRITORIO_A, contratado="Ana <b>&amp; Cia</b> & Associados")
    _seed_usuario(USUARIO_A2, ESCRITORIO_A, "Ana <b>&amp; Cia")
    _login_como(USUARIO_A2, ESCRITORIO_A)
    cid = _cliente_referencia(client_diniz)
    pid = _processo_referencia(cid)

    r = _contrato(client_diniz, cid, pid)

    assert r.status_code == 200, r.text
    texto = _normaliza(_texto(r.content))
    assert "Ana <b>&amp; Cia</b> & Associados" in texto
    assert "Ana <b>&amp; Cia OAB/RN" in texto  # assinatura, com o nome como cadastrado


# --- Data, assinaturas e ordem de leitura ---------------------------------------------


def test_linha_de_data(pdf_referencia):
    texto = _normaliza(_texto(pdf_referencia.content))
    assert re.search(r"Mossoró - RN, \d{2}/\d{2}/\d{4} \d{2}:\d{2}:\d{2}", texto)


def test_assinaturas_e_testemunhas(pdf_referencia):
    texto = _texto(pdf_referencia.content)
    assert "Carlos Drumond de Andrade - CPF: 123.456.789-00" in texto
    assert "Joel Martins de Macedo Filho" in texto
    assert "OAB/RN - 1.851" in texto
    assert "Testemunha 1:" in texto
    assert "Testemunha 2:" in texto
    # Legenda do Cliente + uma linha de CPF por testemunha.
    assert texto.count("CPF:") == 3


def test_ordem_de_leitura(pdf_referencia):
    trechos = _trechos(pdf_referencia.content)
    fragmentos = [
        "Setor Jurídico - Diniz Macedo Advogados", TITULO, "1- DAS PARTES", "CONTRATANTE",
        "Informações do Autor", "CONTRATADO", "DINIZ MACEDO ADVOGADOS,",
        "2 - O OBJETO DO CONTRATO", "3 - ATIVIDADE", "4 - DAS DESPESAS",
        "5 - ATOS PROCESSUAIS", "6 - HONORÁRIOS", *HONORARIOS_PARAGRAFOS,
        "7 - DURAÇÃO E RESCISÃO", "8 - FORO",
        "Mossoró - RN,", "Carlos Drumond de Andrade - CPF:", "OAB/RN - 1.851",
        "Testemunha 1:", "Testemunha 2:",
    ]
    posicoes = [_posicao(trechos, f) for f in fragmentos]
    assert posicoes == sorted(posicoes), posicoes


def _reguas(pdf_bytes):
    """(página, y a partir do topo, largura) de cada linha horizontal desenhada."""
    reader = PdfReader(io.BytesIO(pdf_bytes))
    reguas = []
    for n, page in enumerate(reader.pages, start=1):
        altura = float(page.mediabox.height)
        inicio = {}

        def antes(op, args, cm, tm, n=n, altura=altura, inicio=inicio):
            if op == b"m":
                inicio["p"] = (float(args[0]), float(args[1]))
            elif op == b"l" and "p" in inicio:
                (x1, y1), x2, y2 = inicio["p"], float(args[0]), float(args[1])
                if abs(y1 - y2) < 0.01:
                    reguas.append((n, altura - (y1 * cm[3] + cm[5]), abs(x2 - x1)))

        page.extract_text(visitor_operand_before=antes)
    return reguas


def _verifica_regua_que_fecha_as_partes(pdf):
    """A régua que fecha "1- DAS PARTES" fica logo abaixo da última linha do
    CONTRATADO (ou do título, sem texto), na mesma página, antes do objeto."""
    trechos = _trechos(pdf)
    inicio, objeto = _posicao(trechos, "CONTRATADO"), _posicao(trechos, "2 - O OBJETO DO CONTRATO")
    ultima = max((n, y) for n, y, _, t in trechos
                 if inicio <= (n, y) < objeto and not t.startswith("Página"))
    # Réguas largas do conteúdo (a do rodapé fica abaixo de y 780).
    reguas = [(n, y) for n, y, largura in _reguas(pdf) if largura > 500 and y < 780]
    entre = [r for r in reguas if ultima < r < objeto]
    assert len(entre) == 1, (ultima, objeto, reguas)
    pagina, y = entre[0]
    assert pagina == ultima[0]
    assert 0 < y - ultima[1] < 15, (ultima, entre)


@pytest.mark.parametrize("contratado", [CONTRATADO_TEXTO, None], ids=["preenchido", "nulo"])
def test_regua_fecha_as_partes_logo_abaixo_do_contratado(client_diniz, contratado):
    _define_textos(ESCRITORIO_A, contratado=contratado)
    cid = _cliente_referencia(client_diniz)
    r = _contrato(client_diniz, cid, _processo_referencia(cid))

    assert r.status_code == 200, r.text
    _verifica_regua_que_fecha_as_partes(r.content)


def test_sem_valor_da_causa_autuacao_cifrado_nem_nao_informado(pdf_referencia):
    texto = _texto(pdf_referencia.content)
    for proibido in ("5000", "5.000", "15/03/2024", "2024-03-15", "0000999-11",
                     "enc:v1:", "Não informado"):
        assert proibido not in texto, proibido


def test_dados_esparsos_mantem_rotulos_sem_traco_final(client_diniz):
    endereco = {**ENDERECO, "complemento": None}
    cid = _cliente_referencia(client_diniz, profissao=None, endereco=endereco)
    pid = _processo_referencia(cid, observacao=None, numero=None, data_autua=None)

    r = _contrato(client_diniz, cid, pid)

    assert r.status_code == 200, r.text
    texto = _texto(r.content)
    for rotulo in ("Informações do Autor", "Estado Civil", "Profissão", "Endereço", "CPF",
                   "Observações"):
        assert rotulo in texto, rotulo
    assert "Não informado" not in texto
    linha = next(l for l in texto.splitlines() if "Rua das Acácias" in l)
    assert linha.strip().endswith("59064365"), linha


# --- Gate e erros do PDF ----------------------------------------------------------------

MSG_PROCESSO_404 = "Processo não encontrado para este cliente"


@pytest.fixture
def ids_referencia(client_diniz):
    cid = _cliente_referencia(client_diniz)
    return cid, _processo_referencia(cid)


def test_pdf_assistente_recebe_403_com_a_mensagem_do_contrato(client_diniz, ids_referencia):
    _seed_usuario(USUARIO_A2, ESCRITORIO_A, "Assis Tente", papel="assistente",
                  role=Role.ASSISTENTE)
    _login_como(USUARIO_A2, ESCRITORIO_A, role="assistente")

    r = _contrato(client_diniz, *ids_referencia)

    assert r.status_code == 403
    assert r.json() == {"detail": MSG_GATE}


def test_pdf_sem_vinculo_recebe_403(client_diniz, ids_referencia):
    _login_como(USUARIO_A2, None)
    assert _contrato(client_diniz, *ids_referencia).status_code == 403


def test_pdf_admin_global_auto_vinculado_como_advogado_gera(client_diniz, ids_referencia):
    _seed_usuario(USUARIO_A2, ESCRITORIO_A, "Admin Advogado", role=Role.ADMIN)
    _login_como(USUARIO_A2, ESCRITORIO_A, role="admin")

    r = _contrato(client_diniz, *ids_referencia)

    assert r.status_code == 200, r.text
    assert "Admin Advogado OAB/RN - 1.851" in _normaliza(_texto(r.content))


@pytest.mark.parametrize("campo", ["oab_numero", "oab_uf"])
def test_pdf_advogado_sem_oab_recebe_409(client_diniz, ids_referencia, campo):
    with Session(database.engine) as s:
        u = s.get(User, UUID(ADVOGADO_A))
        setattr(u, campo, None)
        s.add(u)
        s.commit()

    r = _contrato(client_diniz, *ids_referencia)

    assert r.status_code == 409
    assert r.json() == {"detail": "OAB do advogado não cadastrada"}


def test_pdf_processo_inexistente_e_404(client_diniz, ids_referencia):
    cid, _ = ids_referencia
    r = _contrato(client_diniz, cid, "00000000-0000-0000-0000-00000000dead")
    assert r.status_code == 404
    assert r.json() == {"detail": MSG_PROCESSO_404}


def test_pdf_processo_de_outro_cliente_do_mesmo_escritorio_e_404(client_diniz, ids_referencia):
    _, pid = ids_referencia
    outro = _cliente_referencia(client_diniz, nome_completo="Outro Cliente", cpf="111.444.777-35")

    r = _contrato(client_diniz, outro, pid)

    assert r.status_code == 404
    assert r.json() == {"detail": MSG_PROCESSO_404}


def test_pdf_processo_de_outro_escritorio_e_404(client_diniz, ids_referencia):
    cid, _ = ids_referencia
    pid_b = _processo_referencia(cid, ESCRITORIO_B)

    r = _contrato(client_diniz, cid, pid_b)

    assert r.status_code == 404
    assert r.json() == {"detail": MSG_PROCESSO_404}


def test_pdf_cliente_de_outro_escritorio_e_404(client_diniz, ids_referencia):
    _seed_escritorio(ESCRITORIO_B, "Silva & Souza")
    _seed_usuario(ADVOGADO_B, ESCRITORIO_B, "Ana Souza")
    _login_como(ADVOGADO_B, ESCRITORIO_B)

    r = _contrato(client_diniz, *ids_referencia)

    assert r.status_code == 404
    assert r.json() == {"detail": MSG_CLIENTE_404}


def test_pdf_reclamado_ausente_e_404(client_diniz, ids_referencia):
    with Session(database.engine) as s:
        s.delete(s.get(Reclamado, s.get(Processo, UUID(ids_referencia[1])).id_reclamado))
        s.commit()

    r = _contrato(client_diniz, *ids_referencia)

    assert r.status_code == 404
    assert r.json() == {"detail": "Reclamado do processo não encontrado"}


def test_pdf_escritorio_inexistente_e_404(client_diniz, ids_referencia):
    with Session(database.engine) as s:
        s.delete(s.get(Escritorio, UUID(ESCRITORIO_A)))
        s.commit()

    r = _contrato(client_diniz, *ids_referencia)

    assert r.status_code == 404
    assert r.json() == {"detail": "Escritório do usuário não encontrado"}


@pytest.mark.parametrize("cliente, processo", [
    ("nao-e-uuid", "00000000-0000-0000-0000-00000000dead"),
    ("00000000-0000-0000-0000-00000000dead", "nao-e-uuid"),
])
def test_pdf_ids_malformados_sao_422(client_diniz, cliente, processo):
    assert _contrato(client_diniz, cliente, processo).status_code == 422


def test_pdf_sem_id_processo_e_422(client_diniz, ids_referencia):
    cid, _ = ids_referencia
    assert client_diniz.get(f"/reports/contrato/{cid}").status_code == 422


_CIFRADO_INVALIDO = "enc:v1:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"


def test_pdf_cpf_do_cliente_que_nao_decifra_e_500(client_diniz, ids_referencia):
    from apps.api.src.models.cliente import Cliente

    with Session(database.engine) as s:
        row = s.get(Cliente, UUID(ids_referencia[0]))
        row.cpf = _CIFRADO_INVALIDO
        s.add(row)
        s.commit()

    r = _contrato(client_diniz, *ids_referencia)

    assert r.status_code == 500
    assert r.json() == {"detail": "Não foi possível decifrar os dados sensíveis do cliente"}


def test_pdf_documento_do_reclamado_que_nao_decifra_e_500(client_diniz, ids_referencia):
    with Session(database.engine) as s:
        row = s.get(Reclamado, s.get(Processo, UUID(ids_referencia[1])).id_reclamado)
        row.cnpj = _CIFRADO_INVALIDO
        s.add(row)
        s.commit()

    r = _contrato(client_diniz, *ids_referencia)

    assert r.status_code == 500
    assert r.json() == {"detail": "Não foi possível decifrar os dados sensíveis do reclamado"}


# --- Fonte e logotipo -----------------------------------------------------------------


def _fontes_embutidas(pdf_bytes):
    nomes = set()
    for page in PdfReader(io.BytesIO(pdf_bytes)).pages:
        for ref in page["/Resources"]["/Font"].values():
            nomes.add(str(ref.get_object()["/BaseFont"]))
    return nomes


def _quantidade_de_imagens(pdf_bytes):
    return sum(len(page.images) for page in PdfReader(io.BytesIO(pdf_bytes)).pages)


def test_pdf_embute_a_familia_carlito(pdf_referencia):
    fontes = _fontes_embutidas(pdf_referencia.content)
    assert fontes and all("Carlito" in f for f in fontes), fontes
    for face in ("Carlito-Regular", "Carlito-Bold", "Carlito-Italic"):
        assert any(f.endswith(face) for f in fontes), (face, fontes)


def test_com_e_sem_logotipo(client_diniz, ids_referencia, com_logo):
    sem = _contrato(client_diniz, *ids_referencia)
    assert sem.status_code == 200, sem.text
    assert _quantidade_de_imagens(sem.content) == 0

    com_logo(ESCRITORIO_A)
    com = _contrato(client_diniz, *ids_referencia)
    assert com.status_code == 200, com.text
    assert _quantidade_de_imagens(com.content) == 1
    assert len(_paginas(com.content)) == 2


def test_storage_fora_do_ar_gera_sem_logotipo(client_diniz, ids_referencia, com_logo, storage_fora_do_ar):
    com_logo(ESCRITORIO_A)
    r = _contrato(client_diniz, *ids_referencia)
    assert r.status_code == 200, r.text
    assert _quantidade_de_imagens(r.content) == 0


# --- Paginação com Observações longas (ticket 04) -----------------------------------

NOME_CLIENTE = "Carlos Drumond de Andrade"
LEGENDAS_DE_ASSINATURA = [
    f"{NOME_CLIENTE} - CPF: 123.456.789-00", "Joel Martins de Macedo Filho", "OAB/RN - 1.851",
    "Testemunha 1:", "Testemunha 2:",
]
# Cada parágrafo dos textos do Escritório no contrato de referência.
PARAGRAFOS_DO_ESCRITORIO = [
    p.strip() for _, t in TEXTOS_DO_CONTRATO.values() for p in t.splitlines() if p.strip()
]


def _observacoes_longas(tamanho=2000):
    return ((OBSERVACOES_REFERENCIA + " ") * 20)[:tamanho].rstrip()


def _contrato_com_observacoes(client, observacao):
    cid = _cliente_referencia(client)
    pid = _processo_referencia(cid, observacao=observacao)
    r = _contrato(client, cid, pid)
    assert r.status_code == 200, r.text
    return r.content


def _verifica_paginacao(pdf, paragrafos=PARAGRAFOS_DO_ESCRITORIO):
    paginas = _paginas(pdf)
    total = len(paginas)
    for i, texto in enumerate(paginas, start=1):
        assert f"Página {i} de {total}" in texto
    # Timbre e título só na primeira página.
    for texto in paginas[1:]:
        assert "Setor Jurídico" not in texto
        assert TITULO not in texto

    texto_por_pagina = [_sem_espacos(t) for t in paginas]

    def pagina_unica(trecho):
        """Única página onde o trecho aparece inteiro (falha se foi dividido ou repetido)."""
        alvo = _sem_espacos(trecho)
        onde = [i for i, t in enumerate(texto_por_pagina, start=1) if alvo in t]
        assert len(onde) == 1, (trecho[:40], onde)
        return onde[0]

    # Nenhum parágrafo se divide entre páginas, e eles saem na ordem.
    paginas_dos_paragrafos = [pagina_unica(p) for p in paragrafos]
    assert paginas_dos_paragrafos == sorted(paginas_dos_paragrafos)

    # Legendas de assinatura exatamente uma vez.
    for legenda in LEGENDAS_DE_ASSINATURA:
        assert sum(t.count(legenda) for t in paginas) == 1, legenda
    assert sum(t.count("CPF:") for t in paginas) == 3

    # A régua que fecha "1- DAS PARTES" nunca fica sozinha no topo de uma página.
    _verifica_regua_que_fecha_as_partes(pdf)

    # Nada invade o rodapé.
    for n, y, _, t in _trechos(pdf):
        if not t.startswith("Página"):
            assert y < 780, (n, y, t)
    return paginas


def _observacoes_em_paragrafos(paragrafos):
    """Prosa em `paragrafos` parágrafos curtos (uma linha da ficha cada).

    Sem o parágrafo de acordo fixo, 2000 caracteres corridos (o limite do cadastro)
    não empurram as cláusulas para a página 2; a prosa quebrada em parágrafos faz
    a ficha crescer o bastante.
    """
    frases = textwrap.wrap(OBSERVACOES_REFERENCIA, 40)
    texto = "\n".join(frases[i % len(frases)] for i in range(paragrafos))
    assert len(texto) <= 2000
    return texto


def test_observacoes_longas_levam_as_clausulas_para_a_pagina_2(client_diniz):
    pdf = _contrato_com_observacoes(client_diniz, _observacoes_em_paragrafos(22))

    paginas = _verifica_paginacao(pdf)

    assert len(paginas) == 2
    assert "3 - ATIVIDADE" in paginas[0]
    assert "4 - DAS DESPESAS" in paginas[1]


def test_regua_que_fecha_as_partes_passa_com_o_contratado_para_a_pagina_2(client_diniz):
    # Ficha alta o bastante para o texto do Contratado caber na página 1, mas não
    # ele com a régua que fecha "1- DAS PARTES": os dois passam juntos.
    pdf = _contrato_com_observacoes(client_diniz, "linha\n" * 34)

    _verifica_paginacao(pdf)
    trechos = _trechos(pdf)
    assert _posicao(trechos, "CONTRATADO")[0] == 2
    assert _posicao(trechos, "DINIZ MACEDO ADVOGADOS,")[0] == 2
    y_ultima_obs = max(y for n, y, _, t in trechos if n == 1 and t == "linha")
    assert not any(n == 1 and y_ultima_obs < y < 780 and largura > 500
                   for n, y, largura in _reguas(pdf))


def test_secao_longa_quebra_pagina_entre_paragrafos(client_diniz):
    paragrafos = [f"Cláusula {n:02d} dos honorários: " + "condição pactuada entre as partes. " * 4
                  for n in range(1, 41)]
    _define_textos(ESCRITORIO_A, honorarios="\n".join(paragrafos))

    pdf = _contrato_com_observacoes(client_diniz, None)

    paginas = _verifica_paginacao(pdf, [p.strip() for p in paragrafos])
    assert len(paginas) >= 3


# Observações (até 2000 caracteres) com tamanhos e quebras de linha variados para a
# quebra de página cair em cada bloco. A ficha do autor não é dividida (como na
# Procuração); até 40 linhas ela cabe na página 1.
_OBSERVACOES_VARIADAS = {
    "sem-observacoes": None,
    **{f"texto-{n}": _observacoes_longas(n) for n in range(100, 2001, 100)},
    **{f"linhas-{n}": "linha\n" * n for n in range(1, 41, 3)},
}


@pytest.mark.parametrize("observacao", _OBSERVACOES_VARIADAS.values(),
                         ids=_OBSERVACOES_VARIADAS.keys())
def test_quebra_de_pagina_nunca_divide_paragrafo(client_diniz, observacao):
    _verifica_paginacao(_contrato_com_observacoes(client_diniz, observacao))
