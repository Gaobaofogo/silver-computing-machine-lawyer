"""Helpers de Auth: bcrypt hash/verify + JWT HS256 (ADR-0006)."""
import os
from datetime import datetime, timedelta, timezone
from uuid import UUID

import bcrypt
import jwt

# Fallback inseguro APENAS para desenvolvimento local explícito (DEV_MODE=true).
# Em qualquer outro ambiente, SECRET_KEY ausente impede a API de subir (fail-fast).
DEV_FALLBACK_SECRET = "MVP_SECRET_KEY_FALLBACK_INSECURE_DEFAULT"


def _load_secret_key() -> str:
    key = os.getenv("SECRET_KEY")
    if key:
        return key
    if os.getenv("DEV_MODE", "").strip().lower() in {"1", "true", "yes", "on"}:
        return DEV_FALLBACK_SECRET
    raise RuntimeError(
        "SECRET_KEY não definida. Defina a variável de ambiente SECRET_KEY "
        "ou, apenas para desenvolvimento local, DEV_MODE=true explicitamente."
    )


SECRET_KEY = _load_secret_key()
ALGORITHM = "HS256"
EXPIRES_IN_SECONDS = 8 * 3600


def hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode(), bcrypt.gensalt(rounds=12)).decode()


def verify_password(plain: str, digest: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode(), digest.encode())
    except ValueError:
        return False


def encode_token(user_id: UUID, nome: str, role: str) -> str:
    key = SECRET_KEY
    payload = {
        "sub": str(user_id),
        "nome": nome,
        "role": role,
        "exp": datetime.now(timezone.utc) + timedelta(seconds=EXPIRES_IN_SECONDS),
    }
    return jwt.encode(payload, key, algorithm=ALGORITHM)


def decode_token(token: str) -> dict:
    key = SECRET_KEY
    return jwt.decode(token, key, algorithms=[ALGORITHM])


def password_policy(plain: str) -> list[str]:
    """Lista de violações da política mínima (ADR-0006 §5)."""
    issues = []
    if len(plain) < 10:
        issues.append("senha deve ter ao menos 10 caracteres")
    if not any(c.isdigit() for c in plain):
        issues.append("senha deve conter ao menos 1 número")
    if not any(not c.isalnum() for c in plain):
        issues.append("senha deve conter ao menos 1 símbolo")
    if not any(c.isupper() for c in plain):
        issues.append("senha deve conter ao menos 1 letra maiúscula")
    return issues


from sqlmodel import Session, select
from apps.api.src.models.auth import Role, User


def create_user(session, login: str, nome: str, role, password: str, *,
                oab_numero: str | None = None, oab_uf: str | None = None,
                commit: bool = True) -> User:
    """Cria o User. Com `commit=False` só faz flush, para quem fecha a transação
    junto com outra escrita (ex.: o Vínculo criado em `POST /users`)."""
    row = User(
        login=login,
        nome=nome,
        role=role,
        senha_hash=hash_password(password),
        oab_numero=oab_numero,
        oab_uf=oab_uf,
    )
    session.add(row)
    if not commit:
        session.flush()
        return row
    session.commit()
    session.refresh(row)
    return row


def get_user_by_login(session, login: str):
    return session.exec(select(User).where(User.login == login)).first()
