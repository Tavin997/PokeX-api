import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, Min } from 'class-validator';
import { MAX_BATTLE_MOVES } from '../../../battles/domain/battle-rules';

export class SetPokemonMovesDto {
	@IsArray()
	@ArrayMinSize(1)
	@ArrayMaxSize(MAX_BATTLE_MOVES)
	@Type(() => Number)
	@IsInt({ each: true })
	@Min(1, { each: true })
	moveIds!: number[];
}
