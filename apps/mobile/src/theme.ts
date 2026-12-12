export const colors = {
  bordo: '#5C0E0F',
  rubi: '#B8141B',
  ouro: '#F6A61E',
  ouroClaro: '#FEF0D6',
  fundo: '#FAF7F5',
  texto: '#1A1A1A',
  cinza: '#737373',
  verde: '#059669',
};
export const fonts = {
  display: 'SpaceGrotesk_700Bold',
  sans: 'Inter_400Regular',
  sansBold: 'Inter_600SemiBold',
};
export const brl = (cents: number) =>
  'R$ ' + (cents / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
