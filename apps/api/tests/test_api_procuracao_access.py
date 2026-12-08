"""Procuração por Cliente — layout fiel ao Access (spec procuracao-por-cliente-access, ticket 02).

Seam único: o endpoint HTTP `GET /reports/procuracao/{id}`. O PDF devolvido é
inspecionado com pypdf (texto e posição de cada trecho desenhado). O usuário
logado é simulado pelo override de `current_user` e semeado no banco (User +
VinculoEscritorio), porque a rota lê o papel do vínculo e a OAB do usuário.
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
from apps.api.src.models.auth import Role, User
from apps.api.src.models.cliente import Cliente
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.vinculo import VinculoEscritorio

ESCRITORIO_A = "00000000-0000-0000-0000-0000000000a1"
ESCRITORIO_B = "00000000-0000-0000-0000-0000000000b2"
ADVOGADO_A = "00000000-0000-0000-0000-00000000a001"
ADVOGADO_A2 = "00000000-0000-0000-0000-00000000a002"
ADVOGADO_B = "00000000-0000-0000-0000-00000000b001"

ENDERECO_DINIZ = (
    "Avenida Professor Antônio Campos, 400 - Costa e Silva - Mossoró - RN – CEP 59.625-620"
)

OBSERVACOES_REFERENCIA = (
    "O tipo de campo Autonumeração ID de Replicação no Microsoft Access (também "
    "conhecido como Replication ID ou GUID - Globally Unique Identifier) é uma forma "
    "especial de numeração automática criada para identificar registros de maneira."
)

ACORDO = (
    "As partes concordam com o seguinte contrato de serviços advocatícios, na forma e "
    "condições, abaixo que, mutualmente, aceitam, ratificam, e outorgam, por si, herdeiros "
    "e sucessores:"
)

PODERES = [
    "Pelo presente instrumento particular de procuração passada nesta cidade de Mossoró, "
    "Município do RN, o (a) outorgante acima qualificado (a) firmando esta, de seu próprio "
    "punho, constitui e nomeia os Outorgados, supramencionados, como seus procuradores e "
    "advogados, a quem concede todos os amplos poderes da cláusula “ad-judicia” e "
    "“extra-judicia”, para o foro em geral. Inclusive representar o outorgante, perante "
    "cartórios e prefeitura, ficam aqui considerados, bem como, declarar hipossuficiência "
    "financeira, requerendo o reconhecimento dessa condição em juízo ou fora dele. A "
    "procuração, assim firmada dará poderes adicionais para:",
    "Requerer, em nome do outorgante em processos administrativo; e em órgãos públicos, "
    "empresa de economia mista, e privados, ajuizar, e acompanhar processos em todas as "
    "fases; Interpor Recursos em todas as instâncias; em nome do outorgante, solicitar "
    "cópias de documentos e registros cartorários e em órgãos públicos e privados;",
    "Poderes para transigir, desistir, receber e dar quitação, firmar compromisso, "
    "inclusive de inventariante;",
    "Requerer retenção de honorários advocatícios e diligências que se façam necessárias "
    "durante a tramitação administrativa e/ou processual.",
    "O outorgado, poderá nomear preposto, assinando o respectivo termo, do que tudo lhes "
    "concede o outorgante, inclusive requerer revisão de sentença.",
    "Com poderes especiais, para renunciar ao excedente ao teto dos Juizados Especiais, "
    "tendo em vista a inexistência de renúncia tácita, conforme Súmula 17 da TNU.",
    "Poderes para Substabelecimento: O outorgado, poderá substabelecer os poderes aqui "
    "estabelecidos, com ou sem reserva de Poderes.",
    "Tudo pelo qual o outorgante, dar como firme e valioso, para que produza seus efeitos "
    "legais.",
]

LABELS = ["Informações do Autor", "Estado Civil", "Profissão", "Endereço", "CPF", "Observações"]


# --- Semeadura ----------------------------------------------------------------


def _seed_escritorio(escritorio_id, nome_fantasia, endereco, telefone, email="contato@escritorio.test"):
    with Session(database.engine) as s:
        s.add(Escritorio(
            escritorio_id=UUID(escritorio_id),
            razao_social=f"{nome_fantasia} Ltda",
            nome_fantasia=nome_fantasia,
            cnpj="11.111.111/0001-11",
            endereco=endereco,
            telefone=telefone,
            email=email,
            responsavel_id=UUID("00000000-0000-0000-0000-000000000001"),
        ))
        s.commit()


def _seed_usuario(user_id, escritorio_id, nome, *, papel="advogado", role=Role.ADVOGADO,
                  oab_uf="RN", oab_numero="1.851"):
    with Session(database.engine) as s:
        s.add(User(
            user_id=UUID(user_id),
            login=f"user-{user_id[-4:]}@test",
            nome=nome,
            role=role,
            senha_hash="$2b$12$" + "x" * 53,
            oab_uf=oab_uf,
            oab_numero=oab_numero,
        ))
        s.add(VinculoEscritorio(user_id=UUID(user_id), escritorio_id=UUID(escritorio_id), role=papel))
        s.commit()


def _login_como(user_id, escritorio_id, role="advogado", nome="Usuário Teste"):
    app.dependency_overrides[current_user] = lambda: {
        "user_id": user_id,
        "login": f"user-{user_id[-4:]}@test",
        "nome": nome,
        "role": role,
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


# --- Leitura do PDF -------------------------------------------------------------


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


def _sem_espacos(s):
    return re.sub(r"\s+", "", s)


def _y_de(trechos, fragmento):
    """y (topo) do primeiro trecho que contém o fragmento (espaços ignorados)."""
    alvo = _sem_espacos(fragmento)
    for _, y, _, t in trechos:
        if alvo in _sem_espacos(t):
            return y
    raise AssertionError(f"{fragmento!r} não encontrado no PDF")


# --- Fixtures -------------------------------------------------------------------


@pytest.fixture
def client():
    _seed_escritorio(ESCRITORIO_A, "Diniz Macedo Advogados", ENDERECO_DINIZ, "(84) 3321-4225",
                     email="jmacedoadvogados@hotmail.com")
    _seed_usuario(ADVOGADO_A, ESCRITORIO_A, "Joel Martins de Macedo Filho")
    _login_como(ADVOGADO_A, ESCRITORIO_A)
    return TestClient(app)


@pytest.fixture
def pdf_referencia(client):
    cid = _criar_cliente(client, _cliente_referencia())
    r = client.get(f"/reports/procuracao/{cid}")
    assert r.status_code == 200, r.text
    return r


# --- Outorgado ------------------------------------------------------------------


def test_outorgado_e_o_advogado_logado(pdf_referencia):
    texto = _normaliza(_texto(pdf_referencia.content))
    assert (
        "JOEL MARTINS DE MACEDO FILHO, advogado(a), inscrito(a) na OAB/RN sob o nº 1.851, "
        f"com escritório profissional situado à {ENDERECO_DINIZ}, Fone: (84) 3321-4225, "
        "e-mail jmacedoadvogados@hotmail.com."
    ) in texto


def test_dois_advogados_do_mesmo_escritorio_geram_outorgados_diferentes(client):
    _seed_usuario(ADVOGADO_A2, ESCRITORIO_A, "Lucy Diniz Macedo", oab_numero="7.984")
    cid = _criar_cliente(client, _cliente_referencia())
    texto_joel = _normaliza(_texto(client.get(f"/reports/procuracao/{cid}").content))
    _login_como(ADVOGADO_A2, ESCRITORIO_A)
    r = client.get(f"/reports/procuracao/{cid}")
    assert r.status_code == 200, r.text
    texto_lucy = _normaliza(_texto(r.content))
    assert "LUCY DINIZ MACEDO, advogado(a), inscrito(a) na OAB/RN sob o nº 7.984" in texto_lucy
    assert "JOEL MARTINS" not in texto_lucy
    assert "LUCY DINIZ" not in texto_joel


def test_escritorio_sem_telefone_e_email_omite_as_clausulas(client):
    _seed_escritorio(ESCRITORIO_B, "Silva & Souza", "Rua Outra, 10 - Natal - RN", None, email=None)
    _seed_usuario(ADVOGADO_B, ESCRITORIO_B, "Ana Souza", oab_numero="9.999")
    _login_como(ADVOGADO_B, ESCRITORIO_B)
    cid = _criar_cliente(client, _cliente_referencia())
    r = client.get(f"/reports/procuracao/{cid}")
    assert r.status_code == 200, r.text
    texto = _normaliza(_texto(r.content))
    assert (
        "ANA SOUZA, advogado(a), inscrito(a) na OAB/RN sob o nº 9.999, com escritório "
        "profissional situado à Rua Outra, 10 - Natal - RN."
    ) in texto
    assert "Fone:" not in texto
    assert "e-mail" not in texto
    assert ", ," not in texto


def test_nome_com_marcacao_sai_literal(client):
    _seed_usuario(ADVOGADO_A2, ESCRITORIO_A, "Ana <b>&amp; Cia")
    _login_como(ADVOGADO_A2, ESCRITORIO_A)
    cid = _criar_cliente(client, _cliente_referencia())
    r = client.get(f"/reports/procuracao/{cid}")
    assert r.status_code == 200, r.text
    assert "ANA <B>&AMP; CIA, advogado(a)" in _normaliza(_texto(r.content))


# --- Gate, erros e contrato -------------------------------------------------------


def test_assistente_recebe_403_em_portugues(client):
    _seed_usuario(ADVOGADO_A2, ESCRITORIO_A, "Assis Tente", papel="assistente",
                  role=Role.ASSISTENTE, oab_uf=None, oab_numero=None)
    cid = _criar_cliente(client, _cliente_referencia())
    _login_como(ADVOGADO_A2, ESCRITORIO_A, role="assistente")
    r = client.get(f"/reports/procuracao/{cid}")
    assert r.status_code == 403
    assert r.json() == {
        "detail": "apenas advogados vinculados ao escritório podem gerar a procuração"
    }


def test_advogado_global_vinculado_como_assistente_recebe_403(client):
    # O gate lê o papel do vínculo, não o papel global do User.
    _seed_usuario(ADVOGADO_A2, ESCRITORIO_A, "Lucy Diniz Macedo", papel="assistente")
    cid = _criar_cliente(client, _cliente_referencia())
    _login_como(ADVOGADO_A2, ESCRITORIO_A, role="advogado")
    r = client.get(f"/reports/procuracao/{cid}")
    assert r.status_code == 403


def test_admin_global_auto_vinculado_como_advogado_gera(client):
    _seed_usuario(ADVOGADO_A2, ESCRITORIO_A, "Admin Advogado", role=Role.ADMIN, oab_numero="1.234")
    cid = _criar_cliente(client, _cliente_referencia())
    _login_como(ADVOGADO_A2, ESCRITORIO_A, role="admin")
    r = client.get(f"/reports/procuracao/{cid}")
    assert r.status_code == 200, r.text
    assert "ADMIN ADVOGADO, advogado(a)" in _normaliza(_texto(r.content))


def test_sem_vinculo_recebe_403(client):
    cid = _criar_cliente(client, _cliente_referencia())
    _login_como(ADVOGADO_A2, None)
    r = client.get(f"/reports/procuracao/{cid}")
    assert r.status_code == 403
    assert r.json() == {"detail": "sem vínculo com o escritório"}


@pytest.mark.parametrize("campo", ["oab_numero", "oab_uf"])
def test_advogado_sem_oab_recebe_409(client, campo):
    _seed_usuario(ADVOGADO_A2, ESCRITORIO_A, "Sem Oab", **{campo: None})
    cid = _criar_cliente(client, _cliente_referencia())
    _login_como(ADVOGADO_A2, ESCRITORIO_A)
    r = client.get(f"/reports/procuracao/{cid}")
    assert r.status_code == 409
    assert r.json() == {"detail": "OAB do advogado não cadastrada"}


def test_escritorio_inexistente_retorna_404(client):
    cid = _criar_cliente(client, _cliente_referencia())
    with Session(database.engine) as s:
        s.delete(s.get(Escritorio, UUID(ESCRITORIO_A)))
        s.commit()
    r = client.get(f"/reports/procuracao/{cid}")
    assert r.status_code == 404
    assert r.json() == {"detail": "Escritório do usuário não encontrado"}


def test_cpf_que_nao_decifra_retorna_erro_em_portugues(client):
    cid = _criar_cliente(client, _cliente_referencia())
    with Session(database.engine) as s:
        row = s.get(Cliente, UUID(cid))
        row.cpf = "enc:v1:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
        s.add(row)
        s.commit()
    r = client.get(f"/reports/procuracao/{cid}")
    assert r.status_code == 500
    assert r.json() == {"detail": "Não foi possível decifrar os dados sensíveis do cliente"}


def test_contrato_do_download(pdf_referencia):
    cid = pdf_referencia.url.path.rsplit("/", 1)[-1]
    assert pdf_referencia.headers["Content-Type"] == "application/pdf"
    assert pdf_referencia.headers["Content-Disposition"] == (
        f"attachment; filename=procuracao_por_cliente_{cid}.pdf"
    )
    assert pdf_referencia.content.startswith(b"%PDF")


# --- Conteúdo e layout ------------------------------------------------------------


def test_uma_pagina_com_timbre_do_escritorio_e_rodape(pdf_referencia):
    reader = PdfReader(io.BytesIO(pdf_referencia.content))
    assert len(reader.pages) == 1
    texto = _texto(pdf_referencia.content)
    assert "Setor Jurídico - Diniz Macedo Advogados" in texto
    assert "Avenida Professor Antônio Campos, 400 - Costa e Silva - Mossoró - RN" in texto
    assert "Telefone (84) 3321-4225" in texto
    assert "Página 1 de 1" in texto


def test_titulo_secoes_e_rotulos_sem_telefone(pdf_referencia):
    texto = _texto(pdf_referencia.content)
    assert "PROCURAÇÃO" in _sem_espacos(texto)
    assert "1 - OUTORGANTE" in texto
    assert "2 - OUTORGADO" in texto
    for label in LABELS:
        assert label in texto, label
    # Só o "Telefone" do timbre; a ficha não tem Telefone nem o fone do Cliente.
    assert texto.count("Telefone") == 1
    assert "99999-1234" not in texto
    assert "84999991234" not in texto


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
    assert _normaliza(OBSERVACOES_REFERENCIA) in texto
    for proibido in ("enc:v1:", "Não informado", "Eu, ", "Declaro"):
        assert proibido not in texto, proibido
    with Session(database.engine) as s:
        assert s.query(Cliente).one().cpf.startswith("enc:v1:")


def test_paragrafo_de_acordo_e_oito_poderes_uma_vez_cada(pdf_referencia):
    texto = _normaliza(_texto(pdf_referencia.content))
    assert texto.count(ACORDO) == 1
    for poder in PODERES:
        assert texto.count(poder) == 1, poder[:40]
    assert texto.count("•") == len(PODERES)


def test_linha_de_data(pdf_referencia):
    texto = _normaliza(_texto(pdf_referencia.content))
    assert re.search(r"Mossoró - RN, \d{2}/\d{2}/\d{4} \d{2}:\d{2}:\d{2}", texto)


def test_ordem_de_leitura(pdf_referencia):
    trechos = _trechos(pdf_referencia.content)
    ys = [
        _y_de(trechos, "Setor Jurídico - Diniz Macedo Advogados"),
        _y_de(trechos, "PROCURAÇÃO"),
        _y_de(trechos, "1 - OUTORGANTE"),
        _y_de(trechos, "Informações do Autor"),
        _y_de(trechos, "Observações"),
        _y_de(trechos, "2 - OUTORGADO"),
        _y_de(trechos, "JOEL MARTINS DE MACEDO FILHO"),
        _y_de(trechos, "As partes concordam"),
        _y_de(trechos, "Pelo presente instrumento"),
        _y_de(trechos, "Tudo pelo qual o outorgante"),
        _y_de(trechos, "Mossoró - RN,"),
    ]
    nomes = [y for _, y, _, t in trechos if t == "Carlos Drumond de Andrade"]
    assert len(nomes) == 2  # valor na ficha + assinante
    ys.append(max(nomes))
    ys.append(_y_de(trechos, "Página 1 de 1"))
    assert ys == sorted(ys), ys


def test_poderes_com_marcador_e_recuo(pdf_referencia):
    trechos = _trechos(pdf_referencia.content)
    x_bullet = next(x for _, _, x, t in trechos if t.startswith("•"))
    x_item = next(x for _, _, x, t in trechos if t.startswith("Poderes para transigir"))
    x_acordo = next(x for _, _, x, t in trechos if t.startswith("As partes concordam"))
    assert x_bullet < x_item
    assert x_item - x_acordo > 10  # texto do item recuado em relação ao corpo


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
    r = client.get(f"/reports/procuracao/{cid}")
    assert r.status_code == 200, r.text
    texto = _texto(r.content)
    for label in LABELS:
        assert label in texto, label
    assert "Não informado" not in texto
    linha = next(l for l in texto.splitlines() if "Rua das Acácias" in l)
    assert linha.strip().endswith("59064365"), linha


def test_segundo_escritorio_usa_o_proprio_timbre_e_advogado(client):
    _seed_escritorio(ESCRITORIO_B, "Silva & Souza", "Rua Outra, 10 - Natal - RN", "(84) 98888-7777",
                     email="contato@silvasouza.test")
    _seed_usuario(ADVOGADO_B, ESCRITORIO_B, "Ana Souza", oab_numero="9.999")
    _login_como(ADVOGADO_B, ESCRITORIO_B)
    cid = _criar_cliente(client, _cliente_referencia())
    r = client.get(f"/reports/procuracao/{cid}")
    assert r.status_code == 200, r.text
    texto = _normaliza(_texto(r.content))
    assert "Setor Jurídico - Silva & Souza" in texto
    assert "Telefone (84) 98888-7777" in texto
    assert "ANA SOUZA, advogado(a)" in texto
    assert "Fone: (84) 98888-7777, e-mail contato@silvasouza.test." in texto
    assert "Diniz Macedo" not in texto
    assert "JOEL" not in texto


# --- Fonte e logotipo -------------------------------------------------------------


def _fontes_embutidas(pdf_bytes):
    reader = PdfReader(io.BytesIO(pdf_bytes))
    nomes = set()
    for page in reader.pages:
        for ref in page["/Resources"]["/Font"].values():
            nomes.add(str(ref.get_object()["/BaseFont"]))
    return nomes


def _imagens(pdf_bytes):
    reader = PdfReader(io.BytesIO(pdf_bytes))
    imagens = []
    for page in reader.pages:
        xobjs = page["/Resources"].get("/XObject", {})

        def antes(op, args, cm, tm, xobjs=xobjs):
            if op == b"Do" and xobjs[args[0]].get_object()["/Subtype"] == "/Image":
                imagens.append(cm)

        page.extract_text(visitor_operand_before=antes)
    return imagens


def test_pdf_embute_a_familia_carlito(pdf_referencia):
    fontes = _fontes_embutidas(pdf_referencia.content)
    assert fontes and all("Carlito" in f for f in fontes), fontes
    for face in ("Carlito-Regular", "Carlito-Bold", "Carlito-Italic"):
        assert any(f.endswith(face) for f in fontes), (face, fontes)


def test_com_e_sem_logotipo(client, tmp_path, monkeypatch):
    from PIL import Image

    cid = _criar_cliente(client, _cliente_referencia())
    monkeypatch.delenv("REPORT_LOGO_PATH", raising=False)
    sem = client.get(f"/reports/procuracao/{cid}")
    assert sem.status_code == 200, sem.text
    assert _imagens(sem.content) == []

    logo = tmp_path / "logo.png"
    Image.new("RGB", (40, 25), (90, 90, 90)).save(logo)
    monkeypatch.setenv("REPORT_LOGO_PATH", str(logo))
    com = client.get(f"/reports/procuracao/{cid}")
    assert com.status_code == 200, com.text
    assert len(_imagens(com.content)) == 1
    assert len(PdfReader(io.BytesIO(com.content)).pages) == 1
