.PHONY: up down restart logs db-backend rebuild prune ps seed migrate generate help

COMPOSE := docker compose

help:
	@echo "Comandos disponíveis:"
	@echo "  make up          - sobe os containers"
	@echo "  make down        - derruba os containers"
	@echo "  make restart     - reinicia os containers"
	@echo "  make logs        - mostra logs dos containers"
	@echo "  make ps          - lista os containers"
	@echo "  make rebuild     - reconstrói e sobe os containers"
	@echo "  make prune       - remove containers, redes e volumes não usados"
	@echo "  make db          - entra no banco postgres"
	@echo "  make seed        - executa o seed do Prisma"
	@echo "  make migrate     - executa migrações do Prisma"
	@echo "  make generate    - gera o client do Prisma"
	@echo "  make clean       - limpa tudo do Docker (containers, imagens e volumes não utilizados)"

up:
	$(COMPOSE) up --build -d

up-logs:
	$(COMPOSE) up --build

down:
	$(COMPOSE) down

restart:
	$(COMPOSE) restart

logs:
	$(COMPOSE) logs -f

ps:
	$(COMPOSE) ps

rebuild:
	$(COMPOSE) down --remove-orphans
	$(COMPOSE) up --build -d

prune:
	docker system prune -af

clean:
	docker system prune -af --volumes

seed:
	$(COMPOSE) exec backend npm run prisma:seed

migrate:
	$(COMPOSE) exec backend npm run prisma:migrate

generate:
	$(COMPOSE) exec backend npm run prisma:generate

db:
	$(COMPOSE) exec database psql -U pokex -d pokex
