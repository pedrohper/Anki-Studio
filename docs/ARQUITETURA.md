> 🇺🇸 English: [ARCHITECTURE.md](ARCHITECTURE.md)

# Arquitetura do Anki Studio

Guia rápido da organização do código para novos colaboradores.

## Visão Geral das Pastas

```text
src/
├── app/                         # Next.js App Router (páginas, metadata, API)
│   ├── api/                     # Route Handlers (Node runtime, validação Zod)
│   │   ├── health/              # GET /api/health (público para Docker/PM2)
│   │   ├── anki/                # Proxy opcional para AnkiConnect local
│   │   ├── apkg/                # Geração de pacotes .apkg via sql.js + fflate
│   │   ├── generate/            # Geração de flashcards com IA
│   │   ├── review/              # Revisão por segundo modelo
│   │   ├── store/               # Persistência compartilhada em disco (homelab)
│   │   └── ...
│   ├── compartilhar/            # Web Share Target (PWA Android)
│   ├── entrar/                  # Tela de login por PIN
│   ├── error.tsx                # Error boundary de rota
│   ├── global-error.tsx         # Error boundary raiz
│   ├── not-found.tsx            # Página 404 customizada
│   ├── robots.ts / sitemap.ts   # SEO
│   └── layout.tsx / page.tsx
├── components/
│   ├── ui/                      # Primitivos shadcn/ui + Base UI
│   └── app/                     # Componentes de domínio da aplicação
│       ├── studio.tsx           # Shell principal e navegação
│       ├── anki/                # Conexão, status, guia e importação de baralhos
│       ├── cards/               # Entrada de material, revisão, plano e voz
│       ├── tabs/                # Workspace da aba, editor, prompt e histórico
│       ├── settings/            # Configurações, acesso remoto, lembretes e custos
│       ├── weak-spots/          # Diagnóstico de pontos fracos e reforço
│       ├── home/                # Dashboard inicial e captura rápida
│       ├── game/                # XP, níveis e conquistas
│       ├── llm/                 # Seleção de provedores e modelos
│       ├── onboarding/          # Fluxo guiado de primeira configuração
│       └── common/              # Logo, tema, QR code, cópia e registro PWA
├── hooks/                       # React Query hooks e estado do estúdio
└── lib/
    ├── client/                  # Código exclusivo de navegador (IndexedDB, AnkiConnect, settings)
    ├── server/                  # Código exclusivo de servidor (import "server-only")
    ├── schemas/                 # Contratos Zod v4 compartilhados
    ├── shared/                  # Funções puras isomórficas (cloze, stats, id, texto)
    ├── llm/                     # Catálogo e preços de provedores
    └── tts/                     # Catálogo de vozes (Edge, OpenAI, Google, ElevenLabs)
```

## Modos de Execução

1. **Público / SaaS (Vercel):** `ALLOW_SERVER_KEY=false`, `ANKI_PROXY_ENABLED=false`, `SHARED_DATA=false`. Cada usuário usa suas próprias chaves de IA e dados locais no IndexedDB.
2. **Homelab / Servidor Local (PM2 / Docker):** `SHARED_DATA` ativo grava em `data/estudio/*.json` com escrita atômica para compartilhar abas/histórico entre PC e celular. Quando o servidor roda em outra máquina da rede, `ANKI_PROXY_ENABLED=false` conecta diretamente ao Anki Desktop do navegador do usuário via CORS.

## Qualidade e Testes

- `pnpm check` — Biome (lint/format) + TypeScript (`strict`) + Vitest (unitários).
- `pnpm test:e2e` — Playwright (fluxos ponta a ponta com mocks de IA e AnkiConnect).
- `ecosystem.config.cjs` — Configuração pronta para PM2 (`anki-studio`).
