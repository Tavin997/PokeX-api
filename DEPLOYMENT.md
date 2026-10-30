# Produção: Render e Supabase

## Banco no Supabase

1. Crie um projeto Supabase na região mais próxima do serviço da API no Render.
2. Em **Connect**, copie a URI do **Session pooler** (porta `5432`). Use essa URI como `DATABASE_URL`; preserve `sslmode=require` e codifique caracteres especiais da senha como URL encoding.
3. Use um banco vazio para a primeira implantação. A API aplica as migrations pendentes ao iniciar.

O formato das variáveis está em [.env.production.example](.env.production.example). Não versione um `.env` real nem exponha `DATABASE_URL` no frontend.

## API no Render

1. Importe este repositório como Blueprint usando [render.yaml](render.yaml), na branch que será usada para produção.
2. Informe `DATABASE_URL` quando o Render solicitar. O Blueprint gera `JWT_SECRET`; `JWT_EXPIRES_IN` usa `1d`.
3. O serviço usa o [Dockerfile](Dockerfile), verifica `GET /api/health` e, a cada inicialização, aplica migrations pendentes e executa o seed antes de iniciar a API. O Prisma Client é gerado durante o build da imagem. O Render fornece `PORT` automaticamente.
4. Em um banco Supabase recém-criado, o primeiro startup carrega os dados iniciais de Pokémon. Para executar essa carga manualmente em caso de necessidade:

   ```bash
   DATABASE_URL='postgresql://...session-pooler-uri...' npm run prisma:seed
   ```

   Execute o comando na raiz do backend, com as dependências instaladas. O seed é idempotente e detecta quando a carga já está completa.

O plano configurado para a API é pago e mantém o serviço disponível; o plano gratuito do Render pode suspender serviços ociosos.

## Frontend no Render

O frontend está no repositório `PokeX-frontend`. Importe-o como Blueprint e configure as variáveis de build:

- `VITE_API_URL`: URL pública da API com o prefixo `/api`, por exemplo `https://pokex-api.onrender.com/api`.
- `VITE_SOCKET_URL`: URL pública da mesma API, sem `/api`, por exemplo `https://pokex-api.onrender.com`.

Esses valores são incorporados durante o build; alterá-los exige um novo deploy do frontend. O Blueprint do frontend aplica rewrite de rotas para suportar a navegação da SPA.

## Ordem de implantação

1. Crie o projeto Supabase e configure o Blueprint da API.
2. Aguarde a API ficar saudável; o seed inicial já terá sido executado no startup. Confirme `GET /api/health`.
3. Crie o Blueprint do frontend com as URLs públicas da API.
4. Configure domínios próprios, se houver, e faça um fluxo de cadastro/login e uma conexão WebSocket de ponta a ponta.