"""Relatório do Processo (spec relatorio-processo).

Seam: o endpoint HTTP `GET /reports/processo/{id_processo}`. O usuário logado é
simulado pelo override de `current_user` e semeado no banco (User +
VinculoEscritorio). Clientes são criados pela rota (CPF cifrado); Reclamados e
Processos são semeados direto no banco com documentos cifrados como em
produção. O PDF é inspecionado com pypdf; as posições esperadas vêm da tabela
Geometry da spec (medidas no `RptProcessoPorCliente.pdf` do Access).
"""
import io
import re
from datetime import date, datetime, timezone
from decimal import Decimal
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfReader
from sqlmodel import Session

from apps.api.src.auth.dependencies import current_user
from apps.api.src.infra import database
from apps.api.src.main import app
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

ENDERECO = {
    "logradouro": "Rua das Acácias", "numero": "123", "bairro": "Petrópolis",
    "cidade": "Natal", "uf": "RN", "cep": "59064-365",
}
ENDERECO_DINIZ = (
    "Avenida Professor Antônio Campos, 400 - Costa e Silva - Mossoró - RN – CEP 59.625-620"
)
NUMERO = "1111111-11.2026.5.21.0001"
OBSERVACOES_REFERENCIA = (
    "O tipo de campo Autonumeração ID de Replicação no Microsoft Access (também "
    "conhecido como Replication ID ou GUID - Globally Unique Identifier) é uma forma "
    "especial de numeração automática criada para identificar registros de maneira."
)


# --- Semeadura ----------------------------------------------------------------


