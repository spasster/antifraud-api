import { Module } from '@nestjs/common';
import { DslService } from './dsl.service';

@Module({
  providers: [DslService],
  exports: [DslService],
})
export class DslModule {}
