"""Migração 0004 — textos do Escritório com backfill (spec escritorio-logo-e-textos-de-relatorio).

Roda a revisão sobre uma tabela `escritorios` no formato anterior a ela, com
uma linha já existente, e confere que os textos de hoje dos relatórios foram
copiados palavra por palavra.
"""
import importlib.util
from pathlib import Path

import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations

_MIGRATION = (
    Path(__file__).resolve().parents[1] / "alembic" / "versions" / "0004_textos_escritorio.py"
)

DECLARACAO = (
    "Declaro para os fins de direito, que devido ao estado de hipossuficiência que me "
    "encontro, não tenho recursos financeiros para litigar ou peticionar em juízo, sem "
    "prejuízo próprio e/ou da família."
)
ATIVIDADE = (
    "O advogado realizará todas as ações relacionadas a profissão, que são obrigações "
    "de meio, e não de fim, de acordo com as normas da OAB e procuração concedida pelo "
    "cliente."
)
DAS_DESPESAS = (
    "O (A) contratante arcará com o pagamento de todas as despesas processuais, além "
    "pagamento de eventuais ônus sucumbenciais em caso de indeferimento do pedido de "
    "gratuidade bem com, em caso de improcedência de cada pedido."
)
ATOS_PROCESSUAIS = (
    "O advogado será responsável pela gestão do processo e poderá repassar os poderes, "
    "aqui conferidos, a outro advogado, se necessário."
)
DURACAO_E_RESCISAO = (
    "O contrato é valido até o cumprimento das obrigações e pode ser rescindido por "
    "ambas as partes com aviso prévio de 30 dias.\n"
    "Se o advogado rescindir antecipadamente, cobrará honorários proporcionais aos "
    "serviços prestados.\n"
    "O cliente, autoriza o advogado a tratar e armazenar seus dados digitais, conforme a "
    "lei 13.709/2018, podendo ser revogada a qualquer momento."
)
FORO = (
    "Em caso de disputa, as partes resolverão no foro da Comarca de Mossoró – Estado do "
    "Rio Grande do Norte\n"
    "As partes assinam este contrato em duas vias de igual teor."
)
HONORARIOS = "\n".join((
    "Disposição das obrigações a respeito dos honorários:",
    "Valor do serviço da consultoria: R$",
    "Valor do Serviço de Advocacia: R$",
    "Valor do Serviço da advocacia no êxito: Percentual sobre o valor da condenação:",
    "Valor mínimo a título de prolabore: Fixado da tabela da OAB – 30 URV",
    "Formas de Pagamento: Cartão de crédito no ato da contratação",
    "Morte ou incapacidade do advogado: "
    "Seus sucessores honorários proporcionais ao trabalho realizados",
    "Em caso de desistência da ação: "
    "Multa de 10%, acrescidos de juros de mora de 5% ao mês, calculadas sobre o valor da "
    "causa e atualizados pelo Indice IGPM",
    "Atraso superior à 30 (trinta) dias: "
    "Possibilidade de rescisão contratual, e cobrança das obrigações pendentes.",
    "Se necessário ação judicial para cobrança de honorários: "
    "Acrescimento de juros, multas e honorários advocatícios (20% do valor cobrado)",
    "Negócio jurídico processual: "
    "Com base no art. 190 do Código de Processo Civil, a parte contratante concorda e "
    "autoriza, a realização arresto cautelar e penhora de 30% do salário vencimento que "
    "estiver recebendo, aí incluso o próprio provento do BPC/LOAS. Portanto, a partir do "
    "ajustado, o contratante, renuncia a impenhorabilidade de seu salário/vencimento até o "
    "limite de 30%.",
    "Da faculdade de retenção de honorários: "
    "Os honorários pactuados, poderá ficar retido nos autos do processo, mediante simples "
    "requerimento das partes acordantes",
    "Do Título Executivo Extrajudicial: "
    "O contrato assim formalizado valerá como título extrajudicial e dará direito à "
    "execução por quantia certa.",
))