def _seed_escritorio(escritorio_id, nome_fantasia, endereco="Rua do Escritório, 1 - Mossoró - RN",
                     telefone="(84) 3321-4225"):
    with Session(database.engine) as s:
        s.add(Escritorio(
            escritorio_id=UUID(escritorio_id),
            razao_social=f"{nome_fantasia} Ltda",
            nome_fantasia=nome_fantasia,
            cnpj="11.111.111/0001-11",
            endereco=endereco,
            telefone=telefone,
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


def _criar_cliente(client, nome="Carlos Drumond de Andrade", cpf="529.982.247-25"):
    r = client.post("/clientes", json={
        "nome_completo": nome, "cpf": cpf, "telefone": "84999991234",
        "endereco": ENDERECO, "estado_civil": "Casado", "profissao": "Escritor",
    })
    assert r.status_code == 201, r.text
    return r.json()["cliente"]["id"]


def _seed_reclamado(escritorio_id=ESCRITORIO_A, *, tipo="pj", nome=None,
                    razao="ZORTEA CONSTRUÇÕES LTDA", cpf=None, cnpj="83693366001273"):
    if tipo == "pf":
        razao, cnpj = None, None
    with Session(database.engine) as s:
        row = Reclamado(
            escritorio_id=UUID(escritorio_id), tipo=tipo, nome=nome, razao=razao,
            cpf=encrypt(cpf) if cpf else None, cnpj=encrypt(cnpj) if cnpj else None,
            endereco=ENDERECO,
        )
        s.add(row)
        s.commit()
        return str(row.reclamado_id)


def _seed_processo(cliente_id, reclamado_id, escritorio_id=ESCRITORIO_A, *, numero=NUMERO,
                   data_autua=date(2026, 4, 28), area="Trabalhista", rito="Ordinario",
                   valor=Decimal("100000.00"), observacao=OBSERVACOES_REFERENCIA):
    with Session(database.engine) as s:
        row = Processo(
            id_cliente=UUID(cliente_id), id_escritorio=UUID(escritorio_id),
            id_reclamado=UUID(reclamado_id) if reclamado_id else None,
            numero_processo=numero, data_autua=data_autua,
            valor_causa=valor, id_area=area, id_rito=rito, observacao=observacao,
        )
        s.add(row)
        s.commit()
        return str(row.processo_id)


def _relatorio(client, processo_id):
    return client.get(f"/reports/processo/{processo_id}")


# --- Leitura do PDF -------------------------------------------------------------


def _paginas(pdf_bytes):
    return [p.extract_text() for p in PdfReader(io.BytesIO(pdf_bytes)).pages]


def _texto(pdf_bytes):
    return "\n".join(_paginas(pdf_bytes))


def _trechos(pdf_bytes):
    """Lista de (y a partir do topo, x, corpo, texto) de cada trecho da página 1."""
    page = PdfReader(io.BytesIO(pdf_bytes)).pages[0]
    altura = float(page.mediabox.height)
    trechos = []

    def visitor(text, cm, tm, font_dict, font_size):
        if text.strip():
            trechos.append((altura - (tm[5] * cm[3] + cm[5]), tm[4] * cm[0] + cm[4],
                            font_size * tm[0], text.strip()))

    page.extract_text(visitor_text=visitor)
    return trechos


def _trecho(pdf_bytes, texto):
    """(y, x, corpo) do único trecho igual a `texto`."""
    achados = [(y, x, size) for y, x, size, t in _trechos(pdf_bytes) if t == texto]
    assert len(achados) == 1, (texto, achados)
    return achados[0]


# --- Fixtures -------------------------------------------------------------------


@pytest.fixture
def client():
    _seed_escritorio(ESCRITORIO_A, "Diniz Macedo Advogados", endereco=ENDERECO_DINIZ)
    _seed_usuario(ADVOGADO_A, ESCRITORIO_A, "Joel Martins de Macedo Filho")
    _login_como(ADVOGADO_A, ESCRITORIO_A)
    return TestClient(app)


@pytest.fixture
def referencia(client):
    """Processo como o do PDF de referência do Access (Reclamado pj)."""
    pid = _seed_processo(_criar_cliente(client), _seed_reclamado())
    r = _relatorio(client, pid)
    assert r.status_code == 200, r.text
    r.processo_id = pid
    return r


# --- Contrato -------------------------------------------------------------------


def test_contrato_do_download(referencia):
    assert referencia.headers["Content-Type"] == "application/pdf"
    assert referencia.headers["Content-Disposition"] == (
        f"attachment; filename=processo_{referencia.processo_id}.pdf"
    )
    assert referencia.content.startswith(b"%PDF")


# --- Geometria (tabela Geometry da spec, ±1 pt) ---------------------------------

TOLERANCIA = 1
DATA_EXTENSO = re.compile(
    r"((segunda|terça|quarta|quinta|sexta)-feira|sábado|domingo), \d{1,2} de [a-zç]+ de \d{4}"
)

# texto → (y, x, corpo); x None = centralizado (conferido à parte).
POSICOES = {
    "Ação sobre Direito do Trabalho - Rito Ordinário": (172.4, None, 14),
    "Identificação do número do Processo": (195.9, None, 9),
    NUMERO: (215.2, None, 14),
    "Informações do Autor": (277.5, 54.6, 9),
    "CPF": (277.5, 355.2, 9),
    "Carlos Drumond de Andrade": (293.0, 54.6, 11),
    "529.982.247-25": (293.0, 355.2, 11),
    "Informações do Réu": (316.6, 54.6, 9),
    "CPF ou CNPJ": (316.6, 355.2, 9),
    "ZORTEA CONSTRUÇÕES LTDA": (332.6, 54.6, 11),
    "83.693.366/0012-73": (332.6, 355.2, 11),
    "Área de autuação": (356.8, 54.6, 9),
    "Data da autuação": (356.8, 267.8, 9),
    "Valor da causa": (356.8, 355.2, 9),
    "Nome do rito": (356.8, 437.4, 9),
    "Direito do Trabalho": (372.5, 54.6, 11),
    "28/04/2026": (372.5, 267.8, 11),
    "100.000,00": (372.5, 355.2, 11),
    "Ordinário": (372.5, 437.4, 11),
    "Observações": (396.0, 54.6, 9),
    "Página 1 de 1": (799.2, None, 9),
}


@pytest.mark.parametrize("texto", list(POSICOES))
def test_posicoes_e_corpos_como_no_access(referencia, texto):
    y_esperado, x_esperado, corpo = POSICOES[texto]
    y, x, size = _trecho(referencia.content, texto)
    assert abs(y - y_esperado) <= TOLERANCIA, (texto, y)
    if x_esperado is not None:
        assert abs(x - x_esperado) <= TOLERANCIA, (texto, x)
    assert abs(size - corpo) < 0.1, (texto, size)


def test_titulos_centralizados_como_no_access(referencia):
    # Início de cada trecho centralizado, medido no PDF de referência.
    for texto, x_ref in (("Ação sobre Direito do Trabalho - Rito Ordinário", 158.8),
                         ("Identificação do número do Processo", 231.4),
                         (NUMERO, 217.2)):
        _, x, _ = _trecho(referencia.content, texto)
        assert abs(x - x_ref) <= TOLERANCIA, (texto, x)


def _reguas(pdf_bytes):
    """(x1, x2, y a partir do topo) de cada linha horizontal da página 1."""
    page = PdfReader(io.BytesIO(pdf_bytes)).pages[0]
    altura = float(page.mediabox.height)
    reguas, inicio = [], {}

    def antes(op, args, cm, tm):
        if op == b"m":
            inicio["p"] = (float(args[0]), float(args[1]))
        elif op == b"l" and "p" in inicio:
            (x1, y1), x2, y2 = inicio["p"], float(args[0]), float(args[1])
            if abs(y1 - y2) < 0.01:
                reguas.append((x1 * cm[0] + cm[4], x2 * cm[0] + cm[4],
                               altura - (y1 * cm[3] + cm[5])))

    page.extract_text(visitor_operand_before=antes)
    return reguas


@pytest.mark.parametrize("x1, x2, y", [
    (170.2, 428.4, 220.9),  # régua sob o número do Processo
    (42.5, 558.9, 786.7),   # régua do rodapé
])
def test_reguas_como_no_access(referencia, x1, x2, y):
    assert any(
        abs(a - x1) <= TOLERANCIA and abs(b - x2) <= TOLERANCIA and abs(c - y) <= TOLERANCIA
        for a, b, c in _reguas(referencia.content)
    ), _reguas(referencia.content)


def test_rodape_data_a_esquerda_e_pagina_a_direita(referencia):
    _, x, _ = _trecho(referencia.content, "Página 1 de 1")
    assert abs(x - 502.2) <= TOLERANCIA, x
    [(y, x)] = [(y, x) for y, x, _, t in _trechos(referencia.content) if DATA_EXTENSO.fullmatch(t)]
    assert abs(y - 799.2) <= TOLERANCIA and abs(x - 46.0) <= TOLERANCIA, (y, x)


def test_observacoes_quebram_como_no_access(referencia):
    linhas = [(y, x, s, t) for y, x, s, t in _trechos(referencia.content) if 400 < y < 780]
    assert [t for *_, t in linhas] == [
        "O tipo de campo Autonumeração ID de Replicação no Microsoft Access (também conhecido como",
        "Replication ID ou GUID - Globally Unique Identifier) é uma forma especial de numeração automática",
        "criada para identificar registros de maneira.",
    ]
    for (y, x, s, _), y_ref in zip(linhas, (411.8, 425.2, 438.7)):
        assert abs(y - y_ref) <= TOLERANCIA and abs(x - 54.6) <= TOLERANCIA, (y, x)
        assert abs(s - 11) < 0.1


# --- Página, timbre, cabeçalho e rótulos ----------------------------------------

ROTULOS = [
    "Identificação do número do Processo", "Informações do Autor", "CPF", "Informações do Réu",
    "CPF ou CNPJ", "Área de autuação", "Data da autuação", "Valor da causa", "Nome do rito",
    "Observações",
]


def test_uma_pagina(referencia):
    paginas = _paginas(referencia.content)
    assert len(paginas) == 1
    assert "Página 1 de 1" in paginas[0]


def test_timbre_do_escritorio(referencia):
    texto = _texto(referencia.content)
    assert "Setor Jurídico - Diniz Macedo Advogados" in texto
    assert ENDERECO_DINIZ in texto
    assert "Telefone (84) 3321-4225" in texto


def test_segundo_escritorio_tem_o_proprio_timbre(client):
    _seed_escritorio(ESCRITORIO_B, "Silva & Souza", endereco="Rua B, 2 - Natal - RN",
                     telefone="(84) 3222-1111")
    _seed_usuario(ADVOGADO_B, ESCRITORIO_B, "Ana Souza")
    _login_como(ADVOGADO_B, ESCRITORIO_B)
    pid = _seed_processo(_criar_cliente(client), _seed_reclamado(ESCRITORIO_B), ESCRITORIO_B)

    texto = _texto(_relatorio(client, pid).content)

    assert "Setor Jurídico - Silva & Souza" in texto
    assert "Rua B, 2 - Natal - RN" in texto
    assert "Telefone (84) 3222-1111" in texto
    assert "Diniz Macedo" not in texto


def test_cabecalho_com_acao_rotulo_e_numero(referencia):
    texto = _texto(referencia.content)
    assert "Ação sobre Direito do Trabalho - Rito Ordinário" in texto
    assert "Identificação do número do Processo" in texto
    assert NUMERO in texto


def test_cada_rotulo_uma_vez(referencia):
    trechos = [t for *_, t in _trechos(referencia.content)]
    for rotulo in ROTULOS:
        assert trechos.count(rotulo) == 1, rotulo


def test_titulo_do_documento(referencia):
    assert PdfReader(io.BytesIO(referencia.content)).metadata.title == "Processo"


# --- Partes e valores -----------------------------------------------------------


def test_autor_com_nome_e_cpf_mascarado(referencia):
    texto = _texto(referencia.content)
    assert "Carlos Drumond de Andrade" in texto
    assert "529.982.247-25" in texto
    assert "enc:" not in texto


def test_reu_pj_com_razao_social_e_cnpj(referencia):
    texto = _texto(referencia.content)
    assert "ZORTEA CONSTRUÇÕES LTDA" in texto
    assert "83.693.366/0012-73" in texto


def test_reu_pf_com_nome_e_cpf(client):
    rid = _seed_reclamado(tipo="pf", nome="José da Silva", cpf="98765432100")
    texto = _texto(_relatorio(client, _seed_processo(_criar_cliente(client), rid)).content)
    assert "José da Silva" in texto
    assert "987.654.321-00" in texto


def test_valores_formatados_e_area_rito_legiveis(client):
    pid = _seed_processo(_criar_cliente(client), _seed_reclamado(), area="Civel", rito="Sumario",
                         valor=Decimal("1234567.89"), data_autua=date(2025, 1, 10))
    texto = _texto(_relatorio(client, pid).content)
    for valor in ("10/01/2025", "1.234.567,89", "Ação sobre Direito Civil - Rito Sumário",
                  "Direito Civil", "Sumário"):
        assert valor in texto, valor
    assert "R$" not in texto


def test_observacao_de_2000_caracteres_cabe_na_pagina(client):
    base = "Observação longa do processo com acentuação: ação, réu, autuação. "
    longa = (base * (2000 // len(base) + 1))[:2000]
    pid = _seed_processo(_criar_cliente(client), _seed_reclamado(), observacao=longa)

    r = _relatorio(client, pid)

    assert r.status_code == 200, r.text
    assert len(_paginas(r.content)) == 1
    texto = re.sub(r"\s+", " ", _texto(r.content))
    assert re.sub(r"\s+", " ", longa).strip() in texto
    for y, _, _, t in _trechos(r.content):
        if not (t.startswith("Página") or DATA_EXTENSO.fullmatch(t)):
            assert y < 786.7, (y, t)


def test_campos_opcionais_vazios_mantem_rotulos(client):
    pid = _seed_processo(_criar_cliente(client), _seed_reclamado(), data_autua=None,
                         observacao=None)

    r = _relatorio(client, pid)

    assert r.status_code == 200, r.text
    trechos = [t for *_, t in _trechos(r.content)]
    for rotulo in ROTULOS:
        assert rotulo in trechos, rotulo
    assert not any(re.fullmatch(r"\d{2}/\d{2}/\d{4}", t) for t in trechos)
    texto = _texto(r.content)
    assert "Não informado" not in texto and "N/A" not in texto


def test_reclamado_ausente_deixa_campos_do_reu_em_branco(client):
    pid = _seed_processo(_criar_cliente(client), "00000000-0000-0000-0000-00000000dead")

    r = _relatorio(client, pid)

    assert r.status_code == 200, r.text
    texto = _texto(r.content)
    assert "Informações do Réu" in texto and "CPF ou CNPJ" in texto
    assert "ZORTEA" not in texto and "N/A" not in texto


def test_partes_de_outro_escritorio_saem_em_branco(client):
    rid = _seed_reclamado(ESCRITORIO_B, razao="EMPRESA DE OUTRO ESCRITORIO")
    _seed_escritorio(ESCRITORIO_B, "Silva & Souza")
    _seed_usuario(ADVOGADO_B, ESCRITORIO_B, "Ana Souza")
    _login_como(ADVOGADO_B, ESCRITORIO_B)
    cid_b = _criar_cliente(client, nome="Cliente do Outro Escritório")
    _login_como(ADVOGADO_A, ESCRITORIO_A)
    pid = _seed_processo(cid_b, rid)

    r = _relatorio(client, pid)

    assert r.status_code == 200, r.text
    texto = _texto(r.content)
    assert "EMPRESA DE OUTRO ESCRITORIO" not in texto
    assert "Cliente do Outro Escritório" not in texto
    assert "529.982.247-25" not in texto


# --- Valor da causa por papel ---------------------------------------------------


def _um_processo(client):
    return _seed_processo(_criar_cliente(client), _seed_reclamado())


def test_assistente_gera_com_rotulo_mas_sem_o_valor(client):
    pid = _um_processo(client)
    _seed_usuario(USUARIO_A2, ESCRITORIO_A, "Assis Tente", papel="assistente",
                  role=Role.ASSISTENTE)
    _login_como(USUARIO_A2, ESCRITORIO_A, role="assistente")

    r = _relatorio(client, pid)

    assert r.status_code == 200, r.text
    texto = _texto(r.content)
    assert "Valor da causa" in texto
    assert "100.000,00" not in texto


def test_advogado_ve_o_valor(client):
    assert "100.000,00" in _texto(_relatorio(client, _um_processo(client)).content)


def test_admin_global_auto_vinculado_como_advogado_ve_o_valor(client):
    pid = _um_processo(client)
    _seed_usuario(USUARIO_A2, ESCRITORIO_A, "Admin Advogado", role=Role.ADMIN)
    _login_como(USUARIO_A2, ESCRITORIO_A, role="admin")

    r = _relatorio(client, pid)

    assert r.status_code == 200, r.text
    assert "100.000,00" in _texto(r.content)


# --- Rodapé ---------------------------------------------------------------------


def test_rodape_data_por_extenso_no_fuso_de_fortaleza(client, monkeypatch):
    import apps.api.src.main as main_module

    class _Relogio(datetime):
        @classmethod
        def now(cls, tz=None):
            # 11/12/2026 01:30 UTC = 10/12/2026 22:30 em Fortaleza (UTC-3).
            return datetime(2026, 12, 11, 1, 30, tzinfo=timezone.utc).astimezone(tz)

    monkeypatch.setattr(main_module, "datetime", _Relogio)
    pagina = _texto(_relatorio(client, _um_processo(client)).content)

    assert "quinta-feira, 10 de dezembro de 2026" in pagina
    assert "Página 1 de 1" in pagina


# --- Erros ----------------------------------------------------------------------

MSG_PROCESSO_404 = "Processo não encontrado ou não pertence ao seu escritório"


def test_id_malformado_e_422(client):
    r = _relatorio(client, "nao-e-uuid")
    assert r.status_code == 422
    assert r.json() == {"detail": "id_processo em formato inválido"}


def test_processo_inexistente_e_404(client):
    r = _relatorio(client, "00000000-0000-0000-0000-00000000dead")
    assert r.status_code == 404
    assert r.json() == {"detail": MSG_PROCESSO_404}


def test_processo_de_outro_escritorio_e_404(client):
    pid = _seed_processo(_criar_cliente(client), _seed_reclamado(ESCRITORIO_B), ESCRITORIO_B)

    r = _relatorio(client, pid)

    assert r.status_code == 404
    assert r.json() == {"detail": MSG_PROCESSO_404}


def test_escritorio_inexistente_e_404(client):
    pid = _um_processo(client)
    with Session(database.engine) as s:
        s.delete(s.get(Escritorio, UUID(ESCRITORIO_A)))
        s.commit()

    r = _relatorio(client, pid)

    assert r.status_code == 404
    assert r.json() == {"detail": "Escritório do usuário não encontrado"}


def test_sem_vinculo_recebe_403(client):
    pid = _um_processo(client)
    _login_como(USUARIO_A2, None)

    r = _relatorio(client, pid)

    assert r.status_code == 403
    assert r.json() == {"detail": "sem vínculo com o escritório"}


_CIFRADO_INVALIDO = "enc:v1:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"


def test_documento_do_reclamado_que_nao_decifra_e_500(client):
    rid = _seed_reclamado()
    pid = _seed_processo(_criar_cliente(client), rid)
    with Session(database.engine) as s:
        row = s.get(Reclamado, UUID(rid))
        row.cnpj = _CIFRADO_INVALIDO
        s.add(row)
        s.commit()

    r = _relatorio(client, pid)

    assert r.status_code == 500
    assert r.json() == {"detail": "Não foi possível decifrar os dados sensíveis do reclamado"}


def test_cpf_do_cliente_que_nao_decifra_e_500(client):
    from apps.api.src.models.cliente import Cliente

    cid = _criar_cliente(client)
    pid = _seed_processo(cid, _seed_reclamado())
    with Session(database.engine) as s:
        row = s.get(Cliente, UUID(cid))
        row.cpf = _CIFRADO_INVALIDO
        s.add(row)
        s.commit()

    r = _relatorio(client, pid)

    assert r.status_code == 500
    assert r.json() == {"detail": "Não foi possível decifrar os dados sensíveis do cliente"}


def test_endpoint_antigo_de_relatorio_de_processos_foi_removido(client):
    assert client.get("/api/reports/generate").status_code == 404


# --- Fonte e logotipo -----------------------------------------------------------


def test_pdf_embute_a_familia_carlito(referencia):
    fontes = set()
    for ref in PdfReader(io.BytesIO(referencia.content)).pages[0]["/Resources"]["/Font"].values():
        fontes.add(str(ref.get_object()["/BaseFont"]))
    assert fontes and all("Carlito" in f for f in fontes), fontes


def test_com_e_sem_logotipo(client, com_logo):
    pid = _um_processo(client)
    sem = _relatorio(client, pid)
    assert sem.status_code == 200, sem.text
    assert len(PdfReader(io.BytesIO(sem.content)).pages[0].images) == 0

    com_logo(ESCRITORIO_A)
    com = _relatorio(client, pid)
    assert com.status_code == 200, com.text
    assert len(PdfReader(io.BytesIO(com.content)).pages[0].images) == 1


def test_storage_fora_do_ar_gera_sem_logotipo(client, com_logo, storage_fora_do_ar):
    pid = _um_processo(client)
    com_logo(ESCRITORIO_A)
    r = _relatorio(client, pid)
    assert r.status_code == 200, r.text
    assert len(PdfReader(io.BytesIO(r.content)).pages[0].images) == 0
