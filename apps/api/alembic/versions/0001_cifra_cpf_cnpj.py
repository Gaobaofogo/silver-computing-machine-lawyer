"""0001 — índices em processos + cifra CPF/CNPJ em repouso (ADR-0009).

upgrade():
  1. cria índices `ix_processos_data_autua` / `ix_processos_valor_causa`
     (spec.md:42) — idempotente;
  2. cifra em AES-256-GCM valores legados em texto claro em
     `clientes.cpf`, `reclamados.cpf`, `reclamados.cnpj`, `escritorios.cnpj`.

downgrade():
  1. decifra valores `enc:v1:` de volta para texto claro;
  2. remove os índices criados.

Exige APP_CRYPTO_KEY válida (32 bytes base64) em ambos os sentidos.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0001"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_TARGETS = [
    ("clientes", "cpf"),
    ("reclamados", "cpf"),
    ("reclamados", "cnpj"),
    ("escritorios", "cnpj"),
]


def _crypto():
    from apps.api.src.services.crypto import decrypt, encrypt, is_encrypted
    return decrypt, encrypt, is_encrypted


def _remap(conn, table: str, column: str, transform) -> None:
    meta = sa.MetaData()
    t = sa.Table(table, meta, autoload_with=conn)
    col = t.c[column]
    pk = list(t.primary_key.columns)[0]
    for key, value in conn.execute(sa.select(pk, col)):
        if value is None:
            continue
        new_value = transform(value)
        if new_value != value:
            conn.execute(sa.update(t).where(pk == key).values({col: new_value}))


def _create_tables_if_missing(conn) -> None:
    """Instalação nova (sem create_all prévio): cria o schema a partir do metadata."""
    from sqlmodel import SQLModel
    from apps.api.src.models import auth, audit, cliente, escritorio, processo, reclamado, vinculo  # noqa: F401
    SQLModel.metadata.create_all(bind=conn)


def _ensure_indexes(conn) -> None:
    for name, col in (("ix_processos_data_autua", "data_autua"),
                      ("ix_processos_valor_causa", "valor_causa")):
        existing = {ix["name"] for ix in sa.inspect(conn).get_indexes("processos")}
        if name not in existing:
            op.create_index(name, "processos", [col])


def upgrade() -> None:
    conn = op.get_bind()
    _create_tables_if_missing(conn)
    _ensure_indexes(conn)
    _, encrypt, _ = _crypto()
    for table, column in _TARGETS:
        _remap(
            conn, table, column,
            lambda v: v if v.startswith("enc:v1:") else encrypt(v),
        )


def downgrade() -> None:
    conn = op.get_bind()
    decrypt, _, _ = _crypto()
    for table, column in _TARGETS:
        _remap(
            conn, table, column,
            lambda v: decrypt(v) if v.startswith("enc:v1:") else v,
        )
    for name in ("ix_processos_data_autua", "ix_processos_valor_causa"):
        existing = {ix["name"] for ix in sa.inspect(conn).get_indexes("processos")}
        if name in existing:
            op.drop_index(name, table_name="processos")
