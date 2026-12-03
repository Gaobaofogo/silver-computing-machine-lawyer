from uuid import UUID
from fastapi.testclient import TestClient
from sqlmodel import Session, create_engine
from sqlalchemy.pool import StaticPool

from apps.api.src.models.vinculo import VinculoEscritorio, PapelVinculo
from sqlmodel import SQLModel

eng = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
SQLModel.metadata.create_all(eng)

def test_cria_vinculo_roundtrip():
    with Session(eng) as s:
        vin = VinculoEscritorio(user_id=UUID("00000000-0000-0000-0000-000000000001"), escritorio_id=UUID("00000000-0000-0000-0000-000000000099"), role=PapelVinculo.ADVOGADO)
        s.add(vin)
        s.commit()
        s.refresh(vin)
        assert vin.vinculo_id is not None

def test_unico_vinculo_por_user_escritorio():
    with Session(eng) as s:
        s.add(VinculoEscritorio(user_id=UUID("00000000-0000-0000-0000-000000000002"), escritorio_id=UUID("00000000-0000-0000-0000-000000000099"), role=PapelVinculo.ADVOGADO))
        s.commit()
        s.add(VinculoEscritorio(user_id=UUID("00000000-0000-0000-0000-000000000002"), escritorio_id=UUID("00000000-0000-0000-0000-000000000099"), role=PapelVinculo.ASSISTENTE))
        try:
            s.commit()
        except Exception:
            s.rollback()
        else:
            assert False, "expected unique constraint violation"
