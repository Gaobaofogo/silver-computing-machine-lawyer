"""Declaração de Hipossuficiência — layout fiel ao Access (spec declaracao-hipossuficiencia, ticket 01).

Seam único: o endpoint HTTP `GET /reports/hipossufencia/{id}`. O PDF devolvido é
inspecionado com pypdf (texto e posição vertical de cada trecho desenhado).
"""
import io
import re
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfReader
from sqlmodel import Session

from apps.api.src.auth.dependencies import current_user
from apps.api.src.infra import database
from apps.api.src.main import app
from apps.api.tests._secoes import semear_secoes
from apps.api.src.models.cliente import Cliente
from apps.api.src.models.escritorio import DocumentoEscritorio, Escritorio

ESCRITORIO_A = "00000000-0000-0000-0000-0000000000a1"
ESCRITORIO_B = "00000000-0000-0000-0000-0000000000b2"

OBSERVACOES_REFERENCIA = (
    "O tipo de campo Autonumeração ID de Replicação no Microsoft Access (também "
    "conhecido como Replication ID ou GUID - Globally Unique Identifier) é uma forma "
    "especial de numeração automática criada para identificar registros de maneira."
)

DECLARACAO = (
    "Declaro para os fins de direito, que devido ao estado de hipossuficiência que me "
    "encontro, não tenho recursos financeiros para litigar ou peticionar em juízo, sem "
    "prejuízo próprio e/ou da família."
)

LABELS = [
    "Informações do Autor", "Estado Civil", "Profissão", "Endereço",
    "CPF", "Observações", "Telefone",
]


def _seed_escritorio(escritorio_id, nome_fantasia, endereco, telefone,
                     declaracao_hipossuficiencia=DECLARACAO):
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
    semear_secoes(escritorio_id, declaracao_hipossuficiencia=declaracao_hipossuficiencia)


def _login_como(escritorio_id):
    app.dependency_overrides[current_user] = lambda: {
        "user_id": "00000000-0000-0000-0000-000000000001",
        "login": "adv@test",
        "nome": "Advogado Teste",
        "role": "advogado",
        "escritorio_id": escritorio_id,
    }


def _cliente_referencia(**overrides):
    payload = {
        "nome_completo": "Carlos Drumond de Andrade",
        "cpf": "123.456.789-00",
        "telefone": "84999991234",
        "endereco": {
            "logradouro": "Rua das Acácias",
            "numero": "123",
            "complemento": "Apartamento 1001",
            "bairro": "Petrópolis",
            "cidade": "Natal",
            "uf": "RN",
            "cep": "59064-365",
        },
        "estado_civil": "Casado",
        "profissao": "Escritor",
        "observacao": OBSERVACOES_REFERENCIA,
    }
    payload.update(overrides)
    return payload


def _criar_cliente(client, payload):
    r = client.post("/clientes", json=payload)
    assert r.status_code == 201, r.text
    return r.json()["cliente"]["id"]


def _trechos(pdf_bytes):
    """Lista de (página, y a partir do topo, x, texto) de cada trecho desenhado."""
    reader = PdfReader(io.BytesIO(pdf_bytes))
    trechos = []
    for n, page in enumerate(reader.pages, start=1):
        altura = float(page.mediabox.height)

        def visitor(text, cm, tm, font_dict, font_size, n=n, altura=altura):
            if text.strip():
                x = tm[4] * cm[0] + cm[4]
                y = tm[5] * cm[3] + cm[5]
                trechos.append((n, altura - y, x, text.strip()))

        page.extract_text(visitor_text=visitor)
    return trechos


def _texto(pdf_bytes):
    reader = PdfReader(io.BytesIO(pdf_bytes))
    return "\n".join(p.extract_text() for p in reader.pages)


def _normaliza(s):
    return re.sub(r"\s+", " ", s).strip()


def _y_de(trechos, fragmento):
    """y (topo) do primeiro trecho que contém o fragmento (espaços ignorados)."""
    alvo = re.sub(r"\s+", "", fragmento)
    for _, y, _, t in trechos:
        if alvo in re.sub(r"\s+", "", t):
            return y
    raise AssertionError(f"{fragmento!r} não encontrado no PDF")


