import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ProjectsService } from './projects.service';
import { ProposalsService } from './proposals.service';
import { JwtAuthGuard, OptionalJwtAuthGuard } from '../common/jwt-auth.guard';
import type { AuthUser } from '../common/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import {
  CreateProjectDto,
  CreateProposalDto,
  CreateReviewDto,
  ListProjectsQuery,
  MyProjectsQuery,
  UpdateProjectDto,
} from './dto/project.dto';
import { CATEGORIES } from '../common/constants';

@Controller('projects')
export class ProjectsController {
  constructor(
    private readonly projects: ProjectsService,
    private readonly proposals: ProposalsService,
  ) {}

  @Get('categories')
  categories() {
    return CATEGORIES;
  }

  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  list(@Query() q: ListProjectsQuery, @CurrentUser() user?: AuthUser) {
    return this.projects.list(q, user?.id);
  }

  /** 내 의뢰: type=client(올린 의뢰) | freelancer(맡은 의뢰) | liked(관심) */
  @Get('mine')
  @UseGuards(JwtAuthGuard)
  mine(@CurrentUser() user: AuthUser, @Query() q: MyProjectsQuery) {
    return this.projects.mine(user.id, q.type ?? 'client');
  }

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user?: AuthUser) {
    return this.projects.get(id, user?.id);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateProjectDto) {
    return this.projects.create(user.id, dto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProjectDto,
  ) {
    return this.projects.update(user.id, id, dto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.projects.remove(user.id, id);
  }

  @Post(':id/like')
  @UseGuards(JwtAuthGuard)
  like(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.projects.like(user.id, id, true);
  }

  @Delete(':id/like')
  @UseGuards(JwtAuthGuard)
  unlike(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.projects.like(user.id, id, false);
  }

  @Post(':id/proposals')
  @UseGuards(JwtAuthGuard)
  propose(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateProposalDto,
  ) {
    return this.proposals.create(user.id, id, dto);
  }

  @Get(':id/proposals')
  @UseGuards(JwtAuthGuard)
  proposalList(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.proposals.listForProject(user.id, id);
  }

  @Post(':id/complete')
  @UseGuards(JwtAuthGuard)
  complete(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.proposals.complete(user.id, id);
  }

  @Post(':id/close')
  @UseGuards(JwtAuthGuard)
  close(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.proposals.close(user.id, id);
  }

  @Post(':id/reviews')
  @UseGuards(JwtAuthGuard)
  review(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateReviewDto,
  ) {
    return this.proposals.review(user.id, id, dto);
  }
}

@Controller('proposals')
@UseGuards(JwtAuthGuard)
export class ProposalsController {
  constructor(private readonly proposals: ProposalsService) {}

  @Get('mine')
  mine(@CurrentUser() user: AuthUser) {
    return this.proposals.mine(user.id);
  }

  @Post(':id/accept')
  accept(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.proposals.accept(user.id, id);
  }

  @Post(':id/reject')
  reject(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.proposals.reject(user.id, id);
  }

  @Delete(':id')
  withdraw(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.proposals.withdraw(user.id, id);
  }
}
