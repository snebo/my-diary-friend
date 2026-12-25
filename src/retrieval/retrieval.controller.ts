import { Body, Controller, Post, Request, UseGuards } from '@nestjs/common';
import { IsNotEmpty, IsString, IsUUID, MaxLength } from 'class-validator';
import { AuthGuard } from '../auth/auth.guard';
import { ConversationsService } from '../conversations/conversations.service';
import { RetrievalService } from './retrieval.service';

export class ContextDTO {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  text!: string;

  @IsUUID()
  conversation_id!: string;
}

@Controller('retrieval')
@UseGuards(AuthGuard)
export class RetrievalController {
  constructor(
    private readonly retrievalService: RetrievalService,
    private readonly conversationsService: ConversationsService,
  ) {}

  @Post('context')
  async getContext(@Request() req: any, @Body() body: ContextDTO) {
    await this.conversationsService.getOwned(
      body.conversation_id,
      req.user.sub,
    );
    return this.retrievalService.getContext(
      req.user.sub,
      body.conversation_id,
      body.text,
    );
  }
}
