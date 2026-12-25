import {
  IsString,
  IsOptional,
  IsNotEmpty,
  IsObject,
  IsIn,
  MaxLength,
} from 'class-validator';

export class CreateConversationDto {
  @IsString()
  @IsOptional()
  @MaxLength(200)
  title?: string;
}

export class CreateMessageDto {
  // Assistant messages are only ever written by the server.
  @IsIn(['user'])
  role!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  content!: string;

  @IsObject()
  @IsOptional()
  metadata?: any;
}
