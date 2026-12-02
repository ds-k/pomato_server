import { Module } from '@nestjs/common';
import { ProjectsController, ProposalsController } from './projects.controller';
import { ProjectsService } from './projects.service';
import { ProposalsService } from './proposals.service';
import { ChatsModule } from '../chats/chats.module';

@Module({
  imports: [ChatsModule],
  controllers: [ProjectsController, ProposalsController],
  providers: [ProjectsService, ProposalsService],
})
export class ProjectsModule {}