def _load_migration():
    spec = importlib.util.spec_from_file_location("migracao_0004", _MIGRATION)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _escritorios_antes_da_0004(conn):
    meta = sa.MetaData()
    tabela = sa.Table(
        "escritorios", meta,
        sa.Column("escritorio_id", sa.String, primary_key=True),
        sa.Column("razao_social", sa.String(100), nullable=False),
    )
    meta.create_all(conn)
    conn.execute(tabela.insert().values(escritorio_id="e1", razao_social="Escritório Antigo"))


_TEXTOS = (
    "declaracao_hipossuficiencia", "outorgado", "contratado", "atividade", "das_despesas",
    "atos_processuais", "honorarios", "duracao_e_rescisao", "foro",
)


def _escritorios_com_colunas_ja_criadas(conn, **textos):
    """Estado de um deploy em que `init_db()` (create_all) criou as colunas antes do Alembic."""
    meta = sa.MetaData()
    tabela = sa.Table(
        "escritorios", meta,
        sa.Column("escritorio_id", sa.String, primary_key=True),
        sa.Column("razao_social", sa.String(100), nullable=False),
        *(sa.Column(nome, sa.Text, nullable=True) for nome in _TEXTOS),
    )
    meta.create_all(conn)
    conn.execute(tabela.insert().values(escritorio_id="e1", razao_social="Escritório Antigo", **textos))


def _upgrade(conn, migracao):
    with Operations.context(MigrationContext.configure(conn)):
        migracao.upgrade()


def test_revisao_0004_segue_a_0003():
    migracao = _load_migration()

    assert migracao.revision == "0004"
    assert migracao.down_revision == "0003"


def test_upgrade_preenche_escritorio_existente_com_os_textos_de_hoje():
    engine = sa.create_engine("sqlite://")
    with engine.begin() as conn:
        _escritorios_antes_da_0004(conn)
        _upgrade(conn, _load_migration())
        linha = conn.execute(sa.text("SELECT * FROM escritorios")).mappings().one()

    assert linha["declaracao_hipossuficiencia"] == DECLARACAO
    assert linha["atividade"] == ATIVIDADE
    assert linha["das_despesas"] == DAS_DESPESAS
    assert linha["atos_processuais"] == ATOS_PROCESSUAIS
    assert linha["honorarios"] == HONORARIOS
    assert linha["duracao_e_rescisao"] == DURACAO_E_RESCISAO
    assert linha["foro"] == FORO
    assert linha["outorgado"] is None
    assert linha["contratado"] is None


def test_upgrade_preenche_mesmo_quando_as_colunas_ja_existem_vazias():
    engine = sa.create_engine("sqlite://")
    with engine.begin() as conn:
        _escritorios_com_colunas_ja_criadas(conn)
        _upgrade(conn, _load_migration())
        linha = conn.execute(sa.text("SELECT * FROM escritorios")).mappings().one()

    assert linha["declaracao_hipossuficiencia"] == DECLARACAO
    assert linha["honorarios"] == HONORARIOS
    assert linha["foro"] == FORO
    assert linha["outorgado"] is None
    assert linha["contratado"] is None


def test_upgrade_nao_sobrescreve_escritorio_que_ja_tem_algum_texto():
    engine = sa.create_engine("sqlite://")
    with engine.begin() as conn:
        _escritorios_com_colunas_ja_criadas(conn, foro="Comarca de Natal.")
        _upgrade(conn, _load_migration())
        linha = conn.execute(sa.text("SELECT * FROM escritorios")).mappings().one()

    assert linha["foro"] == "Comarca de Natal."
    assert linha["declaracao_hipossuficiencia"] is None


def test_downgrade_remove_as_colunas():
    engine = sa.create_engine("sqlite://")
    migracao = _load_migration()
    with engine.begin() as conn:
        _escritorios_antes_da_0004(conn)
        _upgrade(conn, migracao)
        with Operations.context(MigrationContext.configure(conn)):
            migracao.downgrade()
        colunas = {c["name"] for c in sa.inspect(conn).get_columns("escritorios")}

    assert colunas == {"escritorio_id", "razao_social"}
