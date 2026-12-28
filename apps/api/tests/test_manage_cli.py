"""CLI ./scripts/manage.py: `create-admin` (bootstrap do admin) e `link-user`
(spec usuarios-e-escritorios-do-admin: recuperar um User sem Vínculo)."""
import os
import subprocess
import sys
import pytest
from uuid import uuid4
from sqlmodel import Session, SQLModel, create_engine, select
from sqlalchemy.pool import StaticPool

from apps.api.src.models.auth import User, Role
from apps.api.src.models.escritorio import Escritorio
from apps.api.src.models.vinculo import VinculoEscritorio

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
MANAGE = os.path.join(ROOT, "scripts", "manage.py")


def _env(db_file, login="admin@x", pw="Admin#2026", extra=None):
    env = os.environ.copy()
    env["DATABASE_URL"] = f"sqlite:///{db_file}"
    env["ADMIN_LOGIN"] = login
    env["ADMIN_PASSWORD"] = pw
    env["PYTHONPATH"] = f"{ROOT}:{ROOT}/.vendor:" + env.get("PYTHONPATH", "")
    if extra:
        env.update(extra)
    return env


def test_manage_help_blocks_no_args():
    proc = subprocess.run([sys.executable, MANAGE, "--help"], capture_output=True, text=True, cwd=ROOT)
    assert proc.returncode == 0
    assert "create-admin" in proc.stdout


def test_manage_create_admin_requires_env(tmp_path):
    env = os.environ.copy()
    env.pop("ADMIN_LOGIN", None)
    env.pop("ADMIN_PASSWORD", None)
    env["DATABASE_URL"] = f"sqlite:///{tmp_path}/m.db"
    proc = subprocess.run([sys.executable, MANAGE, "create-admin"], capture_output=True, text=True, env=env, cwd=ROOT)
    assert proc.returncode == 1
    assert "ADMIN_LOGIN" in proc.stdout or "ADMIN_PASSWORD" in proc.stdout


def test_manage_create_admin_senha_fraca_rejeitada(tmp_path):
    env = _env(tmp_path / "m.db", "admin@x", "fraca")  # sem símbolo/número/maiúscula; <10
    proc = subprocess.run([sys.executable, MANAGE, "create-admin"], capture_output=True, text=True, env=env, cwd=ROOT)
    assert proc.returncode == 2


def test_manage_create_admin_cria_admin(tmp_path):
    db_file = tmp_path / "m.db"
    pw = "Admin#2026a"
    env = _env(db_file, "admin@x", pw)
    proc = subprocess.run([sys.executable, MANAGE, "create-admin"],
                          capture_output=True, text=True, env=env, cwd=ROOT)
    assert proc.returncode == 0, (proc.stdout, proc.stderr)
    engine = create_engine(f"sqlite:///{db_file}", poolclass=StaticPool,
                           connect_args={"check_same_thread": False})
    SQLModel.metadata.create_all(engine)
    with Session(engine) as s:
        rows = s.exec(select(User).where(User.login == "admin@x")).all()
        assert len(rows) == 1
        assert rows[0].role == Role.ADMIN


def test_manage_create_admin_idempotente(tmp_path):
    db_file = tmp_path / "m.db"
    pw = "Admin#2026a"
    env = _env(db_file, "admin@x", pw)
    subprocess.run([sys.executable, MANAGE, "create-admin"], capture_output=True, text=True, env=env, cwd=ROOT)
    proc2 = subprocess.run([sys.executable, MANAGE, "create-admin"],
                           capture_output=True, text=True, env=env)
    assert proc2.returncode == 0
    assert "admin" in proc2.stdout.lower() and ("exist" in proc2.stdout.lower() or "presente" in proc2.stdout.lower())


class _LinkUserDb:
    """Banco em arquivo com um Escritório, uma advogada com OAB e um User sem OAB, sem Vínculos."""

    def __init__(self, db_file):
        self.env = _env(db_file)
        self.engine = create_engine(f"sqlite:///{db_file}")
        SQLModel.metadata.create_all(self.engine)
        self.escritorio_id = uuid4()
        self.ana_id = uuid4()
        with Session(self.engine) as s:
            s.add(User(user_id=self.ana_id, login="ana", nome="Ana", role=Role.ADVOGADO,
                       senha_hash="x" * 60, oab_numero="123", oab_uf="RN"))
            s.add(User(login="bruno", nome="Bruno", role=Role.ASSISTENTE, senha_hash="x" * 60))
            s.add(Escritorio(escritorio_id=self.escritorio_id, razao_social="Antigo",
                             nome_fantasia="Antigo", cnpj="00.000.000/0001-00",
                             endereco="Rua A", responsavel_id=uuid4()))
            s.commit()

    def link_user(self, login, papel, escritorio_id=None):
        return subprocess.run(
            [sys.executable, MANAGE, "link-user", "--login", login,
             "--escritorio", str(escritorio_id or self.escritorio_id), "--papel", papel],
            capture_output=True, text=True, env=self.env, cwd=ROOT)

    def vinculos(self):
        with Session(self.engine) as s:
            return [(v.user_id, v.escritorio_id, v.role) for v in s.exec(select(VinculoEscritorio)).all()]


@pytest.fixture
def link_db(tmp_path):
    db = _LinkUserDb(tmp_path / "m.db")
    yield db
    db.engine.dispose()


def test_link_user_cria_e_imprime_o_vinculo(link_db):
    proc = link_db.link_user("ana", "advogado")

    assert proc.returncode == 0, (proc.stdout, proc.stderr)
    assert link_db.vinculos() == [(link_db.ana_id, link_db.escritorio_id, "advogado")]
    for esperado in ("ana", str(link_db.ana_id), str(link_db.escritorio_id), "advogado"):
        assert esperado in proc.stdout


def test_link_user_assistente_nao_exige_oab(link_db):
    proc = link_db.link_user("bruno", "assistente")

    assert proc.returncode == 0, (proc.stdout, proc.stderr)
    assert [papel for _, _, papel in link_db.vinculos()] == ["assistente"]


@pytest.mark.parametrize("login, papel, escritorio_id, mensagem", [
    ("ninguem", "assistente", None, "usuario nao encontrado"),
    ("ana", "advogado", "00000000-0000-0000-0000-00000000dead", "escritorio nao encontrado"),
    ("ana", "advogado", "nao-e-uuid", "escritorio nao encontrado"),
    ("bruno", "advogado", None, "vinculo com papel advogado exige oab preenchida"),
])
def test_link_user_recusado_sai_com_erro_e_nao_cria_vinculo(link_db, login, papel, escritorio_id, mensagem):
    proc = link_db.link_user(login, papel, escritorio_id)

    assert proc.returncode == 1
    assert mensagem in proc.stdout
    assert link_db.vinculos() == []


def test_link_user_vinculo_existente_e_recusado_e_fica_como_estava(link_db):
    link_db.link_user("ana", "advogado")

    proc = link_db.link_user("ana", "assistente")

    assert proc.returncode == 1
    assert "vinculo ja existe" in proc.stdout
    assert link_db.vinculos() == [(link_db.ana_id, link_db.escritorio_id, "advogado")]


def test_link_user_papel_admin_nao_e_aceito(link_db):
    proc = link_db.link_user("ana", "admin")

    assert proc.returncode != 0
    assert "--papel" in proc.stderr
    assert link_db.vinculos() == []
