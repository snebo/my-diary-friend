import {
  IsString,
  IsOptional,
  IsNotEmpty,
  IsArray,
  MaxLength,
} from 'class-validator';
import { PartialType } from '@nestjs/mapped-types';

export class CreatePersonDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @IsString()
  @IsOptional()
  @MaxLength(100)
  relationship?: string;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  facts?: string[];
}

export class UpdatePersonDto extends PartialType(CreatePersonDto) {}