@pytest.fixture
def client():
    _seed_escritorio(
        ESCRITORIO_A,
        "Diniz Macedo Advogados",
        "Avenida Professor Antônio Campos, 400 - Costa e Silva - Mossoró - RN – CEP 59.625-620",
        "(84) 3321-4225",
    )
    _login_como(ESCRITORIO_A)
    return TestClient(app)


@pytest.fixture
def pdf_referencia(client):
    cid = _criar_cliente(client, _cliente_referencia())
    r = client.get(f"/reports/hipossufencia/{cid}")
    assert r.status_code == 200, r.text
    return r


def test_pdf_tem_uma_pagina_com_timbre_do_escritorio_e_rodape(pdf_referencia):
    assert pdf_referencia.content.startswith(b"%PDF")
    reader = PdfReader(io.BytesIO(pdf_referencia.content))
    assert len(reader.pages) == 1
    texto = _texto(pdf_referencia.content)
    assert "Setor Jurídico - Diniz Macedo Advogados" in texto
    assert "Avenida Professor Antônio Campos, 400 - Costa e Silva - Mossoró - RN" in texto
    assert "Telefone (84) 3321-4225" in texto
    assert "Página 1 de 1" in texto


def test_titulo_e_todos_os_rotulos_presentes(pdf_referencia):
    texto = _texto(pdf_referencia.content)
    assert "DECLARAÇÃODEHIPOSSUFICIÊNCIA" in re.sub(r"\s+", "", texto)
    for label in LABELS:
        assert label in texto, label


def test_valores_formatados_com_cpf_decifrado(pdf_referencia):
    texto = _normaliza(_texto(pdf_referencia.content))
    assert "Carlos Drumond de Andrade" in texto
    assert "Casado(a)" in texto
    assert "Escritor" in texto
    assert (
        "Rua das Acácias, 123 - Petrópolis - Natal - RN - 59064365 - Apartamento 1001"
        in texto
    )
    assert "123.456.789-00" in texto
    assert "(84) 99999-1234" in texto
    assert _normaliza(OBSERVACOES_REFERENCIA) in texto
    assert "enc:v1:" not in texto
    assert "Não informado" not in texto


def test_cpf_esta_cifrado_em_repouso(client, pdf_referencia):
    # Garante que o teste anterior realmente exercita a decifração.
    with Session(database.engine) as s:
        row = s.query(Cliente).one()
        assert row.cpf.startswith("enc:v1:")


def test_declaracao_exata_e_linha_de_data(pdf_referencia):
    texto = _normaliza(_texto(pdf_referencia.content))
    assert DECLARACAO in texto
    assert re.search(r"Mossoró - RN, \d{2}/\d{2}/\d{4} \d{2}:\d{2}:\d{2}", texto)
    assert "Eu, " not in texto


def _declaracao_com_texto(texto):
    """PDF da Declaração emitida por um Escritório com o texto dado."""
    _seed_escritorio(ESCRITORIO_B, "Silva & Souza", "Rua Outra, 10 - Natal - RN",
                     "(84) 98888-7777", declaracao_hipossuficiencia=texto)
    _login_como(ESCRITORIO_B)
    client = TestClient(app)
    cid = _criar_cliente(client, _cliente_referencia())
    r = client.get(f"/reports/hipossufencia/{cid}")
    assert r.status_code == 200, r.text
    return r.content


def test_declaracao_vem_do_texto_do_escritorio():
    texto = _normaliza(_texto(_declaracao_com_texto(
        "Declaro, sob as penas da lei, que sou pobre na forma da lei & não posso custear o processo."
    )))
    assert "Declaro, sob as penas da lei, que sou pobre na forma da lei & não posso custear o processo." in texto
    assert DECLARACAO not in texto


def test_quebras_de_linha_viram_paragrafos_separados():
    pdf = _declaracao_com_texto(
        "Primeiro parágrafo da declaração.\r\n\n   \n  Segundo parágrafo da declaração.  \nTerceiro parágrafo."
    )
    trechos = _trechos(pdf)
    linhas = [(y, t) for _, y, _, t in trechos if "parágrafo" in t]
    assert [t for _, t in linhas] == [
        "Primeiro parágrafo da declaração.",
        "Segundo parágrafo da declaração.",
        "Terceiro parágrafo.",
    ]
    ys = [y for y, _ in linhas]
    assert ys == sorted(set(ys))
    # Linha em branco descartada: o espaço entre parágrafos é sempre o mesmo.
    assert ys[1] - ys[0] == pytest.approx(ys[2] - ys[1])
    assert _y_de(trechos, "Terceiro parágrafo.") < _y_de(trechos, "Mossoró - RN,")


