import {
  Controller,
  Get,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { StatsService } from './stats.service';
import { OverviewStatsDto } from './dto/overview-stats.dto';
import { TimeseriesStatsDto } from './dto/timeseries-stats.dto';
import { RulesMatchesStatsDto } from './dto/rules-matches-stats.dto';
import { MerchantsRiskStatsDto } from './dto/merchants-risk-stats.dto';
import { JwtAuthGuard } from '../auth/jwt/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { UserRole } from '../auth/types/jwt-payload.interface';
import type { JwtPayload } from '../auth/types/jwt-payload.interface';

@Controller('stats')
@UseGuards(JwtAuthGuard)
export class StatsController {
  constructor(private readonly statsService: StatsService) {}

  @Get('overview')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN)
  async getOverview(@Query() dto: OverviewStatsDto) {
    return this.statsService.getOverview(dto);
  }

  @Get('transactions/timeseries')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN)
  async getTimeseries(@Query() dto: TimeseriesStatsDto) {
    return this.statsService.getTimeseries(dto);
  }

  @Get('rules/matches')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN)
  async getRulesMatches(@Query() dto: RulesMatchesStatsDto) {
    return this.statsService.getRulesMatches(dto);
  }

  @Get('merchants/risk')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN)
  async getMerchantsRisk(@Query() dto: MerchantsRiskStatsDto) {
    return this.statsService.getMerchantsRisk(dto);
  }

  @Get('users/:id/risk-profile')
  async getUserRiskProfile(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.statsService.getUserRiskProfile(id, user.sub, user.role);
  }
}
