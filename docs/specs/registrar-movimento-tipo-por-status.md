# Spec: Registrar movimento — Tipo guiado pela máquina de estados do Processo

> **Status:** `ready-for-agent`
> **Area:** the Processo detail page (`/processos/{id}`), tab "Movimentações", modal "Registrar movimento".

## Problem Statement

On the Processo detail page, the "Registrar movimento" modal asks for a Data, a free-text **Tipo** and a Descrição. The user knows they want to record a Movimentação, but the modal gives no guidance:

- **Tipo** is an empty text box. Nothing tells the user what kinds of Movimentação exist or which ones make sense for this Processo right now.
- The modal never says what state the Processo is in, so the user cannot tell whether the Movimentação they are recording moves the case forward (first petição, sentença, arquivamento…) or is just one more step in a case already em andamento.
- The modal never sends `status_novo`, so recording a Movimentação never moves the Processo through the `StatusProcesso` state machine (GLOSSARY 6.2.2), even though the backend supports and validates exactly that. A Processo stays "Cadastrado" no matter how many petições, sentenças or acordos are recorded against it.

## Solution

In the "Registrar movimento" modal:

- A new read-only field **"Status atual"** shows the Processo's current `StatusProcesso` (with the same label used in the rest of the app, e.g. "Concluído"), at the top of the form.
- **Tipo** becomes a select. Its options are only the Movimentações allowed from the current status by the state machine, and each option carries the status the Processo goes to:

  | Status atual | Tipo (option) | Status após o movimento |
  |---|---|---|
  | Cadastrado | Primeira petição | Em Andamento |
  | Cadastrado | Ação judicial | Em Andamento |
  | Em Andamento | Petição | Em Andamento |
  | Em Andamento | Despacho | Em Andamento |
  | Em Andamento | Audiência | Em Andamento |
  | Em Andamento | Sentença | Concluído |
  | Em Andamento | Acordo | Concluído |
  | Em Andamento | Trânsito em julgado | Concluído |
  | Concluído | Arquivamento administrativo | Arquivado (advogado e admin only) |
  | Arquivado | — | — |

- Once a Tipo is chosen, the modal shows what will happen to the Processo, e.g. "O processo passará para: Concluído" (or "O processo continuará: Em Andamento" for the self-loop).
- On save, the Movimentação is recorded with `status_anterior` = current status and `status_novo` = the status of the chosen Tipo. The backend applies the transition, and the detail page's Status badge and the Movimentações timeline both refresh.
- When there is no Tipo available (Processo Arquivado, or Processo Concluído for an assistente), the modal still shows "Status atual", explains why no Movimentação can be recorded, and the Salvar button is disabled.

Data and Descrição stay as they are.

## User Stories

1. As an advogado, I want to see the Processo's current status inside the "Registrar movimento" modal, so that I know where the case is before recording a Movimentação.
2. As an assistente, I want the current status shown as a read-only field, so that I can't mistake it for something I'm supposed to edit.
3. As an advogado, I want the Tipo field to be a list of options, so that I don't have to guess what to type.
4. As an advogado, I want the Tipo list to only contain the Movimentações that are valid for the current status, so that I can't record something the state machine forbids.
5. As an advogado registering the first Movimentação of a Cadastrado Processo, I want to choose "Primeira petição" or "Ação judicial", so that the Processo moves to Em Andamento.
6. As an advogado on a Processo Em Andamento, I want to record a Petição, Despacho or Audiência, so that the timeline shows the day-to-day progress while the Processo stays Em Andamento.
7. As an advogado on a Processo Em Andamento, I want to record a Sentença, Acordo or Trânsito em julgado, so that the Processo moves to Concluído.
8. As an advogado on a Concluído Processo, I want to record an "Arquivamento administrativo", so that the Processo moves to Arquivado with a dated entry in the timeline.
9. As an assistente on a Concluído Processo, I want the modal to tell me that only advogado or admin can archive, so that I understand why there is no Tipo to choose.
10. As any user on an Arquivado Processo, I want the modal to tell me that an Arquivado Processo doesn't accept new Movimentações, so that I don't try to fill a form that can't be saved.
11. As an advogado, I want to see, after choosing a Tipo, which status the Processo will be in after saving, so that I'm not surprised by a status change.
12. As an advogado, I want the Status badge on the "Dados gerais" tab to update right after I save a Movimentação that changes the status, so that the page doesn't show stale information.
13. As an advogado, I want the new Movimentação to appear in the timeline right after saving, so that I can confirm it was recorded (current behaviour, kept).
14. As an advogado, I want Tipo to be required, so that every Movimentação has a recognisable kind.
15. As an advogado, I want Data to still default to today, so that the common case needs no typing (current behaviour, kept).
16. As an advogado, I want Descrição to stay optional free text, so that I can add details the Tipo doesn't capture (current behaviour, kept).
17. As an advogado, I want a clear error message if the Processo changed status meanwhile (e.g. a colleague concluded it) and my chosen transition is no longer valid, so that I can reopen the modal and pick again.
18. As an advogado, I want the Tipo labels in Portuguese with accents ("Petição", "Sentença", "Trânsito em julgado"), so that the timeline reads naturally.
19. As an advogado, I want the Movimentação's Tipo in the timeline to be exactly the label I chose, so that the list stays consistent between Movimentações.
20. As an admin linked to the Escritório as advogado, I want the same options as an advogado, including Arquivamento administrativo, so that I can archive concluded cases.

## Implementation Decisions