def test_escritorio_sem_texto_gera_declaracao_sem_corpo():
    pdf = _declaracao_com_texto(None)
    texto = _normaliza(_texto(pdf))
    assert "Declaro" not in texto
    assert "DECLARAÇÃODEHIPOSSUFICIÊNCIA" in texto.replace(" ", "")
    assert re.search(r"Mossoró - RN, \d{2}/\d{2}/\d{4}", texto)
    nomes = [t for _, _, _, t in _trechos(pdf) if t == "Carlos Drumond de Andrade"]
    assert len(nomes) == 2  # ficha + assinante


def test_ordem_de_leitura(pdf_referencia):
    trechos = _trechos(pdf_referencia.content)
    ys = [
        _y_de(trechos, "Setor Jurídico - Diniz Macedo Advogados"),
        _y_de(trechos, "DECLARAÇÃO DE HIPOSSUFICIÊNCIA"),
        _y_de(trechos, "Informações do Autor"),
        _y_de(trechos, "Observações"),
        _y_de(trechos, "Declaro para os fins de direito"),
        _y_de(trechos, "Mossoró - RN,"),
    ]
    nomes = [y for _, y, _, t in trechos if t == "Carlos Drumond de Andrade"]
    assert len(nomes) == 2  # valor na ficha + assinante
    ys.append(max(nomes))
    ys.append(_y_de(trechos, "Página 1 de 1"))
    assert ys == sorted(ys), ys


def test_valor_fica_abaixo_e_alinhado_ao_rotulo(pdf_referencia):
    trechos = _trechos(pdf_referencia.content)
    por_texto = {t: (y, x) for _, y, x, t in trechos}
    y_label, x_label = por_texto["CPF"]
    y_valor, x_valor = por_texto["123.456.789-00"]
    assert 0 < y_valor - y_label < 20
    assert abs(x_valor - x_label) < 2


def test_cliente_sem_campos_opcionais_gera_sem_traco_final(client):
    payload = _cliente_referencia(profissao=None, telefone=None, observacao=None)
    payload["endereco"]["complemento"] = None
    cid = _criar_cliente(client, payload)
    r = client.get(f"/reports/hipossufencia/{cid}")
    assert r.status_code == 200, r.text
    texto = _texto(r.content)
    for label in LABELS:
        assert label in texto, label
    assert "Não informado" not in texto
    linha = next(l for l in texto.splitlines() if "Rua das Acácias" in l)
    assert linha.strip().endswith("59064365"), linha


def test_segundo_escritorio_usa_o_proprio_timbre(client):
    _seed_escritorio(ESCRITORIO_B, "Silva & Souza", "Rua Outra, 10 - Natal - RN", "(84) 98888-7777")
    _login_como(ESCRITORIO_B)
    cid = _criar_cliente(client, _cliente_referencia())
    r = client.get(f"/reports/hipossufencia/{cid}")
    assert r.status_code == 200, r.text
    texto = _texto(r.content)
    assert "Setor Jurídico - Silva & Souza" in texto
    assert "Rua Outra, 10 - Natal - RN" in texto
    assert "Telefone (84) 98888-7777" in texto
    assert "Diniz Macedo" not in texto


def test_escritorio_inexistente_retorna_404(client):
    cid = _criar_cliente(client, _cliente_referencia())
    with Session(database.engine) as s:
        s.delete(s.get(Escritorio, UUID(ESCRITORIO_A)))
        s.commit()
    r = client.get(f"/reports/hipossufencia/{cid}")
    assert r.status_code == 404
    assert "Escritório" in r.json()["detail"]


# --- Ticket 02: fonte Carlito embutida -------------------------------------


