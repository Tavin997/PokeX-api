# Frontend integration guide

This document describes the HTTP and Socket.IO interfaces currently exposed by
the backend. It is the integration contract for the PokeX frontend.

## Connection and authentication

The HTTP API uses the `/api` prefix. For local development, set the API base
URL to `http://localhost:3000/api`; in production, use the deployed backend
origin followed by `/api`.

Public routes are healthcheck, register, login, starter listing, trainer
ranking (including a trainer's match history), and game news. All `/users/me/*`,
`/game/map*`, `/rooms`, and `/market/*` routes require:

```http
Authorization: Bearer <accessToken>
```

The token is returned by registration and login. The backend derives the user
identity from the token; never send a user ID to select the account.

Send JSON with `Content-Type: application/json` when a route has a JSON body.
Party-add, room-create, and node-entry routes have no body; map-create
(`{ "gym" }`) and post-victory capture (`{ "ball" }`) take an optional one.

## Route catalog

| Method | Route | Auth | Purpose |
|---|---|---|---|
| `GET` | `/health` | No | Backend/database health |
| `POST` | `/auth/register` | No | Create account and receive JWT |
| `POST` | `/auth/login` | No | Authenticate and receive JWT |
| `GET` | `/pokemon/starters` | No | List Bulbasaur, Charmander, Squirtle |
| `GET` | `/ranking?page={page}` | No | Get one page of the global trainer ranking (10 per page, max 5 pages) |
| `GET` | `/ranking/{userId}` | No | Get a trainer's public ranking profile and current party |
| `GET` | `/ranking/{userId}/matches` | No | Get a trainer's last 10 online matches |
| `GET` | `/news?limit=&cursor=` | No | Game versions and what changed, newest first, by cursor |
| `GET` | `/users/me` | Bearer | Read authenticated profile |
| `GET` | `/users/me/pokemon?page=&pageSize=&sort=&type=` | Bearer | One page of the user's Pokémon, sorted and filtered by type |
| `GET` | `/users/me/party` | Bearer | List only the party |
| `GET` | `/users/me/pokedex` | Bearer | Read Pokédex seen/caught state |
| `POST` | `/users/me/starter-pokemon` | Bearer | Choose the one allowed starter |
| `POST` | `/users/me/party/{userPokemonId}` | Bearer | Add an owned Pokémon to the party |
| `DELETE` | `/users/me/party/{userPokemonId}` | Bearer | Remove a party member, keep it in collection |
| `PATCH` | `/users/me/party/{userPokemonId}/slot` | Bearer | Move a party member to another slot (swapping with whoever is there) |
| `PATCH` | `/users/me/pokemon/{userPokemonId}/moves` | Bearer | Choose the battle moves (1–4 learned moves) |
| `GET` | `/users/me/items` | Bearer | The trainer's bag |
| `POST` | `/users/me/items/{itemId}/use` | Bearer | Use an item on a Pokémon outside a battle (remédios, Rare Candy, stones, TM/HM) |
| `PUT` | `/users/me/pokemon/{userPokemonId}/held-item` | Bearer | Give a held item from the bag (body `{ "itemId": 211 }`) |
| `DELETE` | `/users/me/pokemon/{userPokemonId}/held-item` | Bearer | Take the held item back to the bag |
| `GET` | `/game/map/gyms` | Bearer | List the 8 gyms with unlock state and badges |
| `POST` | `/game/map` | Bearer | Start a gym campaign (body `{ "gym": 1 }`) |
| `GET` | `/game/map` | Bearer | Retrieve the user's saved map |
| `GET` | `/game/map/progress` | Bearer | Read position, visited nodes, next choices |
| `POST` | `/game/map/nodes/{nodeId}/enter` | Bearer | Enter a valid next node and get its encounter |
| `GET` | `/game/map/battle` | Bearer | Retrieve the current battle |
| `POST` | `/game/map/battle/start` | Bearer | Start/restart the battle with a party Pokémon |
| `POST` | `/game/map/battle/turn` | Bearer | Send a move; server calculates the turn |
| `POST` | `/game/map/battle/item` | Bearer | Use a bag item instead of a move (takes the turn) |
| `POST` | `/game/map/battle/capture` | Bearer | Try to catch the defeated encounter (body `{ "ball": "POKE_BALL" }`, optional) |
| `POST` | `/game/map/shop/choose` | Bearer | Take one of the three perks of the current shop |
| `POST` | `/game/map/complete` | Bearer | Finish the campaign as a victory after the boss (earns the badge) |
| `POST` | `/game/map/abandon` | Bearer | Give up the active campaign |
| `POST` | `/game/map/defeat` | Bearer | Finish the campaign as a defeat (no party Pokémon able to battle) |
| `GET` | `/game/map/history` | Bearer | The user's finished campaigns with their summaries |
| `GET` | `/game/map/pending` | Bearer | Whether the user has an active campaign |
| `POST` | `/rooms` | Bearer | Create an online room as host |
| `GET` | `/rooms/{roomCode}` | Bearer | Get room and members (room members only) |
| `GET` | `/market/sales` | Bearer | List Pokémon other trainers are selling, and the user's coins |
| `GET` | `/market/sales/mine` | Bearer | List the user's own sale listings and purchases |
| `POST` | `/market/sales` | Bearer | Put one of the user's Pokémon up for sale |
| `POST` | `/market/sales/{listingId}/buy` | Bearer | Buy a listed Pokémon with coins |
| `DELETE` | `/market/sales/{listingId}` | Bearer | Cancel one of the user's open sale listings |
| `GET` | `/market/trades` | Bearer | List open trade offers from other trainers |
| `GET` | `/market/trades/mine` | Bearer | List the user's own offers and accepted trades |
| `POST` | `/market/trades` | Bearer | Announce a Pokémon for trade |
| `POST` | `/market/trades/{offerId}/accept` | Bearer | Accept an offer and swap Pokémon |
| `DELETE` | `/market/trades/{offerId}` | Bearer | Cancel one of the user's open offers |
| `GET` | `/market/shop` | Bearer | The game's item shop (fixed prices) and the user's coins |
| `POST` | `/market/shop/buy` | Bearer | Buy items from the game (body `{ "itemId": 17, "quantity": 3 }`) |
| `GET` | `/market/items` | Bearer | Lots of items other trainers are selling |
| `GET` | `/market/items/mine` | Bearer | The user's own item listings and purchases |
| `POST` | `/market/items` | Bearer | Put a lot of items up for sale (body `{ "itemId", "quantity", "price" }`) |
| `POST` | `/market/items/{listingId}/buy` | Bearer | Buy a lot of items with coins |
| `DELETE` | `/market/items/{listingId}` | Bearer | Cancel one of the user's open item listings (the items go back to the bag) |

Prefix every route above with `/api`. Example: `GET /api/users/me/party`.

### Global trainer ranking

`GET /ranking?page=1` returns up to 10 trainers per page, with a maximum of
5 pages (the top 50 trainers). For example, request
`GET /api/ranking?page=3` for trainers 21–30. The `page` query parameter must
be an integer from `1` to `5` and defaults to `1`; requests outside that range
return `400`. `total` reports all registered trainers, while `totalPages` is
capped at `5`.

Each trainer has a ranking `score`:

```text
score = pokedexCount × 10 + level × 25
```

- `pokedexCount`: distinct species marked as caught in the Pokédex.
- `level`: trainer level, which grows by one every 100 trainer XP (see
  Profile). Trainer XP comes only from online battles.

Ranking order is:

1. `score`, descending.
2. Average level across all Pokémon currently owned, descending.
3. Account creation time, oldest first, then user ID for deterministic ties.

```json
{
  "page": 1,
  "pageSize": 10,
  "total": 123,
  "totalPages": 5,
  "trainers": [
    {
      "position": 1,
      "id": "<user-uuid>",
      "username": "ash",
      "createdAt": "<ISO date>",
      "experience": 250,
      "level": 3,
      "pokedexCount": 20,
      "averagePokemonLevel": 12.5,
      "score": 275
    }
  ]
}
```

`GET /ranking/{userId}` returns the same metrics and global position, plus the
trainer's current party. The public profile contains only the trainer ID,
username, and account creation date; it never exposes the email, coins, or
other private account fields. The average level uses every owned Pokémon
entry.

```json
{
  "position": 1,
  "id": "<user-uuid>",
  "username": "ash",
  "createdAt": "<ISO date>",
  "experience": 250,
  "level": 3,
  "pokedexCount": 20,
  "averagePokemonLevel": 12.5,
  "score": 275,
  "party": [
    {
      "id": "<user-pokemon-uuid>",
      "pokemonId": 25,
      "inParty": true,
      "partySlot": 1,
      "level": 15,
      "pokemon": {
        "id": 25,
        "name": "pikachu"
      }
    }
  ]
}
```

### Trainer match history

The trainer modal in the ranking can have a second tab with the trainer's last
10 online matches, newest first. `GET /ranking/{userId}/matches` is public and
returns `404` for an unknown trainer:

```json
{
  "matches": [
    {
      "id": "<match-uuid>",
      "result": "VICTORY",
      "endReason": "KNOCKOUT",
      "opponent": { "id": "<user-uuid>", "username": "misty" },
      "experienceGained": 50,
      "turns": 6,
      "finishedAt": "<ISO date>"
    }
  ]
}
```

- `result` is from the requested trainer's point of view: `VICTORY` or
  `DEFEAT`.
- `endReason` is `KNOCKOUT` (the loser ran out of Pokémon) or `FORFEIT` (the
  loser gave up or left the room). `DEFEAT` with `FORFEIT` means this trainer
  gave up.
- `opponent` is `null` if the opponent's account no longer exists.
- Only online battles appear here; campaigns are listed by
  `GET /game/map/history`.

### Game news

The lobby's **Novidades** panel lists the game versions, newest first, with
the date and what changed. `GET /news` is public and paged by cursor, so the
panel loads more as the player scrolls:

| Parameter | Values | Default |
|---|---|---|
| `limit` | Integer from `1` to `20` | `5` |
| `cursor` | The `nextCursor` of the previous page (a UUID) | From the newest |

```json
{
  "updates": [
    {
      "id": "<uuid>",
      "version": "0.6.0",
      "title": "Ginásios no ritmo do FireRed",
      "summary": "A campanha ficou mais curta e com níveis por ginásio...",
      "changes": [
        { "type": "IMPROVEMENT", "text": "Mapas mais curtos: 10 batalhas no primeiro ginásio..." },
        { "type": "NEW", "text": "O Pokémon inicial chega no nível 5." },
        { "type": "FIX", "text": "A batalha e a captura mostram o nível real do Pokémon selvagem." }
      ],
      "publishedAt": "2026-11-07T00:00:00.000Z"
    }
  ],
  "nextCursor": "<uuid-or-null>"
}
```

- Send `nextCursor` as `cursor` to get the next updates; it is `null` on the
  last page. A cursor that no longer exists returns an empty `updates` list.
- `changes[].type` is `NEW`, `IMPROVEMENT`, or `FIX` (in the panel: Novo,
  Melhoria, Correção), in the order to show them.
- `publishedAt` is the release day at midnight UTC: show only the date,
  formatted in UTC, or it may fall on the previous day.
- An invalid `limit` or a `cursor` that is not a UUID returns `400`.

## Account and Pokémon

### Register and login

`POST /auth/register` body:

```json
{
  "username": "ash",
  "email": "ash@example.com",
  "password": "senha1234"
}
```

`POST /auth/login` accepts either username or email:

```json
{
  "username": "ash",
  "password": "senha1234"
}
```

Both successful responses contain the same shape:

```json
{
  "accessToken": "<jwt>",
  "user": {
    "id": "<uuid>",
    "username": "ash",
    "email": "ash@example.com",
    "createdAt": "<ISO date>",
    "updatedAt": "<ISO date>"
  }
}
```

Registration returns `201`; duplicate username/email returns `409`, invalid
input returns `400`. Login returns `201`; invalid credentials return `401`.
Store the access token securely and attach it to every protected request.

### Starter selection

1. Call `GET /pokemon/starters` to render the fixed starter options.
2. After selection, call `POST /users/me/starter-pokemon`:

```json
{ "pokemonId": 1 }
```

Only IDs `1`, `4`, and `7` are accepted. A user can select a starter only if
their collection is empty; selecting another starter returns `400`. The chosen
starter is also marked as captured and placed in the party. Starters arrive at
level 5.

Starter and species responses contain an `evolutions` array of directly
reachable species. For example, Bulbasaur lists Ivysaur; Ivysaur in turn lists
Venusaur. Branching evolutions such as Eevee list each possible next species.
A Pokémon evolves on its own when it reaches the level drawn for it (see
Evolutions).

### Collection, party, and Pokédex

- `GET /users/me/pokemon` returns one page of the user's Pokémon (see
  Collection pages below), including each entry's `inParty`, `partySlot`, and
  `currentHp` values.
