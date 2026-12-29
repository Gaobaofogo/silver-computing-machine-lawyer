"""0009 — Publicações do DJEN e fila de buscas (ADRs 0015 a 0017).

Cria `publicacoes` (única por Processo + id do DJEN) e `buscas_djen`. Excluir um
Processo exclui as suas linhas nas duas.

Idempotente: só cria a tabela ou o índice que não existir (o `create_all` da 0001 ou
de `init_db()` pode tê-los criado antes).

Downgrade(): remove as duas tabelas e o que há nelas.
"""
from typing import Optional, Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0009"
down_revision: Optional[str] = "0008"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_INDICES = {
    "publicacoes": ("processo_id", "data_disponibilizacao", "tratada_em"),
    "buscas_djen": ("alvo", "processo_id", "escritorio_id", "status", "proxima_tentativa_em"),
}


def _tabelas() -> set[str]:
    return set(sa.inspect(op.get_bind()).get_table_names())


def _processo_fk() -> sa.ForeignKey:
    return sa.ForeignKey("processos.processo_id", ondelete="CASCADE")


def _enum(nome: str, *valores: str) -> sa.Enum:
    return sa.Enum(*valores, name=nome, native_enum=False, length=20)


def _instante(nome: str, nullable: bool = False) -> sa.Column:
    return sa.Column(nome, sa.DateTime(timezone=True), nullable=nullable)


def upgrade() -> None:
    tabelas = _tabelas()
    if "publicacoes" not in tabelas:
        op.create_table(
            "publicacoes",
            sa.Column("publicacao_id", sa.Uuid(), primary_key=True),
            sa.Column("processo_id", sa.Uuid(), _processo_fk(), nullable=False),
            sa.Column("djen_id", sa.BigInteger(), nullable=False),
            sa.Column("djen_hash", sa.Text(), nullable=True),
            sa.Column("data_disponibilizacao", sa.Date(), nullable=False),
            sa.Column("tribunal", sa.Text(), nullable=True),
            sa.Column("orgao", sa.Text(), nullable=True),
            sa.Column("tipo", sa.Text(), nullable=True),
            sa.Column("tipo_documento", sa.Text(), nullable=True),
            sa.Column("classe", sa.Text(), nullable=True),
            sa.Column("meio", sa.Text(), nullable=True),
            sa.Column("link", sa.Text(), nullable=True),
            sa.Column("texto_original", sa.Text(), nullable=False),
            sa.Column("texto", sa.Text(), nullable=False),
            sa.Column("destinatarios", sa.JSON(), nullable=False),
            sa.Column("advogados", sa.JSON(), nullable=False),
            sa.Column("oabs", sa.Text(), nullable=False),
            _instante("cancelada_em", nullable=True),
            sa.Column("motivo_cancelamento", sa.Text(), nullable=True),
            _instante("tratada_em", nullable=True),
            sa.Column("tratada_por", sa.Uuid(), nullable=True),
            sa.Column("nota", sa.String(length=2000), nullable=True),
            sa.Column("historico", sa.Boolean(), nullable=False),
            _instante("created_at"),
            _instante("updated_at"),
            sa.UniqueConstraint("processo_id", "djen_id", name="uq_publicacao_processo_djen"),
        )
    if "buscas_djen" not in tabelas:
        op.create_table(
            "buscas_djen",
            sa.Column("busca_id", sa.Uuid(), primary_key=True),
            sa.Column("tipo", _enum("tipo_busca", "oab", "processo"), nullable=False),
            sa.Column("alvo", sa.String(length=40), nullable=False),
            sa.Column("processo_id", sa.Uuid(), _processo_fk(), nullable=True),
            sa.Column("origem", _enum("origem_busca", "automatica", "buscar_agora", "oab_nova",
                                      "numero_novo"), nullable=False),
            sa.Column("escritorio_id", sa.Uuid(), nullable=True),
            sa.Column("status", _enum("status_busca", "pendente", "em_andamento", "concluida",
                                      "falhou"), nullable=False),
            sa.Column("tentativas", sa.Integer(), nullable=False),
            _instante("proxima_tentativa_em"),
            sa.Column("erro", sa.String(length=200), nullable=True),
            _instante("created_at"),
            _instante("iniciada_em", nullable=True),
            _instante("terminada_em", nullable=True),
        )
    inspector = sa.inspect(op.get_bind())
    for tabela, colunas in _INDICES.items():
        existentes = {i["name"] for i in inspector.get_indexes(tabela)}
        for coluna in colunas:
            if f"ix_{tabela}_{coluna}" not in existentes:
                op.create_index(f"ix_{tabela}_{coluna}", tabela, [coluna])


def downgrade() -> None:
    tabelas = _tabelas()
    for tabela in _INDICES:
        if tabela in tabelas:
            op.drop_table(tabela)
