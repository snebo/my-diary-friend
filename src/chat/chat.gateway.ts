import {
  WebSocketGateway,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger, UsePipes, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConversationsService } from '../conversations/conversations.service';
import { LlmService } from '../llm/llm.service';
import { LlmLimitError } from '../llm/token-budget';
import {
  currentUserKey,
  redactKey,
  runWithUserKey,
  userKeyError,
} from '../llm/user-key';
import { RetrievalService } from '../retrieval/retrieval.service';
import { PipelineService } from '../pipeline/pipeline.service';
import {
  IsString,
  IsNotEmpty,
  IsUUID,
  IsObject,
  IsOptional,
  MaxLength,
} from 'class-validator';

const MESSAGES_PER_MINUTE = 20;
const HISTORY_MESSAGES = 10;

class ChatSendDto {
  @IsUUID()
  @IsNotEmpty()
  conversationId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  content!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  requestId!: string;

  @IsObject()
  @IsOptional()
  metadata?: any;

  /** The visitor's own Gemini key. Used for this message and then dropped. */
  @IsString()
  @IsOptional()
  @MaxLength(200)
  apiKey?: string;
}

// CORS origins are applied by the adapter in app.setup.ts.
@WebSocketGateway()
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(ChatGateway.name);
  private connectedSockets: Map<string, Socket[]> = new Map();
  private recentSends: Map<string, number[]> = new Map();

  constructor(
    private readonly jwtService: JwtService,
    private readonly conversationsService: ConversationsService,
    private readonly llmService: LlmService,
    private readonly retrievalService: RetrievalService,
    private readonly pipelineService: PipelineService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const userId = await this.authenticate(client);
      if (!userId) {
        client.disconnect();
        return;
      }
      const payload = { sub: userId };

      const userSockets = this.connectedSockets.get(payload.sub) || [];
      userSockets.push(client);
      this.connectedSockets.set(payload.sub, userSockets);

      this.logger.log(`Client connected: ${client.id} (User: ${payload.sub})`);
    } catch {
      client.disconnect();
    }
  }

  handleDisconnect(client: Socket) {
    const userId = client.data.userId;
    if (userId) {
      const userSockets = this.connectedSockets.get(userId) || [];
      const updatedSockets = userSockets.filter((s) => s.id !== client.id);
      if (updatedSockets.length > 0) {
        this.connectedSockets.set(userId, updatedSockets);
      } else {
        this.connectedSockets.delete(userId);
      }
    }
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  /**
   * Sends an event to all connected sockets of a specific user.
   */
  emitToUser(userId: string, event: string, payload: any) {
    const sockets = this.connectedSockets.get(userId);
    if (sockets) {
      sockets.forEach((s) => s.emit(event, payload));
    }
  }

  @UsePipes(new ValidationPipe({ transform: true }))
  @SubscribeMessage('chat:send')
  async handleChatSend(
    @ConnectedSocket() client: Socket,
    @MessageBody() dto: ChatSendDto,
  ) {
    return runWithUserKey(dto.apiKey, () => this.reply(client, dto));
  }

  private async reply(client: Socket, dto: ChatSendDto) {
    // The client may send before the connection handler has finished.
    const userId = client.data.userId ?? (await this.authenticate(client));
    const fail = (message: string) =>
      client.emit('chat:error', {
        requestId: dto.requestId,
        conversationId: dto.conversationId,
        message,
      });

    if (!userId) return fail('Not signed in');
    if (!this.allowSend(userId)) {
      return fail('You are sending messages too quickly. Wait a moment.');
    }

    try {
      // Only the owner may write into (or recall from) a conversation.
      await this.conversationsService.getOwned(dto.conversationId, userId);
      const history = (
        await this.conversationsService.listMessages(dto.conversationId)
      ).slice(-HISTORY_MESSAGES);

      // 1. Save user message
      const userMsg = await this.conversationsService.addMessage(
        dto.conversationId,
        userId,
        'user',
        dto.content,
        { requestId: dto.requestId },
      );

      // 2. Trigger Pipeline asynchronously
      this.pipelineService
        .processMessage(userId, dto.conversationId, dto.content, userMsg.id)
        .catch((err) =>
          this.logger.error(
            `Async pipeline trigger failed: ${redactKey(err.message)}`,
          ),
        );

      client.emit('chat:ack', {
        requestId: dto.requestId,
        conversationId: dto.conversationId,
        status: 'processing',
      });

      // 3. Perform Retrieval
      const retrievalResult = await this.retrievalService.getContext(
        userId,
        dto.conversationId,
        dto.content,
      );

      // 4. Start AI Streaming with Context
      const author = currentUserKey()
        ? 'your-key'
        : this.llmService.serverIsMock
          ? 'simulated'
          : 'server';
      let fullResponse = '';

      this.llmService
        .streamChat(dto.content, retrievalResult, history)
        .subscribe({
          next: (chunk) => {
            fullResponse += chunk;
            client.emit('chat:chunk', {
              requestId: dto.requestId,
              conversationId: dto.conversationId,
              chunk,
            });
          },
          complete: async () => {
            const cleanResponse = fullResponse
              .trim()
              .replace(/\\n/g, '\n')
              .replace(/\\"/g, '"');

            // 5. Save assistant response
            const assistantMsg = await this.conversationsService.addMessage(
              dto.conversationId,
              userId,
              'assistant',
              cleanResponse,
              {
                requestId: dto.requestId,
                retrieval_meta: retrievalResult.meta,
                author,
              },
            );

            // 6. Emit completion
            client.emit('chat:complete', {
              requestId: dto.requestId,
              conversationId: dto.conversationId,
              messageId: assistantMsg.id,
              content: cleanResponse,
              metadata: assistantMsg.metadata,
            });

            this.logger.log(
              `AI Response complete for request ${dto.requestId}`,
            );
          },
          error: (err) => {
            this.logger.error(`Stream error: ${redactKey(err.message)}`);
            fail(
              err instanceof LlmLimitError
                ? err.message
                : (userKeyError(err) ?? 'Error during generation'),
            );
          },
        });
    } catch (error: any) {
      this.logger.error(
        `Failed to handle chat:send: ${redactKey(error.message)}`,
      );
      fail('Failed to process message');
    }
  }

  private async authenticate(client: Socket): Promise<string | undefined> {
    const header = client.handshake.headers['authorization'];
    // Not the query string: URLs end up in server and proxy logs.
    const token =
      (client.handshake.auth?.token as string | undefined) ??
      (header?.startsWith('Bearer ') ? header.slice(7) : undefined);
    if (!token) return undefined;

    try {
      const payload = await this.jwtService.verifyAsync(token);
      client.data.userId = payload.sub;
      return payload.sub;
    } catch {
      return undefined;
    }
  }

  private allowSend(userId: string): boolean {
    const now = Date.now();
    const recent = (this.recentSends.get(userId) ?? []).filter(
      (time) => now - time < 60_000,
    );
    const allowed = recent.length < MESSAGES_PER_MINUTE;
    if (allowed) recent.push(now);
    this.recentSends.set(userId, recent);
    return allowed;
  }
}