def _fontes_embutidas(pdf_bytes):
    reader = PdfReader(io.BytesIO(pdf_bytes))
    nomes = set()
    for page in reader.pages:
        fontes = page["/Resources"]["/Font"]
        for ref in fontes.values():
            nomes.add(str(ref.get_object()["/BaseFont"]))
    return nomes


def test_pdf_embute_a_familia_carlito(pdf_referencia):
    fontes = _fontes_embutidas(pdf_referencia.content)
    assert fontes, "nenhuma fonte no PDF"
    assert all("Carlito" in f for f in fontes), fontes
    # Regular (rótulos), negrito (título/valores) e itálico (assinante).
    assert any(f.endswith("Carlito-Regular") for f in fontes), fontes
    assert any(f.endswith("Carlito-Bold") for f in fontes), fontes
    assert any(f.endswith("Carlito-Italic") for f in fontes), fontes


def test_texto_acentuado_extrai_corretamente_com_carlito(pdf_referencia):
    texto = _texto(pdf_referencia.content)
    assert "DECLARAÇÃODEHIPOSSUFICIÊNCIA" in re.sub(r"\s+", "", texto)
    assert "Petrópolis" in texto
    assert "Mossoró - RN," in texto


def test_sem_arquivos_da_carlito_usa_fonte_de_reserva(client, monkeypatch, tmp_path):
    from apps.api.src.services import declaracao_hipossuficiencia as layout

    monkeypatch.setattr(layout, "CARLITO_FONT_DIR", tmp_path / "inexistente")
    cid = _criar_cliente(client, _cliente_referencia())
    r = client.get(f"/reports/hipossufencia/{cid}")
    assert r.status_code == 200, r.text
    assert not any("Carlito" in f for f in _fontes_embutidas(r.content))
    texto = _texto(r.content)
    assert "Petrópolis" in texto
    assert "Página 1 de 1" in texto


# --- Ticket 04: paginação para Observações longas ---------------------------

def _observacoes_longas(tamanho=1990):
    base = (OBSERVACOES_REFERENCIA + " ") * 20
    return base[:tamanho].rstrip()


def _por_pagina(trechos, pagina):
    return [(y, t) for n, y, _, t in trechos if n == pagina]


def test_observacoes_longas_continuam_em_segunda_pagina_com_titulo(client):
    cid = _criar_cliente(client, _cliente_referencia(observacao=_observacoes_longas()))
    r = client.get(f"/reports/hipossufencia/{cid}")
    assert r.status_code == 200, r.text

    reader = PdfReader(io.BytesIO(r.content))
    assert len(reader.pages) == 2
    paginas = [p.extract_text() for p in reader.pages]
    assert "Página 1 de 2" in paginas[0]
    assert "Página 2 de 2" in paginas[1]
    for texto in paginas:
        assert "DECLARAÇÃODEHIPOSSUFICIÊNCIA" in re.sub(r"\s+", "", texto)
    # Timbre só na primeira página.
    assert "Setor Jurídico" in paginas[0]
    assert "Setor Jurídico" not in paginas[1]

    trechos = _trechos(r.content)
    nomes = [(n, y) for n, y, _, t in trechos if t == "Carlos Drumond de Andrade"]
    assert len(nomes) == 2  # ficha + assinante, sem repetição
    pagina_assinante, y_assinante = max(nomes)
    assert pagina_assinante == 2
    y_titulo = next(
        y for y, t in _por_pagina(trechos, 2)
        if "HIPOSSUFICI" in re.sub(r"\s+", "", t)
    )
    y_rodape = next(y for y, t in _por_pagina(trechos, 2) if t == "Página 2 de 2")
    assert y_titulo < y_assinante < y_rodape

    # Ordem de leitura preservada entre as páginas.
    def pos(fragmento):
        alvo = re.sub(r"\s+", "", fragmento)
        return next(
            (n, y) for n, y, _, t in trechos if alvo in re.sub(r"\s+", "", t)
        )

    assert pos("Declaro para os fins de direito") < pos("Mossoró - RN,") < max(nomes)

# --- Logo do Escritório no armazenamento de objetos ---------------------------


