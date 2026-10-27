# PokeX Backend

Backend do PokeX, um jogo web online inspirado em batalhas Pokémon. O projeto será responsável por contas de usuários, progresso no modo offline, salas e partidas online.

## Status Atual

Implementado:

- Backend NestJS com TypeScript
- Arquitetura modular por domínio
- PostgreSQL executando via Docker Compose
- Prisma ORM e migrações
- Healthcheck HTTP
- Registro de usuários
- Login usando username ou e-mail
- Geração de JWT no registro e login
- Hash de senhas com bcryptjs
- Criação de salas online
- Campanha roguelike single-player por usuário, com mapa persistido, encontros e chefe final
- Código de sala numérico e único
- Handshake WebSocket com Socket.IO
- Carga local dos dados dos 151 Pokémon da primeira geração
- Rota dos três iniciais fixos: Bulbasaur, Charmander e Squirtle
- Vínculo do inicial com a coleção e a party do usuário autenticado
- Listagem dos Pokémon capturados por usuário
- Captura atualiza a Pokédex e pode ser chamada sem body
- Reinício automático do backend durante o desenvolvimento

Ainda planejado:

- Integração com a PokéAPI
- Modo offline e evolução dos Pokémon
- Entrada completa de jogadores nas salas
- Regras e estado das batalhas
- Comunicação dos turnos em tempo real
- Ampliação dos testes automatizados de integração e regras de negócio

## Stack

- **Linguagem:** TypeScript
- **Framework:** NestJS 11
- **Servidor HTTP:** Fastify
- **WebSocket:** Socket.IO com gateway NestJS
- **Banco de dados:** PostgreSQL 16
- **ORM:** Prisma 6
- **Validação:** class-validator e class-transformer
- **Autenticação:** JWT
- **Execução local:** Docker e Docker Compose

## Arquitetura

A aplicação usa módulos NestJS separados por responsabilidade de negócio e uma divisão interna inspirada em Clean Architecture:

```text
src/
├── main.ts
├── app.module.ts
├── config/
├── database/
│   └── prisma/
│       ├── prisma.module.ts
│       └── prisma.service.ts
├── health/
│   ├── health.controller.ts
│   └── health.module.ts
├── modules/
│   ├── auth/
│   │   ├── application/
│   │   │   └── use-cases/
│   │   ├── domain/
│   │   │   ├── entities/
│   │   │   └── repositories/
  │   │   ├── infrastructure/
  │   │   └── presentation/
│   │   └── auth.module.ts
│   ├── users/
│   ├── pokemon/
│   ├── battles/
│   ├── rooms/
│   └── players/
└── shared/
    ├── decorators/
    ├── exceptions/
    ├── guards/
    ├── pipes/
    └── utils/
```

### Responsabilidade dos módulos

- **auth:** registro e login.
- **users:** perfil e progresso do usuário.
- **pokemon:** dados e integração com a PokéAPI.
- **battles:** regras de combate.
- **rooms:** criação e gerenciamento de salas online.
- **players:** jogadores vinculados às partidas e salas.
- **shared:** recursos reutilizáveis entre módulos.
- **database/prisma:** conexão compartilhada com o PostgreSQL.

Cada módulo de negócio pode conter:

- `application`: casos de uso e serviços de aplicação.
- `domain`: entidades e contratos de repositórios.
- `infrastructure`: implementações concretas, como repositórios Prisma.
- `presentation`: controllers, gateways e DTOs.

## Executando o Projeto

### Pré-requisitos

- Docker
- Docker Compose
- Node.js 22 ou compatível
- npm

### Com Docker

Na raiz do projeto:

```bash
docker compose up -d --build
```

Esse comando cria e inicia:

- `pokex-backend`: backend na porta `3000`.
- `pokex-database`: PostgreSQL na porta `5432`.

Verificar o estado dos containers:

```bash
docker compose ps
```

Parar os serviços:

```bash
docker compose down
```

O banco usa o volume `pokex_postgres_data`, portanto os dados persistem enquanto o volume não for removido.

### Desenvolvimento com hot reload

O Compose executa o backend com:

