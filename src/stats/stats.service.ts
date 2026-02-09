import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, LessThanOrEqual, MoreThanOrEqual } from 'typeorm';
import { Transaction, TransactionStatus } from '../transactions/entities/transaction.entity';
import { RuleResult } from '../transactions/entities/rule-result.entity';
import { FraudRule } from '../fraud-rules/entities/fraud-rule.entity';
import { User } from '../auth/entities/user.entity';
import { OverviewStatsDto } from './dto/overview-stats.dto';
import { TimeseriesStatsDto, GroupBy } from './dto/timeseries-stats.dto';
import { RulesMatchesStatsDto } from './dto/rules-matches-stats.dto';
import { MerchantsRiskStatsDto } from './dto/merchants-risk-stats.dto';
import { UserRole } from '../auth/types/jwt-payload.interface';

@Injectable()
export class StatsService {
  private readonly MAX_PERIOD_DAYS = 90;
  private readonly MAX_HOUR_PERIOD_DAYS = 7;
  private readonly MAX_DAY_PERIOD_DAYS = 90;
  private readonly MAX_WEEK_PERIOD_DAYS = 365;

  private readonly DEFAULT_OVERVIEW_DAYS = 30;
  private readonly DEFAULT_RULES_MATCHES_DAYS = 30;
  private readonly DEFAULT_MERCHANTS_RISK_DAYS = 30;
  private readonly DEFAULT_TIMESERIES_DAYS = 7;

  constructor(
    @InjectRepository(Transaction)
    private transactionRepository: Repository<Transaction>,
    @InjectRepository(RuleResult)
    private ruleResultRepository: Repository<RuleResult>,
    @InjectRepository(FraudRule)
    private fraudRuleRepository: Repository<FraudRule>,
    @InjectRepository(User)
    private userRepository: Repository<User>,
  ) {}

  private toRfc3339(date: Date): string {
    return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
  }

  private resolvePeriod(
    fromStr: string | undefined,
    toStr: string | undefined,
    defaultDays: number,
  ): { from: Date; to: Date } {
    let to = toStr ? new Date(toStr) : new Date();

    let from: Date;
    if (fromStr) {
      from = new Date(fromStr);
    } else {
      from = new Date(to);
      from.setDate(from.getDate() - defaultDays);
    }

    if (fromStr && !toStr) {
      to = new Date();
    }

    return { from, to };
  }

  private validatePeriod(from: Date, to: Date, maxDays: number = this.MAX_PERIOD_DAYS) {
    if (from >= to) {
      throw new UnprocessableEntityException({
        message: 'from must be less than to',
        code: 'VALIDATION_FAILED',
        fieldErrors: [
          {
            field: 'from',
            issue: 'from must be less than to',
            rejectedValue: this.toRfc3339(from),
          },
        ],
      });
    }

    const diffDays = (to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24);
    if (diffDays > maxDays) {
      throw new UnprocessableEntityException({
        message: `Period cannot exceed ${maxDays} days`,
        code: 'VALIDATION_FAILED',
        fieldErrors: [
          {
            field: 'period',
            issue: `Period cannot exceed ${maxDays} days`,
            rejectedValue: `${diffDays.toFixed(2)} days`,
          },
        ],
      });
    }
  }

  private safeDivide(numerator: number, denominator: number, defaultIfZero: number = 0): number {
    if (denominator === 0) {
      return defaultIfZero;
    }
    return numerator / denominator;
  }

