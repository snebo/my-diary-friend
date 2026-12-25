import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  ParseUUIDPipe,
  UseGuards,
  Request,
} from '@nestjs/common';
import { ConversationsService } from './conversations.service';
import { AuthGuard } from '../auth/auth.guard';
import {
  CreateConversationDto,
  CreateMessageDto,
} from './dto/create-conversation.dto';

@Controller('conversations')
@UseGuards(AuthGuard)
export class ConversationsController {
  constructor(private readonly conversationsService: ConversationsService) {}

  @Post()
  create(@Request() req: any, @Body() dto: CreateConversationDto) {
    return this.conversationsService.createConversation(
      req.user.sub,
      dto.title,
    );
  }

  @Get()
  listAllconversations(@Request() req: any) {
    return this.conversationsService.getAllConversations(req.user.sub);
  }

  @Get(':id')
  async findOne(@Param('id', ParseUUIDPipe) id: string, @Request() req: any) {
    await this.conversationsService.getOwned(id, req.user.sub);
    return this.conversationsService.getConversationById(id);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string, @Request() req: any) {
    return this.conversationsService.deleteConversation(id, req.user.sub);
  }

  @Post(':id/messages')
  async addMessage(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: any,
    @Body() dto: CreateMessageDto,
  ) {
    await this.conversationsService.getOwned(id, req.user.sub);
    return this.conversationsService.addMessage(
      id,
      req.user.sub,
      dto.role,
      dto.content,
      dto.metadata,
    );
  }

  @Get(':id/messages')
  async listMessages(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: any,
  ) {
    await this.conversationsService.getOwned(id, req.user.sub);
    return this.conversationsService.listMessages(id);
  }
}