```bash
npm run start:dev
```

O diretório do projeto é montado no container e alterações em `src/` são detectadas pelo NestJS Watch, que recompila e reinicia o processo automaticamente.

Para instalar novas dependências no volume usado pelo container:

```bash
docker compose run --rm --no-deps --entrypoint npm backend install
```

### Execução fora do Docker

Instalar dependências:

```bash
npm install
```

Gerar o Prisma Client:

```bash
npm run prisma:generate
```

Iniciar em desenvolvimento:

```bash
npm run start:dev
```

## Variáveis de Ambiente

O arquivo `.env.example` documenta as variáveis esperadas:

```env
PORT=3000
DATABASE_URL="postgresql://pokex:pokex@localhost:5432/pokex?schema=public"
JWT_SECRET="substitua-por-uma-chave-secreta-forte"
JWT_EXPIRES_IN="1d"
```

Dentro do Docker, o backend usa `database` como hostname do PostgreSQL:

```text
postgresql://pokex:pokex@database:5432/pokex?schema=public
```

O arquivo `.env` não deve ser versionado.

## Banco de Dados

Validar o schema Prisma:

```bash
npx prisma validate
```

Criar e aplicar uma migração em desenvolvimento:

```bash
npx prisma migrate dev --name nome-da-migracao
```

Gerar o cliente Prisma:

```bash
npx prisma generate
```

Modelos atuais:

- `User`: username, e-mail, hash da senha, experiência, nível e relações com Pokémon e Pokédex.
- `Room`: código único, status e datas de criação/atualização para partidas online.
- `UserMapProgress`: mapa e progresso da campanha roguelike single-player, vinculados a um usuário.
- `Pokemon`: dados da primeira geração, incluindo tipos, estatísticas e sprites frontal e traseiro.
- `UserPokemon`: Pokémon capturados pelo usuário, nível, experiência e posição opcional na party.
- `PokedexEntry`: estado de visto e capturado por usuário e espécie.

Importar os Pokémon da primeira geração:

```bash
npm run prisma:seed
```

O seed carrega o dataset local de Pokémon e movimentos, sem consultar a PokéAPI durante a inicialização. Cada Pokémon da primeira geração é vinculado a seis movimentos; os detalhes do movimento (`power`, `accuracy`, `pp`, `type` e `damageClass`) são carregados na tabela `Move`, e associações antigas que não fazem parte da seleção são removidas ao executar o seed novamente.

Os seis movimentos por Pokémon seguem a seleção do arquivo `pokemon-gen1-selected-moves.json`, gerada a partir de `pokemon_gen1_151_movimentos.json`. O arquivo de origem descreve a seleção como curada e ilustrativa, não como um learnset oficial da PokéAPI. Os atributos usados para cada movimento são os do dataset local de movimentos obtido da PokéAPI, identificados pelo nome original do movimento.

Essa carga fica fora da migration de banco. A migration cria a estrutura das tabelas; o seed popula os dados locais.

Status possíveis de uma sala:

- `WAITING`: aguardando jogadores.
- `IN_PROGRESS`: partida em andamento.
- `FINISHED`: partida encerrada.

## Endpoints HTTP

A aplicação usa o prefixo global `/api`.

### Healthcheck

```http
GET /api/health
```

Exemplo de resposta quando backend e banco estão disponíveis:

```json
{
  "status": "ok",
  "database": "up",
  "timestamp": "2026-08-22T19:57:28.075Z",
  "uptime": 20.859391152
}
```

Se o banco estiver indisponível, a rota responde `503 Service Unavailable`.

### Registro

```http
POST /api/auth/register
Content-Type: application/json
```

Corpo:

```json
{
  "username": "ash",
  "email": "ash@example.com",
  "password": "senha1234"
}
```

Regras atuais:

- `username` deve ter pelo menos 3 caracteres.
- `email` deve ser válido.
- `password` deve ter pelo menos 8 caracteres.
- Username e e-mail devem ser únicos.
- A senha é armazenada como hash.

Respostas importantes:

- `201 Created`: usuário criado.
- `409 Conflict`: username ou e-mail já está em uso.
- `400 Bad Request`: dados inválidos.

