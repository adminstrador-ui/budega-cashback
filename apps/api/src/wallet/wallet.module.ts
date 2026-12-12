import { Global, Module } from '@nestjs/common';
import { SettingsService } from './settings.service';
import { WalletService } from './wallet.service';

@Global()
@Module({ providers: [WalletService, SettingsService], exports: [WalletService, SettingsService] })
export class WalletModule {}
