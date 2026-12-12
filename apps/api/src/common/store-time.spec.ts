import { storeDayRange, storeLocalTime } from './store-time';

describe('store-time', () => {
  it('converte para o horário de Fortaleza/São Paulo', () => {
    const t = storeLocalTime(new Date('2026-12-11T23:30:00Z'), 'America/Sao_Paulo');
    expect(t).toEqual({ weekday: 5, hhmm: '20:30' });
  });
  it('dia local em UTC', () => {
    const r = storeDayRange('2026-12-12', 'America/Sao_Paulo');
    expect(r.start.toISOString()).toBe('2026-12-12T03:00:00.000Z');
  });
});
