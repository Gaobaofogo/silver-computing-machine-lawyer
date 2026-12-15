"""Issue 04g: OAB exigida na criação do vínculo com papel 'advogado' (ADR-0008).

Cobre os três ramos da guarda de serviço:
- advogado sem OAB -> rejeição (OabObrigatoria, mensagem LGPD-friendly);
- advogado com OAB preenchida -> vínculo criado;
- assistente sem OAB -> vínculo criado (OAB só exigida para advogado).
"""
from uuid import UUID

import pytest
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine, select

from apps.api.src.models.auth import Role, User
from apps.api.src.models.vinculo import PapelVinculo, VinculoEscritorio
from apps.api.src.services.vinculo import OabObrigatoria, create_vinculo_checked

eng = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
SQLModel.metadata.create_all(eng)

ESCRITORIO_ID = UUID("00000000-0000-0000-0000-000000000001")


def _user(login: str, oab_numero=None, oab_uf=None) -> User:
    with Session(eng) as s:
        u = User(
            login=login,
            nome="Usuario Teste",
            role=Role.ADVOGADO,
            senha_hash="a" * 60,
            oab_numero=oab_numero,
            oab_uf=oab_uf,
        )
        s.add(u)
        s.commit()
        s.refresh(u)
        return u


def test_vinculo_advogado_sem_oab_rejeitado():
    u = _user("sem.oab")
    with Session(eng) as s:
        with pytest.raises(OabObrigatoria) as excinfo:
            create_vinculo_checked(s, u, ESCRITORIO_ID, PapelVinculo.ADVOGADO)
        msg = str(excinfo.value).lower()
        assert "oab" in msg and "advogado" in msg
        # LGPD-friendly: a mensagem não vaza dados do usuário
        assert "sem.oab" not in msg
        assert s.exec(select(VinculoEscritorio)).first() is None


def test_vinculo_advogado_com_oab_criado():
    u = _user("com.oab", oab_numero="123456", oab_uf="SP")
    with Session(eng) as s:
        vin = create_vinculo_checked(s, u, ESCRITORIO_ID, PapelVinculo.ADVOGADO)
        assert vin.vinculo_id is not None
        assert vin.role == PapelVinculo.ADVOGADO
        assert vin.user_id == u.user_id
        assert vin.escritorio_id == ESCRITORIO_ID


def test_vinculo_assistente_sem_oab_criado():
    u = _user("assistente.sem.oab")
    with Session(eng) as s:
        vin = create_vinculo_checked(s, u, ESCRITORIO_ID, PapelVinculo.ASSISTENTE)
        assert vin.vinculo_id is not None
        assert vin.role == PapelVinculo.ASSISTENTE