  async getOverview(dto: OverviewStatsDto) {
    const { from, to } = this.resolvePeriod(dto.from, dto.to, this.DEFAULT_OVERVIEW_DAYS);
    this.validatePeriod(from, to, this.MAX_PERIOD_DAYS);

    const query = this.transactionRepository
      .createQueryBuilder('tx')
      .where('tx.timestamp >= :from', { from })
      .andWhere('tx.timestamp < :to', { to });

    const total = await query.getCount();

    const totalAmount = await query
      .clone()
      .select('COALESCE(SUM(tx.amount), 0)', 'sum')
      .getRawOne();

    const approvedCount = await query
      .clone()
      .andWhere('tx.status = :status', { status: TransactionStatus.APPROVED })
      .getCount();

    const declinedCount = await query
      .clone()
      .andWhere('tx.status = :status', { status: TransactionStatus.DECLINED })
      .getCount();

    const gmv = parseFloat(totalAmount?.sum || '0');

    const approvalRate = Math.round(this.safeDivide(approvedCount, total, 0) * 100) / 100;
    const declineRate = Math.round(this.safeDivide(declinedCount, total, 0) * 100) / 100;

    const declineRateExpr =
      'CASE WHEN COUNT(*) = 0 THEN 0 ELSE COALESCE(SUM(CASE WHEN tx.status = :declined THEN 1 ELSE 0 END), 0)::float / COUNT(*)::float END';

    const topRiskMerchants = await this.transactionRepository
      .createQueryBuilder('tx')
      .select('tx.merchantId', 'merchantId')
      .addSelect('tx.merchantCategoryCode', 'merchantCategoryCode')
      .addSelect('COUNT(*)', 'txCount')
      .addSelect('COALESCE(SUM(tx.amount), 0)', 'gmv')
      .addSelect(
        'COALESCE(SUM(CASE WHEN tx.status = :declined THEN 1 ELSE 0 END), 0)',
        'declinedCount',
      )
      .addSelect(declineRateExpr, 'declineRate')
      .where('tx.timestamp >= :from', { from })
      .andWhere('tx.timestamp < :to', { to })
      .andWhere('tx.merchantId IS NOT NULL')
      .setParameter('declined', TransactionStatus.DECLINED)
      .groupBy('tx.merchantId')
      .addGroupBy('tx.merchantCategoryCode')
      .orderBy(declineRateExpr, 'DESC')
      .addOrderBy('COUNT(*)', 'DESC')
      .limit(10)
      .getRawMany();

    const formattedMerchants = topRiskMerchants.map((m) => ({
      merchantId: m.merchantId,
      merchantCategoryCode: m.merchantCategoryCode || null,
      txCount: parseInt(m.txCount, 10),
      gmv: parseFloat(m.gmv || '0'),
      declineRate: Math.round(parseFloat(m.declineRate || '0') * 100) / 100,
    }));

    return {
      from: this.toRfc3339(from),
      to: this.toRfc3339(to),
      volume: total,
      gmv,
      approvalRate,
      declineRate,
      topRiskMerchants: formattedMerchants,
    };
  }

  async getTimeseries(dto: TimeseriesStatsDto) {
    const groupBy = dto.groupBy ?? GroupBy.DAY;
    const { from, to } = this.resolvePeriod(dto.from, dto.to, this.DEFAULT_TIMESERIES_DAYS);

    let maxDays: number;
    switch (groupBy) {
      case GroupBy.HOUR:
        maxDays = this.MAX_HOUR_PERIOD_DAYS;
        break;
      case GroupBy.DAY:
        maxDays = this.MAX_DAY_PERIOD_DAYS;
        break;
      case GroupBy.WEEK:
        maxDays = this.MAX_WEEK_PERIOD_DAYS;
        break;
      default:
        maxDays = this.MAX_PERIOD_DAYS;
    }

    this.validatePeriod(from, to, maxDays);

    const buckets = this.generateTimeBuckets(from, to, groupBy, dto.timezone);

    const results = await Promise.all(
      buckets.map(async (bucket) => {
        const bucketFrom = new Date(bucket.start);
        const bucketTo = new Date(bucket.end);

        const baseQuery = this.transactionRepository
          .createQueryBuilder('tx')
          .where('tx.timestamp >= :from', { from: bucketFrom })
          .andWhere('tx.timestamp < :to', { to: bucketTo });

        if (dto.channel) {
          baseQuery.andWhere('tx.channel = :channel', { channel: dto.channel });
        }

        const txCount = await baseQuery.getCount();

        const totalAmount = await baseQuery
          .clone()
          .select('COALESCE(SUM(tx.amount), 0)', 'sum')
          .getRawOne();

        const approvedCount = await baseQuery
          .clone()
          .andWhere('tx.status = :status', { status: TransactionStatus.APPROVED })
          .getCount();

        const declinedCount = await baseQuery
          .clone()
          .andWhere('tx.status = :status', { status: TransactionStatus.DECLINED })
          .getCount();

        const gmv = parseFloat(totalAmount?.sum || '0');
        const approvalRate = Math.round(this.safeDivide(approvedCount, txCount, 0) * 100) / 100;
        const declineRate = Math.round(this.safeDivide(declinedCount, txCount, 0) * 100) / 100;

        return {
          bucketStart: this.toRfc3339(bucket.start),
          txCount,
          gmv,
          approvalRate,
          declineRate,
        };
      }),
    );

    return { points: results };
  }

