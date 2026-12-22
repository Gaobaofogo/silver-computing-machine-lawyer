"""Processos por Reclamado (spec processos-por-reclamado).

Seam: o endpoint HTTP `GET /reports/processos-por-reclamado/{id_reclamado}`.
O usuário logado é simulado pelo override de `current_user` e semeado no banco
(User + VinculoEscritorio). Clientes são criados pela rota (CPF cifrado);
Reclamados e Processos são semeados direto no banco com documentos cifrados
como em produção. O PDF é inspecionado com pypdf.
"""
import io
import re
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfReader
from pypdf.generic import ContentStream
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


def _criar_cliente(client, nome="Carlos Drumond de Andrade", cpf="123.456.789-09"):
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


def _seed_processo(cliente_id, reclamado_id, escritorio_id=ESCRITORIO_A, *, numero=None,
                   data_autua=None, area="Trabalhista", rito="Ordinario", created_at=None,
                   valor=Decimal("100000.00"), observacao=None, status="Cadastrado"):
    with Session(database.engine) as s:
        row = Processo(
            id_cliente=UUID(cliente_id), id_escritorio=UUID(escritorio_id),
            id_reclamado=UUID(reclamado_id), numero_processo=numero, data_autua=data_autua,
            valor_causa=valor, id_area=area, id_rito=rito, observacao=observacao,
            status=status,
        )
        if created_at is not None:
            row.created_at = created_at
        s.add(row)
        s.commit()
        return str(row.processo_id)


def _relatorio(client, reclamado_id):
    return client.get(f"/reports/processos-por-reclamado/{reclamado_id}")


# --- Leitura do PDF -------------------------------------------------------------


def _paginas(pdf_bytes):
    return [p.extract_text() for p in PdfReader(io.BytesIO(pdf_bytes)).pages]


def _texto(pdf_bytes):
    return "\n".join(_paginas(pdf_bytes))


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


def _ys(trechos, texto, pagina=1):
    """y (a partir do topo, crescente) dos trechos iguais a `texto` na página."""
    return sorted(y for n, y, _, t in trechos if n == pagina and t == texto)


def _reguas(pdf_bytes):
    """Lista de (página, y a partir do topo, x1, x2) de cada segmento horizontal traçado."""
    reader = PdfReader(io.BytesIO(pdf_bytes))
    reguas = []
    for n, page in enumerate(reader.pages, start=1):
        altura = float(page.mediabox.height)
        inicio = None
        for operandos, operador in ContentStream(page.get_contents(), reader).operations:
            if operador == b"m":
                inicio = tuple(float(v) for v in operandos)
            elif operador == b"l" and inicio is not None:
                x2, y2 = (float(v) for v in operandos)
                if abs(y2 - inicio[1]) < 0.01:
                    reguas.append((n, altura - y2, min(inicio[0], x2), max(inicio[0], x2)))
                inicio = None
    return reguas


def _separadores(pdf_bytes, titulo):
    """(página, y) das réguas entre fichas: abaixo do título da página (o timbre
    fica acima) e acima de algum 1º rótulo de ficha (o rodapé fica abaixo de todos)."""
    trechos = _trechos(pdf_bytes)
    separadores = []
    for n, y, _, _ in _reguas(pdf_bytes):
        titulo_y = _ys(trechos, titulo, n)[0]
        rotulos = _ys(trechos, "Identificação do Processo", n)
        if y > titulo_y and any(ty > y for ty in rotulos):
            separadores.append((n, y))
    return separadores


# --- Fixtures -------------------------------------------------------------------


@pytest.fixture
def client():
    _seed_escritorio(ESCRITORIO_A, "Diniz Macedo Advogados", endereco=ENDERECO_DINIZ)
    _seed_usuario(ADVOGADO_A, ESCRITORIO_A, "Joel Martins de Macedo Filho")
    _login_como(ADVOGADO_A, ESCRITORIO_A)
    return TestClient(app)


OBSERVACOES_REFERENCIA = (
    "O tipo de campo Autonumeração ID de Replicação no Microsoft Access (também "
    "conhecido como Replication ID ou GUID - Globally Unique Identifier) é uma forma "
    "especial de numeração automática criada para identificar registros de maneira."
)


