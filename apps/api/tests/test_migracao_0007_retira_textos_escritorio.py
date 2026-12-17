"""Migração 0007 — retirada dos nove textos simples do Escritório
(spec escritorio-secoes-dos-documentos, seção Migration; ADR-0014).

Roda a revisão sobre o estado deixado pela 0006 (tabela `escritorios` no formato
da 0005 + upgrade da 0006): o upgrade remove as nove colunas antigas e renomeia
`contratado_corpo` → `contratado`; o downgrade recria as colunas e devolve a
elas o texto simples das Seções correspondentes (uma linha por parágrafo).
"""
import importlib.util
import uuid
from pathlib import Path

import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations

_VERSIONS = Path(__file__).resolve().parents[1] / "alembic" / "versions"

_TEXTOS = (
    "declaracao_hipossuficiencia", "outorgado", "contratado", "atividade", "das_despesas",
    "atos_processuais", "honorarios", "duracao_e_rescisao", "foro",
)

E_CHEIO = uuid.UUID("00000000-0000-0000-0000-000000000001")
E_VAZIO = uuid.UUID("00000000-0000-0000-0000-000000000002")


def _load(nome):
    spec = importlib.util.spec_from_file_location(f"migracao_{nome}", _VERSIONS / nome)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _0006():
    return _load("0006_secoes_documento.py")


def _0007():
    return _load("0007_retira_textos_escritorio.py")


def _doc(*paragrafos):
    return {"type": "doc", "content": [
        {"type": "paragraph", "content": [{"type": "text", "text": p}]} for p in paragrafos]}


def _run(conn, funcao):
    with Operations.context(MigrationContext.configure(conn)):
        funcao()


def _estado_da_0006(conn):
    """Tabela no formato da 0005 com dois Escritórios, depois o upgrade da 0006."""
    meta = sa.MetaData()
    tabela = sa.Table(
        "escritorios", meta,
        sa.Column("escritorio_id", sa.Uuid, primary_key=True),
        sa.Column("razao_social", sa.String(100), nullable=False),
        sa.Column("logo", sa.String(200), nullable=True),
        *(sa.Column(nome, sa.Text, nullable=True) for nome in _TEXTOS),
    )
    meta.create_all(conn)
    conn.execute(tabela.insert(), [
        {"escritorio_id": E_CHEIO, "razao_social": "Cheio",
         "declaracao_hipossuficiencia": "Declaro que sou pobre.\nNa forma da lei.",
         "outorgado": "Dr. Fulano, OAB/RN 123.",
         "contratado": "Fulano Advocacia\nRua A, 1",
         "atividade": "Atividade.", "das_despesas": "Despesas.",
         "atos_processuais": "Atos.", "honorarios": "Honorários:\nR$ 1.000",
         "duracao_e_rescisao": "Duração.", "foro": "Foro de Mossoró."},
        {"escritorio_id": E_VAZIO, "razao_social": "Vazio", **dict.fromkeys(_TEXTOS)},
    ])
    _run(conn, _0006().upgrade)


def _colunas(conn):
    return {c["name"] for c in sa.inspect(conn).get_columns("escritorios")}


def _linha(conn, escritorio_id):
    return conn.execute(
        sa.text("SELECT * FROM escritorios WHERE escritorio_id = :id"),
        {"id": escritorio_id.hex},
    ).mappings().one()


def _contratado_json(conn, escritorio_id):
    return conn.execute(
        sa.select(sa.column("contratado", sa.JSON))
        .select_from(sa.table("escritorios", sa.column("escritorio_id", sa.Uuid)))
        .where(sa.column("escritorio_id", sa.Uuid) == escritorio_id)
    ).scalar_one()


def _secoes():
    return sa.table(
        "secoes_documento", sa.column("secao_id", sa.Uuid),
        sa.column("escritorio_id", sa.Uuid), sa.column("documento", sa.String),
        sa.column("posicao", sa.Integer), sa.column("titulo", sa.String),
        sa.column("corpo", sa.JSON),
    )


def test_revisao_0007_segue_a_0006():
    migracao = _0007()

    assert migracao.revision == "0007"
    assert migracao.down_revision == "0006"


def test_upgrade_remove_as_nove_colunas_e_renomeia_o_contratado_em_json():
    engine = sa.create_engine("sqlite://")
    with engine.begin() as conn:
        _estado_da_0006(conn)
        _run(conn, _0007().upgrade)
        colunas = _colunas(conn)
        contratado = _contratado_json(conn, E_CHEIO)
        vazio = _contratado_json(conn, E_VAZIO)
        n_secoes = conn.execute(sa.select(sa.func.count()).select_from(_secoes())).scalar_one()

    assert colunas == {"escritorio_id", "razao_social", "logo", "contratado"}
    assert contratado == _doc("Fulano Advocacia", "Rua A, 1")
    assert vazio is None
    assert n_secoes == 2 * 1 + 2 * 6 + 1  # Procuração + Contrato de ambos; Declaração só do cheio