  private generateTimeBuckets(
    from: Date,
    to: Date,
    groupBy: GroupBy,
    timezone?: string,
  ): Array<{ start: Date; end: Date }> {
    const buckets: Array<{ start: Date; end: Date }> = [];
    
    let bucketStart = new Date(from);
    
    switch (groupBy) {
      case GroupBy.HOUR:
        bucketStart.setMinutes(0, 0, 0);
        break;
      case GroupBy.DAY:
        bucketStart.setHours(0, 0, 0, 0);
        break;
      case GroupBy.WEEK:
        const dayOfWeek = bucketStart.getDay();
        const daysToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
        bucketStart.setDate(bucketStart.getDate() - daysToMonday);
        bucketStart.setHours(0, 0, 0, 0);
        break;
    }
    
    let current = new Date(bucketStart);

    while (current < to) {
      const start = new Date(current);
      const end = new Date(current);

      switch (groupBy) {
        case GroupBy.HOUR:
          end.setHours(end.getHours() + 1);
          break;
        case GroupBy.DAY:
          end.setDate(end.getDate() + 1);
          break;
        case GroupBy.WEEK:
          end.setDate(end.getDate() + 7);
          break;
      }

      if (end > to) {
        end.setTime(to.getTime());
      }

      buckets.push({ start, end });

      current = new Date(end);
    }

    return buckets;
  }

  async getRulesMatches(dto: RulesMatchesStatsDto) {
    const { from, to } = this.resolvePeriod(dto.from, dto.to, this.DEFAULT_RULES_MATCHES_DAYS);
    this.validatePeriod(from, to, this.MAX_PERIOD_DAYS);

    const totalDeclined = await this.transactionRepository
      .createQueryBuilder('tx')
      .where('tx.timestamp >= :from', { from })
      .andWhere('tx.timestamp < :to', { to })
      .andWhere('tx.status = :status', { status: TransactionStatus.DECLINED })
      .getCount();

    const top = dto.top ?? 20;
    const rulesStats = await this.ruleResultRepository
      .createQueryBuilder('rr')
      .innerJoin('rr.transaction', 'tx')
      .innerJoin('rr.rule', 'rule')
      .select('rule.id', 'ruleId')
      .addSelect('rule.name', 'ruleName')
      .addSelect('COUNT(*)', 'matches')
      .addSelect('COUNT(DISTINCT tx.userId)', 'uniqueUsers')
      .addSelect(
        'COUNT(DISTINCT CASE WHEN tx.merchantId IS NOT NULL THEN tx.merchantId END)',
        'uniqueMerchants',
      )
      .where('tx.timestamp >= :from', { from })
      .andWhere('tx.timestamp < :to', { to })
      .andWhere('tx.status = :status', { status: TransactionStatus.DECLINED })
      .andWhere('rr.matched = true')
      .groupBy('rule.id')
      .addGroupBy('rule.name')
      .orderBy('COUNT(*)', 'DESC')
      .limit(top)
      .getRawMany();

    const results = rulesStats.map((stat) => {
      const matches = parseInt(stat.matches, 10);
      const uniqueUsers = parseInt(stat.uniqueUsers, 10);
      const uniqueMerchants = parseInt(stat.uniqueMerchants, 10);
      const shareOfDeclines = Math.round(this.safeDivide(matches, totalDeclined, 0) * 100) / 100;

      return {
        ruleId: stat.ruleId,
        ruleName: stat.ruleName,
        matches,
        uniqueUsers,
        uniqueMerchants,
        shareOfDeclines,
      };
    });

    return { items: results };
  }

