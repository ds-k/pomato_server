import {
  IsDateString,
  IsOptional,
  IsString,
  IsUUID,
  Length,
} from 'class-validator';

export class CreateRoomDto {
  @IsUUID()
  projectId: string;
}

export class SendMessageDto {
  @IsString()
  @Length(1, 1000)
  content: string;
}

export class ListMessagesQuery {
  /** 이 시각 이후 메시지만 (폴링용) */
  @IsOptional()
  @IsDateString()
  after?: string;

  /** 이 시각 이전 메시지 (과거 불러오기) */
  @IsOptional()
  @IsDateString()
  before?: string;
}
