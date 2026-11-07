# CLAUDE.md

Guia para o Claude Code trabalhar neste repositório.

## Visão geral

Backend do **PokeX**, jogo web inspirado em batalhas Pokémon: contas de usuário, coleção/party/Pokédex, campanha roguelike single-player e salas online (Socket.IO). O frontend fica em outro repositório (`PokeX-frontend`). O contrato HTTP/WebSocket consumido pelo frontend está em [docs/frontend-integration.md](docs/frontend-integration.md) — **atualize-o sempre que mudar rotas, payloads ou eventos**.

Stack: TypeScript, NestJS 11 sobre **Fastify** (não Express), Socket.IO, Prisma 6, PostgreSQL 16, JWT (`@nestjs/jwt`), bcryptjs, class-validator, Jest + ts-jest. Node 22.

## Comandos

```bash
npm install
npm run start:dev        # prestart: prisma generate + migrate deploy + seed; depois nest --watch
npm run build            # prebuild: prisma generate
npm test                 # jest (todos os *.spec.ts em test/)
npx jest test/roguelike-battle.spec.ts      # um arquivo
npx jest -t "nome do teste"                 # um teste
npx prisma validate
npx prisma migrate dev --name <nome>        # nova migration (precisa de banco rodando)
npm run prisma:seed                         # seed idempotente
```

Docker (dev com hot reload, monta o diretório no container): `make up`, `make logs`, `make down`, `make db` (psql), `make seed`, `make migrate`. Dependências novas no container: `docker compose run --rm --no-deps --entrypoint npm backend install`.

Obs.: o script `npm run lint` existe, mas o ESLint **não está instalado nem configurado** — não conte com ele. Use `npm run build` (tsc com `strict: true`) e `npm test` para validar mudanças.

## Variáveis de ambiente

`PORT` (padrão 3000), `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN` (padrão `1d`). Ver `.env.example` e `.env.production.example`. Nunca versione `.env`.

## Arquitetura

`src/main.ts`: Fastify adapter, prefixo global **`/api`**, CORS `*`, `ValidationPipe({ whitelist: true, transform: true })`, parser que aceita body JSON vazio (`shared/utils/fastify-json-parser.ts`) e logger de requests.

Módulos de domínio em `src/modules/<modulo>/`, com camadas inspiradas em Clean Architecture:

- `domain/` — entidades/funções puras, erros de domínio e **repositórios abstratos** (`abstract class XRepository`).
- `application/use-cases/` — um `@Injectable()` por caso de uso com método `execute(...)`.
- `infrastructure/repositories/` — implementação Prisma (`PrismaXRepository`).
- `presentation/` — controllers, DTOs (class-validator) e gateways.

Ligação no módulo: `{ provide: XRepository, useExisting: PrismaXRepository }`. Use cases dependem do repositório abstrato, nunca do Prisma direto (exceção pontual: tratamento de `Prisma.PrismaClientKnownRequestError`). Erros de domínio (`users/domain/errors/`) são lançados no repositório e convertidos em exceções HTTP do Nest no use case.

Módulos:

