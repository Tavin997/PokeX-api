import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './modules/auth/auth.module';
import { BattlesModule } from './modules/battles/battles.module';
import { ItemsModule } from './modules/items/items.module';
import { MarketModule } from './modules/market/market.module';
import { NewsModule } from './modules/news/news.module';
import { PlayersModule } from './modules/players/players.module';
import { PokemonModule } from './modules/pokemon/pokemon.module';
import { RoomsModule } from './modules/rooms/rooms.module';
import { UsersModule } from './modules/users/users.module';
import { PrismaModule } from './database/prisma/prisma.module';
import { HealthModule } from './health/health.module';
import jwtConfig from './config/jwt.config';

@Module({
	imports: [
		ConfigModule.forRoot({ isGlobal: true, load: [jwtConfig] }),
		PrismaModule,
		HealthModule,
		AuthModule,
		UsersModule,
		PokemonModule,
		BattlesModule,
		RoomsModule,
		PlayersModule,
		MarketModule,
		ItemsModule,
		NewsModule,
	],
})
export class AppModule {}
