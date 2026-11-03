import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min, ValidateNested } from 'class-validator';

export class StatPointsDto {
	@IsOptional() @IsInt() @Min(0) @Max(10000) hp?: number;
	@IsOptional() @IsInt() @Min(0) @Max(10000) attack?: number;
	@IsOptional() @IsInt() @Min(0) @Max(10000) defense?: number;
	@IsOptional() @IsInt() @Min(0) @Max(10000) 'special-attack'?: number;
	@IsOptional() @IsInt() @Min(0) @Max(10000) 'special-defense'?: number;
	@IsOptional() @IsInt() @Min(0) @Max(10000) speed?: number;
}

export class AddStatPointsDto {
	@ValidateNested()
	@Type(() => StatPointsDto)
	points!: StatPointsDto;
}
