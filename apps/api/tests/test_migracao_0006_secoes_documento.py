"""Migração 0006 — Seções dos Documentos do Escritório, com cópia dos textos antigos
(spec escritorio-secoes-dos-documentos, seção Migration; ADR-0014).

Roda a revisão sobre uma tabela `escritorios` no formato da 0005 (nove textos
simples + logo), com Escritórios preenchido, parcialmente vazio e vazio, e
confere as Seções, títulos, ordem, corpos e o CONTRATADO produzidos. As colunas
antigas ficam (a retirada é outra revisão).
"""
import importlib.util
import uuid
from pathlib import Path

import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations

_MIGRATION = (
    Path(__file__).resolve().parents[1] / "alembic" / "versions" / "0006_secoes_documento.py"
)

_TEXTOS = (
    "declaracao_hipossuficiencia", "outorgado", "contratado", "atividade", "das_despesas",
    "atos_processuais", "honorarios", "duracao_e_rescisao", "foro",
)

E_CHEIO = uuid.UUID("00000000-0000-0000-0000-000000000001")
E_PARCIAL = uuid.UUID("00000000-0000-0000-0000-000000000002")
E_VAZIO = uuid.UUID("00000000-0000-0000-0000-000000000003")


def _load_migration():
    spec = importlib.util.spec_from_file_location("migracao_0006", _MIGRATION)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _doc(*linhas):
    return {"type": "doc", "content": [
        {"type": "paragraph", "content": [{"type": "text", "text": linha}]} for linha in linhas]}


def _escritorios_no_formato_da_0005(conn):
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
         "declaracao_hipossuficiencia": "Declaro que sou pobre.\n\n  na forma da lei.  ",
         "outorgado": "Dr. Fulano, OAB/RN 123.",
         "contratado": "Fulano Advocacia\nRua A, 1",
         "atividade": "Atividade.", "das_despesas": "Despesas.",
         "atos_processuais": "Atos.", "honorarios": "Honorários:\nR$ 1.000",
         "duracao_e_rescisao": "Duração.", "foro": "Foro de Mossoró."},
        {"escritorio_id": E_PARCIAL, "razao_social": "Parcial",
         "declaracao_hipossuficiencia": "   \n ", "outorgado": None, "contratado": None,
         "atividade": "Só atividade.", "das_despesas": None, "atos_processuais": "",
         "honorarios": None, "duracao_e_rescisao": None, "foro": "Foro."},
        {"escritorio_id": E_VAZIO, "razao_social": "Vazio", **dict.fromkeys(_TEXTOS)},
    ])


def _upgrade(conn, migracao):
    with Operations.context(MigrationContext.configure(conn)):
        migracao.upgrade()


def _secoes(conn, escritorio_id):
    linhas = conn.execute(
        sa.select(
            sa.column("documento"), sa.column("posicao"), sa.column("titulo"),
            sa.column("corpo", sa.JSON),
        )
        .select_from(sa.table("secoes_documento", sa.column("escritorio_id", sa.Uuid)))
        .where(sa.column("escritorio_id", sa.Uuid) == escritorio_id)
        .order_by(sa.column("documento"), sa.column("posicao"))
    ).all()
    secoes: dict[str, list] = {}
    for documento, posicao, titulo, corpo in linhas:
        assert posicao == len(secoes.get(documento, [])), "posições 0-based e contíguas"
        secoes.setdefault(documento, []).append((titulo, corpo))
    return secoes


def _contratado(conn, escritorio_id):
    return conn.execute(
        sa.select(sa.column("contratado_corpo", sa.JSON))
        .select_from(sa.table("escritorios", sa.column("escritorio_id", sa.Uuid)))
        .where(sa.column("escritorio_id", sa.Uuid) == escritorio_id)
    ).scalar_one()


def test_revisao_0006_segue_a_0005():
    migracao = _load_migration()

    assert migracao.revision == "0006"
    assert migracao.down_revision == "0005"