O retorno não expõe `passwordHash`.
O retorno contém `accessToken` e `user`. O token possui `sub` igual ao `id` do usuário.

Resposta `201 Created`:

```json
{
  "accessToken": "jwt-token",
  "user": {
    "id": "uuid-do-usuario",
    "username": "ash",
    "email": "ash@example.com",
    "experience": 0,
    "level": 1,
    "createdAt": "2026-08-22T19:57:28.075Z",
    "updatedAt": "2026-08-22T19:57:28.075Z"
  }
}
```

### Login

```http
POST /api/auth/login
Content-Type: application/json
```

Login usando username:

```json
{
  "username": "ash",
  "password": "senha1234"
}
```

Login usando e-mail:

```json
{
  "email": "ash@example.com",
  "password": "senha1234"
}
```

É necessário informar username ou e-mail. A senha é comparada com o hash salvo no banco.

Respostas importantes:

- `201 Created`: credenciais válidas.
- `401 Unauthorized`: credenciais inválidas.
- `400 Bad Request`: dados inválidos.

O retorno contém `accessToken` e `user`. O login pode usar username ou e-mail como identificador.

### JWT

A chave de assinatura é lida de `JWT_SECRET` e o tempo de expiração de `JWT_EXPIRES_IN`. O token usa o identificador do usuário no claim `sub`. Nas rotas protegidas, envie o `accessToken` no cabeçalho `Authorization`, usando o esquema `Bearer`. O backend identifica o usuário pelo token; não envie `userId` no corpo.

### Criar sala

```http
POST /api/rooms
Content-Type: application/json
```

O corpo pode ser vazio:

```json
{}
```

Resposta:

```json
{
  "id": "uuid-da-sala",
  "code": "123456",
  "status": "WAITING",
  "createdAt": "2026-08-22T19:58:06.038Z"
}
```

O código é gerado no backend, possui 6 dígitos e é único no banco.

### Gerar mapa roguelike

```http
POST /api/game/map
Authorization: Bearer <accessToken>
```

Gera e salva uma campanha individual para o usuário autenticado. Chamadas posteriores retornam o mapa existente, permitindo retomar a mesma run. A rota não exige body nem participação ou código de sala.

Para recuperar o mapa salvo:

```http
GET /api/game/map
Authorization: Bearer <accessToken>
```

Retorna `404 Not Found` se o usuário ainda não tiver iniciado uma campanha.

O mapa tem 12 camadas: início (`0`), dez camadas jogáveis (`1` a `10`) e chefe final (`11`). Cada camada jogável contém de duas a quatro casas. A primeira camada é de batalha; evento, loja e cura são garantidos no percurso; as demais casas são sorteadas com pesos maiores para batalha. Todas as conexões avançam exatamente uma camada, cada casa intermediária pode ser alcançada e tem pelo menos uma saída, e todos os caminhos chegam ao chefe.

Tipos de casa: `START`, `BATTLE`, `EVENT`, `SHOP`, `HEAL` e `BOSS`. O campo `x` indica a posição horizontal em percentual (`0`–`100`); o frontend pode usar `index` da camada como coordenada vertical. `nextNodeIds` define os caminhos desenhados e as casas que podem ser escolhidas a seguir.

Exemplo de resposta:

```json
{
  "mapId": "id-unico-do-mapa",
  "startNodeId": "floor-0-node-0",
  "bossNodeId": "floor-11-node-0",
  "floors": [
    {
      "index": 0,
      "nodes": [
        {
          "id": "floor-0-node-0",
          "type": "START",
          "x": 50,
          "nextNodeIds": ["floor-1-node-0", "floor-1-node-1"]
        }
      ]
    },
    {
      "index": 1,
      "nodes": [
        {
          "id": "floor-1-node-0",
          "type": "BATTLE",
          "x": 33,
          "nextNodeIds": ["floor-2-node-0"]
        },
        {
          "id": "floor-1-node-1",
          "type": "BATTLE",
          "x": 67,
          "nextNodeIds": ["floor-2-node-1"]
        }
      ]
    }
  ]
}
```