def _imagens_desenhadas(pdf_bytes):
    """Lista de (página, y do topo da imagem a partir do topo da página) por `Do`."""
    reader = PdfReader(io.BytesIO(pdf_bytes))
    desenhos = []
    for n, page in enumerate(reader.pages, start=1):
        altura = float(page.mediabox.height)
        xobjs = page["/Resources"].get("/XObject", {})

        def antes(op, args, cm, tm, n=n, altura=altura, xobjs=xobjs):
            if op == b"Do" and xobjs[args[0]].get_object()["/Subtype"] == "/Image":
                topo = cm[5] + cm[3]  # imagem ocupa o quadrado unitário escalado por cm
                desenhos.append((n, altura - topo))

        page.extract_text(visitor_operand_before=antes)
    return desenhos


def test_logo_do_escritorio_aparece_uma_vez_acima_do_nome_do_escritorio(client, com_logo):
    com_logo(ESCRITORIO_A)
    cid = _criar_cliente(client, _cliente_referencia())
    r = client.get(f"/reports/hipossufencia/{cid}")
    assert r.status_code == 200, r.text
    imagens = _imagens_desenhadas(r.content)
    assert len(imagens) == 1, imagens
    pagina, y_topo_logo = imagens[0]
    assert pagina == 1
    y_nome = _y_de(_trechos(r.content), "Setor Jurídico - Diniz Macedo Advogados")
    assert y_topo_logo < y_nome


@pytest.mark.parametrize("logo", ["sem-logo", "objeto-ausente", "nao-e-imagem", "storage-fora-do-ar"])
def test_sem_logo_valido_gera_uma_pagina_sem_imagem_e_timbre_sobe(client, com_logo, object_store, request, logo):
    if logo == "objeto-ausente":
        com_logo(ESCRITORIO_A)
        object_store.objects.clear()
    elif logo == "nao-e-imagem":
        com_logo(ESCRITORIO_A, b"isto nao e uma imagem")
    elif logo == "storage-fora-do-ar":
        com_logo(ESCRITORIO_A)
        request.getfixturevalue("storage_fora_do_ar")
    cid = _criar_cliente(client, _cliente_referencia())
    r = client.get(f"/reports/hipossufencia/{cid}")
    assert r.status_code == 200, r.text
    assert len(PdfReader(io.BytesIO(r.content)).pages) == 1
    assert _imagens_desenhadas(r.content) == []
    # O nome do escritório ocupa o espaço da caixa do logotipo (topo 22 pt, altura 62 pt).
    assert _y_de(_trechos(r.content), "Setor Jurídico - Diniz Macedo Advogados") < 22 + 62


def _centros_x_das_imagens(pdf_bytes):
    """Lista de (página, x do centro da imagem) por `Do`."""
    reader = PdfReader(io.BytesIO(pdf_bytes))
    centros = []
    for n, page in enumerate(reader.pages, start=1):
        xobjs = page["/Resources"].get("/XObject", {})

        def antes(op, args, cm, tm, n=n, xobjs=xobjs):
            if op == b"Do" and xobjs[args[0]].get_object()["/Subtype"] == "/Image":
                centros.append((n, cm[4] + cm[0] / 2))

        page.extract_text(visitor_operand_before=antes)
    return centros


def test_logo_fica_centralizado_no_eixo_do_timbre(client, com_logo):
    # Eixo das réguas do Access (42,5 → 558,6 pt), não o meio da folha (297,6 pt).
    eixo_timbre = (42.5 + 558.6) / 2
    com_logo(ESCRITORIO_A)
    cid = _criar_cliente(client, _cliente_referencia())
    r = client.get(f"/reports/hipossufencia/{cid}")
    assert r.status_code == 200, r.text
    [(_, centro_x)] = _centros_x_das_imagens(r.content)
    assert abs(centro_x - eixo_timbre) < 0.5, centro_x


def test_storage_fora_do_ar_registra_aviso(client, com_logo, storage_fora_do_ar, caplog):
    com_logo(ESCRITORIO_A)
    cid = _criar_cliente(client, _cliente_referencia())
    with caplog.at_level("WARNING"):
        r = client.get(f"/reports/hipossufencia/{cid}")
    assert r.status_code == 200, r.text
    avisos = [rec.getMessage() for rec in caplog.records if rec.levelname == "WARNING"]
    assert any("armazenamento indisponivel" in m for m in avisos), avisos


# --- Falha de decifração (ADR-0009) -----------------------------------------