@pytest.fixture
def referencia(client):
    """Reclamado pj com três Processos, como no PDF de referência do Access."""
    rid = _seed_reclamado()
    joao = _criar_cliente(client, nome="JOÃO DA SILVA JÚNIOR", cpf="529.982.247-25")
    maria = _criar_cliente(client, nome="Maria Aparecida", cpf="111.444.777-35")
    t0 = datetime(2024, 1, 1, tzinfo=timezone.utc)
    _seed_processo(joao, rid, numero="1111111-11.2026.5.21.0001", data_autua=date(2026, 4, 28),
                   created_at=t0, observacao=OBSERVACOES_REFERENCIA)
    _seed_processo(maria, rid, numero="2222222-22.2026.5.21.0001", data_autua=date(2026, 4, 28),
                   created_at=t0 + timedelta(days=1), valor=Decimal("50000.00"),
                   area="Civel", rito="Sumario", observacao="Audiência marcada")
    _seed_processo(joao, rid, numero="3333333-33.2025.5.21.0001", data_autua=date(2025, 1, 10),
                   valor=Decimal("1234567.89"))
    r = _relatorio(client, rid)
    assert r.status_code == 200, r.text
    r.reclamado_id = rid
    return r


# --- Contrato -------------------------------------------------------------------


def test_contrato_do_download(referencia):
    assert referencia.headers["Content-Type"] == "application/pdf"
    assert referencia.headers["Content-Disposition"] == (
        f"attachment; filename=processos_por_reclamado_{referencia.reclamado_id}.pdf"
    )
    assert referencia.content.startswith(b"%PDF")


def test_referencia_cabe_em_uma_pagina(referencia):
    paginas = _paginas(referencia.content)
    assert len(paginas) == 1
    assert "Página 1 de 1" in paginas[0]


# --- Timbre, título e rótulos ---------------------------------------------------

ROTULOS = [
    "Identificação do Processo", "Rito", "Informações do Réu (Reclamado)", "CPF ou CNPJ",
    "Informações do Autor", "CPF", "Área de autuação", "Data da autuação", "Valor da causa",
    "Nome do rito", "Observações",
]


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
    rid = _seed_reclamado(ESCRITORIO_B)
    _seed_processo(_criar_cliente(client), rid, ESCRITORIO_B)

    texto = _texto(_relatorio(client, rid).content)

    assert "Setor Jurídico - Silva & Souza" in texto
    assert "Rua B, 2 - Natal - RN" in texto
    assert "Telefone (84) 3222-1111" in texto
    assert "Diniz Macedo" not in texto


def test_titulo_e_rotulos_uma_vez_por_processo(referencia):
    texto = _texto(referencia.content)
    assert texto.count("Processo por Reclamado") == 1  # sem espaçamento entre letras
    trechos = [t for _, _, _, t in _trechos(referencia.content)]
    for rotulo in ROTULOS:
        assert trechos.count(rotulo) == 3, rotulo


def test_linha_do_rito(referencia):
    texto = _texto(referencia.content)
    assert "Ação sobre Direito do Trabalho - Rito Ordinário" in texto
    assert "Ação sobre Direito Civil - Rito Sumário" in texto


# --- Blocos ---------------------------------------------------------------------


def test_reclamado_pj_com_razao_social_e_cnpj_em_cada_bloco(referencia):
    texto = _texto(referencia.content)
    assert texto.count("ZORTEA CONSTRUÇÕES LTDA") == 3
    assert texto.count("83.693.366/0012-73") == 3


def test_reclamado_pf_com_nome_e_cpf(client):
    rid = _seed_reclamado(tipo="pf", nome="José da Silva", cpf="98765432100")
    _seed_processo(_criar_cliente(client), rid)

    texto = _texto(_relatorio(client, rid).content)

    assert "José da Silva" in texto
    assert "987.654.321-00" in texto


def test_autor_de_cada_processo_com_cpf(referencia):
    texto = _texto(referencia.content)
    assert texto.count("JOÃO DA SILVA JÚNIOR") == 2
    assert texto.count("529.982.247-25") == 2
    assert texto.count("Maria Aparecida") == 1
    assert texto.count("111.444.777-35") == 1


def test_valores_formatados(referencia):
    texto = _texto(referencia.content)
    for valor in ("1111111-11.2026.5.21.0001", "28/04/2026", "10/01/2025", "100.000,00",
                  "50.000,00", "1.234.567,89", "Direito do Trabalho", "Direito Civil",
                  "Ordinário", "Sumário"):
        assert valor in texto, valor
    assert "R$" not in texto


