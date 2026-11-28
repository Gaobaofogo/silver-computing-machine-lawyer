# Subagentes DSH (definições, criação e uso)

> Referência para o time e para agentes de IA: onde ficam as definições dos subagentes, quando criá-los/usá-los e como funcionam nesta versão do DSH.

## Onde ficam salvos

```
.dsh/agents/
├── test-runner.yaml            # config (name, description, model, max_turns, temperature, tools, system_prompt_file)
├── repo-explorer.yaml          # idem
├── tdd-implementer.yaml        # idem
└── prompts/
    ├── test-runner.md          # system prompt do test-runner
    ├── repo-explorer.md        # system prompt do repo-explorer
    └── tdd-implementer.md      # system prompt do tdd-implementer
```

Esses arquivos são **artefatos duráveis** do repositório: sobrevivem ao fechamento do DSH e ao desligamento da máquina, e devem ser versionados com git.

## Definições atuais e quando usar

| Subagente | Quando usar |
|---|---|
| `test-runner` | Rodar suítes de testes, linters ou builds isoladamente; absorver logs longos e devolver só o diagnóstico (status, erro principal, causa raiz, ação sugerida). Use antes de aceitar uma feature/bugfix, em triagem de CI vermelho ou quando a saída bruta poluiria o contexto principal. |
| `repo-explorer` | Mapear o repositório: localizar funções, rotas, models, schemas e dependências sem ler arquivos inteiros; devolver mapa ultra-compacto. Use antes de implementar em código que você não conhece, ou para achar pontos de integração. |
| `tdd-implementer` | Implementar UMA sub-issue TDD de `.scratch/feature/mvp-gaps/issues/` por chamada: teste primeiro (vermelho) → seam mínimo (verde) → regressão da suíte completa. Use para executar as sub-tarefas 04a–04i, uma por vez, na ordem de dependências do epic. |

**Não usar quando:**

- a tarefa é trivial/verificável em 1–2 comandos diretos no contexto principal (o overhead da delegação é maior que o benefício);
- a questão é de domínio/arquitetura (use `domain-modeling` / `grill-me`, não delegação);
- o usuário não autorizou a execução: criar os agentes é diferente de atribuí-los tarefas — **só execute com instrução explícita do usuário**.

## Como criar e usar em uma sessão nova

Limitação conhecida (DSH 0.2.1-rc.5): **o harness não carrega automaticamente** os YAMLs de `.dsh/agents/` como tipos nomeados de subagente. A criação precisa ser feita a cada sessão, explicitamente:

1. Peça ao agente principal: *"Crie e use os subagentes definidos em `.dsh/agents/`"* (ou nomeie-os: *"crie o subagente test-runner"*).
2. O agente principal lê `.dsh/agents/<nome>.yaml` e `.dsh/agents/prompts/<nome>.md`.
3. Ele spawnha o subagente pela ferramenta de delegação (`subagent` ou `subagent_fork`) **embutindo o conteúdo do prompt de sistema** na mensagem da tarefa, e registra em texto livre os limites do YAML (`max_turns`, `temperature`, `tools`, formato de saída obrigatório).
4. Aplique o resultado: trate a saída do subagente como **diagnóstico a verificar**, nunca como verdade absoluta; confirme antes de editar código.

> Instâncias vivas de subagente são **efêmeras**: não persistem entre sessões nem sobrevivem ao desligamento da máquina. Apenas os arquivos em `.dsh/agents/` são duráveis.

## Regras de delegação

- Ao delegar, embutir o `.md` do prompt no parâmetro `prompt` da chamada; informar no texto as restrições de ferramentas e o formato de resposta exigidos pelo YAML.
- Nunca delegar ações destrutivas (migrations, drop de banco, `push --force`) sem aprovação humana explícita.
- Subagentes não devem recriar outros subagentes (limite de profundidade 1); se uma ferramenta de delegação falhar dentro do filho, ele executa o trabalho diretamente e reporta.

## Manutenção

Para adicionar um subagente:

1. Crie `.dsh/agents/<nome>.yaml` no mesmo schema (`name`, `description`, `model`, `max_turns`, `temperature`, `tools`, `system_prompt_file: ./prompts/<nome>.md`).
2. Crie `.dsh/agents/prompts/<nome>.md` com o system prompt, incluindo regras de economia de tokens e formato obrigatório de saída.
3. Adicione uma linha na tabela **Definições atuais e quando usar** acima.

O schema YAML é, hoje, um **contrato/documentação** — o DSH não o interpreta; o agente principal precisa ler e aplicar os campos manualmente a cada criação.

## Histórico

- **2026-11-14**: criação dos dois primeiros subagentes (`test-runner`, `repo-explorer`) neste formato. Descobertas registradas: (a) `.dsh/agents/*.yaml` não é auto-carregado pelo harness; (b) instâncias vivas são efêmeras; (c) atribuir tarefas sem autorização explícita do usuário é erro de processo (motivo da seção "Não usar quando").