O exemplo mostra apenas as duas primeiras camadas; a resposta real inclui todas as 12.

#### Entrar em uma casa do mapa

```http
POST /api/game/map/nodes/{nodeId}/enter
Authorization: Bearer <accessToken>
```

O progresso é vinculado exclusivamente ao usuário autenticado. A primeira casa visitada deve ser o início (`startNodeId`); depois, só é possível entrar em uma casa listada em `nextNodeIds` da casa atual. Casas já visitadas ou desconectadas retornam `400 Bad Request`. É necessário iniciar a campanha antes de entrar em uma casa.

A resposta contém a casa selecionada e, quando ela é `BATTLE` ou `BOSS`, um encontro aleatório. O encontro permanece associado à casa caso a mesma chamada seja repetida:

```json
{
  "mapId": "id-unico-do-mapa",
  "node": {
    "id": "floor-1-node-0",
    "type": "BATTLE",
    "x": 33,
    "nextNodeIds": ["floor-2-node-0"]
  },
  "encounter": {
    "id": 25,
    "name": "pikachu",
    "frontSpriteUrl": "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/25.png",
    "backSpriteUrl": "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/back/25.png",
    "types": ["electric"],
    "stats": [],
    "moves": [
      {
        "id": 84,
        "name": "thunder-shock",
        "power": 40,
        "accuracy": 100,
        "pp": 30,
        "type": "electric",
        "damageClass": "special"
      }
    ]
  }
}
```

`encounter` é `null` para `START`, `EVENT`, `SHOP` e `HEAL`. Os dados dos ataques vêm dos movimentos vinculados ao Pokémon e incluem poder, precisão, PP, tipo e categoria de dano. A resolução da batalha e os efeitos das casas de evento/loja/cura ainda não são processados pelo backend.

Para recuperar a posição e os caminhos disponíveis do usuário após reconectar:

```http
GET /api/game/map/progress
Authorization: Bearer <accessToken>
```

Retorna `currentNodeId`, as casas visitadas em `visitedNodeIds` e os destinos conectados em `availableNodeIds`. Antes de entrar na casa inicial, `currentNodeId` é `null` e `availableNodeIds` contém somente `startNodeId`. O estado da campanha é independente das salas online.

### Pokémon iniciais

```http
GET /api/pokemon/starters
```

Retorna sempre os três Pokémon iniciais, em ordem de ID: Bulbasaur (`1`), Charmander (`4`) e Squirtle (`7`). A resposta contém somente as informações básicas:

- `id`
- `name`
- `frontSpriteUrl`
- `backSpriteUrl`
- `types`
- `stats`

Os movimentos não são retornados nessa rota.

Exemplo de resposta:

```json
[
  {
    "id": 1,
    "name": "bulbasaur",
    "frontSpriteUrl": "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/1.png",
    "backSpriteUrl": "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/back/1.png",
    "types": ["grass", "poison"],
    "stats": [
      { "name": "hp", "baseStat": 45 },
      { "name": "attack", "baseStat": 49 },
      { "name": "defense", "baseStat": 49 },
      { "name": "special-attack", "baseStat": 65 },
      { "name": "special-defense", "baseStat": 65 },
      { "name": "speed", "baseStat": 45 }
    ]
  },
  {
    "id": 4,
    "name": "charmander",
    "frontSpriteUrl": "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/4.png",
    "backSpriteUrl": "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/back/4.png",
    "types": ["fire"],
    "stats": [
      { "name": "hp", "baseStat": 39 },
      { "name": "attack", "baseStat": 52 },
      { "name": "defense", "baseStat": 43 },
      { "name": "special-attack", "baseStat": 60 },
      { "name": "special-defense", "baseStat": 50 },
      { "name": "speed", "baseStat": 65 }
    ]
  },
  {
    "id": 7,
    "name": "squirtle",
    "frontSpriteUrl": "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/7.png",
    "backSpriteUrl": "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/back/7.png",
    "types": ["water"],
    "stats": [
      { "name": "hp", "baseStat": 44 },
      { "name": "attack", "baseStat": 48 },
      { "name": "defense", "baseStat": 65 },
      { "name": "special-attack", "baseStat": 50 },
      { "name": "special-defense", "baseStat": 64 },
      { "name": "speed", "baseStat": 43 }
    ]
  }
]
```

