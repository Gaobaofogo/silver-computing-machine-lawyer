#!/usr/bin/env python3
"""manage.py — CLI utilitário administrativo do MVP.

Comandos:
  create-admin   Cria/atualiza o primeiro usuário admin via env ADMIN_LOGIN/ADMIN_PASSWORD
                 e cria/associa o Escritório "Escritório Principal".
  link-user      Vincula um User (pelo login) a um Escritório, com as mesmas regras da API
                 (OAB para advogado, sem Vínculo repetido). Recupera quem ficou sem Vínculo.
  search-djen    Busca uma OAB uma vez no DJEN de verdade e mostra só contagens e tempos.
                 Não usa o banco e não grava nada."""
import argparse
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


def _connect(db_url=None):
    db_url = db_url or os.getenv("DATABASE_URL", "sqlite://")
    from sqlmodel import Session, create_engine
    is_sqlite = db_url.startswith("sqlite")
    return create_engine(
        db_url,
        echo=False,
        connect_args={"check_same_thread": False} if is_sqlite else {},
    )


def _all_models():
    from apps.api.src.infra import database as database_infra
    database_infra.init_db()


def cmd_create_admin(args):
    from apps.api.src.models.auth import Role, User
    from apps.api.src.models.escritorio import Escritorio
    from apps.api.src.services.auth import hash_password, password_policy
    from sqlmodel import Session, select

    login = os.getenv("ADMIN_LOGIN")
    password = os.getenv("ADMIN_PASSWORD")
    if not login or not password:
        print("ADMIN_LOGIN/ADMIN_PASSWORD ausentes — configure antes de rodar create-admin.")
        return 1

    issues = password_policy(password)
    if issues:
        print("Senha fraca:")
        for i in issues:
            print(f" - {i}")
        return 2

    engine = _connect()
    _all_models()
    with Session(engine) as s:
        existing = s.exec(select(User).where(User.login == login)).first()
        admin = None
        if existing is not None:
            admin = existing
            print(f"Admin já existe (login={login}).")
        else:
            admin = User(
                login=login,
                nome="Administrador",
                role=Role.ADMIN,
                senha_hash=hash_password(password),
            )
            s.add(admin)
            s.commit()
            s.refresh(admin)
            print(f"Admin criado (login={login}). Troque a senha no primeiro login.")

        # Cria escritório principal se ainda não existir
        from sqlmodel import select
        existing_esc = s.exec(select(Escritorio).where(Escritorio.razao_social == "Escritório Principal")).first()
        if existing_esc is None:
            esc = Escritorio(
                razao_social="Escritório Principal",
                nome_fantasia="Escritório Principal",
                cnpj="00.000.000/0001-00",  # placeholder; trocar em produção
                endereco="Endereço principal",
                telefone="(11) 00000-0000",
                email="admin@escritorio.test",
                responsavel_id=admin.user_id,
            )
            s.add(esc)
            s.commit()
            s.refresh(esc)
            print(f"Escritório '{esc.razao_social}' criado (id={esc.escritorio_id}).")
            # Associa registros existentes sem escritorio_id ao novo escritório
            from apps.api.src.infra.database import init_db
            from apps.api.src.models.cliente import Cliente
            from apps.api.src.models.processo import Processo
            from apps.api.src.models.reclamado import Reclamado
            from sqlalchemy import update
            from uuid import UUID
            esc_id = esc.escritorio_id
            s.execute(
                update(Cliente).where(Cliente.escritorio_id.is_(None)).values(escritorio_id=esc_id)
            )
            s.execute(
                update(Processo).where(Processo.id_escritorio.is_(None)).values(id_escritorio=esc_id)
            )
            s.execute(
                update(Reclamado).where(Reclamado.escritorio_id.is_(None)).values(escritorio_id=esc_id)
            )
            s.commit()
            print("Registros legados associados ao Escritório Principal.")
        else:
            print(f"Escritório '{existing_esc.razao_social}' já existe (id={existing_esc.escritorio_id}).")
        # ADR-0008 D6 — admin opera com auto-vínculo advogado no escritório principal
        from apps.api.src.models.vinculo import VinculoEscritorio
        esc_final = esc if existing_esc is None else existing_esc
        if s.exec(
            select(VinculoEscritorio)
            .where(VinculoEscritorio.user_id == admin.user_id)
            .where(VinculoEscritorio.escritorio_id == esc_final.escritorio_id)
        ).first() is None:
            s.add(VinculoEscritorio(user_id=admin.user_id, escritorio_id=esc_final.escritorio_id, role="advogado"))
            s.commit()
            print(f"Admin auto-vinculado como advogado ao Escritório Principal (id={esc_final.escritorio_id}).")
    return 0