def test_ordem_data_de_autuacao_desc_sem_data_por_ultimo_e_criacao_crescente(client):
    rid = _seed_reclamado()
    cid = _criar_cliente(client)
    t0 = datetime(2024, 1, 1, tzinfo=timezone.utc)
    _seed_processo(cid, rid, numero="SEMDATA-A", created_at=t0)
    _seed_processo(cid, rid, numero="D2023", data_autua=date(2023, 5, 1), created_at=t0)
    _seed_processo(cid, rid, numero="D2024-B", data_autua=date(2024, 5, 1),
                   created_at=t0 + timedelta(days=1))
    _seed_processo(cid, rid, numero="D2024-A", data_autua=date(2024, 5, 1), created_at=t0)
    _seed_processo(cid, rid, numero="SEMDATA-B", created_at=t0 + timedelta(days=2))

    trechos = _trechos(_relatorio(client, rid).content)
    ordem = sorted(["SEMDATA-A", "D2023", "D2024-B", "D2024-A", "SEMDATA-B"],
                   key=lambda n: _posicao(trechos, n))

    assert ordem == ["D2024-A", "D2024-B", "D2023", "SEMDATA-A", "SEMDATA-B"]


def test_so_processos_deste_reclamado_neste_escritorio(client):
    rid = _seed_reclamado()
    outro = _seed_reclamado(razao="OUTRA EMPRESA", cnpj="33000167000101")
    cid = _criar_cliente(client)
    _seed_processo(cid, rid, numero="MEU-PROCESSO")
    _seed_processo(cid, outro, numero="DE-OUTRO-RECLAMADO")
    _seed_processo(cid, rid, ESCRITORIO_B, numero="DE-OUTRO-ESCRITORIO")

    texto = _texto(_relatorio(client, rid).content)

    assert "MEU-PROCESSO" in texto
    assert "DE-OUTRO-RECLAMADO" not in texto
    assert "DE-OUTRO-ESCRITORIO" not in texto


def test_observacoes_do_processo_e_vazias_sem_nao_informado(referencia):
    texto = re.sub(r"\s+", " ", _texto(referencia.content))
    assert OBSERVACOES_REFERENCIA in texto
    assert "Audiência marcada" in texto
    assert "Não informado" not in texto
    assert "enc:" not in texto


def test_campos_opcionais_vazios_mantem_rotulos(client):
    rid = _seed_reclamado()
    _seed_processo(_criar_cliente(client), rid)

    r = _relatorio(client, rid)

    assert r.status_code == 200, r.text
    trechos = [t for _, _, _, t in _trechos(r.content)]
    for rotulo in ROTULOS:
        assert rotulo in trechos, rotulo
    assert "Não informado" not in _texto(r.content)


# --- Valor da causa por papel ---------------------------------------------------


def _um_processo(client, valor=Decimal("100000.00")):
    rid = _seed_reclamado()
    _seed_processo(_criar_cliente(client), rid, valor=valor)
    return rid


def test_assistente_gera_com_rotulo_mas_sem_o_valor(client):
    rid = _um_processo(client)
    _seed_usuario(USUARIO_A2, ESCRITORIO_A, "Assis Tente", papel="assistente",
                  role=Role.ASSISTENTE)
    _login_como(USUARIO_A2, ESCRITORIO_A, role="assistente")

    r = _relatorio(client, rid)

    assert r.status_code == 200, r.text
    texto = _texto(r.content)
    assert "Valor da causa" in texto
    assert "100.000,00" not in texto


def test_advogado_ve_o_valor(client):
    assert "100.000,00" in _texto(_relatorio(client, _um_processo(client)).content)


def test_admin_global_auto_vinculado_como_advogado_ve_o_valor(client):
    rid = _um_processo(client)
    _seed_usuario(USUARIO_A2, ESCRITORIO_A, "Admin Advogado", role=Role.ADMIN)
    _login_como(USUARIO_A2, ESCRITORIO_A, role="admin")

    r = _relatorio(client, rid)

    assert r.status_code == 200, r.text
    assert "100.000,00" in _texto(r.content)


# --- Rodapé ---------------------------------------------------------------------

DATA_EXTENSO = re.compile(
    r"((segunda|terça|quarta|quinta|sexta)-feira|sábado|domingo), \d{1,2} de [a-zç]+ de \d{4}"
)


