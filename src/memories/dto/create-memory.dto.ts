import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsUUID,
  IsEnum,
  MaxLength,
} from 'class-validator';

export enum MemoryCategory {
  FACT = 'fact',
  PREFERENCE = 'preference',
  RELATIONSHIP = 'relationship',
  EMOTION = 'emotion',
}

export class CreateMemoryDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  content!: string;

  @IsEnum(MemoryCategory)
  @IsNotEmpty()
  category!: MemoryCategory;

  @IsUUID()
  @IsOptional()
  entity_id?: string;
}
