export type DispensaStatus = 'dispensa' | 'comprar' | 'backlog' | 'verificar';

export const DISPENSA_STATUSES: { value: DispensaStatus; label: string; icon: string }[] = [
  { value: 'dispensa', label: 'Dispensa', icon: 'check-circle' },
  { value: 'comprar', label: 'Comprar', icon: 'shopping-cart' },
  { value: 'backlog', label: 'Backlog', icon: 'archive' },
  { value: 'verificar', label: 'Verificar', icon: 'help-circle' },
];

/** Pergunta de confirmação ao excluir: o primeiro "excluir" só manda para o Backlog. */
export function deleteConfirmMessage(name: string, status: DispensaStatus | undefined): string {
  return (status ?? 'backlog') === 'backlog'
    ? `Apagar "${name}" do app?`
    : `Mover "${name}" para o Backlog? Para tirar do app, apague de novo a partir do Backlog.`;
}

export function dispensaStatusLabel(status: DispensaStatus | undefined): string {
  return DISPENSA_STATUSES.find((s) => s.value === (status ?? 'backlog'))?.label ?? 'Backlog';
}