- `GET /users/me/party` returns `{ "party": [...] }`, filtered to party members
  and ordered by `partySlot`.
- `GET /users/me/pokedex` returns an array of species and `seen`/`caught`
  booleans. Unseen species have both values `false`. Entering a `BATTLE`,
  `EVENT`, or `BOSS` node marks the encountered species as `seen`, whatever the
  battle outcome; `caught` only changes on a starter choice or successful capture.

#### Collection pages

`GET /users/me/pokemon` is paginated. Every query parameter is optional:

| Parameter | Values | Default |
|---|---|---|
| `page` | Integer from `1` | `1` |
| `pageSize` | Integer from `1` to `100` | `20` |
| `sort` | `POKEDEX_ASC`, `POKEDEX_DESC`, `RARITY_ASC`, `RARITY_DESC`, `LEVEL_ASC`, `LEVEL_DESC` (case-insensitive) | `POKEDEX_ASC` |
| `type` | One of the 18 types in English, as the API returns them (`fire`, `water`, `grass`...; case-insensitive) | All types |

- `POKEDEX_*` orders by the species' Pokédex number (`pokemonId`), `RARITY_*`
  by rarity (`ASC`: common → rare → super rare → epic → mythical → legendary),
  and `LEVEL_*` by level.
- Ties are broken by Pokédex number, then the highest level, then the oldest
  capture, so pages never overlap.
- `type` keeps the Pokémon that have that type, as their first or second type
  (`type=flying` includes Pidgey and Charizard).
- An invalid value returns `400`. A page past the last one returns an empty
  `pokemon` list with the real `total`.

```http
GET /api/users/me/pokemon?page=2&pageSize=12&sort=LEVEL_DESC&type=water
```

```json
{
  "pokemon": ["<collection items>"],
  "page": 2,
  "pageSize": 12,
  "total": 30,
  "totalPages": 3
}
```

`total` counts every Pokémon that matches `type`, and `totalPages` is
`ceil(total / pageSize)` (`0` for an empty collection). To get the whole
collection (for example to find the party or the Pokémon that can be
announced in the market), request `pageSize=100` and walk the pages, or use
`GET /users/me/party` for the party alone.

Collection item shape:

```json
{
  "id": "<user-pokemon-uuid>",
  "userId": "<user-uuid>",
  "pokemonId": 25,
  "inParty": true,
  "partySlot": 1,
  "experience": 125,
  "level": 5,
  "currentHp": 18,
  "campaignStatus": null,
  "campaignSleepTurns": null,
  "battleStats": { "hp": 18, "attack": 10, "defense": 9, "special-attack": 10, "special-defense": 10, "speed": 14 },
  "moveIds": [84, 45],
  "knownMoveIds": [84, 45],
  "moves": [
    { "id": 84, "name": "thunder-shock", "type": "electric", "power": 40, "accuracy": 100, "pp": 30, "damageClass": "special" },
    { "id": 45, "name": "growl", "type": "normal", "power": null, "accuracy": 100, "pp": 40, "damageClass": "status" }
  ],
  "knownMoves": ["<same shape as moves>"],
  "heldItemId": null,
  "heldItem": null,
  "pokemon": {
    "id": 25,
    "name": "pikachu",
    "frontSpriteUrl": "<url-or-null>",
    "backSpriteUrl": "<url-or-null>",
    "types": ["electric"],
    "stats": [],
    "isEvolution": false,
    "evolutions": [{ "id": 26, "name": "raichu" }]
  }
}
```

- `pokemon.isEvolution` is `true` for species reached by evolving (Ivysaur,
  Charizard, Raichu, Vaporeon...). It is informational: any species can join
  the party.
- `battleStats` are the Pokémon's attributes in battle at its level; **`battleStats.hp`
  is its maximum HP**. Use it instead of computing HP from `pokemon.stats`,
  which are the species' base values (the same for every Pokémon of that
  species).
- `campaignStatus` is a status condition (`SLEEP`, `POISON`, `TOXIC`, `BURN`,
  `PARALYSIS`, `FREEZE`) carried between campaign battles, or `null`. A `HEAL`
  node and the end of the campaign cure it.
- `moves` are the (up to four) moves it uses in battle, in order; `knownMoves`
  every move it has learned (see Moves). `heldItem` is the item it holds
  (`{ id, name, displayName, description, spriteUrl }`) or `null`.

### Moves

Moves follow **FireRed**: each species learns moves by level and by TM/HM
(learnsets from the PokéAPI, version group `firered-leafgreen`), with the
power, accuracy and PP they had in FireRed. A Pokémon uses **up to four
moves**; there are no fixed six moves any more.

- A new Pokémon (starter, capture) knows every level-up move of its species up
  to its level and uses the last four learned (as a wild one does).
