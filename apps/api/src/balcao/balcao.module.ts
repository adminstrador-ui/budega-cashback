import { Module } from '@nestjs/common';
import { BalcaoController } from './balcao.controller';

@Module({ controllers: [BalcaoController] })
export class BalcaoModule {}