def test_upgrade_depois_do_create_all_mantem_o_contratado_em_json():
    """`init_db()` (create_all) com o modelo novo já cria `contratado` em JSON, sem os textos."""
    engine = sa.create_engine("sqlite://")
    meta = sa.MetaData()
    tabela = sa.Table(
        "escritorios", meta,
        sa.Column("escritorio_id", sa.Uuid, primary_key=True),
        sa.Column("razao_social", sa.String(100), nullable=False),
        sa.Column("logo", sa.String(200), nullable=True),
        sa.Column("contratado", sa.JSON, nullable=True),
    )
    with engine.begin() as conn:
        meta.create_all(conn)
        conn.execute(tabela.insert().values(
            escritorio_id=E_CHEIO, razao_social="Novo", contratado=_doc("Já em JSON")))
        _run(conn, _0007().upgrade)
        _run(conn, _0007().upgrade)
        colunas = _colunas(conn)
        contratado = _contratado_json(conn, E_CHEIO)

    assert colunas == {"escritorio_id", "razao_social", "logo", "contratado"}
    assert contratado == _doc("Já em JSON")


def test_downgrade_devolve_o_texto_simples_das_secoes_uma_linha_por_paragrafo():
    engine = sa.create_engine("sqlite://")
    migracao = _0007()
    with engine.begin() as conn:
        _estado_da_0006(conn)
        _run(conn, migracao.upgrade)
        secoes = _secoes()
        # Formatação, quebra de linha e Seção extra: formatação e extra se perdem.
        conn.execute(
            secoes.update()
            .where(secoes.c.escritorio_id == E_CHEIO, secoes.c.documento == "contrato",
                   secoes.c.titulo == "HONORÁRIOS")
            .values(corpo={"type": "doc", "content": [
                {"type": "paragraph", "attrs": {"textAlign": "justify"}, "content": [
                    {"type": "text", "text": "Valor: "},
                    {"type": "text", "marks": [{"type": "bold"}], "text": "R$ 2.000"},
                ]},
                {"type": "bulletList", "content": [
                    {"type": "listItem", "content": [
                        {"type": "paragraph", "content": [{"type": "text", "text": "à vista"}]}]},
                ]},
            ]})
        )
        conn.execute(secoes.insert().values(
            secao_id=uuid.uuid4(), escritorio_id=E_CHEIO, documento="contrato", posicao=6,
            titulo="CONFIDENCIALIDADE", corpo=_doc("Sigilo.")))
        _run(conn, migracao.downgrade)
        colunas = _colunas(conn)
        cheio = _linha(conn, E_CHEIO)
        vazio = _linha(conn, E_VAZIO)

    assert colunas == {"escritorio_id", "razao_social", "logo", "contratado_corpo", *_TEXTOS}
    assert cheio["declaracao_hipossuficiencia"] == "Declaro que sou pobre.\nNa forma da lei."
    assert cheio["outorgado"] == "Dr. Fulano, OAB/RN 123."
    assert cheio["contratado"] == "Fulano Advocacia\nRua A, 1"
    assert cheio["atividade"] == "Atividade."
    assert cheio["das_despesas"] == "Despesas."
    assert cheio["atos_processuais"] == "Atos."
    assert cheio["honorarios"] == "Valor: R$ 2.000\nà vista"
    assert cheio["duracao_e_rescisao"] == "Duração."
    assert cheio["foro"] == "Foro de Mossoró."
    assert all(vazio[nome] is None for nome in _TEXTOS)


def test_downgrade_acha_a_secao_pelo_titulo_normalizado():
    """O admin pode ter editado o título: "  Honorários " ainda é a cláusula HONORÁRIOS."""
    engine = sa.create_engine("sqlite://")
    migracao = _0007()
    with engine.begin() as conn:
        _estado_da_0006(conn)
        _run(conn, migracao.upgrade)
        secoes = _secoes()
        conn.execute(
            secoes.update()
            .where(secoes.c.escritorio_id == E_CHEIO, secoes.c.titulo == "HONORÁRIOS")
            .values(titulo="  Honorários ", corpo=_doc("Trinta por cento.")))
        conn.execute(
            secoes.update()
            .where(secoes.c.escritorio_id == E_CHEIO, secoes.c.titulo == "OUTORGADO")
            .values(titulo="Outorgado"))
        _run(conn, migracao.downgrade)
        cheio = _linha(conn, E_CHEIO)

    assert cheio["honorarios"] == "Trinta por cento."
    assert cheio["outorgado"] == "Dr. Fulano, OAB/RN 123."


def test_downgrade_seguido_do_downgrade_da_0006_volta_ao_formato_da_0005():
    engine = sa.create_engine("sqlite://")
    with engine.begin() as conn:
        _estado_da_0006(conn)
        _run(conn, _0007().upgrade)
        _run(conn, _0007().downgrade)
        _run(conn, _0006().downgrade)
        colunas = _colunas(conn)
        cheio = _linha(conn, E_CHEIO)

    assert colunas == {"escritorio_id", "razao_social", "logo", *_TEXTOS}
    assert cheio["contratado"] == "Fulano Advocacia\nRua A, 1"