### Vincular Pokémon inicial ao usuário

```http
POST /api/users/me/starter-pokemon
Authorization: Bearer <accessToken>
Content-Type: application/json
```

Corpo:

```json
{
  "pokemonId": 1
}
```

A rota aceita somente os IDs `1`, `4` e `7`; qualquer outro ID retorna `400 Bad Request`. Ela usa o `sub` do JWT para identificar o usuário e cria um registro em `UserPokemon`, já marcado como integrante da party e como capturado na Pokédex. O retorno contém os dados básicos do Pokémon, sem os movimentos. Requisições sem token retornam `401 Unauthorized`. O usuário só pode escolher um inicial enquanto não possuir Pokémon; tentativas posteriores retornam `400 Bad Request`.

As rotas de captura de outros Pokémon e de inclusão na party também exigem que o usuário já possua pelo menos um Pokémon. Assim, é necessário escolher um inicial antes de capturar outros Pokémon ou gerenciar a party.

### Rotas do usuário autenticado

Todas as rotas abaixo exigem o cabeçalho `Authorization` com o esquema `Bearer` e o `accessToken`. O usuário é obtido pelo token e não deve ser informado na URL ou no corpo.

#### Consultar perfil

```http
GET /api/users/me
```

Resposta `200 OK`:

```json
{
  "id": "uuid-do-usuario",
  "username": "ash",
  "email": "ash@example.com",
  "experience": 0,
  "level": 1,
  "createdAt": "2026-08-22T19:57:28.075Z",
  "updatedAt": "2026-08-22T19:57:28.075Z"
}
```

O hash da senha nunca é retornado. Um token ausente ou inválido retorna `401 Unauthorized`.

#### Consultar Pokémon e party

```http
GET /api/users/me/pokemon
```

Resposta `200 OK`:

```json
{
  "pokemon": [
    {
      "id": "uuid-do-pokemon-do-usuario",
      "userId": "uuid-do-usuario",
      "pokemonId": 25,
      "inParty": true,
      "partySlot": 1,
      "experience": 0,
      "level": 1,
      "pokemon": {
        "id": 25,
        "name": "pikachu",
        "frontSpriteUrl": "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/25.png",
        "backSpriteUrl": "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/back/25.png",
        "types": ["electric"],
        "stats": [],
        "createdAt": "2026-08-22T19:57:28.075Z",
        "updatedAt": "2026-08-22T19:57:28.075Z"
      }
    }
  ],
  "party": [
    {
      "id": "uuid-do-pokemon-do-usuario",
      "userId": "uuid-do-usuario",
      "pokemonId": 25,
      "inParty": true,
      "partySlot": 1,
      "experience": 0,
      "level": 1,
      "pokemon": {
        "id": 25,
        "name": "pikachu",
        "frontSpriteUrl": "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/25.png",
        "backSpriteUrl": "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/back/25.png",
        "types": ["electric"],
        "stats": [],
        "createdAt": "2026-08-22T19:57:28.075Z",
        "updatedAt": "2026-08-22T19:57:28.075Z"
      }
    }
  ]
}
```

`pokemon` contém todos os Pokémon do usuário; `party` é a lista filtrada dos que têm `inParty: true`. Cada registro inclui os dados do Pokémon associado. As listas podem estar vazias.

#### Consultar Pokédex

```http
GET /api/users/me/pokedex
```

Resposta `200 OK`: lista dos Pokémon cadastrados no banco, ordenada por `pokemonId`. Cada item contém `pokemonId`, `name`, `frontSpriteUrl`, `backSpriteUrl`, `types`, `stats`, `seen` e `caught`.

```json
[
  {
    "pokemonId": 25,
    "name": "pikachu",
    "frontSpriteUrl": "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/25.png",
    "backSpriteUrl": "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/back/25.png",
    "types": ["electric"],
    "stats": [],
    "seen": false,
    "caught": false
  }
]
```