def cmd_link_user(args):
    from apps.api.src.infra.database import get_escritorio
    from apps.api.src.services.auth import get_user_by_login
    from apps.api.src.services.vinculo import OabObrigatoria, VinculoJaExiste, create_vinculo_checked
    from sqlmodel import Session

    engine = _connect()
    _all_models()
    with Session(engine) as s:
        user = get_user_by_login(s, args.login)
        if user is None:
            print(f"usuario nao encontrado (login={args.login})")
            return 1
        escritorio = get_escritorio(s, args.escritorio)
        if escritorio is None:
            print(f"escritorio nao encontrado (id={args.escritorio})")
            return 1
        try:
            vinculo = create_vinculo_checked(s, user, escritorio.escritorio_id, args.papel)
        except OabObrigatoria as exc:
            print(exc)
            return 1
        except VinculoJaExiste:
            print("vinculo ja existe")
            return 1
        print(
            f"Vínculo criado (id={vinculo.vinculo_id}): login={user.login} user_id={vinculo.user_id} "
            f"escritorio_id={vinculo.escritorio_id} papel={vinculo.role}"
        )
    return 0


def cmd_search_djen(args, client=None):
    from apps.api.src.domain import calendario
    from apps.api.src.domain.oab import OabNormal
    from apps.api.src.services.djen import DjenClient, FalhaDjen
    from apps.api.src.services.publicacao import JANELA

    oab = OabNormal.ler(args.oab, args.uf)
    if oab is None:
        print("OAB invalida: use o número, com a letra se houver (12345 ou 12345-A), e a UF")
        return 1
    client = client or DjenClient()
    hoje = calendario.hoje()
    total = 0
    for i, grafia in enumerate(oab.grafias, start=1):
        print(f"Grafia {i} de {len(oab.grafias)}, últimos {JANELA.days} dias:")
        try:
            for n, pagina in enumerate(
                    client.paginas_da_oab(grafia, oab.uf, hoje - JANELA, hoje), start=1):
                print(f"  página {n}: {pagina.itens} resultados em {pagina.duracao:.1f} s")
                total += pagina.itens
        except FalhaDjen as falha:
            print(f"  falhou: {falha}")
            return 1
    print(f"Total: {total} resultados. Nada foi gravado.")
    return 0


def main():
    parser = argparse.ArgumentParser(prog="manage.py", description="Utilitário administrativo")
    sub = parser.add_subparsers(dest="command")
    sub.add_parser("create-admin", help="Cria o primeiro user admin e o Escritório Principal")
    link_user = sub.add_parser("link-user", help="Vincula um User existente a um Escritório")
    link_user.add_argument("--login", required=True, help="login do User")
    link_user.add_argument("--escritorio", required=True, metavar="ESCRITORIO_ID", help="id do Escritório")
    link_user.add_argument("--papel", required=True, choices=["advogado", "assistente"])
    search_djen = sub.add_parser("search-djen", help="Busca uma OAB uma vez no DJEN real; não grava nada")
    search_djen.add_argument("--oab", required=True, help="número, com a letra se houver: 12345 ou 12345-A")
    search_djen.add_argument("--uf", required=True, help="UF da seccional")

    args = parser.parse_args()
    if args.command == "create-admin":
        sys.exit(cmd_create_admin(args))
    elif args.command == "link-user":
        sys.exit(cmd_link_user(args))
    elif args.command == "search-djen":
        sys.exit(cmd_search_djen(args))
    else:
        parser.print_help()
        sys.exit(0)


if __name__ == "__main__":
    main()
