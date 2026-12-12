import { BullModule, InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger, Module, OnModuleInit } from '@nestjs/common';
import { Job, Queue } from 'bullmq';
import { WalletService } from '../wallet/wallet.service';

const QUEUE = 'cashback-maintenance';

/** Agenda as rotinas: reservas vencidas (1 min) e saldo expirado (1 h). */
@Injectable()
class Scheduler implements OnModuleInit {
  constructor(@InjectQueue(QUEUE) private queue: Queue) {}
  async onModuleInit() {
    await this.queue.upsertJobScheduler('expire-reservations', { every: 60_000 }, { name: 'expire-reservations' });
    await this.queue.upsertJobScheduler('expire-credits', { every: 3_600_000 }, { name: 'expire-credits' });
  }
}

@Processor(QUEUE)
class MaintenanceProcessor extends WorkerHost {
  private log = new Logger('Jobs');
  constructor(private wallet: WalletService) {
    super();
  }
  async process(job: Job) {
    if (job.name === 'expire-reservations') {
      const n = await this.wallet.expireReservations();
      if (n) this.log.log(`${n} resgate(s) expirado(s), valor voltou ao saldo`);
    } else if (job.name === 'expire-credits') {
      const n = await this.wallet.expireCredits();
      if (n) this.log.log(`${n} lote(s) de cashback vencido(s)`);
    }
  }
}

@Module({
  imports: [BullModule.registerQueue({ name: QUEUE })],
  providers: [Scheduler, MaintenanceProcessor],
})
export class JobsModule {}
