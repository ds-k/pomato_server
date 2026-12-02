import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
} from 'class-validator';
import { CATEGORY_KEYS } from '../../common/constants';

export class CreateProjectDto {
  @IsString()
  @Length(2, 60)
  title: string;

  @IsString()
  @Length(10, 3000)
  description: string;

  @IsIn(CATEGORY_KEYS)
  category: string;

  @IsInt()
  @Min(0)
  @Max(100_000_000)
  budget: number;

  @IsOptional()
  @IsBoolean()
  negotiable?: boolean;

  @IsOptional()
  @IsDateString()
  deadline?: string | null;
}

export class UpdateProjectDto {
  @IsOptional()
  @IsString()
  @Length(2, 60)
  title?: string;

  @IsOptional()
  @IsString()
  @Length(10, 3000)
  description?: string;

  @IsOptional()
  @IsIn(CATEGORY_KEYS)
  category?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  budget?: number;

  @IsOptional()
  @IsBoolean()
  negotiable?: boolean;

  @IsOptional()
  @IsDateString()
  deadline?: string | null;
}

export class ListProjectsQuery {
  @IsOptional()
  @IsIn(CATEGORY_KEYS)
  category?: string;

  @IsOptional()
  @IsString()
  q?: string;

  /** 기본: OPEN 만. 'all' 이면 전체 */
  @IsOptional()
  @IsIn(['OPEN', 'IN_PROGRESS', 'COMPLETED', 'all'])
  status?: string;

  @IsOptional()
  @IsUUID()
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class MyProjectsQuery {
  @IsIn(['client', 'freelancer', 'liked'])
  @Transform(({ value }) => value ?? 'client')
  type: 'client' | 'freelancer' | 'liked' = 'client';
}

export class CreateProposalDto {
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  price: number;

  @IsInt()
  @Min(1)
  @Max(365)
  durationDays: number;

  @IsString()
  @Length(10, 2000)
  message: string;
}

export class CreateReviewDto {
  @IsInt()
  @Min(1)
  @Max(5)
  rating: number;

  @IsString()
  @Length(5, 500)
  content: string;
}