def test_upgrade_copia_os_textos_de_um_escritorio_preenchido_em_secoes():
    engine = sa.create_engine("sqlite://")
    with engine.begin() as conn:
        _escritorios_no_formato_da_0005(conn)
        _upgrade(conn, _load_migration())
        secoes = _secoes(conn, E_CHEIO)
        contratado = _contratado(conn, E_CHEIO)

    assert secoes == {
        "declaracao_hipossuficiencia": [(None, _doc("Declaro que sou pobre.", "na forma da lei."))],
        "procuracao": [("OUTORGADO", _doc("Dr. Fulano, OAB/RN 123."))],
        "contrato": [
            ("ATIVIDADE", _doc("Atividade.")),
            ("DAS DESPESAS", _doc("Despesas.")),
            ("ATOS PROCESSUAIS", _doc("Atos.")),
            ("HONORÁRIOS", _doc("Honorários:", "R$ 1.000")),
            ("DURAÇÃO E RESCISÃO", _doc("Duração.")),
            ("FORO", _doc("Foro de Mossoró.")),
        ],
    }
    assert contratado == _doc("Fulano Advocacia", "Rua A, 1")


def test_upgrade_de_escritorio_parcial_cria_clausulas_vazias_so_com_titulo():
    engine = sa.create_engine("sqlite://")
    with engine.begin() as conn:
        _escritorios_no_formato_da_0005(conn)
        _upgrade(conn, _load_migration())
        secoes = _secoes(conn, E_PARCIAL)
        contratado = _contratado(conn, E_PARCIAL)

    assert secoes == {
        "procuracao": [("OUTORGADO", None)],
        "contrato": [
            ("ATIVIDADE", _doc("Só atividade.")),
            ("DAS DESPESAS", None),
            ("ATOS PROCESSUAIS", None),
            ("HONORÁRIOS", None),
            ("DURAÇÃO E RESCISÃO", None),
            ("FORO", _doc("Foro.")),
        ],
    }
    assert contratado is None


def test_upgrade_de_escritorio_vazio_so_cria_os_titulos_de_hoje():
    engine = sa.create_engine("sqlite://")
    with engine.begin() as conn:
        _escritorios_no_formato_da_0005(conn)
        _upgrade(conn, _load_migration())
        secoes = _secoes(conn, E_VAZIO)
        contratado = _contratado(conn, E_VAZIO)

    assert secoes == {
        "procuracao": [("OUTORGADO", None)],
        "contrato": [(titulo, None) for titulo in (
            "ATIVIDADE", "DAS DESPESAS", "ATOS PROCESSUAIS", "HONORÁRIOS",
            "DURAÇÃO E RESCISÃO", "FORO")],
    }
    assert contratado is None


def test_upgrade_mantem_as_colunas_antigas():
    engine = sa.create_engine("sqlite://")
    with engine.begin() as conn:
        _escritorios_no_formato_da_0005(conn)
        _upgrade(conn, _load_migration())
        colunas = {c["name"] for c in sa.inspect(conn).get_columns("escritorios")}

    assert set(_TEXTOS) <= colunas
    assert "contratado_corpo" in colunas


def test_upgrade_depois_do_create_all_copia_uma_vez_e_nao_toca_quem_ja_tem_secoes():
    """`init_db()` (create_all) pode criar a tabela e a coluna antes do `alembic upgrade`."""
    from sqlmodel import SQLModel

    from apps.api.src.models.escritorio import SecaoDocumento

    engine = sa.create_engine("sqlite://")
    migracao = _load_migration()
    with engine.begin() as conn:
        _escritorios_no_formato_da_0005(conn)
        conn.execute(sa.text("ALTER TABLE escritorios ADD COLUMN contratado_corpo JSON"))
        SQLModel.metadata.tables["secoes_documento"].create(conn)
        conn.execute(SecaoDocumento.__table__.insert().values(
            secao_id=uuid.uuid4(), escritorio_id=E_CHEIO, documento="procuracao",
            posicao=0, titulo="JÁ EDITADO", corpo=None))
        _upgrade(conn, migracao)
        _upgrade(conn, migracao)
        cheio = _secoes(conn, E_CHEIO)
        parcial = _secoes(conn, E_PARCIAL)

    assert cheio == {"procuracao": [("JÁ EDITADO", None)]}
    assert len(parcial["contrato"]) == 6


def test_downgrade_remove_a_tabela_e_a_coluna_nova():
    engine = sa.create_engine("sqlite://")
    migracao = _load_migration()
    with engine.begin() as conn:
        _escritorios_no_formato_da_0005(conn)
        _upgrade(conn, migracao)
        with Operations.context(MigrationContext.configure(conn)):
            migracao.downgrade()
        inspector = sa.inspect(conn)
        tabelas = set(inspector.get_table_names())
        colunas = {c["name"] for c in inspector.get_columns("escritorios")}

    assert "secoes_documento" not in tabelas
    assert colunas == {"escritorio_id", "razao_social", "logo", *_TEXTOS}
