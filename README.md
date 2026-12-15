# DumasTrekk — Plataforma de Expedições, Loja e Reservas

![Versão](https://img.shields.io/badge/version-v1.1.0-blue?style=for-the-badge)
![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20-339933?style=for-the-badge&logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-4.x-000000?style=for-the-badge&logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon%20%2F%20Docker-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![Mercado Pago](https://img.shields.io/badge/Mercado%20Pago-Checkout%20Pro-009EE3?style=for-the-badge&logo=mercadopago&logoColor=white)
![Testes](https://img.shields.io/badge/tests-21%20passing-brightgreen?style=for-the-badge)
![SemVer](https://img.shields.io/badge/SemVer-2.0.0-purple?style=for-the-badge)

Aplicação full-stack da **DumasTrekk** para hospedagem própria ou serverless (Vercel + Neon PostgreSQL), reunindo site institucional (destinos, quiz, galeria, FAQ), **loja** com carrinho e controle de estoque, **reservas de viagens/passeios** com controle de vagas, **painel administrativo** autenticado por JWT e integração **Mercado Pago (Checkout Pro / Pix / Cartão)** com blindagem contra reservas sem pagamento.

- **Versão atual:** `v1.1.0`
- **Stack:** Node.js 20+ · Express · PostgreSQL (`pg`) · JWT (`HS256`) + `bcryptjs` · Mercado Pago Checkout Pro
- **Frontend:** HTML/CSS/JS puro servido de `public/` consumindo a API REST

> ⚠️ **Preços e vagas de exemplo:** O seed inicial cadastra 4 saídas e 8 produtos de exemplo. Antes de divulgar em produção, ajuste os valores reais no painel administrativo e desative o aviso em **Administração → Configurações → “Preços e vagas ainda são de exemplo? Não”**.

---

## Índice

- [Arquitetura de Segurança e Pagamentos](#arquitetura-de-segurança-e-pagamentos)
- [Rodar com Docker (recomendado)](#rodar-com-docker-recomendado)
- [Rodar local sem Docker](#rodar-local-sem-docker)
- [Neon PostgreSQL e Deploy (Node ou Vercel)](#neon-postgresql-e-deploy-node-ou-vercel)
- [Administração e Mercado Pago](#administração-e-mercado-pago)
- [Testes Automatizados](#testes-automatizados)
- [Estrutura do Projeto](#estrutura-do-projeto)
- [API (Resumo)](#api-resumo)
- [Backup do PostgreSQL](#backup-do-postgresql)
- [Versionamento](#versionamento)
- [Changelog](#changelog)

---

## Arquitetura de Segurança e Pagamentos

O fluxo de pedidos e reservas foi projetado para impedir confirmações sem pagamento, *overselling* e fraudes de webhook:

- **Reserva atômica com TTL (`30 min`)**: `POST /api/orders` e `POST /api/reservations` reservam estoque/vagas dentro da transação com `SELECT ... FOR UPDATE` (ordenação determinística de IDs) e definem `expires_at` alinhado à expiração do Checkout Pro.
- **Expiração automática (`FOR UPDATE SKIP LOCKED`)**: varredura atômica expira pedidos/reservas `aguardando_pagamento` vencidos e devolve estoque/vagas automaticamente.
- **Webhook Mercado Pago *fail-closed***:
  - Exige `MP_WEBHOOK_SECRET` configurado (rejeita com `401` se ausente).
  - Valida assinatura HMAC (`x-signature`), janela de *timestamp* (`<= 300s` contra *replay*) e formato numérico do `paymentId`.
  - Deduplicação durável na tabela `webhook_events` (`UNIQUE (provider, event_key)`).
  - Confirma pagamento consultando a API do Mercado Pago, validando `currency_id === 'BRL'` e `transaction_amount`.
- **Máquina de estados estrita**:
  - Apenas registros em `aguardando_pagamento` transitam para `pago` / `confirmada`.
  - Pagamentos tardios em registros `cancelado` / `expirado` não re-decrementam estoque/vagas e são sinalizados em `reconciliation_status` (`late_payment_refund_required`).
  - Reversões (`refunded`, `charged_back`, `cancelled`, `in_mediation`) atualizam para `estornado` / `em_disputa` e restauram estoque/vagas quando aplicável.
- **Hardening AppSec**:
  - `JWT_SECRET` obrigatório (`>= 32` caracteres fora de `NODE_ENV=test`) com algoritmo fixado em `HS256`.
  - Validação de URLs de pagamento (`https://`) no backend e sanitização no frontend (`safeUrl`) contra XSS (`javascript:` / `data:`).
  - Cabeçalhos `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` e `Strict-Transport-Security` (em produção).
  - *Allowlist* explícita de chaves públicas em `GET /api/settings`.

---

## Rodar com Docker (recomendado)

Pré-requisito: Docker com Compose.

```bash
cp .env.example .env
# Edite o .env: defina JWT_SECRET (>= 32 chars), ADMIN_PASSWORD, POSTGRES_PASSWORD
# e ajuste PUBLIC_URL para o seu domínio.
docker compose up --build
```

Acesse <http://localhost:3000>. Na subida, o container executa a migração e o seed automaticamente (tabelas, 4 saídas, 8 produtos, configurações e admin do `.env`). Os dados do Postgres persistem no volume `pgdata`.

> O seed é idempotente e **não sobrescreve** viagens, produtos nem configurações já editados no painel. Apenas a senha do admin é sincronizada com `ADMIN_PASSWORD` do `.env`.

---

## Rodar local sem Docker

Pré-requisitos: Node.js 20+ e PostgreSQL 14+.

```bash
# 1) Crie o banco e o usuário (ajuste a senha)
psql -U postgres -c "CREATE USER dumastrekk WITH PASSWORD 'dumastrekk';"
psql -U postgres -c "CREATE DATABASE dumastrekk OWNER dumastrekk;"

# 2) Configure e instale
cp .env.example .env   # ajuste DATABASE_URL, JWT_SECRET (>=32 chars), ADMIN_*
npm install

# 3) Crie as tabelas e os dados iniciais
npm run db:setup       # = db:migrate + db:seed

# 4) Suba o servidor
npm start              # ou npm run dev (recarrega ao salvar)
```

Acesse <http://localhost:3000>. Healthcheck da API: <http://localhost:3000/api/health>.

---

## Neon PostgreSQL e Deploy (Node ou Vercel)

Para usar banco gerenciado no [Neon](https://neon.tech):

1. Crie um projeto no Neon e copie a *connection string* (`DATABASE_URL` com `?sslmode=require`).
2. Configure o `.env` local (ou Environment Variables na hospedagem) com `DATABASE_URL`, `JWT_SECRET` (`>= 32` caracteres), `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `PUBLIC_URL`, `MP_ACCESS_TOKEN` e `MP_WEBHOOK_SECRET`.
   - O `src/db.js` ativa SSL automaticamente para URLs `neon.tech` / `sslmode=require` com timeouts para cold-start.
3. Aplique schema e seed:

```bash
npm run db:setup
```

4. **Deploy**:
   - **Node.js (VPS / Railway / Render / Fly.io):** execute `npm start`.
   - **Vercel (Serverless):** o projeto inclui `api/index.js` e `vercel.json`, roteando `/api/*` para o Express e servindo `public/` com fallback SPA.

---

## Administração e Mercado Pago

### Painel Administrativo
Botão **Administração** no rodapé do site (`ADMIN_EMAIL` / `ADMIN_PASSWORD` do `.env`, armazenados com hash `bcryptjs`). Permite gerenciar:
- **Viagens e passeios:** CRUD completo, status (`rascunho`, `vagas abertas`, `últimas vagas`, `esgotado`), sinal %, vagas e link de pagamento.
- **Produtos da loja:** CRUD completo, variações, estoque e visibilidade.
- **Pedidos e Reservas:** acompanhamento e transição controlada de status.
- **Configurações:** WhatsApp, e-mail, sinal padrão (30%), link geral e aviso de valores de exemplo.

### Modos de Pagamento (ordem de prioridade)
1. **Checkout Pro (recomendado):** defina `MP_ACCESS_TOKEN` e `MP_WEBHOOK_SECRET`. O servidor cria a preferência (Pix/cartão) com expiração de 30 min e o webhook confirma automaticamente.
2. **Link de pagamento:** sem token, utiliza o link `https://` cadastrado no produto/roteiro ou nas configurações.
3. **WhatsApp:** sem token e sem link, gera o código do pedido/reserva e direciona para o WhatsApp oficial.

Para webhooks em produção:
1. Configure `PUBLIC_URL` com HTTPS (ex.: `https://www.dumastrekk.com.br`), sem barra no final.
2. No painel do Mercado Pago → **Webhooks**, cadastre `https://SEU-DOMINIO/api/webhooks/mercadopago` para eventos de **Pagamentos**.
3. Copie o segredo da assinatura para `MP_WEBHOOK_SECRET`.

---

## Testes Automatizados

O projeto utiliza o test runner nativo do Node.js (`node --test`):

```bash
npm test
```

Cobertura atual (`21/21` testes em `test/security_payments.test.js` e `tests/security-payments.test.js`):
- Verificação de assinatura HMAC, janela de replay (`<= 300s`) e modo *fail-closed* sem `MP_WEBHOOK_SECRET`.
- Validação de `currency_id === 'BRL'`, detecção de `amount_mismatch` e bloqueio de transição indevida de estados.
- Proteção contra re-decremento de estoque/vagas em webhooks tardios de pedidos/reservas cancelados ou expirados.
- Reversão de estado e restauração de inventário em `refunded` e `charged_back`.
- Bloqueio de reservas com valor/sinal `<= 0`, exigência de variação válida, agregação/ordenação determinística contra *deadlock* e varredura de expiração por TTL.
- Validação de `JWT_SECRET`, algoritmo `HS256`, bloqueio de URIs `javascript:` e presença de cabeçalhos CSP/segurança.

---

## Estrutura do Projeto

```text
dumastrekk/
├── api/
│   └── index.js                # Entrypoint serverless (Vercel)
├── db/
│   └── schema.sql              # Schema PostgreSQL + migrações idempotentes
├── public/                     # Frontend estático (index.html, styles.css, app.js, assets/)
├── scripts/
│   ├── migrate.js              # Aplica db/schema.sql
│   └── seed.js                 # Dados iniciais + admin (idempotente)
├── src/
│   ├── app.js                  # Express, headers de segurança (CSP/HSTS) e rotas
│   ├── auth.js                 # JWT HS256 e rate limit de login
│   ├── db.js                   # Pool PostgreSQL / Neon
│   ├── mercadopago.js          # Checkout Pro, HMAC webhook, máquina de estados e TTL
│   ├── server.js               # Inicialização HTTP
│   ├── utils.js                # Códigos criptográficos, validações e serialização
│   └── routes/
│       ├── admin.js            # /api/admin/* (autenticado)
│       ├── public.js           # /api/* públicas + criação atômica de pedidos/reservas
│       └── webhook.js          # /api/webhooks/mercadopago
├── test/
│   └── security_payments.test.js
├── tests/
│   └── security-payments.test.js
├── Dockerfile
├── docker-compose.yml
├── vercel.json
└── .env.example
```

---

## API (Resumo)

| Método | Rota | Acesso |
|---|---|---|
| `GET` | `/api/health` | Público |
| `GET` | `/api/bootstrap` · `/api/trips` · `/api/products` · `/api/settings` | Público |
| `POST` | `/api/orders` · `/api/reservations` | Público |
| `POST` | `/api/admin/login` | Público (com rate limit) |
| `GET/POST/PUT/DELETE` | `/api/admin/trips` · `/api/admin/products` | Admin (JWT) |
| `GET/PATCH` | `/api/admin/orders` · `/api/admin/reservations` (+ `/status`) | Admin (JWT) |
| `GET/PUT` | `/api/admin/settings` | Admin (JWT) |
| `POST` | `/api/webhooks/mercadopago` | Mercado Pago (HMAC) |

---

## Backup do PostgreSQL

```bash
# Com Docker:
docker compose exec db pg_dump -U dumastrekk dumastrekk > backup.sql
# Restaurar:
cat backup.sql | docker compose exec -T db psql -U dumastrekk dumastrekk

# Sem Docker:
pg_dump "$DATABASE_URL" > backup.sql
```

---

## Versionamento

Este projeto segue **Semantic Versioning ([SemVer](https://semver.org/))** (`MAJOR.MINOR.PATCH`) e padrão de commits **Conventional Commits** (`feat:`, `fix:`, `security:`, `chore:`, `docs:`).

- **Tags de versão:** `vX.Y.Z` (ex.: `v1.1.0`)
- **Política de atualização:** toda alteração relevante de segurança, banco de dados, API ou interface deve atualizar o `version` em `package.json`, adicionar entrada correspondente na seção **Changelog** abaixo e gerar tag anotada no Git.

---

## Changelog

Todas as mudanças notáveis deste projeto são documentadas nesta seção.

### [1.1.0] — 2026-12-15
#### Segurança e Integridade de Pagamentos
- **Webhook Mercado Pago *fail-closed*** (`src/mercadopago.js`, `src/routes/webhook.js`): rejeição automática quando `MP_WEBHOOK_SECRET` não está definido, janela de *timestamp* de até `300s` contra ataques de *replay*, validação estrita de `paymentId` (`^\d+$`), *rate limit* na rota e deduplicação persistente na tabela `webhook_events`.
- **Máquina de estados e conciliação** (`src/mercadopago.js`, `src/routes/admin.js`): validação obrigatória de `currency_id === 'BRL'`, registro de `paid_cents` e `reconciliation_status` (`amount_mismatch`, `late_payment_refund_required`, `oversold_refund_required`), bloqueio de transições inválidas no admin e tratamento de reversões (`refunded`, `charged_back`, `cancelled`, `in_mediation`) com restauração de estoque/vagas.
- **Prevenção de reservas sem pagamento e concorrência** (`src/routes/public.js`, `db/schema.sql`): reserva de estoque/vagas no momento da criação com `expires_at` (`30 min`), varredura atômica de expiração (`FOR UPDATE SKIP LOCKED`), agregação e ordenação determinística de itens com `FOR UPDATE`, exigência de variação válida e bloqueio de reservas com valor/sinal `<= 0`.
- **AppSec e Autenticação** (`src/auth.js`, `src/app.js`, `src/utils.js`, `public/app.js`): remoção de segredo JWT fixo em produção/desenvolvimento (`>= 32` chars), algoritmo fixado em `HS256`, `genCode()` criptográfico com `crypto.randomBytes`, validação de URLs `https://` em links de pagamento, sanitização `safeUrl()` no frontend, *allowlist* em `GET /api/settings` e cabeçalhos `CSP` / `HSTS`.
- **Testes:** adicionadas suítes automatizadas `test/security_payments.test.js` e `tests/security-payments.test.js` (`npm test` — 21/21 testes passando).

### [1.0.0] — 2026-12-14
#### Lançamento da Plataforma Node.js + PostgreSQL
- Migração da aplicação para backend **Node.js + Express + PostgreSQL (Neon/Docker)** com entrypoint serverless Vercel (`api/index.js`, `vercel.json`).
- Implementação da loja, reservas de passeios, painel administrativo com login JWT (`bcryptjs`) e integração inicial com Mercado Pago Checkout Pro.