def test_cpf_que_nao_decifra_retorna_erro_em_portugues(client):
    cid = _criar_cliente(client, _cliente_referencia())
    with Session(database.engine) as s:
        row = s.get(Cliente, UUID(cid))
        row.cpf = "enc:v1:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
        s.add(row)
        s.commit()
    r = client.get(f"/reports/hipossufencia/{cid}")
    assert r.status_code == 500
    assert r.json() == {"detail": "Não foi possível decifrar os dados sensíveis do cliente"}


# --- Ticket 04: a régua 2 nunca fica sozinha no fim da página ----------------


def _reguas_largas(pdf_bytes):
    """(página, y a partir do topo) de cada linha horizontal que cobre a largura útil."""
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
                if abs(y1 - y2) < 0.01 and abs(x2 - x1) > 500:
                    reguas.append((n, altura - (y1 * cm[3] + cm[5])))

        page.extract_text(visitor_operand_before=antes)
    return reguas


def test_regua_apos_a_ficha_acompanha_a_declaracao_na_quebra_de_pagina(client):
    # Observações longas o bastante para a régua 2 caber na página 1, mas não a declaração.
    observacoes = ("WWWWWWWW " * 200)[:1480].rstrip()
    cid = _criar_cliente(client, _cliente_referencia(observacao=observacoes))
    r = client.get(f"/reports/hipossufencia/{cid}")
    assert r.status_code == 200, r.text

    trechos = _trechos(r.content)
    pagina_decl, y_decl = next(
        (n, y) for n, y, _, t in trechos if "Declaro para os fins" in t
    )
    assert pagina_decl == 2
    reguas_acima = [
        y for n, y in _reguas_largas(r.content) if n == pagina_decl and y < y_decl
    ]
    assert reguas_acima, "régua 2 ficou sozinha na página anterior"
    assert 0 < y_decl - max(reguas_acima) < 60


# --- Ticket esd-09: listas no texto formatado -------------------------------

def _lista_numerada(n):
    return {"type": "doc", "content": [
        {"type": "paragraph", "content": [{"type": "text", "text": "Declaro ainda que:"}]},
        {"type": "orderedList", "attrs": {"start": 1, "type": None}, "content": [
            {"type": "listItem", "content": [
                {"type": "paragraph", "content": [{"type": "text", "text": f"Item numero {i} da lista"}]},
            ]}
            for i in range(1, n + 1)
        ]},
    ]}


def test_lista_longa_continua_na_segunda_pagina_com_todos_os_itens_numerados_e_recuados(client):
    with Session(database.engine) as s:
        escritorio = s.get(Escritorio, UUID(ESCRITORIO_A))
        database.update_secoes_documento(
            s, escritorio, DocumentoEscritorio.DECLARACAO_HIPOSSUFICIENCIA, [(None, _lista_numerada(60))])
    cid = _criar_cliente(client, _cliente_referencia())

    r = client.get(f"/reports/hipossufencia/{cid}")

    assert r.status_code == 200, r.text
    assert len(PdfReader(io.BytesIO(r.content)).pages) >= 2
    trechos = _trechos(r.content)
    itens = {t: (n, x) for n, _, x, t in trechos if t.startswith("Item numero")}
    assert sorted(itens) == sorted(f"Item numero {i} da lista" for i in range(1, 61))
    assert itens["Item numero 1 da lista"][0] == 1
    assert itens["Item numero 60 da lista"][0] >= 2
    numeros = {t for _, _, _, t in trechos}
    assert {f"{i}." for i in range(1, 61)} <= numeros
    (x_paragrafo,) = {x for _, _, x, t in trechos if t == "Declaro ainda que:"}
    assert all(x > x_paragrafo for _, x in itens.values())


# --- Ticket esd-10: tabelas no texto formatado ------------------------------

def _tabela_longa(n):
    def celula(texto):
        return {"type": "tableCell", "attrs": {"colspan": 1, "rowspan": 1, "colwidth": None},
                "content": [{"type": "paragraph", "content": [{"type": "text", "text": texto}]}]}

    return {"type": "doc", "content": [
        {"type": "paragraph", "content": [{"type": "text", "text": "Tabela de bens:"}]},
        {"type": "table", "content": [
            {"type": "tableRow", "content": [celula(f"Bem numero {i}"), celula(f"Valor {i}")]}
            for i in range(1, n + 1)
        ]},
        {"type": "paragraph", "content": [{"type": "text", "text": "Fim da tabela."}]},
    ]}


