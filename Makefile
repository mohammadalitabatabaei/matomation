.PHONY: dev api web db redis docker-up docker-down docker-logs seed test

NODE_ENV ?= development

install:
	npm install
	npm --prefix server install

api:
	cd server && npm run dev

web:
	npm run dev

seed:
	npm --prefix server run seed

docker-build:
	docker compose build

docker-up:
	docker compose up -d

docker-down:
	docker compose down

docker-logs:
	docker compose logs -f

docker-seed:
	docker compose exec api npm run seed

docker-test:
	docker compose exec api npm run test
