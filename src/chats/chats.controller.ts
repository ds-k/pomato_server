import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ChatsService } from './chats.service';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import type { AuthUser } from '../common/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import {
  CreateRoomDto,
  ListMessagesQuery,
  SendMessageDto,
} from './dto/chat.dto';

@Controller('chats')
@UseGuards(JwtAuthGuard)
export class ChatsController {
  constructor(private readonly chats: ChatsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.chats.listRooms(user.id);
  }

  @Get('unread-count')
  unread(@CurrentUser() user: AuthUser) {
    return this.chats.unreadTotal(user.id);
  }

  /** 의뢰에 대해 문의하기 (프리랜서 → 의뢰인) */
  @Post()
  open(@CurrentUser() user: AuthUser, @Body() dto: CreateRoomDto) {
    return this.chats.openRoom(user.id, dto.projectId);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.chats.getRoom(user.id, id);
  }

  @Get(':id/messages')
  messages(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() q: ListMessagesQuery,
  ) {
    return this.chats.listMessages(user.id, id, q);
  }

  @Post(':id/messages')
  send(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.chats.sendMessage(user.id, id, dto.content);
  }
}