def test_rodape_com_data_por_extenso_e_pagina(referencia):
    [pagina] = _paginas(referencia.content)
    assert DATA_EXTENSO.search(pagina), pagina[-200:]
    assert "Página 1 de 1" in pagina


# --- Paginação ------------------------------------------------------------------

TIMBRE_NOME = "Setor Jurídico - Diniz Macedo Advogados"
TITULO = "Processo por Reclamado"


def _observacoes_longas(n):
    base = "Observação longa do processo com acentuação: ação, réu, autuação. "
    return (base * (n // len(base) + 1))[:n]


def _reclamado_com_processos(client, quantidade, observacao=None):
    rid = _seed_reclamado()
    cid = _criar_cliente(client)
    numeros = [f"{i:07d}-{i:02d}.2026.5.21.0001" for i in range(1, quantidade + 1)]
    for i, numero in enumerate(numeros):
        _seed_processo(cid, rid, numero=numero, data_autua=date(2026, 1, 1) + timedelta(days=i),
                       observacao=observacao)
    r = _relatorio(client, rid)
    assert r.status_code == 200, r.text
    return r.content, numeros


def _verifica_paginacao(pdf, numeros):
    paginas = _paginas(pdf)
    total = len(paginas)
    for i, texto in enumerate(paginas, start=1):
        assert f"Página {i} de {total}" in texto
        # Toda página tem o título; só a primeira tem o timbre.
        assert TITULO in texto
    assert TIMBRE_NOME in paginas[0]
    for texto in paginas[1:]:
        assert TIMBRE_NOME not in texto

    # Cada Processo aparece uma única vez, e sua ficha inteira na mesma página.
    texto_por_pagina = [_sem_espacos(t) for t in paginas]
    for numero in numeros:
        onde = [n for n, t in enumerate(texto_por_pagina, start=1) if numero in t]
        assert len(onde) == 1, (numero, onde)
    trechos = _trechos(pdf)
    rotulos_por_pagina = {n: [t for m, _, _, t in trechos if m == n] for n in range(1, total + 1)}
    for n, textos in rotulos_por_pagina.items():
        fichas = sum(t == "Identificação do Processo" for t in textos)
        assert sum(t == "Observações" for t in textos) == fichas, n

    # Título de continuação acima da primeira ficha; nada invade o rodapé.
    for n in range(2, total + 1):
        titulo_y = min(y for m, y, _, t in trechos if m == n and t == TITULO)
        assert all(y > titulo_y for m, y, _, t in trechos if m == n and t != TITULO)
    for n, y, _, t in trechos:
        if not (t.startswith("Página") or DATA_EXTENSO.search(t)):
            assert y < 800, (n, y, t)
    return paginas


def test_sem_regua_entre_fichas(referencia):
    # O separador é só do "Gerar PDF" (/reports/processos); esta réplica do Access não o tem.
    assert _separadores(referencia.content, "Processo por Reclamado") == []


def test_oito_processos_ocupam_varias_paginas(client):
    pdf, numeros = _reclamado_com_processos(client, 8)

    paginas = _verifica_paginacao(pdf, numeros)

    assert len(paginas) >= 2
    assert f"Página {len(paginas)} de {len(paginas)}" in paginas[-1]


@pytest.mark.parametrize("quantidade", [3, 4, 5])
def test_observacoes_de_2000_caracteres_nunca_dividem_a_ficha(client, quantidade):
    pdf, numeros = _reclamado_com_processos(client, quantidade, _observacoes_longas(2000))

    paginas = _verifica_paginacao(pdf, numeros)

    # Uma ficha com ~25 linhas de Observações ocupa mais de meia página: uma por página.
    assert len(paginas) == quantidade


# Observações de 1 a 25 linhas para a quebra de página cair em alturas variadas,
# inclusive rente ao rodapé.
@pytest.mark.parametrize("linhas", range(1, 26, 2))
def test_quebra_de_pagina_com_observacoes_de_tamanhos_variados(client, linhas):
    observacao = "\n".join(f"linha {i} das observações" for i in range(1, linhas + 1))
    pdf, numeros = _reclamado_com_processos(client, 4, observacao)

    _verifica_paginacao(pdf, numeros)

# --- Erros ----------------------------------------------------------------------

MSG_RECLAMADO_404 = "Reclamado não encontrado ou não pertence ao seu escritório"


def test_id_malformado_e_422(client):
    r = _relatorio(client, "nao-e-uuid")
    assert r.status_code == 422
    assert r.json() == {"detail": "id_reclamado em formato inválido"}


def test_reclamado_inexistente_e_404(client):
    r = _relatorio(client, "00000000-0000-0000-0000-00000000dead")
    assert r.status_code == 404
    assert r.json() == {"detail": MSG_RECLAMADO_404}


def test_reclamado_de_outro_escritorio_e_404(client):
    rid = _seed_reclamado(ESCRITORIO_B)
    _seed_processo(_criar_cliente(client), rid, ESCRITORIO_B)

    r = _relatorio(client, rid)

    assert r.status_code == 404
    assert r.json() == {"detail": MSG_RECLAMADO_404}


def test_reclamado_sem_processos_e_404(client):
    r = _relatorio(client, _seed_reclamado())
    assert r.status_code == 404
    assert r.json() == {"detail": "Nenhum processo cadastrado para este reclamado"}


def test_sem_vinculo_recebe_403(client):
    rid = _um_processo(client)
    _login_como(USUARIO_A2, None)

    r = _relatorio(client, rid)

    assert r.status_code == 403
    assert r.json() == {"detail": "sem vínculo com o escritório"}


def test_escritorio_inexistente_e_404(client):
    rid = _um_processo(client)
    with Session(database.engine) as s:
        s.delete(s.get(Escritorio, UUID(ESCRITORIO_A)))
        s.commit()

    r = _relatorio(client, rid)

    assert r.status_code == 404
    assert r.json() == {"detail": "Escritório do usuário não encontrado"}


_CIFRADO_INVALIDO = "enc:v1:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"


def test_documento_do_reclamado_que_nao_decifra_e_500(client):
    rid = _um_processo(client)
    with Session(database.engine) as s:
        row = s.get(Reclamado, UUID(rid))
        row.cnpj = _CIFRADO_INVALIDO
        s.add(row)
        s.commit()

    r = _relatorio(client, rid)

    assert r.status_code == 500
    assert r.json() == {"detail": "Não foi possível decifrar os dados sensíveis do reclamado"}


def test_cpf_do_cliente_que_nao_decifra_e_500(client):
    from apps.api.src.models.cliente import Cliente

    rid = _seed_reclamado()
    cid = _criar_cliente(client)
    _seed_processo(cid, rid)
    with Session(database.engine) as s:
        row = s.get(Cliente, UUID(cid))
        row.cpf = _CIFRADO_INVALIDO
        s.add(row)
        s.commit()

    r = _relatorio(client, rid)

    assert r.status_code == 500
    assert r.json() == {"detail": "Não foi possível decifrar os dados sensíveis do cliente"}


# --- Fonte e logotipo -----------------------------------------------------------


def _fontes_embutidas(pdf_bytes):
    nomes = set()
    for page in PdfReader(io.BytesIO(pdf_bytes)).pages:
        for ref in page["/Resources"]["/Font"].values():
            nomes.add(str(ref.get_object()["/BaseFont"]))
    return nomes


def _quantidade_de_imagens(pdf_bytes):
    return sum(len(page.images) for page in PdfReader(io.BytesIO(pdf_bytes)).pages)


def test_pdf_embute_a_familia_carlito(referencia):
    fontes = _fontes_embutidas(referencia.content)
    assert fontes and all("Carlito" in f for f in fontes), fontes
    for face in ("Carlito-Regular", "Carlito-Bold"):
        assert any(f.endswith(face) for f in fontes), (face, fontes)


def test_com_e_sem_logotipo(client, com_logo):
    rid = _um_processo(client)
    sem = _relatorio(client, rid)
    assert sem.status_code == 200, sem.text
    assert _quantidade_de_imagens(sem.content) == 0

    com_logo(ESCRITORIO_A)
    com = _relatorio(client, rid)
    assert com.status_code == 200, com.text
    assert _quantidade_de_imagens(com.content) == 1
    assert "Setor Jurídico - Diniz Macedo Advogados" in _texto(com.content)


def test_storage_fora_do_ar_gera_sem_logotipo(client, com_logo, storage_fora_do_ar):
    rid = _um_processo(client)
    com_logo(ESCRITORIO_A)
    r = _relatorio(client, rid)
    assert r.status_code == 200, r.text
    assert _quantidade_de_imagens(r.content) == 0
