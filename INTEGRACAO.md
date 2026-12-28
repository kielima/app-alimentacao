# Integração com o app de Ritual

Os dados deste app ficam no **Supabase** (`app_alimentacao.registros`). O **ritual-app**
ainda lê do **Firebase**, então este app continua ligado ao mesmo projeto Firebase, com o
mesmo login Google, para três coisas:

- **Dados do ritual** (água, meta de água e tipos de treino): lidos e gravados direto no
  Firestore, nos dois sentidos, como antes.
- **Espelho**: cada gravação no Supabase também vai para o Firestore
  (`src/lib/firestoreMirror.ts`), só de ida. É o que mantém a refeição do dia no ritual.
  Exclusões não são espelhadas. Sai quando o ritual ler do Supabase.
- **Cloud Functions** (Gemini, importar receita, NFC-e) e aprovação de usuários.

## O que a integração faz

1. **Refeição no hábito do ritual** — O ritual lê o plano semanal deste app
   (`users/{uid}/mealPlan/{dia}-{tipo}`) e mostra, no hábito de refeição
   correspondente, a refeição planejada para o dia + um botão que abre este app em
   `/#/plano?day=…&plan=…`. A página **Plano** lê esses parâmetros e pré-seleciona o
   dia/tipo (ver `src/pages/Plano.tsx`).
2. **Água bidirecional** — Este app ganhou um **card de hidratação** na página Plano
   (`src/components/HydrationCard.tsx`) que registra água no **mesmo** dado que o
   ritual usa: `users/{uid}/dados/aguaIngerida` e `users/{uid}/dados/metaAgua`
   (formato envelope `{ json }`), via `src/data/hydration.ts`. Um copo registrado
   aqui aparece na barra de água do ritual ao vivo, e vice-versa.
3. **Treino/descanso bidirecional** — A escolha de treino por dia mora em
   `users/{uid}/dados/tiposTreino` (mapa `dia → 'academia'|'natacao'|'folga'`, onde
   `folga` = descanso), escrita pelo ritual. Este app já **lia** esse dado para variar
   o plano automaticamente (treino → `training_day` com pré/pós-treino; folga →
   `rest_day` com lanche da tarde) e agora **também escreve de volta**: o botão
   Treino/Descanso do cabeçalho do Plano grava a escolha via `setPlanTypeForDay`
   (`src/data/treino.ts`). Ao marcar **descanso**, o dia vira `folga` e o ritual
   limpa a execução de academia/natação daquele dia (e reescalona os alarmes);
   ao marcar **treino**, restaura o treino padrão do dia da semana.

## Passos para ativar (uma vez)

1. **Mesmo projeto Firebase nos dois apps.** Aponte os `VITE_FIREBASE_*` deste
   `.env.local` e do `.env` do ritual-app para o **mesmo** projeto.
2. **Publique as regras unificadas.** `firestore.rules` deste repo é **idêntico** ao
   do ritual-app (gate de aprovação + bloco público `app/{doc}` do ritual). Publique
   uma vez no projeto compartilhado: `firebase deploy --only firestore:rules`.
3. A chave de data da água é a data **local** `YYYY-MM-DD`, igual à do ritual
   (`dataISO`), para o mesmo dia somar no mesmo lugar nos dois apps.

## Supabase

- **Tabela:** `supabase/migrations/`, em duas partes: a primeira cria a tabela fechada, a
  segunda libera o app. Junto com a segunda, incluir `app_alimentacao` em
  **Settings → API → Exposed schemas**.
- **Login:** um só. O popup do Firebase devolve o ID token do Google, que abre a sessão do
  Supabase (`src/lib/auth.ts`). O Client ID web do projeto Firebase precisa estar em
  **Authentication → Sign In / Providers → Google → Client IDs**.
- **Primeira abertura:** `src/lib/firestoreCopy.ts` copia tudo do Firestore uma única vez,
  confere a contagem de cada coleção e grava uma marca. O Firestore só é lido.
- **Leitura e gravação:** tudo passa por `src/lib/cloudSync.ts`, com fila para uso sem rede.
- **Excluir** ingrediente ou item de casa manda para o Backlog. Excluir de novo só preenche
  `excluido_em`; o app não tem permissão para apagar linhas.