Pokémon sem registro de Pokédex para o usuário aparecem com `seen: false` e `caught: false`. Capturar um Pokémon ou escolher um Pokémon inicial define ambos os campos como `true`.

#### Adicionar Pokémon à coleção

```http
POST /api/users/me/capture/{pokemonId}
```

Não exige corpo; pode ser chamado sem payload mesmo que o cliente envie `Content-Type: application/json`. Substitua `{pokemonId}` pelo ID numérico do Pokémon. A resposta `201 Created` contém o registro de `UserPokemon` criado, por exemplo:

```json
{
  "id": "uuid-do-pokemon-do-usuario",
  "userId": "uuid-do-usuario",
  "pokemonId": 25,
  "inParty": false,
  "partySlot": null,
  "experience": 0,
  "level": 1
}
```

Se o usuário já tiver esse Pokémon na coleção, a rota retorna o registro existente.

#### Adicionar Pokémon à party

```http
POST /api/users/me/party/{userPokemonId}
```

Não exige corpo. `{userPokemonId}` é o `id` de um registro retornado em `pokemon`, não o ID da espécie. Só é possível adicionar Pokémon já capturados pelo usuário. A resposta `201 Created` contém o registro atualizado com `inParty: true` e `partySlot`.

Respostas de erro:

- `400 Bad Request`: Pokémon já está na party.
- `404 Not Found`: Pokémon não capturado pelo usuário.
- `400 Bad Request`: party já contém seis Pokémon.

O limite da party é seis Pokémon. Não existe atualmente uma rota para remover Pokémon da party.

## WebSocket

A aplicação usa Socket.IO no namespace `/rooms`.

Conectar:

```typescript
import { io } from 'socket.io-client';

const socket = io('http://localhost:3000/rooms');
```

O namespace `/rooms` usa Socket.IO. A entrada em sala não requer autenticação atualmente.

Solicitar entrada em uma sala:

```typescript
socket.emit('room:join', {
  code: '123456',
});
```

Resposta de sucesso no evento `room:joined`:

```json
{
  "roomId": "uuid-da-sala",
  "code": "123456",
  "status": "WAITING"
}
```

Eventos atuais:

- `room:join`: solicita entrada usando o código da sala.
- `room:joined`: confirma a entrada do socket na sala.
- `room:error`: informa sala inexistente ou indisponível.

O campo `code` enviado em `room:join` deve conter exatamente seis dígitos. O evento `room:joined` confirma somente a entrada do socket no canal da sala; não registra uma entidade de jogador nem inicia uma partida.

Erros possíveis:

```json
{
  "code": "ROOM_NOT_FOUND",
  "message": "Sala não encontrada"
}
```

```json
{
  "code": "ROOM_UNAVAILABLE",
  "message": "Esta sala não está disponível para entrada"
}
```

O socket é colocado no canal interno `room:<codigo>` após a entrada válida.

## Testes e Validação

Typecheck:

```bash
npx tsc --noEmit
```

Build:

```bash
npx nest build
```

Testes automatizados:

```bash
npm test
```

Healthcheck manual:

```bash
curl http://localhost:3000/api/health
```

## Decisões e Próximos Passos

1. Implementar JWT para que o login gere um token.
2. Associar a sala ao usuário que a criou.
3. Criar a entidade de jogador e limitar a sala a dois participantes.
4. Implementar a entrada do segundo jogador e a transição para `IN_PROGRESS`.
5. Integrar a PokéAPI com cache ou dados persistidos para evitar dependência em tempo real durante as batalhas.
6. Implementar as regras do modo offline.
7. Criar testes unitários para casos de uso e testes de integração para as rotas e eventos.
8. Adicionar documentação OpenAPI/Swagger.

## Observações

Este é um projeto pessoal em desenvolvimento. Mesmo sem necessidade de segurança avançada, o backend deve continuar validando entradas, protegendo hashes de senha e mantendo as regras do jogo no servidor. O frontend não deve ser considerado uma fonte confiável para decisões de autenticação, salas ou batalhas.
