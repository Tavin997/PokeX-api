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
- Código de sala numérico e único
- Handshake WebSocket com Socket.IO
- Importação sequencial dos 151 Pokémon da primeira geração pela PokéAPI
- Rota para sortear três Pokémon iniciais
- Vínculo do Pokémon inicial com o usuário autenticado
- Reinício automático do backend durante o desenvolvimento

Ainda planejado:

- Emissão de JWT no login
- Escolha e persistência do Pokémon inicial
- Integração com a PokéAPI
- Modo offline e evolução dos Pokémon
- Entrada completa de jogadores nas salas
- Regras e estado das batalhas
- Comunicação dos turnos em tempo real
- Testes automatizados

## Stack

- **Linguagem:** TypeScript
- **Framework:** NestJS 11
- **Servidor HTTP:** Fastify
- **WebSocket:** Socket.IO com gateway NestJS
- **Banco de dados:** PostgreSQL 16
- **ORM:** Prisma 6
- **Validação:** class-validator e class-transformer
- **Autenticação futura:** JWT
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

- `User`: username, e-mail, hash da senha e Pokémon inicial opcional.
- `Room`: código único, status e datas de criação/atualização.
- `Pokemon`: dados da primeira geração importados da PokéAPI, incluindo tipos, habilidades, estatísticas e sprites frontal e traseiro.

Importar os Pokémon da primeira geração:

```bash
npm run prisma:seed
```

O seed consulta `https://pokeapi.co/api/v2/pokemon/:id` para cada ID de `1` a `151` de forma sequencial. Cada requisição é aguardada com `await fetch`; o próximo ID só é requisitado depois que a resposta anterior foi persistida. A operação usa `upsert`, portanto pode ser executada novamente sem criar duplicatas.

Essa importação fica fora da migration de banco. A migration cria a estrutura da tabela `pokemon`; o seed faz a comunicação com a API externa e a carga dos dados.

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

A chave de assinatura é lida de `JWT_SECRET` e o tempo de expiração de `JWT_EXPIRES_IN`. O token usa o identificador do usuário no claim `sub`, permitindo que futuras rotas identifiquem o usuário autenticado sem receber o `userId` no corpo da requisição.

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

### Pokémon iniciais

```http
GET /api/pokemon/starters
```

Retorna três Pokémon aleatórios da primeira geração para o usuário escolher como inicial. A resposta contém somente as informações básicas persistidas:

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
    "id": 25,
    "name": "pikachu",
    "frontSpriteUrl": "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/25.png",
    "backSpriteUrl": "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/back/25.png",
    "types": ["electric"],
    "stats": [
      { "name": "hp", "baseStat": 35 },
      { "name": "attack", "baseStat": 55 }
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
  "pokemonId": 25
}
```

A rota usa o `sub` do JWT para identificar o usuário, valida se o Pokémon existe e grava a relação na coluna `starter_pokemon`. O retorno contém os dados básicos do Pokémon vinculado, sem os movimentos. Requisições sem token retornam `401 Unauthorized`; um Pokémon inexistente retorna `404 Not Found`.

## WebSocket

A aplicação usa Socket.IO no namespace `/rooms`.

Conectar:

```typescript
import { io } from 'socket.io-client';

const socket = io('http://localhost:3000/rooms');
```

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