- **auth** — `POST /api/auth/register`, `POST /api/auth/login` (username ou e-mail). Exporta `JwtModule` para outros módulos.
- **users** — `/api/users/me` (perfil com XP/nível do treinador e moedas, pokemon (paginado: `page`, `pageSize` até 100, `sort` por Pokédex/raridade/nível crescente ou decrescente e filtro `type`; ordens em `COLLECTION_ORDER` do `PrismaUsersRepository`, regras em `users/domain/entities/collection-query.ts`), party, pokedex, starter, adicionar/remover da party e `PATCH party/:id/slot` para trocar posições; reordenar é permitido durante a campanha) e `/api/ranking` (ranking global por pontuação `pokedexCount × 10 + nível × 25`, perfil público e `/:userId/matches` com as últimas 10 partidas online).
- **pokemon** — `GET /api/pokemon/starters` (Bulbasaur, Charmander, Squirtle). `pokemon/infrastructure/pokemon-progression.ts` reúne os passos de banco de quem faz um Pokémon crescer (`gainExperience`, `evolveWithItem`, `teachMove`, `createTrainerPokemon`, `findEvolutionLinks`), usados por campanha, captura, itens e inicial, sempre dentro da transação de quem chama.
- **items** — mochila (`UserItem`) em `/api/users/me/items` (`BagController`): listar (com `compatiblePokemonIds` para pedras e TM/HM), usar fora da batalha (`POST items/:itemId/use`: remédios, Doce Raro, pedras, TM/HM; HM não é gasta) e item segurado (`PUT`/`DELETE pokemon/:id/held-item`, o anterior volta à mochila). Efeitos em `items/domain/entities/item-effect.ts` (`ItemEffect`, lido de `Item.effect`; `applyMedicine`, `applyBattleItem`, `toHeldItem`). `items/infrastructure/bag.ts` (`takeFromBag`/`addToBag`) é usado também pelo mercado e pela campanha. Nada disso funciona durante uma batalha da campanha (`activeBattleData`).
- **market** — Pokémon só entre jogadores (o sistema não vende Pokémon); itens também na loja do jogo. Loja (`/api/market/shop`, `shop/buy`): todos os itens a preço fixo (`Item.price`), nunca acaba. Itens entre jogadores (`/api/market/items`, `ItemMarketRepository`): um anúncio é um lote (item, quantidade, preço do lote) que sai da mochila enquanto aberto e volta ao cancelar. Pokémon: `/api/market/sales`: o jogador anuncia um Pokémon seu por um preço; na compra as moedas vão do comprador ao vendedor e o Pokémon muda de dono de vez. `/api/market/trades`: troca Pokémon por Pokémon (anúncio oferece um Pokémon e pede uma espécie). Um Pokémon só pode estar em um anúncio aberto, fora da party; o jogador pode anunciar quantos e quais Pokémon quiser; a única recusa é vender/trocar o único Pokémon que ele tem (`ownsAnotherPokemon`, `LastPokemonError`; sem nenhum poderia escolher um inicial de novo), checado ao anunciar, ao comprar (vendedor) e ao aceitar troca (dono e quem aceita). Um treinador pode ter vários Pokémon da mesma espécie (comprar, receber em troca ou capturar uma espécie que já tem é permitido); por isso, ao aceitar troca, o jogador escolhe qual entregar (`userPokemonId`), e um Pokémon anunciado no mercado nunca é entregue. Operações que movem moedas ou Pokémon travam os usuários com `FOR UPDATE`, em ordem de id quando são dois.
- **rooms** — o mais complexo. Contém duas coisas:
  - Salas online: `/api/rooms` + `RoomsGateway` (namespace Socket.IO `rooms`, token JWT em `handshake.auth.token`; máx. 2 membros; status `WAITING` → `IN_PROGRESS` → `FINISHED`, e de volta a `IN_PROGRESS` numa revanche).
    - Batalha online em `online-battle.use-case.ts` (eventos `battle:select-pokemon`, `battle:move`, `battle:get`). O estado fica em `Room.battleData`, com concorrência otimista por `battleVersion`; cada membro recebe a própria visão (`battle:state`) pelo canal `user:<id>`.
    - Fim por nocaute: o `OnlineBattleUpdate` traz `finish` e o gateway emite `room:finished` (além do `battle:state`), como `room:forfeited` faz na desistência; o cliente usa isso para marcar a sala como `FINISHED`.
    - Desistência em `room:forfeit` (`OnlineBattleUseCase.forfeit`, funciona antes da escolha dos Pokémon). Saída em `leave-room.use-case.ts` (`room:leave`): durante a partida conta como desistência, e o último membro a sair apaga a sala.
    - Revanche em `rematch-room.use-case.ts` (`room:rematch` / `room:rematch-cancel`): pedidos ficam em `Room.rematchRequestedBy`; quando os dois pediram, a sala volta a `IN_PROGRESS` sem batalha, com `battleVersion` incrementado (invalida gravações da partida anterior) e uma nova batalha começa no próximo `battle:select-pokemon`. Sair da sala limpa os pedidos.
    - O gateway valida os payloads com class-validator dentro dos handlers (o `ValidationPipe` global não vale para gateways) e responde erros em `room:error` / `battle:error`.
  - Campanha roguelike single-player: `GameMapController` em `/api/game/map` (gyms, criar/obter mapa, entrar em nó, batalha start/turn/capture, complete/abandon/defeat, history, pending). Lógica principal em `roguelike-battle.use-case.ts`, `enter-map-node.use-case.ts` e `generate-roguelike-map.use-case.ts`.
  - Ginásios do FireRed em `rooms/domain/entities/gym.entity.ts` (Brock → Giovanni, um tipo cada). `POST /game/map { gym }` exige a insígnia do ginásio anterior (`gym_badges`, ganha no `complete`). O mapa tem `minimumBattles(gym)` andares só de BATTLE (10 no ginásio 1, +2 por ginásio: 24 no 8) (todo caminho cruza exatamente esse número), um andar de descanso (HEAL + EVENT/SHOP/HEAL) a cada 3 e antes do chefe. Mapas antigos sem `gym` contam como ginásio 1 (`getMapGym`).
  - Encontros em `encounter-rules.ts`: BATTLE/BOSS só com o tipo do ginásio; EVENT com as espécies sem tipo de ginásio. Sorteia a raridade por peso e depois a espécie. Nível do selvagem em `encounter-level.ts`: cada ginásio tem uma faixa (`Gym.levels`, no estilo do FireRed: Brock 3–12 e chefe 14 … Giovanni 43–50 e chefe 55) espalhada do primeiro ao último andar de batalha, limitada a +2 níveis (chefe +4) acima do Pokémon mais forte da party. O nível é sorteado ao entrar na casa, salvo em `UserMapProgress.activeEncounterLevel` (vai em `encounter.level`) e usado pela batalha; `progress.captureLevel` dá o nível do Pokémon oferecido para captura.