  async getMerchantsRisk(dto: MerchantsRiskStatsDto) {
    const { from, to } = this.resolvePeriod(dto.from, dto.to, this.DEFAULT_MERCHANTS_RISK_DAYS);
    this.validatePeriod(from, to, this.MAX_PERIOD_DAYS);

    const declineRateExpr =
      'CASE WHEN COUNT(*) = 0 THEN 0 ELSE COALESCE(SUM(CASE WHEN tx.status = :declined THEN 1 ELSE 0 END), 0)::float / COUNT(*)::float END';

    const query = this.transactionRepository
      .createQueryBuilder('tx')
      .select('tx.merchantId', 'merchantId')
      .addSelect('tx.merchantCategoryCode', 'merchantCategoryCode')
      .addSelect('COUNT(*)', 'txCount')
      .addSelect('COALESCE(SUM(tx.amount), 0)', 'gmv')
      .addSelect(
        'COALESCE(SUM(CASE WHEN tx.status = :declined THEN 1 ELSE 0 END), 0)',
        'declinedCount',
      )
      .addSelect(declineRateExpr, 'declineRate')
      .where('tx.timestamp >= :from', { from })
      .andWhere('tx.timestamp < :to', { to })
      .andWhere('tx.merchantId IS NOT NULL')
      .setParameter('declined', TransactionStatus.DECLINED)
      .groupBy('tx.merchantId')
      .addGroupBy('tx.merchantCategoryCode')
      .orderBy(declineRateExpr, 'DESC')
      .addOrderBy('COUNT(*)', 'DESC');

    if (dto.merchantCategoryCode) {
      query.andWhere('tx.merchantCategoryCode = :mcc', {
        mcc: dto.merchantCategoryCode,
      });
    }

    const top = dto.top ?? 50;
    query.limit(top);

    const results = await query.getRawMany();

    return {
      items: results.map((r) => ({
        merchantId: r.merchantId,
        merchantCategoryCode: r.merchantCategoryCode || null,
        txCount: parseInt(r.txCount, 10),
        gmv: parseFloat(r.gmv || '0'),
        declineRate: Math.round(parseFloat(r.declineRate || '0') * 100) / 100,
      })),
    };
  }

  async getUserRiskProfile(userId: string, currentUserId: string, userRole: UserRole) {
    if (userRole === UserRole.USER && userId !== currentUserId) {
      throw new ForbiddenException(
        'Недостаточно прав для доступа к этому ресурсу',
      );
    }

    const user = await this.userRepository.findOne({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const now = new Date();
    const period24h = new Date(now);
    period24h.setHours(period24h.getHours() - 24);

    const period30d = new Date(now);
    period30d.setDate(period30d.getDate() - 30);

    const query24h = this.transactionRepository
      .createQueryBuilder('tx')
      .where('tx.userId = :userId', { userId })
      .andWhere('tx.timestamp >= :from', { from: period24h })
      .andWhere('tx.timestamp <= :to', { to: now });

    const txCount24h = await query24h.getCount();

    const gmv24hResult = await query24h
      .clone()
      .select('COALESCE(SUM(tx.amount), 0)', 'sum')
      .getRawOne();
    const gmv24h = parseFloat(gmv24hResult?.sum || '0');

    const distinctDevices24h = await query24h
      .clone()
      .select('COUNT(DISTINCT tx.deviceId)', 'count')
      .andWhere('tx.deviceId IS NOT NULL')
      .getRawOne();

    const distinctIps24h = await query24h
      .clone()
      .select('COUNT(DISTINCT tx.ipAddress)', 'count')
      .andWhere('tx.ipAddress IS NOT NULL')
      .getRawOne();

    const distinctCities24h = await this.transactionRepository
      .createQueryBuilder('tx')
      .select('COUNT(DISTINCT tx.location->>\'city\')', 'count')
      .where('tx.userId = :userId', { userId })
      .andWhere('tx.timestamp >= :from', { from: period24h })
      .andWhere('tx.timestamp <= :to', { to: now })
      .andWhere('tx.location IS NOT NULL')
      .andWhere("tx.location->>'city' IS NOT NULL")
      .getRawOne();

    const query30d = this.transactionRepository
      .createQueryBuilder('tx')
      .where('tx.userId = :userId', { userId })
      .andWhere('tx.timestamp >= :from', { from: period30d })
      .andWhere('tx.timestamp <= :to', { to: now });

    const total30d = await query30d.getCount();

    const declined30d = await query30d
      .clone()
      .andWhere('tx.status = :status', { status: TransactionStatus.DECLINED })
      .getCount();

    const declineRate30d = Math.round(this.safeDivide(declined30d, total30d, 0) * 100) / 100;

    return {
      userId,
      txCount_24h: txCount24h,
      gmv_24h: gmv24h,
      distinctDevices_24h: parseInt(distinctDevices24h?.count || '0', 10),
      distinctIps_24h: parseInt(distinctIps24h?.count || '0', 10),
      distinctCities_24h: parseInt(distinctCities24h?.count || '0', 10),
      declineRate_30d: declineRate30d,
      lastSeenAt: user.lastSeenAt ? this.toRfc3339(user.lastSeenAt) : null,
    };
  }
}