- Leveling up (campaign XP, Rare Candy) teaches the moves of the levels
  crossed (including the evolved species' when it evolves). A new move takes a
  free battle slot; with four in use it is only added to `knownMoves`, and the
  turn response lists it in `learnedMoves` with `"equipped": false`.
- TMs and HMs teach their move to a compatible species (see Bag).
- Wild Pokémon and bosses use the last four moves their species learns up to
  their level.

Choose the battle moves among the learned ones:

```http
PATCH /api/users/me/pokemon/{userPokemonId}/moves
Authorization: Bearer <accessToken>
Content-Type: application/json

{ "moveIds": [84, 85, 98, 86] }
```

Returns the Pokémon in the collection shape. `400` for 0 or more than 4 moves,
repeated moves, a move it has not learned, or during a campaign battle; `404`
for a Pokémon that is not the user's.

`learnedMoves` (turn response, capture, Rare Candy, TM):

```json
{ "learnedMoves": [{ "userPokemonId": "<uuid>", "moveId": 52, "moveName": "ember", "equipped": true }] }
```

### Attributes

Attributes are set by the level, with the games' formula and no IVs, EVs or
natures: `floor(2 × base × level / 100) + 5`, and HP
`floor(2 × base × level / 100) + level + 10`. There is nothing to distribute:
leveling up raises every attribute on its own, and evolving switches to the
new species' base values at the same level. The current HP grows by the
maximum HP gained in both cases.

Pokémon cannot be added to the collection from the Pokédex. Capture is only
available after winning a campaign battle, as described in the battle flow.
Each species in collection, party, and Pokédex responses also has an
`evolutions` array with its directly reachable species (using the same species
fields as the containing Pokémon, excluding nested evolutions).

`POST /users/me/party/{userPokemonId}` also has no body. The path value is the
collection-entry `id`, not the species `pokemonId`. Only owned Pokémon may be
added; the party limit is six. An already-present Pokémon or full party returns
`400`; an entry not owned by the account returns `404`. A Pokémon announced in
the market (for sale or for trade) cannot join the party (`400`); cancel the
announcement first. Evolved Pokémon join the party like any other.

The party is locked while the user has an active (unexpired) campaign: adding or
removing party members returns `400` (reordering is still allowed) until the
campaign is completed,
abandoned, lost, or expires. Pokémon captured during a campaign go to the
collection and can join the party afterwards.

`DELETE /users/me/party/{userPokemonId}` removes a member from the active party
without releasing it from the collection. The backend sets `inParty: false`,
clears `partySlot`, and compacts remaining party slots.

`PATCH /users/me/party/{userPokemonId}/slot` changes a party member's position:

```json
{ "slot": 1 }
```

- Slots go from `1` to the party size (slots are always compact, so a party of
  four uses `1`–`4`). The Pokémon already in the target slot takes the moved
  Pokémon's old slot, so the two swap places.
- The response `200` is the whole reordered party, in the same shape as
  `GET /users/me/party` (`{ "party": [...] }`, ordered by `partySlot`), so the
  frontend can replace its list directly. Moving a Pokémon to its own slot
  changes nothing and returns the party as is.
- Reordering is allowed during an active campaign, since it does not change
  which Pokémon are in the party.
- Errors: `400` for a missing or invalid `slot` (not an integer from 1 to 6), a
  slot beyond the party size, or a Pokémon that is not in the party; `404` for
  a Pokémon that is not yours.

### Profile

`GET /users/me` returns the authenticated user's profile, including trainer
progress and coins. Password hashes are never returned.

```json
{
  "id": "<user-uuid>",
  "username": "ash",
  "email": "ash@example.com",
  "experience": 250,
  "level": 3,
  "experienceToNextLevel": 50,
  "coins": 120,
  "createdAt": "<ISO date>",
  "updatedAt": "<ISO date>"
}
```

- Trainer `experience` comes only from online battles (see Online battles).
  `level` is `floor(experience / 100) + 1`, and `experienceToNextLevel` is how
  much XP is missing for the next level. Pokémon keep their own separate
  experience and level.
- `coins` come from the campaign, are spent in the game's item shop, and change
  hands in the market (Pokémon sales and item listings). Fetch the profile again
  after a campaign victory, a purchase, or a sale to refresh the balance.

## Single-player campaign

Campaign state belongs to the authenticated user and is independent of online
rooms. The server stores the active map and progress for up to 24 hours.

### Gyms

The campaign follows the 8 gyms of Pokémon FireRed. Each campaign is played in
one gym, and only Pokémon of that gym's type appear in its battles and boss.

| Gym | Leader | City | Type | Badge | Minimum battles |
|---|---|---|---|---|---|
| 1 | Brock | Pewter City | `rock` | Boulder | 10 |
| 2 | Misty | Cerulean City | `water` | Cascade | 12 |
| 3 | Lt. Surge | Vermilion City | `electric` | Thunder | 14 |
| 4 | Erika | Celadon City | `grass` | Rainbow | 16 |
| 5 | Koga | Fuchsia City | `poison` | Soul | 18 |
| 6 | Sabrina | Saffron City | `psychic` | Marsh | 20 |
| 7 | Blaine | Cinnabar Island | `fire` | Volcano | 22 |
| 8 | Giovanni | Viridian City | `ground` | Earth | 24 |

- Gym 1 is always open. Each later gym opens once the previous gym's badge was
  earned, and a badge is earned by completing that gym's campaign with
  `POST /game/map/complete`. Cleared gyms can be played again.
- "Minimum battles" is how many battle nodes every path of that gym's map
  crosses (other node types not counted).
- `GET /game/map/gyms` returns the list for the gym selection screen:

```json
{
  "gyms": [
    {
      "number": 1,
      "leader": "Brock",
      "city": "Pewter City",
      "type": "rock",
      "badge": "Boulder",
      "minimumBattles": 10,
      "unlocked": true,
      "completed": true,
      "badgeEarnedAt": "<ISO date>"
    },
    {
      "number": 2,
      "leader": "Misty",
      "city": "Cerulean City",
      "type": "water",
      "badge": "Cascade",
      "minimumBattles": 12,
      "unlocked": true,
      "completed": false,
      "badgeEarnedAt": null
    }
  ]
}
```

### Pokémon rarity

Every species has a `rarity`: `COMMON`, `RARE`, `SUPER_RARE`, `EPIC`,
`MYTHICAL`, or `LEGENDARY` (in Portuguese: comum, raro, super raro, épico,
mítico, lendário). It appears wherever species data is returned: collection,
party, Pokédex, ranking party, encounters, battle state, and market listings
and offers.

The rarity comes from the species' total base stats: below 350 is common,
350–449 rare, 450–499 super rare, and 500 or more epic. Articuno, Zapdos,
Moltres, and Mewtwo are legendary, and Mew is mythical.

| Rarity | Capture chance | Weight in battles | Weight as boss | Appears from |
|---|---|---|---|---|
| `COMMON` | 45–60% | 55 | 10 | gym 1 |
| `RARE` | 30–45% | 28 | 25 | gym 1 |
| `SUPER_RARE` | 20–30% | 12 | 35 | gym 1 |
| `EPIC` | 10–20% | 5 | 22 | gym 4 |
| `MYTHICAL` | 3–7% | boss only | 5 | gym 4 |
| `LEGENDARY` | 1–5% | boss only | 3 | gym 4 |

- Each encounter first draws a rarity by weight, among the rarities that have
  species in that gym, then a species of that rarity.
- Mythical and legendary Pokémon only appear as the boss, but most bosses are
  not of a high rarity.
- Since Zapdos is in gym 3 and Articuno has no gym type, neither appears in the
  campaign today; Mewtwo and Mew can be Sabrina's boss and Moltres Blaine's.

Campaign lifecycle routes (all require the authenticated user's token):

| Method | Route | Response |
|---|---|---|
| `POST` | `/api/game/map/complete` | `200`; records a victory after the final boss is defeated and returns its history entry with the summary |
| `POST` | `/api/game/map/abandon` | `200`; records an abandonment and returns its history entry with the summary |
| `POST` | `/api/game/map/defeat` | `200`; records a defeat when the party has no Pokémon able to battle and returns its history entry with the summary |
| `GET` | `/api/game/map/history` | `200`; returns the user's campaign history |
| `GET` | `/api/game/map/pending` | `200`; indicates whether the user has an active campaign |

1. Call `POST /game/map` with `{ "gym": 1 }` (1–8) to generate and store a new
   campaign map for that gym; without a body it starts gym 1. Every call
   generates a new map and resets any active campaign for that user. The user
   needs at least one party Pokémon; an empty party, an invalid gym, or a gym
   that is still locked returns `400`.
2. Call `GET /game/map/pending` to check whether the user has an active campaign.
   The response is `{ "hasPendingProgress": true }` or
   `{ "hasPendingProgress": false }`. Expired campaigns are not considered active.
3. Call `GET /game/map/progress` to find available nodes. Before the run starts,
   `currentNodeId` is `null` and `availableNodeIds` contains `startNodeId`.
4. Enter the start node, then use `availableNodeIds` to display valid next
   choices.
5. `GET /game/map` and `/game/map/progress` can restore the active run after a
   reload, but only until it expires 24 hours after creation.
6. When the party has no Pokémon able to battle, call `POST /game/map/defeat` to
  finish the campaign as a defeat; it returns the history entry (see below). While the party
  has no Pokémon able to battle, entering a new node returns `400`. Calling
  `defeat` while any party Pokémon still has HP also returns `400`. After the user
  defeats the final boss, call `POST /game/map/complete`, right after the capture
  or, when the victory offers none (no balls left), right after the battle: the boss
  node has no next node, so nothing else moves the campaign forward. It also returns
  the history entry and deletes the map, node progress, and active encounter or
  battle state. `complete` returns `400` while the boss battle is not over and also
  after losing it (no party Pokémon able to battle; use `defeat`). Starting a new map
  also replaces the old campaign.

Expired campaigns are unavailable and are removed from storage automatically.
If the user does not complete the run, its saved state is deleted after 24
hours, recorded in history as `EXPIRED`, and the party is restored to maximum
HP. Starting a new map over an expired campaign that was not yet removed also
records it as `EXPIRED`.

Campaign coins: each battle won in the campaign (battle or event node) gives
`10` coins (`30` for the final boss), returned as `coinsAwarded` in the turn response, and
`POST /game/map/complete` adds `100` more. Coins already earned are kept on
defeat, abandonment, or expiration.

`POST /game/map/complete` marks the active campaign as `VICTORY`, stores it in
the authenticated user's history, and awards the gym's badge (which unlocks the
next gym). `POST /game/map/abandon` marks it as
`ABANDONED`. `POST /game/map/defeat` marks it as `DEFEAT`. These routes return
`200` with the new history entry (same shape as an item of
`GET /game/map/history`, including `summary`), so the end-of-campaign screen can
show what was earned; if there is no active unexpired campaign, they return `404`.
All three restore the current party to maximum HP. Starting a new map also
restores the party and records any still-active campaign as abandoned.

`GET /game/map/history` returns the authenticated user's campaigns, newest
first. `result` is `VICTORY`, `ABANDONED`, `DEFEAT`, or `EXPIRED`. Each item
includes its result, the party snapshot taken when the map
started, the campaign `summary`, and the finish date:

```json
[
  {
    "id": "<history-uuid>",
    "mapId": "<map-uuid>",
    "gym": 1,
    "result": "VICTORY",
    "party": [
      {
        "id": "<user-pokemon-uuid>",
        "pokemonId": 1,
        "level": 1,
        "currentHp": 12,
        "pokemon": { "id": 1, "name": "bulbasaur" }
      }
    ],
    "summary": {
      "coins": 160,
      "battlesWon": 4,
      "badge": "Boulder",
      "party": [
        {
          "userPokemonId": "<user-pokemon-uuid>",
          "pokemonId": 1,
          "name": "bulbasaur",
          "frontSpriteUrl": "https://...",
          "levelBefore": 1,
          "levelAfter": 5,
          "experience": 250
        }
      ],
      "captures": [
        {
          "userPokemonId": "<user-pokemon-uuid>",
          "pokemonId": 74,
          "name": "geodude",
          "frontSpriteUrl": "https://...",
          "level": 4
        }
      ]
    },
    "startedAt": "<ISO date>",
    "finishedAt": "<ISO date>"
  }
]
```

`summary` is what the campaign earned, built when it finishes (any result,
including `EXPIRED`):

- `coins`: coins won in its battles, plus the `100` completion bonus on a victory.
- `battlesWon`: battles won (battle, event and boss nodes).
- `badge`: the gym badge earned on a victory; `null` otherwise.
- `party`: each Pokémon of the starting party snapshot, with its level when the
  campaign started (`levelBefore`), when it ended (`levelAfter`), and the
  `experience` it earned. Names and sprites are the base species.
- `captures`: Pokémon caught in this campaign that were new to the collection,
  with their capture level.

Campaigns finished before summaries existed have `summary: null`; a campaign
that was already running when they were added only counts what happened after.

The map has a `gym` field and these floors, from top to bottom:

1. Floor `0`: the `START` node.
2. Battle floors, with 2–4 `BATTLE` nodes each. A gym has `minimumBattles`
   battle floors (10 in gym 1, two more per gym: 24 in gym 8), so every path
   crosses exactly that many battles.
3. After every three battle floors, and right before the boss, a rest floor
   with 2–4 nodes: the first is always `HEAL`, the others are `EVENT`, `SHOP`,
   or `HEAL`.
4. The last floor: the `BOSS` node.

Gym 1, for example, has 16 floors: start, 10 battle floors, 4 rest floors, and
the boss. Use `x` as the horizontal percentage and floor `index` as the
vertical position. `nextNodeIds` contains the edges to draw and the only legal
next choices.

Enter a node with `POST /game/map/nodes/{nodeId}/enter`, with no body. The
first node must be `startNodeId`; subsequent nodes must connect to the current
node and may not have been visited. Invalid, disconnected, or revisited nodes
return `400`; a node outside this map returns `404`.

For `BATTLE`, `EVENT`, and `BOSS`, the response includes an encounter with
Pokémon data, its `rarity`, and the (up to four) moves it uses at its level
(`power`, `accuracy`, `pp`, `type`, and `damageClass`). Repeating the request for the current node returns the same
saved encounter. Other node types return `"encounter": null`.

- `BATTLE` and `BOSS`: a Pokémon of the gym's type.
- `EVENT` (shown to players as **"Pokémon selvagem"**; the API value stays
  `EVENT`): a Pokémon of a type no gym covers (Normal, Fighting, Bug, Flying,
  Dragon, Ice, and similar), such as Pidgey, Eevee, or Snorlax, following the
  same rarity rules as battles. It is fought and captured like any battle.
- `encounter.level` is the wild Pokémon's level, drawn when the node is entered
  and kept for the battle. Each gym has a level band in the style of FireRed,
  spread over the map from the first battle floor to the last one, and the boss
  has its own level:

  | Gym | Wild levels | Boss |
  | --- | --- | --- |
  | 1 Brock | 3–12 | 14 |
  | 2 Misty | 12–18 | 21 |
  | 3 Lt. Surge | 18–24 | 26 |
  | 4 Erika | 23–29 | 32 |
  | 5 Koga | 28–35 | 38 |
  | 6 Sabrina | 33–40 | 43 |
  | 7 Blaine | 38–45 | 48 |
  | 8 Giovanni | 43–50 | 55 |

  A party that fell behind never meets a wall: a wild Pokémon is at most 2
  levels above the party's strongest Pokémon when the node is entered, and the
  boss at most 4.

```json
{
  "mapId": "<map-uuid>",
  "node": {
    "id": "floor-1-node-0",
    "type": "BATTLE",
    "x": 33,
    "nextNodeIds": ["floor-2-node-0"]
  },
  "encounter": {
    "id": 74,
    "name": "geodude",
    "rarity": "COMMON",
    "frontSpriteUrl": "<url-or-null>",
    "backSpriteUrl": "<url-or-null>",
    "types": ["rock", "ground"],
    "stats": [],
    "level": 7,
    "moves": [
      { "id": 33, "name": "tackle", "power": 35, "accuracy": 95, "pp": 35, "type": "normal", "damageClass": "physical" },
      { "id": 111, "name": "defense-curl", "power": null, "accuracy": null, "pp": 40, "type": "normal", "damageClass": "status" },
      { "id": 300, "name": "mud-sport", "power": null, "accuracy": null, "pp": 15, "type": "ground", "damageClass": "status" }
    ]
  },
  "shop": null
}
```

Entering a `HEAL` node restores all party members' current HP to their
level-based maximum (fainted ones included) and cures their status conditions.
Fetch `GET /users/me/party` after entering to refresh HP.
Entering a `SHOP` node draws three different perks (see Shop perks); the
enter response and `GET /game/map/progress` return them in `shop`.

### Battle turn flow

After entering `BATTLE`, `EVENT`, or `BOSS`, use the returned encounter and start a
server-authoritative battle with a collection-entry ID that is currently in
the party:

```http
POST /api/game/map/battle/start
Authorization: Bearer <accessToken>
Content-Type: application/json

{ "userPokemonId": "<user-pokemon-uuid>" }
```

The response contains the active player's Pokémon and moves, plus opponent
level, HP, and moves. `GET /api/game/map/battle` returns the same saved state
after a reconnect. A fainted Pokémon may be replaced by another healthy member
of the party by calling `battle/start` again with that member's ID.

Submit a move with:

```http
POST /api/game/map/battle/turn
Authorization: Bearer <accessToken>
Content-Type: application/json

{ "moveId": 84 }
```

The move must belong to the active Pokémon and have PP remaining (with no PP on
any move, send Struggle, `moveId: 165`, which the state lists as the only
option). When `player.lockedMoveId` is set (second turn of Fly, Dig, Solar
Beam...; Petal Dance and Outrage rampages) or `player.mustRecharge` is `true`
(after Hyper Beam), the server plays the forced action whatever move is sent.
The server chooses the wild Pokémon's move and resolves the turn with the
rules in Battle rules.

On `VICTORY`, each participating Pokémon still standing receives an equal
share of `floor(baseExperience × defeatedLevel × multiplier ÷ (7 × standingParticipants))`.
The base experience is stored per species; the multiplier is `2` for every
campaign battle (the runs are short and the gym levels assume this pace), times
`1.5` for bosses. **Exp. Share** is always on in the campaign: every
other party Pokémon still standing that did not fight receives half of a
fighter's share (`floor(share / 2)`). Fainted Pokémon receive nothing. The
response's `experienceAwarded` array identifies each collection-entry ID, the
amount received, and `shared` (`true` for the Exp. Share part). XP is cumulative; all Pokémon use
the medium-fast level curve (`level³` total XP), with a level cap of 100.
Level-ups increase current HP by the increase in maximum HP. The Lucky Egg (shop perk or
held item) adds 50%; trainer, trade, and EV bonuses are not implemented.

Turn response:

```json
{
  "outcome": "ACTIVE",
  "experienceAwarded": [],
  "coinsAwarded": 0,
  "evolutions": [],
  "learnedMoves": [],
  "captureAvailable": false,
  "capturePokemonId": null,
  "turn": 1,
  "firstSide": "PLAYER",
  "events": [
    { "type": "MOVE", "side": "PLAYER", "moveId": 84, "moveName": "thunder-shock" },
    { "type": "DAMAGE", "side": "ENEMY", "amount": 12, "currentHp": 49, "source": "MOVE", "effectiveness": 2 },
    { "type": "STATUS", "side": "ENEMY", "status": "PARALYSIS" },
    { "type": "CANT_MOVE", "side": "ENEMY", "reason": "PARALYSIS" }
  ],
  "player": {
    "userPokemonId": "<user-pokemon-uuid>",
    "currentHp": 50,
    "maxHp": 61,
    "damage": 0,
    "status": null
  },
  "enemy": { "id": 25, "currentHp": 49, "maxHp": 61, "damage": 12, "status": "PARALYSIS" },
  "playerMove": { "id": 84, "name": "thunder-shock" },
  "enemyMove": null,
  "nextTurn": 2
}
```

`events` tells the whole turn in order (see Battle events); `side` is `PLAYER`
or `ENEMY`. `player.damage` / `enemy.damage` are the HP each one lost to
attacks. `playerMove` / `enemyMove` are the moves actually used, `null` when
that Pokémon could not move. The battle state (`battle/start`, `GET battle`)
also has `matchup` (see Battle rules) and, for both sides, `stats` (battle
attributes), `status`, `stages` (stat stages, e.g. `{ "attack": 2 }`) and
`confused`; each player move has `effectiveness` against the wild Pokémon
(`null` for moves that deal no damage), plus `player.lockedMoveId` and
`player.mustRecharge`.

A status condition outlasts the battle: a poisoned Pokémon is still poisoned in
the next battle (its HP keeps dropping each turn) until a `HEAL` node or the end
of the campaign. Stat stages, confusion, Leech Seed and binding end when the
battle ends or the Pokémon is switched out.

### Battle rules

Campaign and online battles follow the games (modern type chart, with Fairy,
Steel and Dark):

- **Damage**: `floor(floor(floor(2 × level / 5 + 2) × power × attack / defense) / 50) + 2`,
  using attack/defense or special attack/special defense by the move's class,
  × 1.5 same-type bonus, × type effectiveness, × 0.5 if the attacker is burned
  (physical moves), × 0.5 behind Reflect (physical) or Light Screen (special),
  × a random 85–100%. No critical hits.
- **Type effectiveness**: 0, ¼, ½, 1, 2 or 4 by the defender's types. A move
  with effectiveness 0 does nothing (`NO_EFFECT`).
- **Turn order**: priority first (Quick Attack), then speed with its stage
  (paralysis halves it); ties are random.
- **Stat stages** from −6 to +6 multiply attack, defense, special attack,
  special defense and speed by `(2 + stage) / 2` (or `2 / (2 − stage)`), and
  accuracy/evasion by `(3 + stage) / 3` (or `3 / (3 − stage)`).
- **`matchup`**: `ADVANTAGE` when the best hit of your Pokémon's own types on
  the opponent is stronger than the opponent's best on yours, `DISADVANTAGE`
  when it is weaker, `NEUTRAL` otherwise.

Status conditions:

| Status | Effect | Immune types |
|---|---|---|
| `SLEEP` | Cannot move for 1–3 turns (Rest: exactly 2) | — |
| `PARALYSIS` | 25% chance to lose the turn; speed halved | Electric (and Ground against Thunder Wave) |
| `POISON` | Loses 1/8 of max HP each turn | Poison, Steel |
| `TOXIC` | Loses n/16 each turn, n growing every turn (resets when the battle ends) | Poison, Steel |
| `BURN` | Loses 1/16 each turn; physical damage halved | Fire |
| `FREEZE` | Cannot move; 20% chance to thaw each turn, or when hit by a Fire move | Ice |

Confusion lasts 2–5 turns, with a 33% chance each turn to hit itself (40
power) instead of moving. Grass types are immune to powders (Stun Spore,
Sleep Powder) and Leech Seed. A Pokémon holds one status at a time; fainting
clears it.

Move effects. Every FireRed move has its effect: the ones below by hand, the
rest derived from the PokéAPI metadata (stat changes, status chance, flinch,
drain/recoil, multi-hit, priority). Status moves the game does not model
(Disable, Encore, Taunt, Substitute, Baton Pass, Roar...) do nothing
(`NOTHING_HAPPENED`).

- FireRed additions: Protect/Detect (blocks the opponent's move; fails if used
  the turn before), Endure (survives with 1 HP), weather (Rain Dance, Sunny
  Day, Sandstorm, Hail: 5 turns; rain ×1.5 Water / ×0.5 Fire, sun the
  opposite, Thunder never misses in rain, Solar Beam needs no charge in sun;
  sandstorm and hail hurt 1/16 per turn except Rock/Ground/Steel or Ice),
  Haze, Mist, Safeguard, Belly Drum, Curse, Yawn, Ingrain, Lock-On/Mind Reader,
  Psych Up, Refresh/Aromatherapy/Heal Bell, Counter/Mirror Coat (twice the
  physical/special damage taken this turn), Super Fang (half the HP), Endeavor,
  Flail/Reversal, Magnitude, Facade, Fake Out (first turn only), False Swipe
  (leaves 1 HP), Focus Punch (fails if hit first), Swagger/Flatter.

- Sleep: Sing, Hypnosis, Sleep Powder, Lovely Kiss. Paralysis: Thunder Wave,
  Stun Spore, Glare. Bad poison: Toxic. Confusion: Confuse Ray.
- Stat changes: Swords Dance (+2 attack), Agility (+2 speed), Harden and
  Withdraw (+1 defense), Barrier (+2 defense), Amnesia (+2 special defense),
  Screech (−2 defense), String Shot (−2 speed).
- Healing: Recover and Soft-Boiled (half of max HP), Rest (full HP and sleep).
- Leech Seed (1/8 per turn to the user), Reflect and Light Screen (5 turns).
- Fixed damage: Seismic Toss and Night Shade (the user's level), Dragon Rage
  (40), Psywave (50–150% of the level). One-hit KO: Guillotine and Fissure
  (fail against a higher level; accuracy 30 + level difference).
- Metronome (random move), Transform (copies types, stats, stat stages and
  moves with 5 PP), Splash and Teleport (nothing happens).
- Side effects of attacks: burn (Ember, Flamethrower, Fire Punch, Fire Blast
  10%), freeze (Ice Beam, Ice Punch, Blizzard 10%), paralysis (Thunder Shock,
  Thunderbolt, Thunder Punch 10%; Thunder, Body Slam, Lick 30%), poison
  (Poison Sting 30%, Twineedle 20%, Smog 40%, Sludge 30%), Tri Attack (20%
  burn, freeze or paralysis), confusion (Confusion, Psybeam 10%; Dizzy Punch
  20%), flinch (Bite, Headbutt, Stomp, Rock Slide, Low Kick, Sky Attack 30%;
  Bone Club 10%), stat drops (Acid, Psychic −1 special defense; Bubble, Bubble
  Beam −1 speed; Aurora Beam −1 attack, all 10%).
- Multi-hit: Double Kick, Twineedle, Bonemerang (2); Fury Attack, Pin Missile
  (2–5). Drain half the damage: Absorb, Mega Drain, Leech Life, Dream Eater
  (only on a sleeping target). Recoil: Take Down and Submission (¼), Double-Edge
  (⅓). Explosion knocks the user out.
- Two-turn: Solar Beam, Skull Bash (+1 defense on the first turn), Sky Attack;
  Fly and Dig also dodge attacks on the first turn. Hyper Beam needs a recharge
  turn unless it knocked the target out. Petal Dance and Outrage repeat for 2–3
  turns and then confuse the user. Bind, Wrap and Fire Spin trap for 4–5
  turns, 1/8 of max HP each. High Jump Kick hurts the user (half its HP) when
  it misses. Struggle: 50 power, typeless, the user loses ¼ of its max HP.

### Battle events

Each event has `type` and `side` (campaign: `PLAYER`/`ENEMY`; online: `userId`
of the trainer it happened to):

| `type` | Extra fields | Meaning |
|---|---|---|
| `MOVE` | `moveId`, `moveName` | The Pokémon used a move. |
| `METRONOME` | `moveId`, `moveName` | Metronome called this move. |
| `DAMAGE` | `amount`, `currentHp`, `source`, `effectiveness?`, `hits?` | HP lost. `source`: `MOVE`, `RECOIL`, `CONFUSION`, `POISON`, `BURN`, `LEECH_SEED`, `TRAP`, `CRASH`. |
| `HEAL` | `amount`, `currentHp`, `source?` | HP recovered (Recover, Rest, drain, Leech Seed). `source`: `LEFTOVERS`, `INGRAIN`, `SHELL_BELL`, `ITEM`. |
| `MISS` | — | The move missed. |
| `NO_EFFECT` | — | The target is immune (`side` is the target). |
| `FAILED` | — | The move failed (already has a status, full HP, already active...). |
| `CANT_MOVE` | `reason` | `SLEEP`, `FREEZE`, `PARALYSIS`, `FLINCH`, `RECHARGE` or `CONFUSION` (hit itself). |
| `STATUS` | `status` | A status condition started. |
| `STATUS_CURED` | `status` | Woke up or thawed. |
| `CONFUSED` / `CONFUSION_ENDED` | — | Became (or is still) confused / snapped out of it. |
| `STAT_CHANGE` | `stat`, `change`, `stage` | `change` 0 means it could not go further. |
| `CHARGING` | `moveId`, `moveName` | First turn of a two-turn move. |
| `LEECH_SEED`, `TRAPPED` | — | Seeded / trapped by a binding move. |
| `SCREEN` | `screen` | `REFLECT` or `LIGHT_SCREEN` went up. |
| `TRANSFORM` | `into` | Transformed into the target. |
| `NOTHING_HAPPENED` | — | Splash, Teleport and the status moves the game does not model. |
| `PROTECTED` | — | Protect/Detect blocked the move (`side` is the protected one). |
| `ENDURED` | — | Endure kept it at 1 HP. |
| `FOCUS_BAND` | — | The Focus Band (shop perk or held) kept it at 1 HP. |
| `QUICK_CLAW` | — | The Quick Claw let it move first. |
| `WEATHER` | `weather`, `ended` | `RAIN`, `SUN`, `SANDSTORM` or `HAIL` started (`ended: false`) or ended. No `side`. |
| `HAZE` | — | Every stat change was reset. No `side`. |
| `SIDE_CONDITION` | `condition` | `MIST` or `SAFEGUARD` went up, or blocked a stat drop/status. |
| `DROWSY` | — | Yawn: it falls asleep at the end of the next turn. |
| `LOCK_ON` | — | The next move cannot miss. |
| `ITEM` | `itemName`, `displayName`, `targetName` | The trainer used an item (campaign, `side` `PLAYER`). |
| `PP_RESTORED` | `moveId`, `amount` | Ether/Elixir restored PP. |
| `FAINT` | — | Fainted. |

`DAMAGE.source` can also be `WEATHER` (sandstorm/hail) or `CURSE`.

`outcome` can be `ACTIVE`, `PLAYER_FAINTED`, `VICTORY`, or `DEFEAT`. When all
party Pokémon faint, the encounter ends in defeat. Victory clears the encounter
so the player can continue to the next map node. Defeat also clears the
encounter, but the campaign cannot advance while the party has no Pokémon able
to battle; call `POST /game/map/defeat` to finish it. Defeating the
opponent awards experience and coins immediately; defeat and other turn
outcomes return an empty `experienceAwarded` array and `coinsAwarded: 0`. No capture is attempted automatically.
`evolutions` lists the Pokémon that evolved with the victory's XP (empty
otherwise); see Evolutions.

**Balls:** each campaign starts with `2` Poké Balls and the shop perks give
more; the balls in the trainer's **bag** (bought at the market) count too.
`GET /game/map/progress` returns `pokeBalls`, `greatBalls`, `ultraBalls` and
`masterBalls` (campaign + bag), and every capture attempt spends the ball
thrown (the campaign's first, then the bag's), caught or not. Choose it with the
optional body `{ "ball": "POKE_BALL" | "GREAT_BALL" | "ULTRA_BALL" | "MASTER_BALL" }`
(no body = Poké Ball):

- `POKE_BALL`: the chance drawn in the rarity window.
- `GREAT_BALL`: that chance + 15 points (up to 100).
- `ULTRA_BALL`: that chance + 30 points (up to 100; only from the bag).
- `MASTER_BALL`: always catches, but not mythical or legendary Pokémon (`400`).

With no ball of any kind left, a victory offers no capture
(`captureAvailable: false`). Throwing a ball you do not have returns `400`
("Você não tem Poké Bolas", "Grandes Bolas", "Ultra Bolas" or "Bolas Mestras").

**Items in battle:** instead of a move, the player can use an item from the bag;
it goes before any move and the wild Pokémon still attacks:

```http
POST /api/game/map/battle/item
Authorization: Bearer <accessToken>
Content-Type: application/json

{ "itemId": 17, "userPokemonId": "<optional party uuid>", "moveId": 33 }
```

- Without `userPokemonId` it goes to the Pokémon fighting: remédios (HP,
  status, confusion with Full Heal/Full Restore), Ethers/Elixirs (`moveId` for
  Ether and Max Ether) and X items (+1 stage until it leaves).
- With another party Pokémon: remédios only, Revive and Max Revive included.
- The response is a turn response (`events` start with `ITEM`). `400` for an
  item not in the bag, a ball or held item, an item with no effect now, or a
  Pokémon locked into a move; the item is only spent when the turn is saved.

After a victory with Poké Balls left, the response sets `captureAvailable` to
`true` and provides `capturePokemonId`. The option is also restored by
`GET /game/map/progress` (with `captureLevel`, the level of the Pokémon on
offer), so the frontend can offer it after reconnecting. To
attempt capture, call `POST /game/map/battle/capture` with the optional body
`{ "ball": ... }` (see Balls; no body = Poké Ball). The chance
is drawn at random on each attempt, inside the window of the species' rarity
(see Pokémon rarity), and returned with the result, together with the balls
left (`pokeBalls`, `greatBalls`, `ultraBalls`, `masterBalls`). The attempt resolves only once:

```json
{
  "outcome": "CAPTURED",
  "item": "POKE_BALL",
  "rarity": "RARE",
  "chance": 38,
  "pokemon": { "userPokemonId": "<uuid>", "pokemonId": 95, "level": 6 },
  "alreadyOwned": false,
  "evolutions": [],
  "pokeBalls": 1,
  "greatBalls": 0,
  "ultraBalls": 0,
  "masterBalls": 0
}
```

`outcome` is `CAPTURED` or `FAILED` (then `pokemon` is `null`). A successful
capture always adds a new Pokémon to the collection, not the party, even when
the trainer already has that species: trainers may hold several Pokémon of the
same species. `alreadyOwned` is `true` when the trainer already had one, so the
frontend can say "another one" joined the collection. A Pokémon captured at or
past its drawn evolution levels arrives already evolved: `pokemon.pokemonId` is
then the evolved species and `evolutions` lists the steps.
The player may decline by proceeding to a next map node; doing so clears the
pending capture. A failed attempt marks the species as seen; a species not
previously caught remains uncaught.

Example victory reward:

```json
{
  "outcome": "VICTORY",
  "captureAvailable": true,
  "capturePokemonId": 25,
  "experienceAwarded": [
    { "userPokemonId": "<user-pokemon-uuid>", "amount": 35, "shared": false },
    { "userPokemonId": "<bench-pokemon-uuid>", "amount": 17, "shared": true }
  ]
}
```

Trainer XP and level come only from online battles (see Profile); the
campaign gives Pokémon experience and coins.

### Shop perks

Each `SHOP` node offers **three different perks**, drawn when the player enters
it (the Master Ball comes up less often). The player takes **one, for free**, or
moves on without taking any; leaving the node closes the offer. Perks that last
until the end of the campaign are not offered again once taken.

```json
{ "shop": { "options": ["POKE_BALLS", "LUCKY_EGG", "RARE_CANDY"], "chosen": null } }
```

| Perk | Effect |
|---|---|
| `POKE_BALLS` | +2 Poké Balls |
| `GREAT_BALL` | +1 Great Ball (+15 points of capture chance) |
| `MASTER_BALL` | +1 Master Ball (always catches; not mythical or legendary) |
| `FULL_RESTORE` | Restores HP and status of the whole party now |
| `REVIVE` | Fainted party Pokémon come back with half of their maximum HP |
| `RARE_CANDY` | +2 levels for one party Pokémon (may evolve it); needs `userPokemonId` |
| `LUCKY_EGG` | +50% XP in every victory until the campaign ends |
| `AMULET_COIN` | Double coins from battles until the campaign ends (not the completion bonus) |
| `LEFTOVERS` | The player's Pokémon heals 1/16 of its maximum HP at the end of every turn |
| `FOCUS_BAND` | Once per battle, a move that would knock the player's Pokémon out leaves it at 1 HP |
| `PROTEIN` | Every Pokémon entering a battle starts with +1 Attack and +1 Special Attack stage |
| `RARE_INCENSE` | The next 3 wild encounters favor the rarer species (stacks) |

```http
POST /api/game/map/shop/choose
Authorization: Bearer <accessToken>
Content-Type: application/json

{ "perk": "RARE_CANDY", "userPokemonId": "<party-pokemon-uuid>" }
```

The response `200` has the perk, the balls left (`pokeBalls`, `greatBalls`,
`ultraBalls`, `masterBalls`: campaign + bag), the lasting `perks`, and
`evolutions` and `learnedMoves` (from a Rare Candy):

```json
{
  "perk": "RARE_CANDY",
  "pokeBalls": 2,
  "greatBalls": 0,
  "ultraBalls": 0,
  "masterBalls": 0,
  "perks": { "luckyEgg": true, "rareIncenseEncounters": 2 },
  "evolutions": [],
  "learnedMoves": []
}
```

`perks` (also in `GET /game/map/progress`) has `luckyEgg`, `amuletCoin`,
`leftovers`, `focusBand`, `protein` (`true` when owned) and
`rareIncenseEncounters` (encounters still boosted). Errors: `400` when there is
no open shop on the current node, a perk was already taken there, the perk was
not offered, or the Rare Candy has no party Pokémon (or it is level 100); `404`
for a Pokémon that is not in the party.

In battle, the Leftovers heal appears as a `HEAL` event with
`"source": "LEFTOVERS"`, and the Focus Band as a `FOCUS_BAND` event right after
the hit it softened.

### Evolutions

Pokémon do not evolve during battles. Each Pokémon draws two levels when it is
created (starter, capture), kept on the server and never sent to the client, so
evolving is a surprise: its **first evolution** happens at a level from
15 to 25, its **second** at a level from 26 to 50. Reaching the drawn level is
mandatory, and only the next stage is reached in each window: a base Pokémon
becomes its first form in 15–25 and its second form in 26–50. Species with a
single evolution only use the first window.

**Evolutions by stone** never happen by level: Pikachu (Thunder Stone),
Nidorina, Nidorino, Clefairy, Jigglypuff (Moon Stone), Vulpix, Growlithe (Fire
Stone), Gloom, Weepinbell, Exeggcute (Leaf Stone), Poliwhirl, Shellder, Staryu
(Water Stone) and Eevee (Water → Vaporeon, Thunder → Jolteon, Fire → Flareon)
evolve when the trainer uses the stone on them (see Bag). The stone evolution
keeps the level and the moves.

- Evolving happens when a campaign victory's XP reaches the drawn level (a
  large jump may go through both stages at once). The Pokémon keeps its level
  and takes the new species' attributes and types (it keeps its moves and learns
  the new species' moves from then on); its current HP
  grows by the maximum HP gained. The new species is marked as caught in the
  Pokédex.
- The turn response of that victory lists them in `evolutions`:

```json
{
  "evolutions": [
    {
      "userPokemonId": "<uuid>",
      "level": 18,
      "from": { "id": 4, "name": "charmander", "frontSpriteUrl": "...", "backSpriteUrl": "...", "types": ["fire"] },
      "to": { "id": 5, "name": "charmeleon", "frontSpriteUrl": "...", "backSpriteUrl": "...", "types": ["fire"] }
    }
  ]
}
```

- A capture past the drawn levels arrives evolved (see the capture response).
- Online battles give no XP to Pokémon, so they never evolve there.
- The evolution is permanent: the collection entry's `pokemonId` changes.
  Evolved Pokémon can join the party, be sold and be traded like any other.

## Online rooms and Socket.IO

### Room lifecycle

A room holds a match between two players and moves through these statuses:

| Status | Meaning | How it is reached |
|---|---|---|
| `WAITING` | Only the host is in the room | `POST /rooms` |
| `IN_PROGRESS` | Both players are in; the match can be played | The second player emits `room:join`, or both players accepted a rematch |
| `FINISHED` | The match has a winner | Last Pokémon fainted, `room:forfeit`, or `room:leave` during the match |

A finished room goes back to `IN_PROGRESS` when both players ask for a rematch
(see Rematch), so the same two players can play several matches in a row.

A room is deleted when its last member leaves; its code can then be reused by a
new room.

### Creating and joining

Create a room with authenticated `POST /rooms`, no body. The creator becomes
host in slot 1. The response includes a six-digit `code`, initial `WAITING`
status, and the host member. `GET /rooms/{roomCode}` returns room state to
members only (a user who left gets `404`).

Connect to the Socket.IO namespace `/rooms` on the backend origin (for example
`http://localhost:3000/rooms`) with the token in the Socket.IO auth payload:

```typescript
const socket = io('http://localhost:3000/rooms', {
  auth: { token: accessToken },
});
```

Both players, the host included, then emit `room:join` with the code:

```typescript
socket.emit('room:join', { code: '123456' });
```

The second authenticated user fills slot 2 and the room becomes `IN_PROGRESS`.
A third user is rejected. Membership persists after a disconnect, so a member
can reconnect with the same token and emit `room:join` again; another user
cannot take their slot. Rooms are separate from the single-player campaign.

### Socket events

Every client event payload includes the room `code` (six digits).

Client → server:

| Event | Payload | Effect |
|---|---|---|
| `room:join` | `{ "code": "123456" }` | Enter (or re-enter) the room. |
| `room:forfeit` | `{ "code": "123456" }` | Give up the match and stay in the room; the opponent wins. |
| `room:leave` | `{ "code": "123456" }` | Leave the room. During a match it also counts as giving up. |
| `room:rematch` | `{ "code": "123456" }` | Ask for (or accept) a rematch in a `FINISHED` room. |
| `room:rematch-cancel` | `{ "code": "123456" }` | Withdraw your rematch request, or decline the opponent's. |
| `battle:select-pokemon` | `{ "code": "123456", "userPokemonId": "<uuid>" }` | Choose the lead Pokémon, or the replacement after a faint. The first selection in a room starts the battle. |
| `battle:move` | `{ "code": "123456", "moveId": 84 }` | Choose this turn's move. It cannot be changed once sent. |
| `battle:get` | `{ "code": "123456" }` | Ask for the current battle state (only the requester receives it). |

Server → client:

| Event | Sent to | Payload |
|---|---|---|
| `room:joined` | The user who joined | Room payload (below) |
| `room:player-joined` | The other member, when slot 2 joins | Room payload with `status: "IN_PROGRESS"` |
| `room:forfeited` | Both members | `{ "code", "status": "FINISHED", "winnerUserId", "forfeitedBy", "winnerExperience", "loserExperience" }` |
| `room:finished` | Both members, when a move knocks out the last Pokémon | `{ "code", "status": "FINISHED", "winnerUserId", "endReason": "KNOCKOUT", "winnerExperience", "loserExperience" }` |
| `room:rematch-requested` | Both members | `{ "code", "rematchRequestedBy": ["<user-uuid>"] }` |
| `room:rematch-cancelled` | Both members | `{ "code", "rematchRequestedBy": [], "cancelledBy": "<user-uuid>" }` |
| `room:rematch-started` | Both members | Room payload with `status: "IN_PROGRESS"` |
| `room:left` | The user who left (all of their connected tabs) | `{ "code": "123456" }` |
| `room:player-left` | The member who stays | Room payload with the remaining member and current status |
| `room:error` | The sender only | `{ "code", "message" }` |
| `battle:state` | Each member, with their own view | Battle view (see Online battles) |
| `battle:error` | The sender only | `{ "code", "message" }` |

Room payload:

```json
{
  "roomId": "<uuid>",
  "code": "123456",
  "status": "WAITING",
  "members": [{ "id": "<user-uuid>", "username": "ash", "slot": 1 }],
  "rematchRequestedBy": []
}
```

`rematchRequestedBy` lists who already asked for a rematch in a `FINISHED`
room, so a member who reconnects can restore the rematch prompt.
`GET /rooms/{roomCode}` returns the same field.

### Giving up and leaving

`room:forfeit` and `room:leave` work at any point of the match, including
before either player chooses a Pokémon.

- **Giving up (`room:forfeit`)**: only allowed while the room is
  `IN_PROGRESS`. The opponent wins, the room becomes `FINISHED`, and both
  members receive `room:forfeited`. If the battle had already started, both
  also receive the final `battle:state` with `status: "FINISHED"`. The player
  who gave up stays in the room and can still read the result.
- **Leaving (`room:leave`)**: removes the user from the room and stops room
  events for all of their tabs; they receive `room:left`.
  - In a `WAITING` room (host alone), the room is closed and deleted.
  - In an `IN_PROGRESS` room, leaving first counts as giving up: both members
    receive `room:forfeited` (and the final `battle:state` if the battle
    started). The member who stays then receives `room:player-left`.
  - In a `FINISHED` room, the user just leaves; the remaining member receives
    `room:player-left`. When the last member leaves, the room is deleted.
- After leaving, the user can no longer re-enter that room: `room:join` returns
  `ROOM_UNAVAILABLE` for a finished room and `ROOM_NOT_FOUND` for a deleted one.

Typical frontend handling: on `room:forfeited` or `room:finished`, set the
room status to `FINISHED` and show the result using `winnerUserId`; on
`room:left`, navigate away from the room screen; on `room:player-left`, tell
the remaining player that the opponent left.

A match that ends by knockout finishes the room just like giving up: the room
becomes `FINISHED`, `room:forfeit` is refused, and `room:leave` no longer
counts as giving up. Besides the final `battle:state` (`status: "FINISHED"`),
both members receive `room:finished`. The client must stop treating the room
as `IN_PROGRESS` at that point; otherwise it keeps offering "give up" and
warns that leaving counts as giving up, when the match is already over.

### Rematch

After a match ends (`FINISHED`), either player may ask for a rematch while both
are still in the room:

1. A player emits `room:rematch`. Both members receive
   `room:rematch-requested` with `rematchRequestedBy` (the players who asked).
   Asking again changes nothing.
2. The other player accepts by also emitting `room:rematch`. The room goes
   back to `IN_PROGRESS` with no battle and both members receive
   `room:rematch-started` (room payload). The previous match stays recorded in
   `GET /ranking/{userId}/matches`, and its trainer XP was already granted.
3. The new battle starts as the first one did: each player emits
   `battle:select-pokemon` with their lead. Parties are copied again at that
   moment, at full HP (changes made to the party between matches count). Clear
   the previous battle view on `room:rematch-started`; `battle:get` answers
   with a `battle:error` until the first Pokémon is chosen.

`room:rematch-cancel` withdraws your own request or declines the opponent's:
the requests are cleared and both members receive `room:rematch-cancelled`
with `cancelledBy`. Either player may ask again later. If a player leaves the
room, any request is dropped and no rematch is possible anymore (create a new
room instead).

Errors go to the sender only, on `room:error`: `BAD_REQUEST` when the match is
not finished yet or the opponent left, `NOT_FOUND` for a room you are not in,
plus `UNAUTHORIZED` and `VALIDATION_ERROR`.

`room:error` codes:

- from `room:join`: `UNAUTHORIZED`, `ROOM_NOT_FOUND`, `ROOM_FULL`,
  `ROOM_UNAVAILABLE`;
- from `room:rematch` and `room:rematch-cancel`: see Rematch;
- from `room:forfeit` and `room:leave`: `UNAUTHORIZED`, `VALIDATION_ERROR`,
  `BAD_REQUEST` (giving up in a room that is `WAITING` or already `FINISHED`),
  `NOT_FOUND` (room you are not in), `CONFLICT`, `INTERNAL_ERROR`.

### Online battles

Once both players are in the room (`IN_PROGRESS`), they battle over the same
`rooms` socket. Battles use the campaign rules (see Battle rules) and each
Pokémon's chosen moves (up to four) and held item: moves per
Pokémon, PP, priority and speed, type effectiveness, status conditions, stat
stages and move effects, and a fainted Pokémon is replaced by another party
member that can still battle. The faster Pokémon acts first; if it knocks out
the opponent, the slower one does not act but its chosen move still spends PP.
Each Pokémon enters with its battle attributes at its level.
If both last Pokémon faint in the same turn, the one that fainted first loses
(Explosion's user faints first).

Differences from the campaign: each player's current party is copied when the
battle starts and every Pokémon starts at full HP; online damage never changes
the stored `currentHp`; Pokémon gain no experience and there is no capture.
Instead, the trainers gain trainer XP:

| How the match ended | Winner | Loser |
|---|---|---|
| Knockout (the loser ran out of Pokémon) | 50 XP | 15 XP |
| The loser gave up or left, after at least one turn | 50 XP | 0 XP |
| Decided before any turn was played | 0 XP | 0 XP |

Every finished match is stored and appears in
`GET /ranking/{userId}/matches` for both trainers. In `battle:state`,
`you.experienceGained` shows the XP you received once the match is
`FINISHED` (`null` before that). Both players choose their move for the turn, and the turn resolves
when the second move arrives.

Flow:

1. Each player emits `battle:select-pokemon` with a party Pokémon. Until both
   have chosen, `status` is `SELECTING`.
2. Each player emits `battle:move`. The turn resolves when the second move
   arrives, and both receive `battle:state` with `lastTurn`.
3. If a Pokémon faints and its owner still has Pokémon able to battle, that
   player's `you.needsPokemonSelection` becomes `true`; they emit
   `battle:select-pokemon` again before anyone can move.
4. The match ends when a player has no Pokémon able to battle, gives up, or
   leaves.

After each accepted action, both members receive `battle:state` with their own
view. A member who rejoins with `room:join` also receives it if the battle has
started.

```json
{
  "roomCode": "123456",
  "status": "ACTIVE",
  "turn": 3,
  "winnerUserId": null,
  "you": {
    "userId": "<user-uuid>",
    "experienceGained": null,
    "needsPokemonSelection": false,
    "moveSubmitted": false,
    "active": {
      "userPokemonId": "<uuid>", "pokemonId": 25, "name": "pikachu",
      "frontSpriteUrl": "...", "backSpriteUrl": "...",
      "level": 5, "currentHp": 14, "maxHp": 21,
      "types": ["electric"], "stats": [],
      "moves": [{ "id": 84, "name": "thunder-shock", "power": 40, "accuracy": 100, "pp": 30, "type": "electric", "damageClass": "special", "ppRemaining": 28 }]
    },
    "team": [{ "userPokemonId": "<uuid>", "pokemonId": 25, "name": "pikachu", "level": 5, "currentHp": 14, "maxHp": 21 }]
  },
  "opponent": {
    "userId": "<user-uuid>",
    "needsPokemonSelection": false,
    "moveSubmitted": true,
    "active": { "userPokemonId": "<uuid>", "pokemonId": 2, "name": "ivysaur", "level": 5, "currentHp": 23, "maxHp": 23, "types": ["grass", "poison"] },
    "pokemonAbleToBattle": 2,
    "teamSize": 3
  },
  "lastTurn": {
    "turn": 2,
    "firstUserId": "<user-uuid>",
    "actions": [
      { "userId": "<user-uuid>", "userPokemonId": "<uuid>", "move": { "id": 84, "name": "thunder-shock" }, "damage": 7, "targetCurrentHp": 9 },
      { "userId": "<user-uuid>", "userPokemonId": "<uuid>", "move": { "id": 33, "name": "tackle" }, "damage": 5, "targetCurrentHp": 14 }
    ]
  }
}
```

- `status` is `SELECTING` while either player needs to choose a Pokémon,
  `ACTIVE` while moves are being chosen, and `FINISHED` once there is a winner.
  The opponent's moves and bench are not revealed.
- `lastTurn.actions` lists only the attacks that happened, in order.
- When a player's last Pokémon faints, or a player gives up or leaves,
  `winnerUserId` is set and the room status becomes `FINISHED` (announced with
  `room:finished` or `room:forfeited`); further battle events are rejected
  until a rematch starts.

Rejected battle actions emit `battle:error` to the sender only, with `code`
`UNAUTHORIZED`, `VALIDATION_ERROR`, `BAD_REQUEST` (rule violation, such as no PP
left, or choosing before both Pokémon are in), `NOT_FOUND` (room you are not in,
Pokémon not in your party), `CONFLICT`, or `INTERNAL_ERROR`, plus a `message`.

There is no turn timer. With no PP left on any move, the only move listed is
Struggle (`moveId: 165`). When `you.active.lockedMoveId` is set or
`you.active.mustRecharge` is `true`, any `battle:move` plays the forced action.

Besides the fields above, the battle view has `you.matchup` (see Battle rules;
`null` while a Pokémon is missing); `status` on every Pokémon in `you.team`,
`you.active` and `opponent.active`; `stages` and `confused` on both active
Pokémon; `you.active.stats` (battle attributes), `lockedMoveId`,
`mustRecharge`; and `effectiveness` on each of your moves against the
opponent's active Pokémon. `lastTurn.events` lists the turn's events (see
Battle events) with `userId` naming the trainer each one happened to;
`lastTurn.actions` keeps only the attacks that dealt damage, for animations.

## Market

The market has two tabs between trainers: **Sales** (buy and sell Pokémon for
coins) and **Trades** (swap Pokémon for Pokémon), plus the **item shop** of the
game and the **item listings** between trainers (see Items market). The backend
does not sell Pokémon itself: everything on the Pokémon tabs belongs to a
trainer, and a Pokémon that is sold or traded leaves its previous owner's
collection for good (with its held item and moves). All routes require the
Bearer token.

Shared rules:

- A trainer may hold several Pokémon of the same species; buying or receiving a
  species you already own is allowed.
- A Pokémon can be on the market once at a time (one open sale listing or one
  open trade offer), must be outside the party to be announced, and cannot
  join the party while announced (`400`; cancel the announcement first).
- A Pokémon bought or received keeps its level and experience, goes to the new
  owner's collection (`inParty: false`), and is marked as caught in their
  Pokédex.

### Sales tab

Coins are earned in the campaign. When a sale completes, the price moves from
the buyer to the seller and the Pokémon moves from the seller to the buyer.

Sale listing object:

```json
{
  "id": "<listing-uuid>",
  "status": "OPEN",
  "price": 150,
  "seller": { "id": "<user-uuid>", "username": "misty" },
  "pokemon": {
    "userPokemonId": "<user-pokemon-uuid>",
    "pokemonId": 120,
    "name": "staryu",
    "frontSpriteUrl": "...",
    "backSpriteUrl": "...",
    "types": ["water"],
    "level": 8
  },
  "buyer": null,
  "createdAt": "<ISO date>",
  "soldAt": null
}
```

`status` is `OPEN`, `SOLD`, or `CANCELLED`.

| Route | Body | Result |
|---|---|---|
| `GET /market/sales` | — | `{ "coins": 300, "listings": [...] }`: the user's balance and up to 50 open listings from other trainers, newest first. Each listing also has `canBuy`. |
| `GET /market/sales/mine` | — | `{ "listings": [...] }`: up to 50 listings the user created or bought, any status, newest first. |
| `POST /market/sales` | `{ "userPokemonId": "<uuid>", "price": 150 }` | `201` with the new listing. |
| `POST /market/sales/{listingId}/buy` | — | `200` with `{ "coins", "listing", "pokemon" }`: the buyer's new balance, the sold listing, and the bought Pokémon. |
| `DELETE /market/sales/{listingId}` | — | `200` with the cancelled listing. |

Rules:

- **Selling**: `price` is an integer from `1` to `100000`. A trainer may sell or
  trade as many Pokémon as they want, of any species; the only refusal is the
  only Pokémon they own (`400`). This is checked again when someone buys or
  accepts a trade: if the seller or the offer's owner has only that Pokémon left,
  the response is `409`, and the accepter cannot give away their only Pokémon
  (`400`).
- **Buying**: you need at least `price` coins and cannot buy your own listing.
  `canBuy` in `GET /market/sales` already checks the coins, so the frontend
  can disable the button.
- **Cancelling**: only the seller can cancel, and only while `OPEN`.

Errors:

- `400`: invalid body or price, a Pokémon in the party or already on the
  market, the seller's last Pokémon, not enough coins, or buying your own
  listing.
- `404`: unknown listing, or a Pokémon that is not yours (cancelling someone
  else's listing also returns `404`).
- `409`: the listing is no longer available (already sold or cancelled, or the
  Pokémon left the seller). Refresh the list.

### Trades tab

A trade offer says "I give this Pokémon of mine, and I want a Pokémon of this
species in return". Another trainer who has that species accepts, and the two
Pokémon swap owners, keeping their level and experience. Coins are never
involved in trades.

Offer object:

```json
{
  "id": "<offer-uuid>",
  "status": "OPEN",
  "owner": { "id": "<user-uuid>", "username": "misty" },
  "offeredPokemon": {
    "userPokemonId": "<user-pokemon-uuid>",
    "pokemonId": 120,
    "name": "staryu",
    "frontSpriteUrl": "...",
    "backSpriteUrl": "...",
    "types": ["water"],
    "level": 8
  },
  "requestedPokemon": {
    "pokemonId": 25,
    "name": "pikachu",
    "frontSpriteUrl": "...",
    "backSpriteUrl": "...",
    "types": ["electric"]
  },
  "acceptedBy": null,
  "createdAt": "<ISO date>",
  "completedAt": null
}
```

`status` is `OPEN`, `COMPLETED`, or `CANCELLED`.

| Route | Body | Result |
|---|---|---|
| `GET /market/trades` | — | `{ "offers": [...] }`: up to 50 open offers from other trainers, newest first. Each offer also has `canAccept`. |
| `GET /market/trades/mine` | — | `{ "offers": [...] }`: up to 50 offers the user created or accepted, any status, newest first. |
| `POST /market/trades` | `{ "userPokemonId": "<uuid>", "requestedPokemonId": 25 }` | `201` with the new offer. |
| `POST /market/trades/{offerId}/accept` | `{}` or `{ "userPokemonId": "<uuid>" }` | `200` with `{ "offer", "receivedPokemon" }`. |
| `DELETE /market/trades/{offerId}` | — | `200` with the cancelled offer. |

Rules:

- **Announcing**: the Pokémon must be yours, outside the party, and not already
  on the market. Any species can be requested, including one you already own.
- **Accepting**: you need a Pokémon of the requested species outside your
  party and not announced on the market (owning the offered species does not
  matter). `canAccept` in `GET /market/trades` already checks this, so the
  frontend can disable the button. Since you may have several of the requested
  species, send `userPokemonId` (body `{ "userPokemonId": "<uuid>" }`) to choose
  which one to give. Without it, the server gives the highest-level one that is
  outside the party and the market. A chosen Pokémon in the party or on the
  market returns `400`.
- **Cancelling**: only the owner can cancel, and only while `OPEN`.

Errors:

- `400`: invalid body, a Pokémon in the party or already on the market,
  accepting your own offer, not having the requested species outside the
  party and the market, or selling or offering the only Pokémon you own.
- `404`: unknown offer or species, or a Pokémon that is not yours (cancelling
  someone else's offer also returns `404`).
- `409`: the offer is no longer available (already accepted or cancelled, the
  offered Pokémon left the market, or it is now the only Pokémon of its owner).
  Refresh the list.

### Items market

**Game shop** (`GET /market/shop`): every item of the game at a fixed price,
the stronger ones much dearer (Potion 15, Full Restore 250, Ultra Ball 150,
Master Ball 5000, TMs 215–2450 by power...). It never runs out.

```json
{
  "coins": 230,
  "items": [
    {
      "id": 17,
      "name": "potion",
      "displayName": "Poção",
      "category": "MEDICINE",
      "price": 15,
      "description": "Recupera 20 de HP.",
      "spriteUrl": "<url>",
      "effect": { "kind": "HEAL_HP", "amount": 20 },
      "canBuy": true
    }
  ]
}
```

`category`: `POKE_BALL`, `MEDICINE`, `BATTLE`, `LEVEL`, `EVOLUTION`, `HELD`,
`MACHINE`. `POST /market/shop/buy` with `{ "itemId": 17, "quantity": 3 }`
(1–99) answers `200` with `{ "coins", "item", "quantity" }` (`quantity`: how
many the bag holds now). `400` without enough coins, `404` for an unknown item.

**Item listings** between trainers: a listing is a lot (`itemId`, `quantity`,
`price` of the whole lot). The lot leaves the seller's bag while open and goes
back when cancelled; the buyer pays the price to the seller and takes the lot.

- `GET /market/items` → `{ "coins", "listings": [{ "id", "status", "item", "quantity", "price", "seller", "buyer", "createdAt", "soldAt", "canBuy" }] }`
- `GET /market/items/mine` → `{ "listings": [...] }` (sold, bought and open).
- `POST /market/items` `{ "itemId": 17, "quantity": 3, "price": 40 }` → the listing.
  `400` when the bag does not hold that quantity.
- `POST /market/items/{listingId}/buy` → `{ "coins", "listing" }`. `400` without
  enough coins or for your own listing; `409` when it is no longer open.
- `DELETE /market/items/{listingId}` → the cancelled listing (only the seller).

## Bag

`GET /users/me/items` lists the bag:

```json
{
  "items": [
    { "item": { "id": 83, "name": "thunder-stone", "displayName": "Pedra do Trovão", "category": "EVOLUTION", "effect": { "kind": "EVOLUTION_STONE" } }, "quantity": 1, "compatiblePokemonIds": ["<uuid>"] }
  ]
}
```

`compatiblePokemonIds`: for stones and TMs/HMs, the user's Pokémon they work on
now (empty for the other items).

Using items (`item.effect.kind`):

| Kind | Where | Effect |
|---|---|---|
| `BALL` | Capture after a campaign victory | Counted in the balls of `GET /game/map/progress` and thrown after the campaign's own (`bonus` points; `guaranteed` for the Master Ball) |
| `HEAL_HP`, `REVIVE`, `CURE_STATUS` | Campaign: on the map (`POST /users/me/items/{itemId}/use`) or in battle (`/game/map/battle/item`) | HP (`amount` or `FULL`), revive (`fraction`), status (`cures`, `confusion`) |
| `RESTORE_PP`, `STAT_BOOST` | Campaign battle only | PP of one move (`allMoves: false`, needs `moveId`) or all; +`stages` to `stat` |
| `RARE_CANDY` | `POST /users/me/items/{itemId}/use` | +1 level (may evolve and learn moves) |
| `EVOLUTION_STONE` | `POST /users/me/items/{itemId}/use` | Evolves a compatible species |
| `TEACH_MOVE` | `POST /users/me/items/{itemId}/use` | Teaches `moveId` to a compatible species; HMs (`reusable`) are not spent |
| `HELD` | `PUT /users/me/pokemon/{id}/held-item` | Held in battle (campaign and online) |

`POST /users/me/items/{itemId}/use` with `{ "userPokemonId": "<uuid>" }` answers
`200` with `{ "pokemon", "evolutions", "learnedMoves" }`. `400` for an item not
in the bag, an item used elsewhere (ball, held, battle-only), an item with no
effect (a Potion at full HP, a stone on a species it does not evolve, a TM it
cannot learn or already knows, level 100) or while a campaign battle is on;
`404` for a Pokémon that is not the user's.

**Held items** (one per Pokémon; `PUT` takes one from the bag and returns the
previous one, `DELETE` returns it; `400` during a campaign battle):

| `held` | Effect |
|---|---|
| `LEFTOVERS` | Heals 1/16 at the end of each turn |
| `FOCUS_BAND` | 10% chance to survive a knock-out hit with 1 HP |
| `QUICK_CLAW` | 20% chance to move first (`QUICK_CLAW` event) |
| `KINGS_ROCK` | 10% flinch on damaging moves |
| `SHELL_BELL` | Heals 1/8 of the damage dealt |
| `CHOICE_BAND` | Attack ×1.5, but locked into the first move used until it leaves (`lockedMoveId`) |
| `BRIGHT_POWDER` | Moves against it are 10% less accurate |
| `LUCKY_EGG` | +50% XP for the holder |
| `AMULET_COIN` | Double battle coins when the holder fought |
| `TYPE_BOOST` | Moves of `type` deal 10% more (Charcoal, Mystic Water, Magnet...) |

## Errors and client handling

NestJS errors use the standard JSON response shape, for example:

```json
{
  "statusCode": 400,
  "message": "A mensagem de validação",
  "error": "Bad Request"
}
```

Handle `400` as invalid input or an invalid game action, `401` by asking the
user to authenticate again, `404` as a missing resource/run/collection entry,
and `409` as a conflict (duplicate registration, or a market listing or offer
that is no longer available). Healthcheck returns `503` if the
database is unavailable.

## Current API gaps

These features do not have routes yet and cannot be integrated by the frontend
against the current backend:

- trainer/trade/EV bonuses and critical hits;
- turn timers for online battles.