- **battles** — só domínio, usado pela campanha e pela batalha online; mudanças de regra de combate vão aqui:
  - `battle-engine.ts`: `resolveBattleTurn` resolve o turno inteiro (prioridade, velocidade, precisão/evasão, dano, status, estágios, clima, efeitos de fim de turno) e devolve os `Combatant` atualizados, a lista de `events` (narrada pelo frontend) e `faintOrder`. Um lado com `skip: true` usou item (age antes de tudo, sem golpe). `Combatant.heldItem` aplica os itens de segurar (Leftovers, Focus Band 10%, Quick Claw, King's Rock, Shell Bell, Choice Band com `choiceMoveId`, Bright Powder, reforço de tipo). O clima fica em `side.weather` dos dois lados (o motor mantém igual). `chooseAiMove` escolhe o golpe do selvagem. Dados via `Rng` injetável (testes usam dados fixos).
  - `move-effects.ts`: `getMoveEffect(move)` = tabela `MOVE_EFFECTS` por nome (escrita à mão, vence) ou `move.effect` (derivado dos metadados da PokéAPI em `prisma/fetch-firered-data.js`, gravado em `Move.effect`). Golpes de status sem modelo viram `nothing`. `STRUGGLE_MOVE_ID = 165`.
  - `type-chart.ts`: tabela de tipos moderna (com Fairy/Steel/Dark), `typeEffectiveness` e `typeMatchup` (vantagem/desvantagem).
  - `battle-stats.ts`: atributos de batalha pela fórmula dos jogos no nível (`calculateStats`, `pokemonStats(stats, level)`), iguais para selvagem e jogador.
  - `battle-rules.ts`: `BattleMove` (com `effect` opcional), `MAX_BATTLE_MOVES = 4`, `toBattleMove(s)`, `initialPp`.
- **news** — `GET /api/news` (público): novidades do jogo (`GameUpdate`: versão, título, resumo, data e `changes` com `type` `NEW`/`IMPROVEMENT`/`FIX`), da mais nova para a mais antiga, paginadas por cursor (`limit` 1–20, padrão 5; `cursor` = `nextCursor` da página anterior, o `id` da última). Os dados ficam em `prisma/game-updates.json`: **ao lançar uma versão, adicione a entrada no topo do arquivo** (data `AAAA-MM-DD`); o seed (`syncGameUpdates`) deixa a tabela igual ao arquivo, mantendo os ids das versões que já existiam.
- **players** — módulo vazio (placeholder).
- `health/` — `GET /api/health` (503 se o banco cair; usado pelo Render).

Autenticação HTTP: `@UseGuards(JwtAuthGuard)` (`src/shared/guards/jwt-auth.guard.ts`) e `@Req() request: { user: AuthenticatedUser }`; o id do usuário é `request.user.sub`.

## Regras de jogo importantes

- Campanha: um `UserMapProgress` por usuário, expira em 24h (`CAMPAIGN_TTL_MS`). Ao terminar vira `CampaignHistory` com `VICTORY`, `ABANDONED`, `DEFEAT` ou `EXPIRED`; a party é curada em todos os casos.
- Resumo da campanha (`campaign-summary.entity.ts`): o progresso acumula `coinsEarned`, `battlesWon`, `experienceData` (XP por `userPokemonId`) em `updateBattle` (só vitórias dão moedas) e `capturedPokemonIds` em `resolvePendingCapture` (só capturas novas). `recordHistory` monta o `summary` (moedas + bônus de vitória, insígnia, níveis antes/depois pela foto `partyData`, capturas) **antes** de `healParty`, e o grava em `CampaignHistory.summary`. `/complete`, `/abandon` e `/defeat` respondem `200` com a entrada do histórico.
- Expiração: `UserMapProgressCleanupService` chama `finishExpired` a cada 60s, que grava `EXPIRED` no histórico, cura a party e apaga o progresso. `createFresh` também registra `EXPIRED` se substituir uma campanha vencida.
- Iniciar campanha exige party não vazia. Enquanto houver campanha ativa, a party fica travada: adicionar/remover responde 400 (`CampaignInProgressError`).
- Derrota é garantida pelo servidor: sem Pokémon com HP na party (`isAbleToBattle`, `currentHp` nulo = HP cheio), entrar em nova casa responde 400, e `/defeat` só é aceito nessa situação (`NOT_DEFEATED` caso contrário). Perder para o chefe também limpa o encontro, então `/complete` exige alguém de pé (`NOT_COMPLETE` caso contrário).
- Entrar numa casa `BATTLE`/`BOSS` marca a espécie como vista na Pokédex, na mesma transação do avanço.
- Mapa e batalha ativa ficam em colunas JSON (`mapData`, `activeBattleData`, `partyData`); valide com os type guards `isRoguelikeMap` / `isActiveBattle` ao ler.
- Tipos de nó: `START`, `BATTLE`, `EVENT`, `SHOP`, `HEAL`, `BOSS`. EVENT é um encontro (espécies sem ginásio), chamado de "Pokémon selvagem" para o jogador (o valor na API continua `EVENT`); SHOP sorteia 3 vantagens.
- Raridade por espécie (`Pokemon.rarity`, dados em `prisma/pokemon-gen1-rarities.json`, pela soma dos atributos base; lendários e Mew fixos). Regras em `pokemon/domain/entities/pokemon-rarity.ts`: janela de captura (a chance é sorteada dentro dela a cada tentativa), pesos de aparição e de chefe, ginásio mínimo (épico, mítico e lendário a partir do 4) e mítico/lendário só como chefe.
- Regras de combate (campanha e online) em `battles/domain/`: fórmula de dano dos jogos com STAB, efetividade de tipos, queimadura, Reflect/Light Screen e variação 85–100%; sem crítico. Status (sono, paralisia, veneno, veneno grave, queimadura, congelamento), confusão, estágios −6..+6, Leech Seed, prisão, golpes de dois turnos, recarga, fúria, Metronome, Transform, Struggle. Aleatoriedade via `randomInt` de `node:crypto`.
- Atributos: definidos só pelo nível e pela espécie (`pokemonStats`), sem distribuição de pontos. Subir de nível ou evoluir aumenta o HP atual pelo HP máximo ganho. `calculateMaxHp` dá o mesmo HP de `pokemonStats(...).hp`.
- Campanha: o status do Pokémon do jogador fica em `UserPokemon.campaignStatus`/`campaignSleepTurns` (dura entre batalhas; HEAL e fim da campanha curam); o do selvagem e os efeitos voláteis (`playerVolatile`, `enemyVolatile`, telas por lado) ficam no `activeBattleData`. Online, tudo fica no `battleData` (`status` em cada Pokémon da equipe, `volatile`/`side` por jogador).
- Batalha online: party copiada com HP cheio no início, não altera o `currentHp` salvo, não dá XP aos Pokémon nem captura. Dá XP ao treinador (vencedor 50; perdedor 15 por nocaute, 0 se desistiu; 0 para os dois se nenhum turno foi jogado) e grava `OnlineMatch`, tudo na transação de `saveBattle`. Nível do treinador = `floor(experience / 100) + 1` (`trainer-level.ts`).
- Moedas só entram no jogo pela campanha: 10 por batalha vencida, 30 pelo chefe e 100 ao concluir (`match-rewards.ts`). Saem na loja de itens do jogo e mudam de mãos nas vendas do mercado (Pokémon e itens).
- Golpes do FireRed (`pokemon/domain/entities/pokemon-moves.ts`): learnset por nível e por TM/HM em `PokemonLearnset`. Cada `UserPokemon` tem `moveIds` (até 4, usados na batalha) e `knownMoveIds` (todos aprendidos). Pokémon novo conhece os golpes de nível até o seu e usa os 4 últimos (`defaultMoveSet`); subir de nível ensina os golpes dos níveis cruzados (das espécies do caminho, se evoluir) e ocupa um espaço livre, senão só entra em `knownMoveIds` (`learnedMoves` com `equipped: false`). O treinador escolhe os 4 em `PATCH /users/me/pokemon/:id/moves` (fora de batalha). Selvagem e chefe usam os 4 últimos do learnset no nível (`wildMoves`). `battleMoveIds` cai no padrão para Pokémon sem golpes salvos; o seed preenche os antigos (`backfillUserMoves`).
- Itens na campanha: remédios no mapa (`/users/me/items/:id/use`) ou na batalha (`POST /game/map/battle/item`, `RoguelikeBattleUseCase.useItem`: gasta o turno, o selvagem ataca; em outro Pokémon da equipe só remédios, Reviver incluso). O item só sai da mochila no `updateBattle` (`itemUse`). Lucky Egg segurado dá +50% de XP a quem segura; Amulet Coin segurado por quem lutou dobra as moedas (não acumula com a vantagem da loja).
- Experiência dos Pokémon (separada da XP do treinador): nível = curva cúbica (`pokemon-experience.ts`), XP dividida entre participantes sobreviventes, ×2 em toda batalha da campanha (`CAMPAIGN_EXPERIENCE_MULTIPLIER`, que as faixas dos ginásios pressupõem). Inicial chega no nível 5 (`STARTER_LEVEL`). Exp. Share sempre ligado na campanha: quem está de pé e não lutou ganha metade da parte de um participante (`shared: true` em `experienceAwarded`). HP máximo em `pokemon-health.ts`.
- Captura pós-vitória (`pendingCapturePokemonId`) com chance sorteada na janela da raridade; exige ter um inicial. Cada tentativa gasta a bola lançada: primeiro a da campanha (`UserMapProgress.pokeBalls`/`greatBalls`/`masterBalls`; começa com `STARTING_POKE_BALLS = 2` Poké Bolas), depois a da mochila (`capture-balls.ts`: `BALL_ITEM_NAMES`, `BALL_BONUS`). Grande Bola +15 pontos, Ultra Bola +30 (só da mochila), Bola Mestra 100% (não em mítico/lendário). `findBallCounts` soma campanha + mochila. Sem nenhuma bola a vitória não oferece captura.
- Loja (`campaign-perks.entity.ts`): entrar em SHOP sorteia 3 vantagens distintas por peso (`drawShopOffer`; Bola Mestra mais rara; as duradouras já obtidas saem do sorteio), salvas em `UserMapProgress.shopOffer` pelo `advanceProgress` (sair da casa fecha a oferta). `POST /game/map/shop/choose` (`ChooseShopPerkUseCase` → `choosePerk`, com lock) aplica uma, grátis. Imediatas: bolas, `FULL_RESTORE` (`healParty`), `REVIVE` (metade do HP), `RARE_CANDY` (+2 níveis via `gainExperience`, pode evoluir). Duradouras em `UserMapProgress.perks` (`CampaignPerks`): Lucky Egg (XP ×1,5) e Amulet Coin (moedas de batalha ×2) no `turn`; Protein (+1 Atq/Atq Esp em quem entra), Leftovers e Focus Band no `start` (`playerVolatile`/`playerSide`; o motor trata `side.leftovers` no fim do turno e `side.focusBand` uma vez por batalha); Rare Incense (`rareIncenseEncounters`, multiplica os pesos de raridade em `pickEncounterSpecies`, gasto um por encontro). Sempre cria um Pokémon novo, mesmo de espécie que o treinador já tem (`alreadyOwned` só informa isso).
- Evoluções por nível, nunca em batalha (`pokemon/domain/entities/pokemon-evolution.ts`): cada `UserPokemon` sorteia ao ser criado `firstEvolutionLevel` (15–25) e `secondEvolutionLevel` (26–50) (`rollEvolutionLevels`; o default do banco também sorteia). Esses níveis nunca vão para o cliente (evoluir é surpresa): respostas com `UserPokemon` passam por `hideEvolutionLevels`. `resolveEvolutions` dá as espécies alcançadas no nível: estágio 0 usa o primeiro nível, estágio 1 o segundo; só o próximo estágio por janela; um salto grande passa pelos dois. Evoluir é obrigatório ao atingir o nível.
- Evoluções por pedra (`PokemonEvolution.itemId`, dados em `stones` de `evolucoes_pokemon_geracao_1.json`): essas ligações nunca evoluem por nível (`resolveEvolutions` as ignora); só usando a pedra (`stoneEvolution`, Eevee uma por pedra). Mantém nível e golpes.
  - Acontece em `updateBattle` (XP de vitória na campanha) e em `resolvePendingCapture` (captura acima dos níveis chega evoluída). Troca o `pokemonId` de vez (mesmo nível, atributos, tipos e golpes da nova espécie), marca a espécie como capturada na Pokédex e volta em `evolutions` (`PokemonEvolutionEvent`) na resposta do turno e da captura. `updateBattle` devolve `BattleUpdateResult | null` (null = conflito).
  - Batalha online não dá XP aos Pokémon, então não evolui. Evoluções entram na party normalmente (`isEvolution` é só informativo).
  - A migration `20261105120000_level_based_evolutions` removeu `campaign_form_id` e `stat_points` e evoluiu os Pokémon que já passavam dos níveis sorteados.
- Operações multi-tabela usam `prisma.$transaction` nos repositórios.

## Banco e dados

- Schema em `prisma/schema.prisma`: models em PascalCase/camelCase mapeados para tabelas/colunas **snake_case** (`@map`/`@@map`) — mantenha esse padrão.
- Nunca edite migrations já aplicadas; crie uma nova. Migrations criam estrutura; dados vêm do seed.
- Seed (`prisma/seed.js`, CommonJS puro, roda em produção sem ts-node): 151 Pokémon da Gen 1 de `prisma/pokemon-seed-data.json`, raridades de `prisma/pokemon-gen1-rarities.json`, golpes/learnsets/itens do FireRed de `prisma/firered-moves.json`, `firered-learnsets.json` e `firered-items.json`, as novidades do lobby de `prisma/game-updates.json` (sincronizadas em toda execução), evoluções (e pedras) de `evolucoes_pokemon_geracao_1.json` (na raiz — o `Dockerfile` copia explicitamente; se mover/adicionar arquivos de dados usados no runtime, atualize o Dockerfile). É idempotente (compara uma assinatura do banco com os arquivos) e não consulta a PokéAPI; também define golpes para `UserPokemon` sem `moveIds`.
- Os JSON do FireRed vêm de `node prisma/fetch-firered-data.js` (rodar à mão; consulta a PokéAPI, version group `firered-leafgreen`, com os valores que os golpes tinham no FireRed). A adaptação dos itens (nome pt-BR, efeito, preço em moedas) está no próprio script: mude lá e gere de novo.
- Startup sempre roda `prisma migrate deploy` (e seed em dev/prod).

## Testes

Todos em `test/*.spec.ts`, **sem banco**: use cases e controllers são montados com `@nestjs/testing` e repositórios abstratos substituídos por mocks (`jest.fn()`). Siga esse padrão; `test/seed-local-data.spec.ts` valida os datasets JSON. `test/response-contracts.spec.ts` protege o formato das respostas para o frontend.

## Convenções

- Indentação com **tabs** em `src/` (alguns arquivos de teste/health usam espaços — siga o arquivo).
- Mensagens de erro e textos ao usuário em **português**.
- Nomes de arquivo kebab-case com sufixo de papel: `*.use-case.ts`, `*.repository.ts`, `*.controller.ts`, `*.dto.ts`, `*.entity.ts`, `*.gateway.ts`.
- Novo use case/repositório precisa ser registrado em `providers` do módulo.

## Deploy

Produção: Render (Blueprint `render.yaml`, Docker multi-stage) + Supabase Postgres (Session pooler). Detalhes em [DEPLOYMENT.md](DEPLOYMENT.md). Trabalhe e commite direto na branch `main` (a `staging` não é mais usada); não crie branches de feature.

No frontend, `VITE_API_URL` e `VITE_SOCKET_URL` não podem terminar com `/`: o cliente monta `${VITE_SOCKET_URL}/rooms`, e a barra dupla vira o namespace `//rooms`, recusado com `Invalid namespace`. As variáveis `VITE_*` entram no build, então mudá-las exige novo deploy do frontend.

## Atenção

O README tem trechos desatualizados (ex.: exemplos com `experience` no usuário, a rota inexistente `POST /users/me/capture/{pokemonId}` e integração com a PokéAPI). Confie no código, no `schema.prisma` e no `docs/frontend-integration.md`.