- **Frontend only.** `POST /movimentos` already validates `status_novo` against the state machine (`TRANSITION_ALLOWED`), returns 409 on an invalid transition and 403 when a non-advogado/admin sends `status_novo = Arquivado`. No backend, schema or migration change.
- **Tipo catalog as a frontend constant**, in the Processos feature folder next to the existing `StatusProcesso` → label/tone mapping. Shape: for each `StatusProcesso` value (as the API sends it: `Cadastrado`, `Em Andamento`, `Concluido`, `Arquivado`), an ordered list of `{ tipo: string; statusNovo: StatusProcesso; somenteAdvogado?: boolean }`. It must stay consistent with GLOSSARY 6.2.2 and the backend's `TRANSITION_ALLOWED`; a comment in the module points to both. A pure helper returns the options for a given status and role (filtering out `somenteAdvogado` entries for assistente).
- **The Tipo value sent to the API is the label itself** ("Primeira petição", "Sentença"…). All labels fit the `tipo` 2..50 constraint. Existing free-text Movimentações stay as they are; the timeline shows `tipo` verbatim as before.
- **Modal interface change:** the modal receives the Processo's current status (and enough role information to decide on `somenteAdvogado`, either the role or a `podeArquivar` flag derived on the page the same way as `podeArquivarExcluir`). The detail page already has both.
- **"Status atual"** is rendered as a read-only, labelled field (a disabled/read-only control or a labelled read-only value, accessible by its label "Status atual"), showing the label from the existing status mapping ("Concluído", not "Concluido"). It is not part of the submitted form values.
- **Tipo** uses the shared `SelectField` with a placeholder ("Selecione o tipo"), required. The "status após o movimento" hint is derived from the selected option.
- **POST body:** `processo_id`, `data_movimento`, `tipo`, optional `descricao`, plus `status_anterior` (current status) and `status_novo` (from the chosen option). For the Em Andamento self-loop options, `status_novo` is `Em Andamento` (the backend accepts the self-transition).
- **No options:** when the helper returns an empty list, the Tipo select is not shown, a message explains why ("Processo arquivado não aceita novos movimentos." / "Somente advogado ou admin pode arquivar o processo."), and Salvar is disabled.
- **Cache refresh:** on success, in addition to the queries invalidated today (`['movimentos']`, the Movimentações and Processos entity lists), the modal also invalidates the single Processo query used by the detail page, so the Status badge reflects the new status.
- **Errors:** a 409 or 403 from the API is shown through the existing toast with the API message (`apiErrorMessage`), and the modal stays open.

## Testing Decisions

- **One seam: the `ProcessoDetalhe` page test.** It already mocks `fetch` for `GET /processos/{id}`, `GET /movimentos` and `POST /movimentos`, opens the modal by its button and asserts the POST body. New tests extend that file; they render the page for a Processo in a given status and role, open "Registrar movimento", and assert only what the user sees and what is sent.
- Good tests check external behaviour: the "Status atual" field's value by its label, the options present in the Tipo select by their visible text, the hint text, the disabled Salvar button, the POST `/movimentos` body, the Status badge after save. They do not test the catalog constant or helper directly, nor component internals.
- Cases to cover:
  - Cadastrado: "Status atual" shows "Cadastrado"; options are exactly Primeira petição / Ação judicial; choosing one and saving sends `status_anterior: "Cadastrado"`, `status_novo: "Em Andamento"`; the Status badge then shows "Em Andamento".
  - Em Andamento: the six options are offered; Sentença sends `status_novo: "Concluido"`; Despacho sends `status_novo: "Em Andamento"`.
  - Concluído as advogado: only "Arquivamento administrativo", sending `status_novo: "Arquivado"`.
  - Concluído as assistente: no Tipo select, explanatory message, Salvar disabled, no POST.
  - Arquivado: no Tipo select, explanatory message, Salvar disabled, no POST.
  - Tipo not chosen: submitting shows the required error and sends no POST.
  - API answers 409: toast with the API message, modal stays open.
- The existing modal tests (POST body, timeline refresh, list cache invalidation, validation) are updated to choose a Tipo from the select instead of typing, and to expect the two status fields in the body.
- Prior art: the existing "Modal envia POST /movimentos…" tests in the `ProcessoDetalhe` test file; role switching as in the arquivar/excluir tests of the same file.
- Backend: no new tests; `POST /movimentos` transitions are already covered by the state-machine and RBAC tests.

## Out of Scope

- A backend endpoint exposing allowed transitions or the Tipo catalog (considered; the frontend constant was chosen).
- Changing the backend `tipo` field into an enum, or migrating existing free-text Tipos.
- The "Arquivar administrativamente" button on the detail page, which archives via `PUT /processos/{id}` without a Movimentação and without checking the state machine. Unchanged here.
- Reverting or editing a Movimentação, or reopening an Arquivado/Concluído Processo.
- The standalone Movimentações list page (`/movimentos`).
- Showing `status_anterior` → `status_novo` in the timeline beyond what it shows today.

## Further Notes

- GLOSSARY 6.2.2 labels the transitions "primeira petição / ação judicial", "movimentações contínuas", "sentença / acordo / trânsito em julgado" and "arquivamento administrativo"; the Tipo options split those labels into individual choices. "Movimentações contínuas" is represented by Petição, Despacho and Audiência.
- Because the catalog duplicates the backend transition table on the frontend, a future change to `TRANSITION_ALLOWED` must update the catalog too. If that becomes frequent, the out-of-scope endpoint is the next step.
- The "Arquivar administrativamente" button bypassing the state machine (it can archive a Cadastrado Processo) is worth its own ticket.