def test_tabela_longa_continua_na_segunda_pagina_com_todas_as_linhas_inteiras_e_coladas(client):
    with Session(database.engine) as s:
        escritorio = s.get(Escritorio, UUID(ESCRITORIO_A))
        database.update_secoes_documento(
            s, escritorio, DocumentoEscritorio.DECLARACAO_HIPOSSUFICIENCIA, [(None, _tabela_longa(45))])
    cid = _criar_cliente(client, _cliente_referencia())

    r = client.get(f"/reports/hipossufencia/{cid}")

    assert r.status_code == 200, r.text
    assert len(PdfReader(io.BytesIO(r.content)).pages) >= 2
    trechos = _trechos(r.content)
    bens = {t: (n, y, x) for n, y, x, t in trechos if t.startswith("Bem numero")}
    valores = {t: (n, y, x) for n, y, x, t in trechos if t.startswith("Valor ")}
    assert sorted(bens) == sorted(f"Bem numero {i}" for i in range(1, 46))
    assert sorted(valores) == sorted(f"Valor {i}" for i in range(1, 46))
    assert bens["Bem numero 1"][0] == 1
    assert bens["Bem numero 45"][0] >= 2
    for i in range(1, 46):
        (pagina, y, x_bem), (pagina_valor, y_valor, x_valor) = bens[f"Bem numero {i}"], valores[f"Valor {i}"]
        # Linha inteira numa só página, acima do rodapé, células lado a lado.
        assert pagina == pagina_valor and y == pytest.approx(y_valor)
        assert y < 790
        assert x_valor > x_bem
    # Linhas coladas: na mesma página, uma linha de texto (12) + respiro de cima e de baixo (3 + 3).
    for i in range(1, 45):
        (pagina, y, _), (proxima_pagina, proximo_y, _) = bens[f"Bem numero {i}"], bens[f"Bem numero {i + 1}"]
        if pagina == proxima_pagina:
            assert proximo_y - y == pytest.approx(18, abs=0.1)
    assert _y_de(trechos, "Fim da tabela.") > 0


def _tabela_de_uma_linha_alta(n):
    """Uma tabela de uma só linha cuja 1ª célula tem `n` parágrafos: mais alta que a página."""
    def celula(*textos):
        return {"type": "tableCell", "attrs": {"colspan": 1, "rowspan": 1, "colwidth": None},
                "content": [{"type": "paragraph", "content": [{"type": "text", "text": t}]}
                            for t in textos]}

    return {"type": "doc", "content": [
        {"type": "table", "content": [{"type": "tableRow", "content": [
            celula(*[f"Linha alta {i}" for i in range(1, n + 1)]), celula("Coluna B")]}]},
        {"type": "paragraph", "content": [{"type": "text", "text": "Fim da tabela."}]},
    ]}


def test_linha_de_tabela_mais_alta_que_a_pagina_se_divide_sem_passar_do_rodape(client):
    with Session(database.engine) as s:
        escritorio = s.get(Escritorio, UUID(ESCRITORIO_A))
        database.update_secoes_documento(
            s, escritorio, DocumentoEscritorio.DECLARACAO_HIPOSSUFICIENCIA,
            [(None, _tabela_de_uma_linha_alta(100))])
    cid = _criar_cliente(client, _cliente_referencia())

    r = client.get(f"/reports/hipossufencia/{cid}")

    assert r.status_code == 200, r.text
    trechos = _trechos(r.content)
    linhas = {t: (n, y) for n, y, _, t in trechos if t.startswith("Linha alta")}
    assert sorted(linhas) == sorted(f"Linha alta {i}" for i in range(1, 101))
    # Nenhuma linha passa da última linha base utilizável (790), acima do rodapé.
    assert all(y <= 790 for _, y in linhas.values()), max(y for _, y in linhas.values())
    assert len({n for n, _ in linhas.values()}) >= 2
    assert _y_de(trechos, "Fim da tabela.") <= 790
